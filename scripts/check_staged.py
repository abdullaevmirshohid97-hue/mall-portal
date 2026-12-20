#!/usr/bin/env python3
"""Check staged changes for secrets before a commit (git pre-commit hook).

Blocks the commit when a staged file
  - is a real env file (.env, .env.local, ...; .env.example is allowed),
  - is a private key or certificate store (id_rsa, *.pem, *.key, *.p12, ...),
  - adds a line that looks like a secret (scripts/secrets_patterns.py).
Only the label and file name are printed, never the secret itself.
Exit 0 = commit may go on; 1 = blocked (also on any error: fail-closed).
"""
import os
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from secrets_patterns import PUBLIC_SECRET_VAR, find_secret  # noqa: E402

ENV_FILE = re.compile(r"(?:^|/)\.env(?:\.[^/]*)?$")
ENV_TEMPLATE = re.compile(r"\.(?:example|sample|template|dist)$")
# A browser-exposed variable whose name says secret/key/token, given a value.
# The bare name alone (an import, a comment) is not enough to block a commit.
BROWSER_SECRET_ASSIGN = re.compile(PUBLIC_SECRET_VAR.pattern + r"\s*=\s*\S", re.IGNORECASE)
KEY_FILE = re.compile(r"(?i)(?:^|/)(?:id_(?:rsa|dsa|ecdsa|ed25519)|[^/]+\.(?:pem|key|p12|pfx|jks|keystore))$")


def git(*args: str) -> str:
    out = subprocess.run(["git", *args], capture_output=True, check=True)
    return out.stdout.decode("utf-8", errors="replace")


def problems() -> list:
    found = []
    names = [n for n in git("diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split("\0") if n]
    for name in names:
        if ENV_FILE.search(name) and not ENV_TEMPLATE.search(name):
            found.append(f"{name}: real env file (keep it out of git; commit .env.example instead)")
            continue
        if KEY_FILE.search(name):
            found.append(f"{name}: private key or certificate file")
            continue
        diff = git("diff", "--cached", "-U0", "--no-color", "--", name)
        added = "\n".join(
            line[1:] for line in diff.splitlines() if line.startswith("+") and not line.startswith("+++")
        )
        label = find_secret(added, name)
        if label:
            found.append(f"{name}: adds what looks like a real {label}")
        elif BROWSER_SECRET_ASSIGN.search(added):
            found.append(f"{name}: a browser-exposed env variable seems to hold a secret")
    return found


def main() -> int:
    found = problems()
    if not found:
        return 0
    print("Commit blocked: staged changes look like they contain secrets.", file=sys.stderr)
    for item in found:
        print(f"  - {item}", file=sys.stderr)
    print("Move the value to .env (gitignored), unstage the file, and rotate the key if it was ever shared.",
          file=sys.stderr)
    return 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except Exception as exc:  # fail-closed
        print(f"pre-commit: secret check crashed ({type(exc).__name__}), commit blocked", file=sys.stderr)
        sys.exit(1)
