"""Close Reharmo's own failure reports after a verified Pages deployment."""
import os
import re
import subprocess
import sys

from failure_issue import api

BOT = "github-actions[bot]"
FAILURE = re.compile(r"^<!-- reharmo-failure:(\d+) -->(?:\r?\n|$)")


def pages(path):
    separator = "&" if "?" in path else "?"
    page = 1
    while True:
        items = api(f"{path}{separator}per_page=100&page={page}")
        yield from items
        if len(items) < 100:
            break
        page += 1


def targets(run):
    # Snapshot every page before closing any issue, or later pages can shift.
    issues = pages("issues?creator=github-actions%5Bbot%5D&state=open")
    for item in issues:
        if (item.get("state") != "open" or "pull_request" in item
                or item["user"]["login"] != BOT):
            continue
        marker = FAILURE.match(item.get("body") or "")
        if marker and int(marker[1]) <= run:  # also covers a successful retry
            yield item["number"], marker[1]


def resolve():
    sha = os.environ["GITHUB_SHA"]
    if not sha or os.getenv("DEPLOYED_SHA") != sha:
        print("No matching deployment. Leaving issues unchanged.")
        return

    run = int(os.environ["GITHUB_RUN_ID"])
    attempt = os.environ["GITHUB_RUN_ATTEMPT"]
    base = f"https://github.com/{os.environ['GITHUB_REPOSITORY']}"
    message = (
        "✅ **해결 완료**\n\n"
        "단위 테스트와 모든 Chromium 브라우저 테스트가 통과했고 GitHub Pages 배포가 완료됐습니다. "
        "현재 테스트에서 오류가 재현되지 않아 이슈를 닫습니다.\n\n"
        f"[배포 커밋 `{sha[:7]}`]({base}/commit/{sha}) · "
        f"[테스트 및 배포 기록]({base}/actions/runs/{run}/attempts/{attempt}) · "
        "[리하모 열기](https://ahe0321.github.io/codex_project/reharmo/)"
    )
    closed, errors = [], []
    for number, failure in list(targets(run)):
        path = f"issues/{number}"
        marker = f"<!-- reharmo-resolved:{failure} -->"
        try:
            # A prior attempt may have posted the comment but failed to close.
            posted = any(c["user"]["login"] == BOT and (c.get("body") or "").startswith(marker)
                         for c in pages(f"{path}/comments"))
            if not posted:
                api(f"{path}/comments", {"body": f"{marker}\n{message}"})
            api(path, {"state": "closed", "state_reason": "completed"}, "PATCH")
            closed.append(f"[#{number}]({base}/{path})")
        except subprocess.CalledProcessError:
            print(f"::error::리하모 이슈 #{number} 해결 처리 실패", file=sys.stderr)
            errors.append(number)

    summary = f"리하모 테스트 이슈 {len(closed)}건 해결 " + " · ".join(closed)
    print(summary)
    if output := os.getenv("GITHUB_STEP_SUMMARY"):
        with open(output, "a", encoding="utf-8") as file:
            print(summary, file=file)
    if errors:
        raise SystemExit(f"Could not resolve issues {errors}")


if __name__ == "__main__":
    resolve()
