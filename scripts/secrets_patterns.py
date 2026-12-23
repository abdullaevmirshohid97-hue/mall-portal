"""Shared patterns for things that look like real secrets (used by the hooks)."""
import re

PATTERNS = [
    ("Anthropic API key", re.compile(r"sk-ant-[A-Za-z0-9_\-]{20,}")),
    ("OpenAI-style API key", re.compile(r"\bsk-(?!ant-)(?:proj-)?[A-Za-z0-9_\-]{20,}")),
    ("AWS access key id", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("GitHub token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{30,}")),
    ("Google API key", re.compile(r"\bAIza[0-9A-Za-z_\-]{30,}")),
    ("Telegram bot token", re.compile(r"\b\d{8,10}:AA[A-Za-z0-9_\-]{30,}")),
    ("Slack token", re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}")),
    ("Stripe live key", re.compile(r"\b[rs]k_live_[A-Za-z0-9]{20,}")),
    ("Private key block", re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----")),
    ("JWT", re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}")),
]

# Frontend env prefixes that get bundled into the browser + a secret-ish name.
# \b: the prefix must start the name (NON_PUBLIC_..., REPUBLIC_..., MY_VITE_... are not public).
PUBLIC_SECRET_VAR = re.compile(
    r"\b(?:NEXT_PUBLIC_|VITE_|REACT_APP_|VUE_APP_|EXPO_PUBLIC_|GATSBY_|PUBLIC_)[A-Z0-9_]*"
    r"(?:SECRET|API_?KEY|PRIVATE|TOKEN|PASSWORD|SERVICE_ROLE)",
    re.IGNORECASE,
)


# A secret-named variable assigned a quoted literal of 8+ characters
# (password = <quoted literal>).
# Only quoted values, so `password: string` (a type) and short UI labels do
# not match; `:` must be followed by a space or a double quote, so psql
# variables like PASSWORD :'name' are not taken for literals.
HARDCODED_ASSIGN = re.compile(
    r"""(?ix)
    (?P<name>\w*(?:password|passwd|pwd|parol|пароль|secret|api_?key|access_?token|auth_?token|private_?key|client_?secret)\w*)
    ["']?\s*(?:=|:(?=[\s"]))\s*
    (?P<q>["'])(?P<value>[^"'\s]{8,})(?P=q)
    """
)
PLACEHOLDER_HINTS = (
    "<", "${", "{{", "example", "placeholder", "changeme", "change_me", "your", "xxx",
    "***", "dummy", "sample", "redacted", "process.env", "env(",
)
# Test fixtures need literal passwords; real secrets never live in tests.
TEST_PATH = re.compile(r"(?i)(?:^|[\\/])(?:tests?|__tests__|fixtures?)[\\/]|\.(?:test|spec)\.[a-z]+$")


def find_hardcoded(text: str, path: str = ""):
    """Label if text assigns a literal to a secret-named variable (not in tests)."""
    if path and TEST_PATH.search(path):
        return None
    for m in HARDCODED_ASSIGN.finditer(text):
        value = m.group("value").lower()
        if not any(hint in value for hint in PLACEHOLDER_HINTS):
            return "hardcoded password or secret"
    return None


def find_secret(text: str, path: str = ""):
    """Return the label of the first secret-looking string in text, or None."""
    for label, rx in PATTERNS:
        if rx.search(text):
            return label
    return find_hardcoded(text, path)


# Unquoted env-file lines (DB_PASSWORD=value, export BOT_TOKEN=value); used only by redact().
ENV_ASSIGN = re.compile(
    r"(?im)^(?P<pre>\s*(?:export\s+)?[A-Z0-9_]*(?:PASSWORD|PASSWD|SECRET|API_?KEY|TOKEN|PRIVATE_?KEY)[A-Z0-9_]*\s*=\s*)"
    r"(?!\[REDACTED)(?P<value>[^\s\"'#]{8,})"
)


def redact(text: str) -> str:
    for label, rx in PATTERNS:
        text = rx.sub(f"[REDACTED {label}]", text)
    text = ENV_ASSIGN.sub(lambda m: m.group("pre") + "[REDACTED]", text)
    return HARDCODED_ASSIGN.sub(lambda m: m.group(0).replace(m.group("value"), "[REDACTED]"), text)
