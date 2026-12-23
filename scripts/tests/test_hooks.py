"""Real tests for the repo hooks: security_check, the settings.json wrappers,
log_prompt, the git pre-commit check and docs_check --hook.

Run:  python -m unittest discover -s scripts/tests -v

All secrets below are synthetic and built at run time from pieces, so this
file itself contains nothing that looks like a key. Every test works in a
temporary folder and never touches ai-log/raw/ or the real git index.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SCRIPTS = os.path.join(ROOT, "scripts")
PY = sys.executable

# --- synthetic, non-working secrets (assembled so no pattern matches this file) ---
FAKE = "TESTONLY" + "0123456789" + "abcdefghij"
FAKE_ANTHROPIC = "sk-" + "ant-" + FAKE
FAKE_GITHUB = "gh" + "p_" + FAKE + "XYZ"
FAKE_KEY_BLOCK = "-----BEGIN " + "PRIVATE KEY-----\nTESTONLY\n-----END " + "PRIVATE KEY-----"
FAKE_PASSWORD_LINE = "const DB_" + "PASSWORD = " + '"' + "Zq8-TESTONLY-v4" + '"' + ";"
ALL_FAKES = [FAKE, FAKE_ANTHROPIC, FAKE_GITHUB, "Zq8-TESTONLY-v4"]


def find_bash():
    """Git Bash on Windows (not the WSL launcher), plain bash elsewhere."""
    for cand in (os.environ.get("HOOK_TEST_BASH"), r"C:\Program Files\Git\bin\bash.exe"):
        if cand and os.path.exists(cand):
            return cand
    found = shutil.which("bash")
    if found and "system32" not in found.lower():
        return found
    return None


BASH = find_bash()


def hook_command(event):
    with open(os.path.join(ROOT, ".claude", "settings.json"), encoding="utf-8") as f:
        settings = json.load(f)
    return settings["hooks"][event][0]["hooks"][0]["command"]


def run(args, payload, env=None, cwd=None):
    data = payload if isinstance(payload, bytes) else json.dumps(payload).encode("utf-8")
    return subprocess.run(args, input=data, capture_output=True, env=env, cwd=cwd)


def check(tool_input, tool="Write"):
    return run([PY, os.path.join(SCRIPTS, "security_check.py")], {"tool_name": tool, "tool_input": tool_input})


class SecurityCheckTest(unittest.TestCase):
    def assertBlocked(self, res):
        self.assertEqual(res.returncode, 2, res.stderr)
        err = res.stderr.decode("utf-8", "replace")
        for fake in ALL_FAKES:
            self.assertNotIn(fake, err, "the hook must never echo the secret")

    def test_blocks_api_key(self):
        self.assertBlocked(check({"file_path": "web/src/a.ts", "content": f'const k = "{FAKE_ANTHROPIC}";'}))

    def test_blocks_hardcoded_password(self):
        self.assertBlocked(check({"file_path": "web/src/db.ts", "content": FAKE_PASSWORD_LINE}))

    def test_blocks_private_token_in_edit(self):
        self.assertBlocked(check({"file_path": "a.py", "old_string": "x", "new_string": f"TOKEN = '{FAKE_GITHUB}'"}, "Edit"))

    def test_blocks_private_key_block(self):
        self.assertBlocked(check({"file_path": "deploy/key.txt", "content": FAKE_KEY_BLOCK}))

    def test_blocks_secret_in_shell_command(self):
        self.assertBlocked(check({"command": f"echo {FAKE_GITHUB} > token.txt"}, "Bash"))
        self.assertBlocked(check({"command": f"Set-Content k.txt '{FAKE_ANTHROPIC}'"}, "PowerShell"))

    def test_blocks_secret_in_public_env_var(self):
        self.assertBlocked(check({"file_path": "web/.env.example", "content": "NEXT_PUBLIC_" + "API_SECRET=abc"}))

    def test_blocks_secret_in_notebook_edit(self):
        res = check({"notebook_path": "notes/a.ipynb", "new_source": f"key = '{FAKE_GITHUB}'"}, "NotebookEdit")
        self.assertBlocked(res)
        self.assertIn(b"notes/a.ipynb", res.stderr)

    def test_envrc_is_not_a_real_env_file(self):
        # .envrc is a committed direnv script, not a gitignored .env file.
        self.assertBlocked(check({"file_path": ".envrc", "content": f"export KEY={FAKE_ANTHROPIC}"}))
        self.assertEqual(check({"file_path": "web/.env.local", "content": f"KEY={FAKE_ANTHROPIC}"}).returncode, 0)

    def test_public_prefix_only_at_name_start(self):
        for name in ("NON_" + "PUBLIC_API_KEY", "RE" + "PUBLIC_TOKEN", "MY_" + "VITE_TOKEN"):
            with self.subTest(name=name):
                res = check({"file_path": "web/src/x.ts", "content": f"const v = process.env.{name};"})
                self.assertEqual(res.returncode, 0, res.stderr)
        self.assertBlocked(check({"file_path": "web/src/x.ts", "content": "const v = process.env." + "NEXT_" + "PUBLIC_API_KEY;"}))
        self.assertBlocked(check({"file_path": "web/.env.example", "content": "VITE_" + "TOKEN=abc"}))

    def test_passes_normal_code(self):
        res = check({"file_path": "web/src/x.ts", "content": "export const sum = (a: number, b: number) => a + b;\npassword: string;"})
        self.assertEqual(res.returncode, 0, res.stderr)
        res = check({"command": "npm test && git status -sb"}, "Bash")
        self.assertEqual(res.returncode, 0, res.stderr)

    def test_passes_placeholders(self):
        content = "BETTER_AUTH_SECRET=\nAPI_KEY=<YOUR_KEY>\n" + 'password = "<your-password>"\n'
        self.assertEqual(check({"file_path": "web/.env.example", "content": content}).returncode, 0)

    def test_passes_real_env_file(self):
        # .env is gitignored: that is where secrets belong (by design).
        self.assertEqual(check({"file_path": "web/.env", "content": f"KEY={FAKE_ANTHROPIC}"}).returncode, 0)

    def test_passes_password_in_test_fixture(self):
        self.assertEqual(check({"file_path": "web/src/server/auth.db.test.ts", "content": FAKE_PASSWORD_LINE}).returncode, 0)

    def test_fail_closed_on_bad_input(self):
        res = run([PY, os.path.join(SCRIPTS, "security_check.py")], b"{not json")
        self.assertEqual(res.returncode, 2)
        res = run([PY, os.path.join(SCRIPTS, "security_check.py")], {"tool_input": "oops"})
        self.assertEqual(res.returncode, 2)

    def test_fail_closed_on_crash(self):
        res = check({"file_path": "a.ts", "edits": [1]}, "MultiEdit")  # .get on int -> crash
        self.assertEqual(res.returncode, 2)
        self.assertIn(b"crashed", res.stderr)


@unittest.skipIf(BASH is None, "bash not found: settings.json wrappers not tested")
class SettingsWrapperTest(unittest.TestCase):
    """Runs the exact command strings from .claude/settings.json through bash."""

    def wrapper(self, payload, project=ROOT, path=None):
        env = dict(os.environ, CLAUDE_PROJECT_DIR=project)
        if path is not None:
            env["PATH"] = path
        return run([BASH, "-c", hook_command("PreToolUse")], payload, env=env)

    def test_pretool_blocks_and_passes(self):
        bad = {"tool_input": {"file_path": "a.ts", "content": f"k='{FAKE_GITHUB}'"}}
        self.assertEqual(self.wrapper(bad).returncode, 2)
        good = {"tool_input": {"file_path": "a.ts", "content": "ok"}}
        self.assertEqual(self.wrapper(good).returncode, 0)

    def test_pretool_fail_closed_without_python(self):
        res = self.wrapper({"tool_input": {"content": "ok"}}, path="/nonexistent")
        self.assertEqual(res.returncode, 2)
        self.assertIn(b"Python not found", res.stderr)

    def test_pretool_fail_closed_when_script_crashes_or_is_missing(self):
        with tempfile.TemporaryDirectory() as tmp:
            res = self.wrapper({"tool_input": {"content": "ok"}}, project=tmp)  # no scripts/ there
            self.assertEqual(res.returncode, 2)
            os.makedirs(os.path.join(tmp, "scripts"))
            with open(os.path.join(tmp, "scripts", "security_check.py"), "w") as f:
                f.write("import sys\nsys.exit(1)\n")
            res = self.wrapper({"tool_input": {"content": "ok"}}, project=tmp)
            self.assertEqual(res.returncode, 2)
            self.assertIn(b"fail-closed", res.stderr)

    def test_matcher_covers_shell_tools(self):
        with open(os.path.join(ROOT, ".claude", "settings.json"), encoding="utf-8") as f:
            matcher = json.load(f)["hooks"]["PreToolUse"][0]["matcher"]
        for tool in ("Edit", "Write", "MultiEdit", "Bash", "PowerShell"):
            self.assertRegex(tool, f"^(?:{matcher})$")


class LogPromptTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()
        self.env = dict(os.environ, CLAUDE_PROJECT_DIR=self.tmp)

    def tearDown(self):
        shutil.rmtree(self.tmp)
        self.assertFalse(os.path.exists(self.tmp), "fixture folder must be removed")

    def send(self, prompt, session="3c252ddb-test-session"):
        return run([PY, os.path.join(SCRIPTS, "log_prompt.py"), "claude-code"],
                   {"prompt": prompt, "session_id": session}, env=self.env)

    def log_text(self):
        folder = os.path.join(self.tmp, "ai-log", "raw")
        files = os.listdir(folder)
        self.assertEqual(len(files), 1)
        with open(os.path.join(folder, files[0]), "rb") as f:
            return f.read().decode("utf-8")  # raises if not valid UTF-8

    def test_writes_uzbek_text_with_time_and_session(self):
        prompt = "Sinov: oʻzbekcha gʻ, ўзбекча ғ қ ҳ — sintetik prompt"
        res = self.send(prompt)
        self.assertEqual(res.returncode, 0)
        self.assertEqual(res.stdout.strip(), b"{}")
        text = self.log_text()
        self.assertIn("> " + prompt, text)
        self.assertRegex(text, r"## \d{2}:\d{2}:\d{2} · claude-code · session 3c252ddb\n<!-- id:[0-9a-f]{12} t:\d+ -->")

    def test_redacts_secrets(self):
        self.send(f"kalitim {FAKE_ANTHROPIC} va parol: \"Zq8-TESTONLY-v4\"")
        text = self.log_text()
        for fake in ALL_FAKES:
            self.assertNotIn(fake, text)
        self.assertIn("[REDACTED", text)

    def test_redacts_unquoted_env_lines(self):
        value = "Zq8" + "TESTONLY" + "v4abc"
        self.send("DB_" + "PASSWORD=" + value + "\nexport BOT_" + "TOKEN=" + value + "x\nSHORT_" + "TOKEN=abc")
        text = self.log_text()
        self.assertNotIn(value, text)
        self.assertIn("DB_" + "PASSWORD=[REDACTED]", text)
        self.assertIn("export BOT_" + "TOKEN=[REDACTED]", text)
        self.assertIn("SHORT_" + "TOKEN=abc", text)  # short values are not secrets

    def test_no_duplicate_when_hook_fires_twice(self):
        self.send("bir xil prompt")
        self.send("bir xil prompt")
        self.assertEqual(self.log_text().count("> bir xil prompt"), 1)
        self.send("boshqa prompt")
        self.send("bir xil prompt", session="another-session")
        text = self.log_text()
        self.assertEqual(text.count("> boshqa prompt"), 1)
        self.assertEqual(text.count("> bir xil prompt"), 2)

    def test_never_blocks_the_prompt(self):
        res = run([PY, os.path.join(SCRIPTS, "log_prompt.py"), "claude-code"], b"not json", env=self.env)
        self.assertEqual(res.returncode, 0)

    @unittest.skipIf(BASH is None, "bash not found")
    def test_settings_command_writes_log(self):
        # The hook runs scripts from $CLAUDE_PROJECT_DIR, so give the temp project a copy.
        os.makedirs(os.path.join(self.tmp, "scripts"))
        os.makedirs(os.path.join(self.tmp, ".claude"))
        for name in ("log_prompt.py", "secrets_patterns.py"):
            shutil.copy(os.path.join(SCRIPTS, name), os.path.join(self.tmp, "scripts"))
        res = run([BASH, "-c", hook_command("UserPromptSubmit")],
                  {"prompt": "wrapper orqali sinov", "session_id": "abcdef12"}, env=self.env)
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertIn("> wrapper orqali sinov", self.log_text())

    @unittest.skipIf(BASH is None, "bash not found")
    def test_settings_command_never_blocks_and_records_errors(self):
        # Script missing: the prompt must still go through (exit 0), the error lands in a log.
        os.makedirs(os.path.join(self.tmp, ".claude"))
        res = run([BASH, "-c", hook_command("UserPromptSubmit")], {"prompt": "x"}, env=self.env)
        self.assertEqual(res.returncode, 0, res.stderr)
        with open(os.path.join(self.tmp, ".claude", "hook-errors.log"), encoding="utf-8") as f:
            self.assertIn("log_prompt.py", f.read())


class PreCommitTest(unittest.TestCase):
    def setUp(self):
        self.repo = tempfile.mkdtemp()
        self.git("init", "-q")
        self.git("config", "user.email", "test@example.invalid")
        self.git("config", "user.name", "hook test")
        self.git("config", "core.hooksPath", os.path.join(SCRIPTS, "git-hooks").replace("\\", "/"))

    def tearDown(self):
        shutil.rmtree(self.repo, onerror=lambda f, p, e: (os.chmod(p, 0o700), f(p)))
        self.assertFalse(os.path.exists(self.repo))

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.repo, capture_output=True)

    def commit(self, name, content):
        path = os.path.join(self.repo, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as f:
            f.write(content)
        self.git("add", "-f", name)
        return self.git("commit", "-q", "-m", "test")

    def assertBlocked(self, res):
        self.assertNotEqual(res.returncode, 0, res.stderr)
        self.assertIn(b"blocked", res.stderr)
        for fake in ALL_FAKES:
            self.assertNotIn(fake.encode(), res.stderr)

    def test_blocks_secret_in_code(self):
        self.assertBlocked(self.commit("src/a.ts", f"export const k = '{FAKE_GITHUB}';\n"))

    def test_blocks_hardcoded_password(self):
        self.assertBlocked(self.commit("src/db.ts", FAKE_PASSWORD_LINE + "\n"))

    def test_blocks_env_file_and_private_key(self):
        self.assertBlocked(self.commit("web/.env", "A=1\n"))
        self.git("reset", "-q")
        self.assertBlocked(self.commit("deploy/id_rsa", "x\n"))

    def test_blocks_public_env_secret_but_not_its_name(self):
        self.assertBlocked(self.commit("web/.env.example", "NEXT_PUBLIC_" + "API_SECRET=abc\n"))
        self.git("reset", "-q")
        name_only = "from x import PUBLIC_" + "SECRET_VAR\n"
        self.assertEqual(self.commit("tool.py", name_only).returncode, 0)

    def test_allows_clean_code_and_env_example(self):
        self.assertEqual(self.commit("web/.env.example", "BETTER_AUTH_SECRET=\n").returncode, 0)
        self.assertEqual(self.commit("src/b.ts", "export const two = 2;\n").returncode, 0)

    def test_fail_closed_when_checker_crashes(self):
        # A checker that cannot read secrets_patterns must block, not allow.
        hooks = os.path.join(self.repo, "hooks-copy")
        os.makedirs(os.path.join(hooks, "git-hooks"))
        shutil.copy(os.path.join(SCRIPTS, "git-hooks", "pre-commit"), os.path.join(hooks, "git-hooks"))
        shutil.copy(os.path.join(SCRIPTS, "check_staged.py"), hooks)  # secrets_patterns.py missing
        self.git("config", "core.hooksPath", os.path.join(hooks, "git-hooks").replace("\\", "/"))
        res = self.commit("src/c.ts", "export const three = 3;\n")
        self.assertNotEqual(res.returncode, 0)



class DocsCheckHookTest(unittest.TestCase):
    """docs_check --hook must react only to a real `git commit` / `git push`,
    not to commands that merely mention those words."""

    @classmethod
    def setUpClass(cls):
        sys.path.insert(0, SCRIPTS)
        import docs_check
        cls.git_action = staticmethod(docs_check.git_action)

    def test_detects_real_git_commands(self):
        cases = {
            "git commit -m 'fix: x'": "commit",
            "git add -A && git commit -m \"feat: y\"": "commit",
            "cd /d/dev/x; git -C repo commit -m z": "commit",
            "git --no-pager -c user.name=a commit": "commit",
            "git push origin stage-3": "push",
            "git push --tags": "push",
            "GIT_EDITOR=true git commit --amend": "commit",
            "git commit -m \"$(cat <<'EOF'\nmsg; git push\nEOF\n)\" && git push": "commit",
            "/usr/bin/git.exe push": "push",
            # heredoc bodies with Uzbek apostrophes must not hide the command after them
            "cat >> f <<'EOF'\nTo'g'ri va o'qish\nEOF\ngit add x && git commit -q -F - <<'EOF'\nmsg\nEOF": "commit",
            "git commit -q -F - <<'EOF'\nfix: it's done\nEOF": "commit",
            "git commit -m @'\nfix: o'qish\n'@; git push": "commit",
        }
        for cmd, want in cases.items():
            with self.subTest(cmd=cmd):
                self.assertEqual(self.git_action(cmd), want)

    def test_ignores_mentions(self):
        for cmd in (
            'grep -n "git commit" scripts/docs_check.py',
            "echo '{\"command\":\"git commit -m x\"}' | python docs_check.py --hook",
            "git log --grep commit",
            "git status -sb",
            "cat notes.txt  # git push later",
            "python scripts/docs_check.py",
            "mygit commit",
            "cat > notes.md <<'EOF'\ngit commit -m o'zgardi\nEOF",
            "$m = @'\ngit push it's\n'@",
        ):
            with self.subTest(cmd=cmd):
                self.assertIsNone(self.git_action(cmd))

    def test_hook_is_silent_for_mentions(self):
        out = run([PY, os.path.join(SCRIPTS, "docs_check.py"), "--hook"],
                  {"tool_name": "Bash", "tool_input": {"command": 'grep "git commit" x'}})
        self.assertEqual(out.returncode, 0)
        self.assertEqual(out.stdout.decode().strip(), "{}")

    def test_posttool_matcher_covers_shell_tools(self):
        with open(os.path.join(ROOT, ".claude", "settings.json"), encoding="utf-8") as f:
            matcher = json.load(f)["hooks"]["PostToolUse"][0]["matcher"]
        for tool in ("Bash", "PowerShell"):
            self.assertIn(tool, matcher.split("|"))


if __name__ == "__main__":
    unittest.main()
