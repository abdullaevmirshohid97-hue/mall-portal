#!/usr/bin/env python3
"""Save every prompt you send to the AI into ai-log/raw/YYYY-MM-DD.md.

Runs as a "prompt submitted" hook in Claude Code (UserPromptSubmit),
Codex (UserPromptSubmit) and Gemini CLI (BeforeAgent). All three send a JSON
object on stdin with a "prompt" field. Anything that looks like an API key
is replaced with [REDACTED ...] so it never reaches git. The script never
blocks your prompt: whatever happens, it prints "{}" and exits 0.

Each entry has the time, the tool and a short session id. If the same prompt
from the same session arrives again within 30 seconds (the hook fired twice),
it is written only once.

Usage (by hand):  echo '{"prompt":"hello"}' | python3 scripts/log_prompt.py claude
"""
import datetime
import hashlib
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from secrets_patterns import redact  # noqa: E402


def repo_root() -> str:
    for var in ("CLAUDE_PROJECT_DIR", "GEMINI_PROJECT_DIR"):
        if os.environ.get(var):
            return os.environ[var]
    # scripts/log_prompt.py -> repo root is one level up
    return os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


DUPLICATE_WINDOW_S = 30
MARK = re.compile(r"<!-- id:([0-9a-f]{12}) t:(\d+) -->")


def last_mark(path: str):
    """(id, unix time) of the last entry in the file, or None."""
    try:
        with open(path, "rb") as f:
            f.seek(0, os.SEEK_END)
            f.seek(max(0, f.tell() - 65536))
            tail = f.read().decode("utf-8", errors="replace")
    except OSError:
        return None
    marks = MARK.findall(tail)
    return (marks[-1][0], int(marks[-1][1])) if marks else None


def main() -> None:
    tool = sys.argv[1] if len(sys.argv) > 1 else "unknown"
    # Read bytes and decode as UTF-8 ourselves: on Windows the default stdin
    # encoding may not be UTF-8, and Uzbek letters (oʻ, gʻ, ў, ғ) would break.
    raw = sys.stdin.buffer.read().decode("utf-8", errors="replace")
    try:
        data = json.loads(raw or "{}")
    except json.JSONDecodeError:
        data = {}
    if not isinstance(data, dict):
        data = {}
    prompt = redact(str(data.get("prompt") or "").strip())
    if not prompt:
        return
    session = re.sub(r"[^A-Za-z0-9-]", "", str(data.get("session_id") or ""))[:8] or "unknown"

    now = datetime.datetime.now()
    entry_id = hashlib.sha256(f"{session}\n{prompt}".encode("utf-8")).hexdigest()[:12]
    folder = os.path.join(repo_root(), "ai-log", "raw")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, now.strftime("%Y-%m-%d") + ".md")
    new_file = not os.path.exists(path)

    previous = last_mark(path)
    if previous and previous[0] == entry_id and int(now.timestamp()) - previous[1] <= DUPLICATE_WINDOW_S:
        return  # the same hook fired twice for one prompt

    quoted = "\n".join("> " + line for line in prompt.splitlines())
    with open(path, "a", encoding="utf-8", newline="\n") as f:
        if new_file:
            f.write(f"# Raw prompts {now:%Y-%m-%d}\n\n"
                    "Saved automatically by scripts/log_prompt.py. Do not edit.\n\n")
        f.write(f"## {now:%H:%M:%S} · {tool} · session {session}\n"
                f"<!-- id:{entry_id} t:{int(now.timestamp())} -->\n\n{quoted}\n\n")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # never break the user's prompt
        print(f"log_prompt: {exc}", file=sys.stderr)
    print("{}")
    sys.exit(0)
