"""Serve the production build on loopback and run all or one shard of the browser suite."""
import argparse
import os
import subprocess
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

ROOT = Path(__file__).resolve().parents[1]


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
    failed = []
    with ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
        env = dict(os.environ, APP_URL=f"http://127.0.0.1:{server.server_port}/")
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            for test in selected:
                print(f"Running {test.name}", flush=True)
                try:
                    subprocess.run([sys.executable, str(test)], cwd=ROOT, env=env,
                                   timeout=150, check=True)
                except (subprocess.CalledProcessError, subprocess.TimeoutExpired) as error:
                    print(f"FAILED {test.name}: {error}", file=sys.stderr, flush=True)
                    failed.append(test.name)
        finally:
            server.shutdown()

    result = f"Chromium {args.shard}/{args.shards} · {len(selected) - len(failed)}/{len(selected)} passed"
    if failed:
        result += " · Failed: " + ", ".join(failed)
    print(result)
    if summary := os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(summary, "a", encoding="utf-8") as file:
            print(result, file=file)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
