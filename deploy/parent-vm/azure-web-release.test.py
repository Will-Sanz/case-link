import importlib.util
import io
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location("azure_web", Path(__file__).with_name("azure-web-release.py"))
release = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(release)
COMMAND = "command-1"
SHA = "a" * 40
PREVIOUS = "/opt/caselink/releases/" + "b" * 40 + "-www-previous"


def observed(command=COMMAND, started="latest", state="Succeeded", code=0, output=None):
    return {"tags": {"caselinkCommand": command}, "properties": {"instanceView": {
        "startTime": started, "executionState": state, "exitCode": code,
        "output": output if output is not None else f"CASELINK {command} current-build",
    }}}


class DeploymentTest(unittest.TestCase):
    def test_default_public_check_never_calls_azure(self):
        with patch.object(sys, "argv", ["azure-web-release.py", "check"]), \
             patch.object(release, "public_health") as health, patch.object(release, "azure") as azure:
            release.main()
        health.assert_called_once_with()
        azure.assert_not_called()

    def test_requires_current_successful_receipt(self):
        self.assertIsNone(release.receipt(observed(command="other"), COMMAND, "old"))
        self.assertIsNone(release.receipt(observed(started="old"), COMMAND, "old"))
        self.assertIsNone(release.receipt(observed(state="Running"), COMMAND, "old"))
        self.assertIsNone(release.receipt(observed(output="CASELINK previous-build"), COMMAND, "old"))
        self.assertEqual(release.receipt(observed(), COMMAND, "old"), ["current-build"])
        with self.assertRaisesRegex(RuntimeError, "nonzero"):
            release.receipt(observed(code=1), COMMAND, "old")
        with self.assertRaisesRegex(RuntimeError, "TimedOut"):
            release.receipt(observed(state="TimedOut"), COMMAND, "old")

    def test_reconciles_an_ambiguous_submission_without_repeating_it(self):
        with patch.object(release, "uuid4", return_value=type("ID", (), {"hex": COMMAND})()), \
             patch.object(release, "azure", side_effect=[[], observed()]) as azure, \
             patch.object(release, "run", side_effect=subprocess.TimeoutExpired("az", 70)) as command:
            self.assertEqual(release.remote("/virtual-machine", "inspect"), ["current-build"])
        command.assert_called_once()
        self.assertIn("put", command.call_args.args)
        self.assertEqual(azure.call_count, 2)

    def test_does_not_replace_a_running_host_command(self):
        with patch.object(release, "azure", side_effect=[[release.RUN_COMMAND], observed(state="Running")]), \
             patch.object(release, "run") as command:
            with self.assertRaisesRegex(RuntimeError, "still be running"):
                release.remote("/virtual-machine", "inspect")
        command.assert_not_called()

    def test_only_existing_reviewed_ui_can_ship_without_other_services(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(release, "ROOT", Path(temp)):
            root = Path(temp)
            def git(*args):
                return release.run("git", *args)
            def commit():
                git("add", "-A")
                git("commit", "-qm", "Synthetic release")
                sha = git("rev-parse", "HEAD")
                git("update-ref", "refs/remotes/origin/main", sha)
                return sha
            def modify(path, value):
                target = root / path
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(value)
                return target

            git("init", "-q")
            git("config", "user.name", "Synthetic release")
            git("config", "user.email", "release@example.invalid")
            css = "src/features/parent/parent.module.css"
            style = modify(css, "a{}")
            landing = modify("src/features/parent/landing.tsx", "old landing")
            shell = modify("src/features/parent/parent-shell.tsx", "old shell")
            blocked = (
                "src/lib/parent/worker-runtime.ts", "src/lib/parent/service.ts",
                "src/lib/parent/programs.ts", "src/lib/parent/policy.ts",
                "src/lib/parent/coordinator.ts", "src/lib/parent/domain.ts",
                "src/lib/parent/snap-protected-review.ts", "src/app/api/parent/requests/route.ts",
                "src/features/parent/intake.tsx", "src/features/parent/new.module.css",
                "src/app/page.tsx", "src/features/parent/api.ts",
                "data/verified-forms/manifest.json", "data/resources-seed.sample.csv",
                "supabase/migrations/update.sql", "package-lock.json", "package.json",
                "deploy/parent-vm/worker.example.json", "scripts/parent-hosted-profile.ts",
                ".github/workflows/deploy-azure-web.yml", "unexpected\n" + css,
            )
            for path in blocked:
                modify(path, "old")
            base = commit()
            previous = "/opt/caselink/releases/" + base + "-www-previous"
            style.write_text("b{}")
            self.assertEqual(release.validate_release(commit(), previous), base)
            landing.write_text("new landing")
            shell.write_text("new shell")
            self.assertEqual(release.validate_release(commit(), previous), base)
            for path in blocked:
                with self.subTest(path=path):
                    modify(path, "new")
                    with self.assertRaisesRegex(RuntimeError, "coordinated release"):
                        release.validate_release(commit(), previous)
                    modify(path, "old")
            style.unlink()
            style.symlink_to("landing.tsx")
            with self.assertRaisesRegex(RuntimeError, "coordinated release"):
                release.validate_release(commit(), previous)
            style.unlink()
            style.write_text("c{}")
            style.rename(style.with_name("floating-assistant.module.css"))
            with self.assertRaisesRegex(RuntimeError, "coordinated release"):
                release.validate_release(commit(), previous)

    def test_health_requires_the_expected_service(self):
        with patch.object(release, "urlopen", return_value=io.BytesIO(b'{"status":"ok","service":"other"}')):
            with self.assertRaisesRegex(RuntimeError, "health"):
                release.public_health()

    def test_live_check_cannot_echo_the_expected_build_in_the_query(self):
        def reflect_url(url, **kwargs):
            return io.BytesIO(url.encode())
        with patch.object(release, "urlopen", side_effect=reflect_url), patch.object(release, "public_health"), \
             patch.object(subprocess, "run") as browser:
            with self.assertRaisesRegex(RuntimeError, "expected build"):
                release.verify_live("abc123-build")
            browser.assert_not_called()

    def test_public_and_host_checks_require_the_exact_next_build_marker(self):
        source = (release.HERE / "azure-web-host.sh").read_text()
        check = source[source.index("matches_build() {"):source.index("healthy_build() {")]
        stub = 'curl() { printf "%s" "$response"; }\nmatches_build abc123'
        for body, matches in ((r'\"b\":\"abc123\"', True), (r'\"b\":\"abc1234\"', False), ("abc123", False)):
            with self.subTest(body=body), patch.object(release, "public_health"), \
                 patch.object(release, "urlopen", return_value=io.BytesIO(body.encode())):
                result = subprocess.run(["bash", "-eu", "-c", check + stub],
                                        env={**os.environ, "response": body, "origin": "test", "command_id": COMMAND})
                self.assertEqual(result.returncode == 0, matches)
                with patch.object(subprocess, "run") as browser:
                    if matches:
                        release.verify_live("abc123")
                        browser.assert_called_once()
                    else:
                        with self.assertRaisesRegex(RuntimeError, "expected build"):
                            release.verify_live("abc123")
                        browser.assert_not_called()

    def test_rollback_rejects_a_wrong_build(self):
        with patch.object(release, "remote", side_effect=[["old-build"], ["unexpected"]]) as remote:
            release.rollback("/virtual-machine", SHA, PREVIOUS, "abcdef012345", "old-build")
            with self.assertRaisesRegex(RuntimeError, "original build ID"):
                release.rollback("/virtual-machine", SHA, PREVIOUS, "abcdef012345", "old-build")
        remote.assert_called_with("/virtual-machine", "rollback", sha=SHA, previous=PREVIOUS,
                                  release_id="abcdef012345", expected_old_build="old-build")

    def test_lost_rollback_receipt_can_only_be_resolved_by_reading_the_exact_prior_release(self):
        for actual in ([PREVIOUS, "old-build"], ["different", "old-build"], [PREVIOUS, "other"]):
            with self.subTest(actual=actual), patch.object(
                release, "remote", side_effect=[RuntimeError("missing receipt"), actual]
            ) as remote:
                args = ("/virtual-machine", SHA, PREVIOUS, "abcdef012345", "old-build")
                if actual == [PREVIOUS, "old-build"]:
                    release.rollback(*args)
                else:
                    with self.assertRaisesRegex(RuntimeError, "unverified"):
                        release.rollback(*args)
                self.assertEqual([call.args[1] for call in remote.call_args_list], ["rollback", "inspect"])

    def test_lost_activation_is_inspected_without_restarting_again(self):
        context = {"expected_old_build": "old-build"}
        with patch.object(release, "remote", side_effect=[RuntimeError("missing receipt"), ["activated", "new-build"]]) as remote:
            release.activate("/virtual-machine", "new-build", context)
        self.assertEqual([call.args[1] for call in remote.call_args_list], ["activate", "reconcile"])
        with patch.object(release, "remote", side_effect=[RuntimeError("missing receipt"), ["previous", "old-build"]]):
            with self.assertRaisesRegex(RuntimeError, "previous release is healthy"):
                release.activate("/virtual-machine", "new-build", context)
        with patch.object(release, "remote", side_effect=[["different"], ["previous", "stale"]]):
            with self.assertRaisesRegex(RuntimeError, "could not be verified"):
                release.activate("/virtual-machine", "new-build", context)

    def test_deploy_returns_exact_context_for_browser_verification(self):
        def write_package(*args):
            output = Path(args[-1])
            output.mkdir()
            (output / "manifest.json").write_text("{}")
        with patch.object(release, "validate_release", return_value="b" * 40), \
             patch.object(release, "run", side_effect=write_package), \
             patch.object(release, "remote", side_effect=[["new-build"], ["new-build"]]) as remote:
            context = release.deploy("/virtual-machine", SHA, PREVIOUS, "old-build")
        self.assertEqual([call.args[1] for call in remote.call_args_list], ["stage", "activate"])
        self.assertEqual(context, {"sha": SHA, "previous": PREVIOUS, "release_id": remote.call_args.kwargs["release_id"], "build": "new-build", "old_build": "old-build"})

    def test_worker_pid_change_blocks_acceptance_but_not_rollback(self):
        source = (release.HERE / "azure-web-host.sh").read_text()
        guards = source[source.index("release_pair() {"):source.index('old_build=$(build_of "$previous")')]
        recovery = source[source.rindex('\nnew_build=$(build_of "$release")'):source.index('test "$operation" = activate')]
        recovery = recovery.replace('dropdir=/etc/systemd/system/caselink-parent@web.service.d', 'dropdir="$stage"')
        stub = '''
build_of() { printf new-build; }
other_state() { printf 'Id=worker\nMainPID=456\nWorkingDirectory=/unchanged\n'; }
active_release() { cat "$stage/active"; }
systemctl() {
  case "$1" in
    daemon-reload) test ! -e "$candidate" && printf previous > "$stage/active" ;;
    restart) test "$2" = web && cp "$stage/active" "$stage/running" ;;
    *) return 1 ;;
  esac
}
healthy_build() { test "$1" = new-build || test "$(cat "$stage/running")" = previous; }
'''
        for operation in ("rollback", "reconcile"):
            with self.subTest(operation=operation), tempfile.TemporaryDirectory() as temp:
                root = Path(temp)
                dropin = root / "zzzzzzzzz-www-test-abcdef012345.conf"
                dropin.write_text("owned candidate")
                (root / "dropin-path").write_text(str(dropin))
                (root / "dropin.conf").write_text("owned candidate")
                (root / "active").write_text("candidate")
                (root / "running").write_text("candidate")
                (root / "activated").write_text("new-build")
                (root / "before-services").write_text("Id=worker\nMainPID=123\nWorkingDirectory=/unchanged\n")
                (root / "release-pair").write_text(f"{SHA}\nabcdef012345\nprevious\nold-build\nnew-build\n")
                env = {**os.environ, "stage": temp, "operation": operation, "candidate": str(dropin),
                       "previous": "previous", "release": "candidate", "release_id": "abcdef012345",
                       "old_build": "old-build", "unit": "web", "sha": SHA, "command_id": COMMAND}
                result = subprocess.run(["bash", "-eu", "-c", stub + guards + recovery], env=env, text=True, capture_output=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                self.assertIn("old-build", result.stdout)
                self.assertIn("PID", result.stderr)
                self.assertFalse(dropin.exists())
                self.assertEqual((root / "running").read_text(), "previous")

    def test_restore_handles_interruption_on_each_side_of_systemd_reload(self):
        source = (release.HERE / "azure-web-host.sh").read_text()
        verify = source[source.index("release_pair() {"):source.index('old_build=$(build_of "$previous")')]
        restore = verify + source[source.index("restore() {"):source.index('if [ "$operation" = reconcile ]')]
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            dropin = root / "zzzzzzzzz-www-test-abcdef012345.conf"
            (root / "dropin-path").write_text(str(dropin))
            (root / "dropin.conf").write_text("owned candidate")
            stub = '''
other_state() { printf '%s' "$services"; }
active_release() { cat "$stage/active"; }
systemctl() {
  if [ "$1" = daemon-reload ]; then
    if [ -e "$candidate" ]; then printf '%s' "$release"; else printf '%s' "$previous"; fi > "$stage/active"
  elif [ "$1" = restart ]; then
    cp "$stage/active" "$stage/running"
  fi
}
matches_build() { test "$1" = old-build && test "$(cat "$stage/running")" = "$previous"; }
healthy_build() { matches_build "$1" && test "$(active_release)" = "$previous"; }
restore
'''
            env = {**os.environ, "stage": temp, "dropdir": temp, "candidate": str(dropin),
                   "previous": "previous", "release": "candidate", "release_id": "abcdef012345",
                   "old_build": "old-build", "new_build": "new-build", "unit": "web",
                   "sha": SHA, "services": "worker-1"}
            (root / "before-services").write_text("worker-1")
            (root / "release-pair").write_text(f"{SHA}\nabcdef012345\nprevious\nold-build\nnew-build\n")
            (root / "active").write_text("candidate")
            (root / "running").write_text("candidate")
            dropin.write_text("owned candidate")
            for change in ({"services": "worker-2"}, {"previous": "unrelated"}, {"old_build": "stale"},
                           {"sha": "b" * 40}, {"new_build": "stale"}):
                with self.subTest(change=change):
                    result = subprocess.run(["bash", "-e", "-c", restore + stub], env={**env, **change})
                    self.assertNotEqual(result.returncode, 0)
                    self.assertEqual(dropin.read_text(), "owned candidate")
                    self.assertEqual((root / "running").read_text(), "candidate")
            for active, running, exists in (("previous", "previous", True), ("candidate", "candidate", False), ("previous", "candidate", False)):
                with self.subTest(active=active, running=running, exists=exists):
                    (root / "active").write_text(active)
                    (root / "running").write_text(running)
                    if exists:
                        dropin.write_text("owned candidate")
                    subprocess.run(["bash", "-e", "-c", restore + stub], env=env, check=True)
                    self.assertFalse(dropin.exists())
                    self.assertEqual((root / "active").read_text(), "previous")
                    self.assertEqual((root / "running").read_text(), "previous")
            dropin.write_text("different contents")
            result = subprocess.run(["bash", "-e", "-c", restore + stub], env=env)
            self.assertNotEqual(result.returncode, 0)
            self.assertEqual(dropin.read_text(), "different contents")


if __name__ == "__main__":
    unittest.main()
