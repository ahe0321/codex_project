"""Keep the failing page alive long enough to capture diagnostic evidence."""
import os
import shutil
import sys
from contextlib import contextmanager
from pathlib import Path

from playwright.sync_api import sync_playwright


def capture_failure(browser, folder):
    pages = [p for ctx in browser.contexts for p in ctx.pages if not p.is_closed()]
    if not pages:
        print("No open page available for a screenshot.", file=sys.stderr)
    for index, page in enumerate(reversed(pages), 1):
        print(f"Page {index}: {page.url.split('?')[0]} {page.viewport_size}", file=sys.stderr)
        try:
            page.screenshot(path=folder / f"page-{index}.png", timeout=5000)
        except Exception as error:
            print(f"Screenshot unavailable: {error}", file=sys.stderr)
        try:
            for message in page.console_messages()[-50:]:
                print(f"[console.{message.type}] {message.text[:2000]}", file=sys.stderr)
            for error in page.page_errors()[-20:]:
                print(f"[pageerror] {error.stack or error}", file=sys.stderr)
        except Exception as error:
            print(f"Browser messages unavailable: {error}", file=sys.stderr)


@contextmanager
def test_browser():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
        try:
            yield browser
        except (Exception, KeyboardInterrupt, SystemExit):
            if folder := os.environ.get("REHARMO_FAILURE_DIR"):
                try:
                    capture_failure(browser, Path(folder))
                except Exception as error:
                    print(f"Capture failed: {error}", file=sys.stderr)
            raise
        finally:
            browser.close()
