"""Report only failed test steps, aggregating all Chromium jobs for this run."""
import base64
import html
import json
import os
import re
import subprocess
import sys
from pathlib import Path

from browser_tests import FEATURES

SCREEN_BRANCH = "reharmo-test-screenshots"
UNIT_FEATURES = {
    "accompaniment": "반주 패턴", "barClipboard": "마디 복사와 붙여넣기",
    "barPresets": "마디 프리셋", "bars": "마디 설정", "drums": "드럼",
    "instruments": "악기", "loop": "반복 재생", "melody": "멜로디 편집",
    "melodyPresets": "멜로디 프리셋", "mix": "마디별 믹서", "music": "코드와 MIDI",
    "pairPresets": "조합과 이어 듣기", "pastePresets": "붙여넣기 옵션",
    "presetFiles": "프리셋 파일",
}


def api(path, data=None, method="POST"):
    args = ["gh", "api", f"repos/{os.environ['GITHUB_REPOSITORY']}/{path}"]
    if data is not None:
        args.extend(["--method", method, "--input", "-"])
    result = subprocess.run(args, input=json.dumps(data) if data is not None else None,
                            text=True, stdout=subprocess.PIPE, check=True)
    return json.loads(result.stdout)


def save_screens(images):
    # Never commit logs, HTML, or other files supplied by the test process.
    if not images:
        return {}
    ref = f"heads/{SCREEN_BRANCH}"
    matches = api(f"git/matching-refs/{ref}")
    parent = next((r["object"]["sha"] for r in matches if r["ref"] == f"refs/{ref}"), None)
    tree = []
    paths = {}
    for image in images:
        if image.is_symlink() or image.stat().st_size > 8_000_000:
            continue
        data = image.read_bytes()
        if not data.startswith(b"\x89PNG\r\n\x1a\n"):
            continue
        blob = api("git/blobs", {"content": base64.b64encode(data).decode(), "encoding": "base64"})
        name = f"screen-{len(tree) + 1}.png"
        tree.append({"path": name, "mode": "100644", "type": "blob", "sha": blob["sha"]})
        paths[image] = name
    if not tree:
        return {}
    # Each snapshot has its own immutable commit URL. Keep older snapshots as parents.
    commit = api("git/commits", {
        "message": f"Reharmo test screenshots for run {os.environ['GITHUB_RUN_ID']}",
        "tree": api("git/trees", {"tree": tree})["sha"],
        "parents": [parent] if parent else [],
    })["sha"]
    if parent:
        api(f"git/refs/{ref}", {"sha": commit}, "PATCH")
    else:
        api("git/refs", {"ref": f"refs/{ref}", "sha": commit})
    root = f"https://raw.githubusercontent.com/{os.environ['GITHUB_REPOSITORY']}/{commit}"
    return {image: f"{root}/{name}" for image, name in paths.items()}


