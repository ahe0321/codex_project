"""Real song-to-song arrangement presets, browser persistence, file transfer and mobile."""
import json
import os
from pathlib import Path
import shutil
import tempfile
from playwright.sync_api import sync_playwright, expect

url = os.environ.get("APP_URL", "http://localhost:3000/")
errors = []
with sync_playwright() as p, tempfile.TemporaryDirectory() as tmp:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))

    def fresh(width):
        tab = browser.new_page(viewport={"width": width, "height": 930}, has_touch=True)
        tab.set_default_timeout(6500)
        tab.on("pageerror", lambda e: errors.append(str(e)[:180]))
        tab.goto(url)
        return tab

    def btn(n):
        return page.get_by_role("button", name=n, exact=True)

    def field(n):
        return page.get_by_label(n, exact=True)

    def modal(n):
        return page.locator("dialog").get_by_role("button", name=n, exact=True)

    def bar(n):
        btn(f"{n}마디 반주").click()

    def saved():
        return page.evaluate("JSON.parse(localStorage.getItem('rihamo.barPresets.v1'))")

    def phrase():
        return page.evaluate("JSON.parse(localStorage.getItem('rihamo.phrases.v1'))[0].s")

    def values(n):
        bar(n)
        return [field(name).input_value() for name in names]

    def open_library():
        btn("마디 프리셋").click()
        page.locator("dialog").wait_for()

    names = ["멜로디 악기","코드 악기","베이스 악기","드럼 키트",
             "멜로디 볼륨","코드 볼륨","베이스 볼륨","드럼 볼륨",
             "코드 패턴","베이스 패턴","드럼 패턴"]
    first = ["73","25","34","16","0.85","0","0.64","0.69","arpWave","off","sixteen"]
    second = ["40","0","38","25","0.25","0.55","0","0.31","strumBoth","walking","shuffle"]
    page = fresh(1366)
    # Save the destination separately, with different defaults.
    field("멜로디 악기").select_option("11")
    field("드럼 패턴").select_option("pop")
    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("다른 곡")
    modal("저장").click()
    before = phrase()
    page.reload()
    btn("새 멜로디").click()
    for n, row in enumerate([first,second],1):
        if n == 2:
            bar(3)
        for key, value in zip(names,row):
            if "볼륨" in key:
                field(key).fill(value)
            elif key != "베이스 패턴" or n != 1:
                field(key).select_option(value)
    bar(1)
    field("베이스 패턴").select_option("off")
    btn("여러 마디 선택").click()
    bar(3)
    bar(1)
    open_library()
    expect(page.locator(".arrPreview")).to_contain_text("85%")
    modal("다음 마디 설정").click()
    expect(page.locator(".arrPreview")).to_contain_text("25%")
    field("마디 프리셋 이름").fill("  후렴  ")
    modal("저장").click()
    assert saved()[0]["name"] == "후렴" and len(saved()[0]["bars"]) == 2
    btn("취소").click()
    btn("전체 기본").click()
    field("멜로디 악기").select_option("0")
    bar(1)
    btn("설정 복사").click()
    btn("붙여넣기 옵션").click()
    btn("모두 해제").click()
    field("드럼 반주 패턴 붙여넣기").check()
    btn("프리셋 저장").click()
    field("프리셋 이름").fill("리듬만")
    modal("저장").click()

    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    prior = values(8)
    open_library()
    expect(modal("마디에 적용")).to_be_disabled()
    field("시작 마디").select_option("4")
    expect(field("끝 마디")).to_have_value("5")
    field("끝 마디").select_option("8")
    modal("마디에 적용").click()
    assert [values(n) for n in range(3,9)] == [prior,first,second,first,second,first]
    btn("실행 취소").click()
    assert [values(n) for n in range(4,9)] == [prior]*5
    btn("다시 실행").click()
    assert values(4) == first
    btn("프레이즈 저장").click()
    modal("덮어쓰기").click()
    after = phrase()
    assert {k:v for k,v in after.items() if k not in ("barMix","barPatterns")} == before
    assert len(after["barMix"]) == 5
    bar(1)
    btn("재생").click()
    open_library()
    field("적용 항목").select_option("리듬만")
    modal("마디에 적용").click()
    btn("정지").click()
    assert values(1) == prior[:-1]+["sixteen"]
    assert values(2) == prior[:-1]+["shuffle"]
    assert values(3) == prior
    open_library()
    modal("파일").click()
    path = Path(tmp)/"마디.json"
    with page.expect_download() as download:
        modal("내보내기").click()
    download.value.save_as(path)
    assert json.loads(path.read_text())["presets"] == saved()
    page.close()

    page = fresh(320)
    assert saved() is None
    open_library()
    modal("파일").tap()
    page.locator("dialog input[type=file]").set_input_files(path)
    modal("선택 항목 추가").tap()
    page.reload()
    btn("여러 마디 선택").tap()
    for n in (8,2,4):
        bar(n)
    open_library()
    assert page.locator("dialog").evaluate("d => d.scrollWidth <= d.clientWidth")
    modal("마디에 적용").tap()
    assert [values(n) for n in (2,4,8)] == [first,second,first]
    bar(1)
    open_library()
    modal("새로 저장").tap()
    field("마디 프리셋 이름").fill("후렴")
    modal("저장").tap()
    modal("취소").tap()
    assert len(saved()[0]["bars"]) == 2
    modal("저장").tap()
    modal("덮어쓰기").tap()
    assert len(saved()[0]["bars"]) == 1
    open_library()
    modal("마디 프리셋 삭제").tap()
    modal("삭제").tap()
    assert saved() == [] and values(4) == second
    assert not errors, errors
    browser.close()
    print("PASS: song transfer, resolved defaults, gaps, partial repeat, undo, filter, live playback, import, mobile and confirmations")
