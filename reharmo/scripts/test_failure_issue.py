"""Offline contract tests. No API requests or public test issues."""
import os
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import failure_issue as issue


def job(name, step="Test the Pages artifact", result="failure"):
    return {"name": name, "id": 123, "steps": [{"name": step, "conclusion": result}]}


class FailureIssueTests(unittest.TestCase):
    def setUp(self):
        self.tmp = TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.jobs = []
        self.existing = []
        self.writes = []
        self.env = patch.dict(os.environ, {
            "GITHUB_RUN_ID": "10", "GITHUB_RUN_ATTEMPT": "2", "GITHUB_REPOSITORY": "owner/project",
            "GITHUB_SHA": "abcdef123", "GH_TOKEN": "fake-secret", "GITHUB_STEP_SUMMARY": "",
        })
        self.env.start()
        self.addCleanup(self.env.stop)
        mock = patch.object(issue, "api", side_effect=self.api)
        mock.start()
        self.addCleanup(mock.stop)

    def api(self, path, data=None, method="POST"):
        if data is not None:
            self.writes.append((path, data, method))
            return {"sha": "abc", "html_url": "https://example.org/issues/1"}
        if path.startswith("actions/runs/10/attempts/2/jobs"):
            return {"jobs": self.jobs}
        if path.startswith("actions/runs/10/artifacts"):
            return {"artifacts": [{"name": p.name, "id": 42} for p in self.root.iterdir()]}
        if path.startswith("git/matching-refs/"):
            return []
        if path.startswith("issues?"):
            return self.existing
        self.fail(path)

    def test_success_and_setup_failure_do_not_post(self):
        self.jobs = [job("build", "Run unit tests", "success"), job("Chromium 1", "Install")]
        issue.report(self.root)
        self.assertEqual(self.writes, [])

    def test_unit_failure_without_screenshot(self):
        self.jobs = [job("build", "Run unit tests")]
        folder = self.root / "reharmo-unit-failures-2"
        folder.mkdir()
        (folder / "unit.log").write_text(
            "passed\n✖ failing tests:\n\ntest at test/drums.test.js:9:1\n✖ pattern\n"
            "AssertionError: expected 1\n\ntest at test/music.test.js:4:2\n✖ key\n")
        issue.report(self.root)
        self.assertEqual(len(self.writes), 1)
        path, data, _ = self.writes[0]
        self.assertEqual(path, "issues")
        for expected in ["드럼", "코드와 MIDI", "test/drums.test.js:9", "AssertionError", "artifacts/42"]:
            self.assertIn(expected, data["body"])
        self.assertNotIn("passed", data["body"])

    def test_failed_shards_share_one_issue(self):
        for shard, feature in [(1, "piano"), (3, "sequence_files")]:
            self.jobs.append(job(f"Chromium {shard}"))
            folder = self.root / f"reharmo-chromium-{shard}-failures-2/chromium-{shard}-xyz/{feature}"
            folder.mkdir(parents=True)
            (folder / "error.log").write_text("fake-secret\n@team </pre>\nError: failed\n")
            (folder / "page-1.png").write_bytes(b"\x89PNG\r\n\x1a\nexample")
            (folder / "page-2.png").write_bytes(b"not a screenshot")
        issue.report(self.root)
        self.assertEqual(sum(p == "git/blobs" for p, _, _ in self.writes), 2)
        self.assertEqual(sum(p == "issues" for p, _, _ in self.writes), 1)
        body = self.writes[-1][1]["body"]
        for expected in ["피아노 롤 편집", "이어 듣기 프리셋 파일 이동", "Error: failed",
                         "raw.githubusercontent.com/owner/project/abc/screen-2.png"]:
            self.assertIn(expected, body)
        self.assertNotIn("fake-secret", body)
        self.assertNotIn("@team", body)

    def test_missing_report_and_rerun(self):
        self.jobs = [job("Chromium 4")]
        self.existing = [{"body": "<!-- reharmo-failure:10 -->", "number": 7}]
        issue.report(self.root)
        self.assertEqual(self.writes[0][0], "issues/7/comments")
        self.assertIn("로그를 받지 못했습니다", self.writes[0][1]["body"])


if __name__ == "__main__":
    unittest.main()
