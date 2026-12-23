#!/usr/bin/env bash
# POYTAXT kiosk shell for Ubuntu 24.04 LTS (Stage 5 B3, F47).
#
# Turns a fresh Ubuntu 24.04 Server install into a locked kiosk:
#   boot -> systemd -> cage (one-window Wayland compositor) -> Chromium --kiosk
#   on the ekran. page. No desktop, no terminal, no settings app, no VT switch.
#
# Run as root on the kiosk itself:
#   sudo ./install.sh --url https://ekran.example.uz/uz [--ssh-key admin.pub]
# Then reboot. See README.md for the full checklist.
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
FILES="$HERE/files"

URL=""
SSH_KEY=""
SSH_FROM=""
ALLOW_HTTP=0
FORCE=0
RESTART_AT="03:30"
GRUB_HASH_FILE=""

usage() {
  cat <<'USAGE'
Usage: install.sh --url URL [options]

  --url URL            The screen page, e.g. https://ekran.example.uz/uz (required)
  --ssh-key FILE       Public key for the "kioskadmin" maintenance user (SSH on,
                       key only). Without it SSH is switched off.
  --ssh-from CIDR      Only allow SSH from this network (e.g. 10.0.5.0/24)
  --restart-at HH:MM   Nightly browser restart, inside the screens' sleep hours
                       (default 03:30)
  --grub-hash FILE     File with a grub.pbkdf2... hash (grub-mkpasswd-pbkdf2):
                       the boot menu can then not be edited without it
  --allow-http         Accept http://localhost or http://127.x.x.x (lab tests on
                       this machine only; elsewhere browsers drop the Secure
                       device cookie over http, so the screen cannot pair)
  --force              Run on something other than Ubuntu 24.04
USAGE
}

die() { echo "install.sh: $*" >&2; exit 1; }
step() { echo; echo "==> $*"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --url) URL=${2:-}; shift 2 ;;
    --ssh-key) SSH_KEY=${2:-}; shift 2 ;;
    --ssh-from) SSH_FROM=${2:-}; shift 2 ;;
    --restart-at) RESTART_AT=${2:-}; shift 2 ;;
    --grub-hash) GRUB_HASH_FILE=${2:-}; shift 2 ;;
    --allow-http) ALLOW_HTTP=1; shift ;;
    --force) FORCE=1; shift ;;
    -h|--help) usage; exit 0 ;;
    *) usage; die "unknown option: $1" ;;
  esac
done

# ---------------------------------------------------------------- checks ---
[ "$(id -u)" -eq 0 ] || die "run as root (sudo)"
[ -d "$FILES" ] || die "files/ folder not found next to install.sh"

if [ "$FORCE" -eq 0 ]; then
  # shellcheck source=/dev/null
  . /etc/os-release
  [ "${ID:-}" = "ubuntu" ] && [ "${VERSION_ID:-}" = "24.04" ] \
    || die "made for Ubuntu 24.04 LTS (found ${PRETTY_NAME:-unknown}); --force to try anyway"
fi

