"""Repeat a sequence by choosing an end bar, a range, or individual targets."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width":1366, "height":900}, has_touch=True)
    page.set_default_timeout(5500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:160]))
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

    def check_plan(summary, targets):
        expect(page.locator(".repeatSummary")).to_have_text(summary)
        pairs = page.locator(".sequencePairs span")
        assert pairs.evaluate_all("els=>els.map(el=>el.innerText.split(/\\s+/).map(Number))") == [
            [1+i%2,j] for i,j in enumerate(targets)]
        expect(btn("반복 붙여넣기")).to_be_enabled()

    fields = ["멜로디 악기", "코드 악기", "베이스 악기", "드럼 키트",
              "멜로디 볼륨", "코드 볼륨", "베이스 볼륨", "드럼 볼륨",
              "코드 패턴", "베이스 패턴", "드럼 패턴"]
    a = ["73","25","34","16","0.85","0","0.64","0.69","arpWave","off","sixteen"]
    b = ["40","0","38","25","0.25","0.55","0","0.31","strumBoth","walking","shuffle"]
    default = settings(3)
    chords = page.locator(".block b").all_text_contents()
    for n, values in enumerate([a,b],1):
        bar(n).click()
        for k,v in zip(fields,values):
            if "볼륨" in k:
                field(k).fill(v)
            else:
                field(k).select_option(v)
    bar(2).click()
    bar(1).click(modifiers=["Shift"])
    btn("선택 복사").click()
    bar(3).click()
    end = field("끝 마디")
    expect(end).to_have_value("4")
    end.select_option("8")
    check_plan("3회",[3,4,5,6,7,8])
    end.select_option("7")
    check_plan("2회 + 1마디",[3,4,5,6,7])
    end.select_option("4")
    expect(btn("붙여넣기")).to_be_enabled()
    end.select_option("8")
    page.keyboard.press("Control+v")
    assert [settings(i) for i in range(3,9)] == [a,b]*3
    btn("실행 취소").click()
    assert all(settings(i) == default for i in range(3,9))
    btn("다시 실행").click()
    assert [settings(i) for i in range(3,9)] == [a,b]*3
    btn("실행 취소").click()

    # A reverse Shift range, including one original bar, while audio is live.
    bar(6).click()
    btn("재생").click()
    bar(2).click(modifiers=["Shift"])
    check_plan("2회 + 1마디",[2,3,4,5,6])
    btn("반복 붙여넣기").click()
    expect(btn("정지")).to_be_visible()
    btn("정지").click()
    assert [settings(i) for i in range(1,9)] == [a,a,b,a,b,a,default,default]
    btn("실행 취소").click()
    assert settings(2) == b
    btn("여러 마디 선택").click()
    for n in [8,3,5,7]:
        bar(n).click()
    check_plan("2회",[3,5,7,8])
    expect(end).to_have_count(0)
    page.keyboard.press("Meta+v")
    assert [settings(i) for i in range(3,9)] == [a,default,b,default,a,b]
    btn("실행 취소").click()

    page.set_viewport_size({"width":320,"height":875})
    bar(4).tap()
    end.select_option("8")
    check_plan("2회 + 1마디",[4,5,6,7,8])
    for w in [1366,1051,845,741,601,390,320]:
        page.set_viewport_size({"width":w,"height":875})
        assert page.evaluate("document.body.scrollWidth<=innerWidth"),w
        assert btn("반복 붙여넣기").evaluate("el=>el.scrollWidth<=el.clientWidth"),w
    btn("반복 붙여넣기").tap()
    assert [settings(i) for i in range(3,9)] == [default,a,b,a,b,a]
    assert page.locator(".block b").all_text_contents() == chords
    page.set_viewport_size({"width":1366,"height":900})
    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("반복 설정 확인")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    assert [settings(i) for i in range(3,9)] == [default,a,b,a,b,a]
    assert not errors,errors
    print("PASS: end selector, full and partial repeats, Shift, gaps, live paste, undo, touch, save")
    browser.close()
