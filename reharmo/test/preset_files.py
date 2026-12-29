"""Transfer real downloads between two isolated Chromium profiles."""
import json
import os
from pathlib import Path
import shutil
import tempfile

from playwright.sync_api import expect, sync_playwright

url = os.environ.get("APP_URL", "http://localhost:3000/")
errors = []

with sync_playwright() as p, tempfile.TemporaryDirectory() as directory:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))

    def fresh(width):
        tab = browser.new_page(viewport={"width": width, "height": 920}, has_touch=True)
        tab.set_default_timeout(6000)
        tab.on("pageerror", lambda e: errors.append(str(e)[:140]))
        tab.goto(url)
        return tab

    def btn(name):
        return page.get_by_role("button", name=name, exact=True)

    def field(name):
        return page.get_by_label(name, exact=True)

    def saved():
        return page.evaluate("JSON.parse(localStorage.getItem('rihamo.pastePresets.v1'))")

    def upload(path):
        with page.expect_file_chooser() as chooser:
            btn("파일 불러오기").tap()
        chooser.value.set_files(path)

    def export(name):
        with page.expect_download() as download:
            btn("내보내기").click()
        assert download.value.suggested_filename.endswith(".json")
        path = Path(directory) / name
        download.value.save_as(path)
        return path

    page = fresh(1366)
    btn("1마디 반주").click()
    btn("설정 복사").click()
    btn("붙여넣기 옵션").click()
    for name, parts in [("리듬 조합", ["베이스 볼륨", "드럼 반주 패턴"]), ("건반 🎹", ["코드 악기"])]:
        btn("모두 해제").click()
        for part in parts:
            field(part + " 붙여넣기").check()
        btn("프리셋 저장").click()
        field("프리셋 이름").fill(name)
        btn("저장").click()
    original = saved()
    btn("프리셋 파일").click()
    library = export("프리셋.json")
    data = json.loads(library.read_text())
    assert data["presets"] == original
    btn("프리셋 파일").click()
    page.locator("dialog").get_by_role("button", name="전체 해제", exact=True).click()
    expect(btn("내보내기")).to_be_disabled()
    field("리듬 조합 선택").check()
    single = export("하나.json")
    assert json.loads(single.read_text())["presets"] == original[1:]
    assert saved() == original
    page.close()

    page = fresh(320)
    assert saved() is None
    btn("프리셋 파일").tap()
    expect(btn("내보내기")).to_be_disabled()
    upload(library)
    field("건반 🎹 선택").uncheck()
    assert saved() is None
    assert page.locator("dialog").evaluate("d => d.scrollWidth <= d.clientWidth")
    btn("선택 항목 추가").tap()
    assert saved() == original[1:]
    page.reload()
    btn("프리셋 파일").tap()
    upload(library)
    expect(field("리듬 조합 선택")).to_be_disabled()
    btn("선택 항목 추가").tap()
    assert saved() == original
    btn("프리셋 파일").tap()
    upload(library)
    expect(btn("선택 항목 추가")).to_be_disabled()
    btn("취소").tap()

    bad = Path(directory) / "잘못된 파일.json"
    bad.write_text(json.dumps({**data, "presets": [*original, {"name": "오류", "fields": ["0.pattern"]}]}))
    upload(bad)
    expect(page.locator("dialog [role=alert]")).to_contain_text("3번째")
    assert saved() == original
    conflict = Path(directory) / "다른 기기.json"
    conflict.write_text(json.dumps({**data, "presets": [{"name": "리듬 조합", "fields": ["1.volume"]}]}))
    upload(conflict)
    expect(field("리듬 조합 (2) 선택")).to_be_checked()
    page.evaluate("""() => {
        window.saveItem = Storage.prototype.setItem
        Storage.prototype.setItem = () => {throw new DOMException('QuotaExceededError')}
    }""")
    btn("선택 항목 추가").tap()
    expect(page.locator("dialog [role=alert]")).to_contain_text("저장하지 못했어요")
    assert saved() == original
    page.evaluate("() => { Storage.prototype.setItem = window.saveItem }")
    btn("선택 항목 추가").tap()
    assert saved() == [{"name": "리듬 조합 (2)", "fields": ["1.volume"]}, *original]

    page.reload()
    btn("1마디 반주").click()
    field("베이스 볼륨").fill("0.32")
    field("드럼 패턴").select_option("shuffle")
    field("멜로디 악기").select_option("73")
    btn("설정 복사").click()
    btn("4마디 반주").click()
    btn("붙여넣기 옵션").click()
    btn("리듬 조합 불러오기").click()
    expect(page.locator("#pasteChecklist td input:checked")).to_have_count(2)
    btn("붙여넣기").click()
    expect(field("베이스 볼륨")).to_have_value("0.32")
    expect(field("드럼 패턴")).to_have_value("shuffle")
    expect(field("멜로디 악기")).to_have_value("")
    assert not errors, errors
    browser.close()
    print("PASS: preset downloads, isolated mobile import, duplicates, errors and selective paste")
