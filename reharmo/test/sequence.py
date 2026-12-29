"""Verify ordered bar settings in Chromium, including overlaps and touch."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width":1366, "height":930}, has_touch=True)
    page.set_default_timeout(5000)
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

    def check_pairs(sources, targets):
        pairs = page.locator(".sequencePairs span")
        assert pairs.evaluate_all("els=>els.map(el=>el.innerText.split(/\\s+/).map(Number))") == [
            [i,j] for i,j in zip(sources,targets)]

    fields = ["멜로디 악기", "코드 악기", "베이스 악기", "드럼 키트",
              "멜로디 볼륨", "코드 볼륨", "베이스 볼륨", "드럼 볼륨",
              "코드 패턴", "베이스 패턴", "드럼 패턴"]
    first = ["73","25","34","16","0.85","0","0.64","0.69","arpWave","off","sixteen"]
    second = ["40","0","38","25","0.25","0.55","0","0.31","strumBoth","walking","shuffle"]
    for n, values in enumerate([first,second],1):
        bar(n).click()
        for k,v in zip(fields,values):
            if "볼륨" in k:
                field(k).fill(v)
            else:
                field(k).select_option(v)
    third = settings(3)
    bar(8).click()
    field("멜로디 볼륨").fill("0.04")
    prior = settings(8)
    chords = page.locator(".block b").all_text_contents()
    start, copy, paste = btn("여러 마디 선택"), btn("선택 복사"), btn("붙여넣기")
    start.click()
    expect(copy).to_be_disabled()
    bar(3).click()
    btn("1마디 선택").click(modifiers=["Shift"])
    copy.click()
    expect(page.locator(".sequenceInfo")).to_contain_text("1~3마디 복사됨")
    bar(7).click()
    expect(paste).to_be_disabled()
    expect(page.locator(".rangeError")).to_contain_text("6마디")
    page.keyboard.press("Control+v")
    assert settings(8) == prior
    bar(1).click()
    field("멜로디 볼륨").fill("0.14")
    changed = settings(1)
    bar(6).click()
    check_pairs([1,2,3],[6,7,8])
    page.keyboard.press("Control+v")
    assert [settings(i) for i in (6,7,8)] == [first,second,third]
    assert settings(1) == changed
    btn("실행 취소").click()
    assert [settings(i) for i in (6,7,8)] == [third,third,prior]
    btn("다시 실행").click()
    assert [settings(i) for i in (6,7,8)] == [first,second,third]

    # Overlapping destination during playback, followed by one-step rollback.
    bar(2).click()
    btn("재생").click()
    paste.click()
    expect(btn("정지")).to_be_visible()
    btn("정지").click()
    assert [settings(i) for i in (2,3,4)] == [first,second,third]
    btn("실행 취소").click()
    assert [settings(i) for i in (2,3,4)] == [second,third,third]
    assert page.locator(".block b").all_text_contents() == chords

    # Non-contiguous selection in reverse order, keyboard copy and paste.
    btn("복사한 구간 지우기").click()
    bar(6).click()
    bar(2).click(modifiers=["Control"])
    bar(3).click()
    page.keyboard.press("Control+c")
    start.click()
    bar(5).click()
    bar(8).click()
    expect(paste).to_be_disabled()
    bar(4).click()
    check_pairs([2,3,6],[4,5,8])
    page.keyboard.press("Meta+v")
    assert [settings(i) for i in (4,5,8)] == [second,third,first]
    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("구간 설정")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    assert [settings(i) for i in (4,5,8)] == [second,third,first]
    expect(page.locator(".sequencePreview")).to_have_count(0)
    page.set_viewport_size({"width":320,"height":890})
    start.tap()
    bar(4).tap()
    bar(1).tap()
    copy.tap()
    bar(7).tap()
    check_pairs([1,4],[7,8])
    assert page.evaluate("document.body.scrollWidth<=innerWidth")
    paste.tap()
    assert [settings(i) for i in (7,8)] == [changed,second]
    assert not errors,errors
    print("PASS: sequence, overflow, overlap, playback, undo/redo, disjoint targets, shortcuts, save, touch")
    browser.close()