[ -n "$URL" ] || { usage; die "--url is required"; }
# Only a plain origin + path: the URL goes into a systemd env file and a JSON
# policy, so no quotes, spaces, query strings or fragments.
if [[ "$URL" =~ ^(https?)://([a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*)(:[0-9]{1,5})?(/[A-Za-z0-9/_-]*)?$ ]]; then
  SCHEME=${BASH_REMATCH[1]}
  HOST=${BASH_REMATCH[2]}
  ORIGIN="${SCHEME}://${HOST}${BASH_REMATCH[6]}"
else
  die "bad --url (expected https://host[:port]/path, lowercase host, no query): $URL"
fi
if [ "$SCHEME" = "http" ]; then
  [ "$ALLOW_HTTP" -eq 1 ] \
    || die "http:// sends the device cookie in clear text; use https (or --allow-http for a lab on this machine)"
  # The device cookie is __Host- and Secure: a browser keeps it over plain http
  # only for this machine itself. On any other http address pairing "works" but
  # the cookie is dropped, and the screen stays on the pairing page forever.
  if [ "$HOST" != "localhost" ] && ! [[ "$HOST" =~ ^127\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$ ]]; then
    die "--allow-http works only with http://localhost or http://127.x.x.x (the Secure device cookie is dropped over http elsewhere); for a lab server use https, e.g. with an internal CA certificate"
  fi
fi

[[ "$RESTART_AT" =~ ^([01][0-9]|2[0-3]):[0-5][0-9]$ ]] || die "bad --restart-at: $RESTART_AT"

if [ -n "$SSH_KEY" ]; then
  [ -f "$SSH_KEY" ] || die "--ssh-key file not found: $SSH_KEY"
  grep -Eq '^(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(256|384|521)|sk-ssh-ed25519@openssh.com) ' "$SSH_KEY" \
    || die "--ssh-key does not look like an OpenSSH public key"
fi
if [ -n "$SSH_FROM" ] && ! [[ "$SSH_FROM" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}(/[0-9]{1,2})?$ ]]; then
  die "bad --ssh-from (expected an IPv4 address or CIDR): $SSH_FROM"
fi
if [ -n "$GRUB_HASH_FILE" ]; then
  [ -f "$GRUB_HASH_FILE" ] || die "--grub-hash file not found"
  GRUB_HASH=$(tr -d '[:space:]' < "$GRUB_HASH_FILE")
  [[ "$GRUB_HASH" =~ ^grub\.pbkdf2\.sha512\.[0-9]+\.[0-9A-F]+\.[0-9A-F]+$ ]] \
    || die "--grub-hash: expected the grub.pbkdf2.sha512... line from grub-mkpasswd-pbkdf2"
fi

export DEBIAN_FRONTEND=noninteractive

# -------------------------------------------------------------- packages ---
step "Packages: cage, Chromium, updates, firewall"
apt-get update
apt-get install -y --no-install-recommends \
  cage snapd unattended-upgrades ufw dbus-user-session \
  fonts-noto-core fonts-noto-color-emoji
snap install chromium
# Snaps update themselves; keep that inside the night, when screens sleep.
snap set system refresh.timer=04:00-05:00

# ------------------------------------------------------------ kiosk user ---
step "Restricted user 'kiosk' (no password, no shell, no sudo)"
if ! id kiosk >/dev/null 2>&1; then
  useradd --create-home --shell /usr/sbin/nologin kiosk
fi
usermod --shell /usr/sbin/nologin kiosk
passwd --lock kiosk >/dev/null
for g in video render input; do
  getent group "$g" >/dev/null && usermod -aG "$g" kiosk
done
for g in sudo adm lxd; do
  gpasswd -d kiosk "$g" >/dev/null 2>&1 || true
done
chmod 700 /home/kiosk

# ---------------------------------------------------------------- config ---
step "Kiosk config and Chromium policy (only $ORIGIN is allowed)"
install -d -m 755 /etc/poytaxt-kiosk
printf 'KIOSK_URL=%s\n' "$URL" > /etc/poytaxt-kiosk/kiosk.env
chmod 644 /etc/poytaxt-kiosk/kiosk.env

# The Chromium snap reads /etc/chromium-browser/policies; a deb build reads
# /etc/chromium/policies. Write both so a later switch keeps the lock.
for dir in /etc/chromium-browser/policies/managed /etc/chromium/policies/managed; do
  install -d -m 755 "$dir"
  sed -e "s|__ORIGIN__|$ORIGIN|g" -e "s|__URL__|$URL|g" \
    "$FILES/chromium-policy.json" > "$dir/poytaxt.json"
  chmod 644 "$dir/poytaxt.json"
done

# ----------------------------------------------------------------- units ---
step "systemd: kiosk service, watchdog, nightly restart"
install -m 755 "$FILES/poytaxt-kiosk-launch" /usr/local/bin/poytaxt-kiosk-launch
install -m 755 "$FILES/poytaxt-kiosk-watchdog" /usr/local/bin/poytaxt-kiosk-watchdog
install -m 644 "$FILES/pam-poytaxt-kiosk" /etc/pam.d/poytaxt-kiosk
for unit in poytaxt-kiosk.service poytaxt-kiosk-watchdog.service poytaxt-kiosk-watchdog.timer \
            poytaxt-kiosk-nightly.service poytaxt-kiosk-nightly.timer; do
  install -m 644 "$FILES/$unit" "/etc/systemd/system/$unit"
done
sed -i "s|^OnCalendar=.*|OnCalendar=*-*-* ${RESTART_AT}:00|" /etc/systemd/system/poytaxt-kiosk-nightly.timer

systemctl daemon-reload
systemctl set-default graphical.target
systemctl disable getty@tty1.service >/dev/null 2>&1 || true
systemctl enable poytaxt-kiosk.service poytaxt-kiosk-watchdog.timer poytaxt-kiosk-nightly.timer

# --------------------------------------------------------------- lockdown ---
step "Lockdown: no other consoles, no Ctrl+Alt+Del, no SysRq, no USB disks"
install -d -m 755 /etc/systemd/logind.conf.d
cat > /etc/systemd/logind.conf.d/50-poytaxt-kiosk.conf <<'CONF'
# No login prompts on other virtual consoles; cage itself refuses VT switching.
[Login]
NAutoVTs=0
ReserveVT=0
HandlePowerKey=ignore
HandleSuspendKey=ignore
HandleHibernateKey=ignore
HandleRebootKey=ignore
HandleLidSwitch=ignore
IdleAction=ignore
CONF
systemctl mask ctrl-alt-del.target debug-shell.service >/dev/null

install -d -m 755 /etc/sysctl.d /etc/modprobe.d
cat > /etc/sysctl.d/50-poytaxt-kiosk.conf <<'CONF'
kernel.sysrq = 0
kernel.dmesg_restrict = 1
kernel.kptr_restrict = 2
CONF
sysctl --system >/dev/null

# A visitor's USB stick must not mount or be read; keyboards and touch (HID)
# still work.
cat > /etc/modprobe.d/50-poytaxt-kiosk.conf <<'CONF'
install usb-storage /bin/false
install uas /bin/false
install firewire-core /bin/false
install thunderbolt /bin/false
CONF

# Hardware watchdog: if the whole system hangs, the board reboots it.
install -d -m 755 /etc/systemd/system.conf.d
cat > /etc/systemd/system.conf.d/50-poytaxt-watchdog.conf <<'CONF'
[Manager]
RuntimeWatchdogSec=30s
RebootWatchdogSec=2min
CONF

install -d -m 755 /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/50-poytaxt-kiosk.conf <<'CONF'
[Journal]
SystemMaxUse=200M
CONF

# Boot straight in: no menu, no text console, no blinking cursor.
if [ -f /etc/default/grub ]; then
  sed -i -e 's/^GRUB_TIMEOUT=.*/GRUB_TIMEOUT=0/' \
         -e 's/^GRUB_TIMEOUT_STYLE=.*/GRUB_TIMEOUT_STYLE=hidden/' \
         -e 's/^GRUB_CMDLINE_LINUX_DEFAULT=.*/GRUB_CMDLINE_LINUX_DEFAULT="quiet splash consoleblank=0 vt.global_cursor_default=0"/' \
         /etc/default/grub
  grep -q '^GRUB_RECORDFAIL_TIMEOUT=' /etc/default/grub \
    || echo 'GRUB_RECORDFAIL_TIMEOUT=0' >> /etc/default/grub
  if [ -n "$GRUB_HASH_FILE" ]; then
    # Booting the default entry needs no password; editing it ("init=/bin/sh")
    # or opening the GRUB console does.
    cat > /etc/grub.d/01_poytaxt_password <<GRUBCONF
#!/bin/sh
cat <<'EOF'
set superusers="kioskadmin"
password_pbkdf2 kioskadmin $GRUB_HASH
EOF
GRUBCONF
    chmod 755 /etc/grub.d/01_poytaxt_password
    sed -i 's/^CLASS="--class gnu-linux --class gnu --class os"$/CLASS="--class gnu-linux --class gnu --class os --unrestricted"/' \
      /etc/grub.d/10_linux
  fi
  update-grub
fi

# ---------------------------------------------------------------- updates ---
step "Automatic security updates, reboot at night when needed"
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'CONF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
CONF
cat > /etc/apt/apt.conf.d/52poytaxt-unattended <<'CONF'
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";
CONF

# ----------------------------------------------------------- firewall/ssh ---
step "Firewall: nothing comes in$( [ -n "$SSH_KEY" ] && echo ' except SSH (key only)')"
ufw --force reset >/dev/null
ufw default deny incoming
ufw default allow outgoing

if [ -n "$SSH_KEY" ]; then
  apt-get install -y --no-install-recommends openssh-server
  if ! id kioskadmin >/dev/null 2>&1; then
    useradd --create-home --shell /bin/bash --groups sudo kioskadmin
  fi
  passwd --lock kioskadmin >/dev/null
  # Key-only account: sudo without a password, since it has none.
  install -d -m 750 /etc/sudoers.d
  echo 'kioskadmin ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/50-kioskadmin
  chmod 440 /etc/sudoers.d/50-kioskadmin
  install -d -m 700 -o kioskadmin -g kioskadmin /home/kioskadmin/.ssh
  install -m 600 -o kioskadmin -g kioskadmin "$SSH_KEY" /home/kioskadmin/.ssh/authorized_keys
  install -d -m 755 /etc/ssh/sshd_config.d
  cat > /etc/ssh/sshd_config.d/50-poytaxt-kiosk.conf <<'CONF'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin no
AllowUsers kioskadmin
X11Forwarding no
CONF
  if [ -n "$SSH_FROM" ]; then
    ufw allow from "$SSH_FROM" to any port 22 proto tcp
  else
    ufw limit 22/tcp
  fi
  systemctl enable ssh >/dev/null 2>&1 || true
  systemctl restart ssh || true
else
  systemctl disable --now ssh.service ssh.socket >/dev/null 2>&1 || true
fi
ufw --force enable

step "Done"
cat <<DONE
Kiosk URL:    $URL
Allowed:      $ORIGIN (everything else is blocked)
Restart at:   $RESTART_AT every night
SSH:          $( [ -n "$SSH_KEY" ] && echo "on, user kioskadmin, key only${SSH_FROM:+, from $SSH_FROM}" || echo off )

Next:
  1. Lock the BIOS/UEFI (password, boot from internal disk only, no USB boot).
  2. Lock or delete the user you created while installing Ubuntu:
       passwd --lock <that user>
  3. reboot   -> the kiosk opens the pairing page; pair it from the admin panel.
DONE
