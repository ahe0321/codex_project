"""Serve the production build on loopback and run all or one shard of the browser suite."""
import argparse
import os
import signal
import subprocess
import tempfile
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

ROOT = Path(__file__).resolve().parents[1]


FEATURES = {
    "automatic": "마디 프리셋 자동 비교",
    "bar_presets": "마디 프리셋 저장과 적용",
    "bars": "마디별 반주 설정",
    "batch": "여러 마디 일괄 선택",
    "browser": "코드 편집·재생·MIDI·백업",
    "clipboard": "마디 설정 복사와 붙여넣기",
    "drums": "드럼과 리듬 패턴",
    "instruments": "악기 선택과 미리 듣기",
    "melody_compare": "멜로디 자동 비교",
    "mix": "마디별 악기와 볼륨",
    "pair_files": "조합 프리셋 파일 이동",
    "pairs": "멜로디와 마디 프리셋 조합",
    "patterns": "코드와 베이스 반주 패턴",
    "piano": "피아노 롤 편집",
    "playlist_compare": "여러 목록 이어 듣기",
    "playlist_files": "자동 비교 목록 파일 이동",
    "playlist_sequences": "이어 듣기 프리셋 저장과 불러오기",
    "playlists": "자동 비교 목록 저장과 순서",
    "preset_audition": "마디 프리셋 미리 듣기",
    "preset_compare": "마디 프리셋 반복 비교",
    "preset_files": "붙여넣기 옵션 파일 이동",
    "presets": "붙여넣기 옵션 프리셋",
    "repeat": "반복 붙여넣기",
    "saved_pair_compare": "저장한 조합 자동 비교",
    "saved_pairs": "조합 프리셋 저장과 적용",
    "selective": "파트와 항목별 붙여넣기",
    "sequence": "여러 마디 순서대로 붙여넣기",
    "sequence_files": "이어 듣기 프리셋 파일 이동",
}


def run_test(test, env, reports, timeout=150):
    feature = FEATURES.get(test.stem, test.stem)
    label = f"{feature} ({test.name})"
    print(f"Running {label}", flush=True)
    folder = reports / test.stem
    folder.mkdir()
    log = folder / "error.log"
    with log.open("w", encoding="utf-8") as output:
        print(label, env.get("GITHUB_SHA", ""), file=output, flush=True)
        with subprocess.Popen(
            [sys.executable, "-u", str(test)], cwd=ROOT,
            env=dict(env, REHARMO_FAILURE_DIR=str(folder)),
            stdout=output, stderr=subprocess.STDOUT,
        ) as child:
            try:
                code = child.wait(timeout)
            except subprocess.TimeoutExpired:
                print(f"Timeout after {timeout}s", file=output, flush=True)
                # Give the browser fixture a chance to capture the open page.
                if os.name == "posix":
                    child.send_signal(signal.SIGINT)
                    try:
                        child.wait(12)
                    except subprocess.TimeoutExpired:
                        child.kill()
                else:
                    child.kill()
                code = 124
        print(f"Exit code: {code}", file=output)

    print(log.read_text(encoding="utf-8", errors="replace"), flush=True)
    if not code:
        log.unlink()
        folder.rmdir()
        return None

    count = len(list(folder.glob("page-*.png")))
    print(f"FAILED {label} · {folder}", file=sys.stderr)
    if env.get("GITHUB_ACTIONS"):
        print(f"::error file=reharmo/test/{test.name}::{label} 실패 (exit {code})")
    return f"- **{feature}** · `test/{test.name}` · 종료 코드 {code} · 화면 {count}장 · `{test.stem}/error.log`"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--shard", type=int, default=1, help="1-based shard number")
    parser.add_argument("--shards", type=int, default=1, help="total number of shards")
    args = parser.parse_args()
    tests = sorted((ROOT / "test").glob("*.py"))
    if len(tests) < 28:
        parser.error(f"Expected at least 28 browser tests, found {len(tests)}")
    if not 1 <= args.shard <= args.shards <= len(tests):
        parser.error("Invalid shard selection")
    if not (ROOT / "dist/index.html").is_file():
        parser.error("Missing dist/index.html. Run npm run build first.")

    selected = tests[args.shard - 1 :: args.shards]
    print(f"Shard {args.shard}/{args.shards}: {len(selected)} of {len(tests)} tests", flush=True)
    handler = partial(SimpleHTTPRequestHandler, directory=str(ROOT / "dist"))
    output = ROOT / "test-results"
    output.mkdir(exist_ok=True)
    reports = Path(tempfile.mkdtemp(prefix=f"chromium-{args.shard}-", dir=output))
    failed = []
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        env = dict(os.environ, APP_URL=f"http://127.0.0.1:{server.server_port}/")
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            for test in selected:
                if failure := run_test(test, env, reports):
                    failed.append(failure)
        finally:
            server.shutdown()

    result = f"Chromium {args.shard}/{args.shards} · {len(selected) - len(failed)}/{len(selected)} passed"
    if failed:
        result += "\n\n" + "\n".join(failed)
    else:
        reports.rmdir()
    print(result)
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as file:
            print(result, file=file)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
