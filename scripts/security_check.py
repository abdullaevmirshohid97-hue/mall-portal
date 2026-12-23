#!/usr/bin/env python3
"""Block edits that put secrets into code (pre-edit hook).

Claude Code: PreToolUse on Edit|Write|MultiEdit. Gemini CLI: BeforeTool on
write_file|replace. Reads the hook JSON on stdin; if the new content contains
something that looks like a real secret, prints why to stderr and exits 2
(the tool call is blocked, the AI sees the reason and fixes it).
Writing a real secret into .env is allowed: that is where secrets belong.

Shell tools (Bash, PowerShell) are checked too: a command line that carries a
secret (echo KEY=... > file, curl -H "token ...") is blocked the same way.

Fail-closed: if the hook input cannot be read or the check itself crashes,
the tool call is blocked (exit 2) instead of silently allowed. The
settings.json wrapper also blocks when Python is missing.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from secrets_patterns import PUBLIC_SECRET_VAR, find_secret  # noqa: E402

TEMPLATE_SUFFIXES = (".example", ".sample", ".template", ".dist")


def new_text(tool_input: dict) -> str:
    parts = [
        tool_input.get("content"),
        tool_input.get("new_string"),
        tool_input.get("new_source"),  # NotebookEdit
        tool_input.get("command"),
    ]
    for edit in tool_input.get("edits") or []:
        parts.append(edit.get("new_string"))
    return "\n".join(p for p in parts if isinstance(p, str))


def block(reason: str) -> int:
    print(f"Blocked by security_check (fail-closed): {reason}", file=sys.stderr)
    return 2


def main() -> int:
    raw = sys.stdin.buffer.read().decode("utf-8", errors="replace")
    try:
        data = json.loads(raw or "{}")
    except json.JSONDecodeError:
        return block("the hook input is not valid JSON, so the edit could not be checked.")
    if not isinstance(data, dict):
        return block("the hook input is not a JSON object.")
    tool_input = data.get("tool_input") or {}
    if not isinstance(tool_input, dict):
        return block("tool_input is not a JSON object.")
    path = tool_input.get("file_path") or tool_input.get("notebook_path") or tool_input.get("path") or ""
    base = os.path.basename(path).lower()
    is_env = base == ".env" or base.startswith(".env.")  # not .envrc (a committed direnv script)
    if is_env and not base.endswith(TEMPLATE_SUFFIXES):
        print("{}")
        return 0  # real .env: secrets belong here (it is gitignored)
    text = new_text(tool_input)
    label = find_secret(text, path)
    target = f"this edit to {path}" if path else ("this command" if tool_input.get("command") else "this edit")
    if label:
        print(
            f"Blocked: {target} contains what looks like a real {label}.\n"
            "Secrets must never be in code or committed to git:\n"
            "  - put the value in .env (gitignored) and read it at runtime on the backend;\n"
            "  - in .env.example leave the value empty or use a placeholder like <YOUR_KEY>;\n"
            "  - if this key was ever committed or shared, rotate it now.\n"
            "Explain this to the developer, then retry without the secret.",
            file=sys.stderr,
        )
        return 2
    if PUBLIC_SECRET_VAR.search(text):
        print(
            "Blocked: a browser-exposed env variable (NEXT_PUBLIC_/VITE_/REACT_APP_/...) seems to hold a secret.\n"
            "Everything in those variables is shipped to every visitor's browser.\n"
            "Call the secret-bearing API from the backend instead and keep only public values in these variables.\n"
            "Explain this to the developer, then retry.",
            file=sys.stderr,
        )
        return 2
    print("{}")
    return 0


if __name__ == "__main__":
    try:
        code = main()
    except Exception as exc:  # any bug in the check must not let a secret through
        code = block(f"the check crashed ({type(exc).__name__}).")
    sys.exit(code)