def excerpt(log, limit):
    # Treat all diagnostic text as data, including Markdown, mentions and credentials.
    log = re.sub(r"(?i)\b(authorization|cookie|password|token|api[_-]?key)\s*[:=].*", r"\1=[hidden]", log)
    log = re.sub(r"\b(?:gh[pousr]_|github_pat_|sk-)[\w-]{12,}", "[hidden]", log)
    log = log.replace(os.environ.get("GH_TOKEN") or "\0", "[hidden]")
    text = html.escape(log.strip(), quote=False).replace("@", "&#64;")
    if len(text) > limit:
        text = text[:limit // 3] + "\n…\n" + text[-(limit * 2 // 3):]
    return f"<pre>{text}</pre>"


def read(path):
    return path.read_text(encoding="utf-8", errors="replace") if path.is_file() else ""


def failures(folder, unit):
    if unit:
        log = read(folder / "unit.log")
        errors = log.split("✖ failing tests:")[-1].strip()
        for group in re.split(r"\n(?=test at )", errors):
            match = re.search(r"test/([\w-]+)\.test\.[cm]?js", group)
            feature = UNIT_FEATURES.get(match[1], match[1]) if match else "단위 테스트"
            yield feature, group or "단위 테스트 로그를 받지 못했습니다.", []
        return

    logs = sorted(folder.glob("chromium-*/*/error.log"))
    if not logs:
        yield "브라우저 검사", read(folder / "runner.log")[-2500:] or "실행 로그를 받지 못했습니다.", []
    for log in logs:
        key = log.parent.name
        images = sorted(log.parent.glob("page-*.png"))
        yield FEATURES.get(key, "브라우저 검사"), read(log), images


def report(directory):
    repo = os.environ["GITHUB_REPOSITORY"]
    run = os.environ["GITHUB_RUN_ID"]
    attempt = os.environ["GITHUB_RUN_ATTEMPT"]
    sha = os.environ["GITHUB_SHA"]
    base = f"https://github.com/{repo}"
    url = f"{base}/actions/runs/{run}"
    jobs = api(f"actions/runs/{run}/attempts/{attempt}/jobs?per_page=100")["jobs"]
    failed = []
    for job in jobs:
        for step in job.get("steps", []):
            if step["conclusion"] != "failure":
                continue
            if step["name"] == "Run unit tests":
                failed.append(("unit", "단위 테스트", job["id"]))
            elif step["name"] == "Test the Pages artifact":
                shard = int(job["name"].split()[-1])
                failed.append((f"chromium-{shard}", f"Chromium {shard}", job["id"]))
    if not failed:
        print("No failed test steps in this attempt.")
        return

    artifacts = api(f"actions/runs/{run}/artifacts?per_page=100")["artifacts"]
    links = {a["name"]: f"{url}/artifacts/{a['id']}" for a in artifacts}
    sections = []
    records = []
    for kind, label, job_id in failed:
        name = f"reharmo-{kind}-failures-{attempt}"
        link = f"- [{label} 실행 로그]({url}/job/{job_id})"
        if name in links:
            link += f" · [전체 진단 파일]({links[name]})"
        sections.append(link)
        for feature, log, images in failures(directory / name, kind == "unit"):
            records.append((feature, label, log, images))

    try:
        urls = save_screens([image for *_, images in records for image in images])
    except (OSError, subprocess.CalledProcessError, ValueError, KeyError):
        print("::warning::Screenshot publishing failed. Linking Actions artifacts instead.")
        urls = {}

    names = list(dict.fromkeys(record[0] for record in records))
    short = " · ".join(names[:3]) + (f" 외 {len(names)-3}개 기능" if len(names) > 3 else "")
    title = f"[리하모] 배포 전 테스트 실패 · {short} (run {run})"
    marker = f"<!-- reharmo-failure:{run} -->"
    body = (f"{marker}\n[배포 실행 {run} · {attempt}차]({url}/attempts/{attempt}) · "
            f"[변경 내역 {sha[:7]}]({base}/commit/{sha})\n\n"
            "테스트 실패로 이번 배포를 중단했습니다. 기존 사이트는 유지됩니다.\n\n"
            + "\n".join(sections) + "\n\n전체 진단 파일은 GitHub 로그인 후 14일간 받을 수 있습니다.\n")
    for feature, label, log, images in records:
        detail = f"\n### {feature} · {label}\n\n" + excerpt(log, min(2500, 40000 // len(records))) + "\n"
        for image in images:
            if image in urls:
                detail += f"\n![{feature} 실패 화면]({urls[image]})\n"
        if label.startswith("Chromium") and not any(image in urls for image in images):
            detail += "\n화면을 표시할 수 없습니다. 실행 로그와 진단 파일을 확인하세요.\n"
        if len(body) + len(detail) > 60000:
            body += "\n나머지 오류는 위의 전체 진단 파일에서 확인하세요.\n"
            break
        body += detail

    # Re-runs share a run ID. Preserve the original issue and any manual edits.
    issues = api("issues?creator=github-actions%5Bbot%5D&state=all&per_page=100")
    existing = next((i for i in issues if marker in (i.get("body") or "")), None)
    if existing:
        result = api(f"issues/{existing['number']}/comments", {"body": body})
    else:
        result = api("issues", {"title": title, "body": body})
    print(result["html_url"])
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as output:
            print(f"[테스트 실패 이슈 보기]({result['html_url']})", file=output)


if __name__ == "__main__":
    report(Path(sys.argv[1]))
