"""Exercise recovery without modifying a live GitHub issue."""
import os
import subprocess
import unittest
from unittest.mock import patch

import resolve_issues as recovery


def issue(number=7, run=90, **changes):
    return {"number": number, "user": {"login": recovery.BOT}, "state": "open",
            "body": f"<!-- reharmo-failure:{run} -->\nOriginal details", **changes}


class RecoveryTests(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {
            "GITHUB_SHA": "abc123456", "DEPLOYED_SHA": "abc123456",
            "GITHUB_REPOSITORY": "owner/project", "GITHUB_RUN_ID": "100",
            "GITHUB_RUN_ATTEMPT": "2", "GITHUB_STEP_SUMMARY": "",
        })
        env.start()
        self.addCleanup(env.stop)
        self.issues = [issue()]
        self.comments = []
        self.writes = []
        mock = patch.object(recovery, "api", side_effect=self.api)
        self.api_mock = mock.start()
        self.addCleanup(mock.stop)

    def api(self, path, data=None, method="POST"):
        if data is not None:
            self.writes.append((path, method, data))
        elif path.startswith("issues?"):
            index = (int(path.split("&page=")[1]) - 1) * 100
            return self.issues[index:index + 100]
        elif "/comments?" in path:
            return self.comments
        else:
            self.fail(path)

    def test_comment_precedes_completed_closure(self):
        recovery.resolve()
        comment, close = self.writes
        self.assertEqual(comment[:2], ("issues/7/comments", "POST"))
        for text in ("해결 완료", "/commit/abc123456", "/runs/100/attempts/2", "/codex_project/reharmo/"):
            self.assertIn(text, comment[2]["body"])
        self.assertEqual(close, ("issues/7", "PATCH", {"state": "closed", "state_reason": "completed"}))

    def test_missing_or_stale_deployment(self):
        for sha in ("", "older"):
            with patch.dict(os.environ, DEPLOYED_SHA=sha):
                recovery.resolve()
        self.api_mock.assert_not_called()

    def test_excludes_unrelated_closed_manual_and_newer_reports(self):
        self.issues = [issue(state="closed"), issue(user={"login": "someone"}),
                       issue(body="other"), issue(body=None), issue(run=101),
                       issue(pull_request={}), issue(body="quoted <!-- reharmo-failure:90 -->")]
        recovery.resolve()
        self.assertFalse(self.writes)

    def test_pagination_and_same_run_recovery(self):
        self.issues = [issue(8)] + [issue(body="unrelated")] * 99 + [issue(9, run=100)]
        recovery.resolve()
        self.assertEqual([w[0] for w in self.writes],
                         ["issues/8/comments", "issues/8", "issues/9/comments", "issues/9"])

    def test_previous_comment_is_not_duplicated(self):
        self.comments = [{"body": "<!-- reharmo-resolved:90 -->\nDone", "user": {"login": recovery.BOT}}]
        recovery.resolve()
        self.assertEqual([w[0] for w in self.writes], ["issues/7"])

    def test_failed_comment_keeps_issue_open_and_processes_remaining_reports(self):
        self.issues.append(issue(8))
        def fail_first(path, *args):
            if path == "issues/7/comments":
                raise subprocess.CalledProcessError(1, "gh")
            return self.api(path, *args)
        self.api_mock.side_effect = fail_first
        with patch("sys.stderr"), self.assertRaises(SystemExit):
            recovery.resolve()
        self.assertEqual([w[0] for w in self.writes], ["issues/8/comments", "issues/8"])


if __name__ == "__main__":
    unittest.main()
