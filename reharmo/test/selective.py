"""Selective per-cell, per-track and per-field paste across all clipboard modes."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width":1366, "height":930}, has_touch=True)
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:150]))
    page.goto(os.environ.get("APP_URL", "http://localhost:3000/"))

    def btn(name):
        return page.get_by_role("button", name=name, exact=True)

    def bar(n):
        return btn(f"{n}마디 반주")

    def field(name):
        return page.get_by_label(name, exact=True)

    def settings(n):
        bar(n).click()
        return [field(k).input_value() for k in fields]

    def cell(name):
        return page.get_by_role("checkbox",name=name+" 붙여넣기",exact=True)

    def group(name):
        return page.get_by_role("checkbox",name=name+" 전체 선택",exact=True)

    def merged(before, source, indices):
        return [v if i not in indices else source[i] for i,v in enumerate(before)]

    fields = ["멜로디 악기", "코드 악기", "베이스 악기", "드럼 키트",
              "멜로디 볼륨", "코드 볼륨", "베이스 볼륨", "드럼 볼륨",
              "코드 패턴", "베이스 패턴", "드럼 패턴"]
    a = ["73","25","34","16","0.85","0","0.64","0.69","arpWave","off","sixteen"]
    b = ["40","0","38","25","0.25","0.55","0","0.31","strumBoth","walking","shuffle"]
    default = settings(3)
    chords = page.locator(".block b").all_text_contents()
    for n,values in enumerate([a,b],1):
        bar(n).click()
        for k,v in zip(fields,values):
            if "볼륨" in k:
                field(k).fill(v)
            else:
                field(k).select_option(v)
    bar(1).click()
    btn("설정 복사").click()
    bar(2).click()
    options,paste = btn("붙여넣기 옵션"),btn("붙여넣기")
    options.click()
    checked = page.locator("#pasteChecklist td input:checked")
    expect(checked).to_have_count(11)
    expect(cell("멜로디 반주 패턴")).to_have_count(0)
    btn("모두 해제").click()
    expect(paste).to_be_disabled()
    page.keyboard.press("Control+v")
    assert settings(2)==b
    group("드럼").check()
    expect(checked).to_have_count(3)
    group("볼륨").check()
    expect(checked).to_have_count(6)
    assert group("베이스").evaluate("el=>el.indeterminate")
    cell("드럼 볼륨").uncheck()
    cell("코드 반주 패턴").check()
    expect(checked).to_have_count(6)
    single = merged(b,a,[3,4,5,6,8,10])
    page.keyboard.press("Control+v")
    page.keyboard.press("Control+z")
    assert settings(2)==b
    btn("다시 실행").click()
    assert settings(2)==single
    btn("실행 취소").click()
    assert settings(2)==b
    btn("모두 선택").click()
    group("반주 패턴").uncheck()
    expect(checked).to_have_count(8)
    btn("모두 해제").click()
    cell("베이스 볼륨").check()
    cell("드럼 반주 패턴").check()
    options.click()
    expect(page.locator(".pasteHeading")).to_contain_text("베이스 볼륨 / 드럼 반주 패턴")
    btn("여러 마디 선택").click()
    bar(2).click()
    bar(4).click()
    paste.click()
    assert settings(2)==merged(b,a,[6,10])
    assert settings(3)==default
    assert settings(4)==merged(default,a,[6,10])
    btn("실행 취소").click()
    assert settings(2)==b
    assert settings(4)==default

    bar(1).click()
    bar(2).click(modifiers=["Shift"])
    btn("선택 복사").click()
    bar(3).click()
    options.click()
    expect(checked).to_have_count(11)
    btn("모두 해제").click()
    group("멜로디").check()
    cell("코드 볼륨").check()
    cell("베이스 반주 패턴").check()
    cell("드럼 악기").check()
    repeat = btn("반복 붙여넣기")
    field("끝 마디").select_option("7")
    expect(checked).to_have_count(5)
    btn("재생").click()
    repeat.click()
    expect(btn("정지")).to_be_visible()
    btn("정지").click()
    expected = [merged(default,v,[0,3,4,5,9]) for v in [a,b,a,b,a]]
    assert [settings(n) for n in range(3,8)] == expected
    assert settings(8)==default
    assert page.locator(".block b").all_text_contents()==chords
    btn("실행 취소").click()
    assert all(settings(n)==default for n in range(3,8))
    btn("다시 실행").click()
    assert [settings(n) for n in range(3,8)] == expected
    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("선택 붙여넣기")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    assert [settings(n) for n in range(3,8)] == expected
    page.set_viewport_size({"width":320,"height":890})
    bar(1).tap()
    btn("설정 복사").tap()
    bar(2).tap()
    options.tap()
    btn("모두 해제").tap()
    cell("드럼 악기").tap()
    for width in [1366,1000,841,660,500,390,320]:
        page.set_viewport_size({"width":width,"height":890})
        assert page.evaluate("document.body.scrollWidth<=innerWidth"),width
        assert page.locator("#pasteChecklist").evaluate("el=>el.scrollWidth<=el.clientWidth"),width
    paste.tap()
    assert settings(2) == merged(b,a,[3])
    btn("마디 초기화").tap()
    assert settings(2) == default
    assert not errors,errors
    print("PASS: selective paste, empty guard, bulk toggles, shortcuts, playback, undo, save and touch")
    browser.close()
