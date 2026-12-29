"""Exercise batch selection, history, audio, keyboard, touch and persistence."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1366, "height": 930}, has_touch=True)
    page.set_default_timeout(5500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:150]))
    page.add_init_script("""
      window.masters=0
      const connect=AudioNode.prototype.connect
      AudioNode.prototype.connect=function(target,...args){
        if(target===this.context.destination)window.masters++
        return connect.call(this,target,...args)
      }
    """)
    page.goto(os.environ.get("APP_URL", "http://localhost:3000/"))

    def btn(name):
        return page.get_by_role("button", name=name, exact=True)

    def bar(n):
        return btn(f"{n}마디 반주")

    def field(name):
        return page.get_by_label(name, exact=True)

    def chosen(*numbers):
        expect(page.locator(".selectionCount")).to_have_text(f"{len(numbers)}개 선택")
        for locator in [".barList button[aria-pressed=true]", ".grid .barFocus button"]:
            assert page.locator(locator).all_text_contents() == list(map(str, numbers))

    def settings(n):
        bar(n).click()
        return [field(k).input_value() for k in fields]

    fields = ["멜로디 악기", "코드 악기", "베이스 악기", "드럼 키트",
              "멜로디 볼륨", "코드 볼륨", "베이스 볼륨", "드럼 볼륨",
              "코드 패턴", "베이스 패턴", "드럼 패턴"]
    values = ["73", "25", "34", "16", "0.85", "0", "0.64", "0.69", "arpWave", "off", "sixteen"]
    chords = page.locator(".block b").all_text_contents()
    start, paste = btn("여러 마디 선택"), btn("붙여넣기")
    default = settings(1)
    bar(4).click()
    field("드럼 패턴").select_option("pop")
    field("멜로디 볼륨").fill("0.33")
    previous = settings(4)
    bar(2).click()
    for k,v in zip(fields, values):
        if "볼륨" in k:
            field(k).fill(v)
        else:
            field(k).select_option(v)
    btn("설정 복사").click()
    field("베이스 패턴").select_option("octave")
    changed = settings(2)
    start.click()
    expect(paste).to_be_disabled()
    expect(page.locator(".pasteTracks")).to_contain_text("쉬기")
    chosen()
    bar(5).click()
    bar(3).click(modifiers=["Shift"])
    btn("7마디 선택").click()
    chosen(3,4,5,7)
    bar(3).click()
    chosen(4,5,7)
    bar(3).click()
    paste.click()
    assert [settings(i) for i in range(1,9)] == [default,changed,values,values,values,default,values,default]
    assert page.locator(".block b").all_text_contents() == chords
    # Repeating the same paste must not consume a history entry.
    bar(3).click()
    bar(5).click(modifiers=["Shift"])
    bar(7).click(modifiers=["Control"])
    chosen(3,4,5,7)
    page.keyboard.press("Control+v")
    btn("실행 취소").click()
    assert [settings(i) for i in range(1,9)] == [default,changed,default,previous,default,default,default,default]
    btn("다시 실행").click()
    assert all(settings(i)==values for i in (3,4,5,7))
    start.click()
    btn("전체 선택").click()
    chosen(*range(1,9))
    btn("선택 해제").click()
    chosen()
    expect(paste).to_be_disabled()
    bar(1).click()
    page.keyboard.press("Escape")
    assert settings(1) == default
    btn("재생").click()
    masters = page.evaluate("masters")
    start.click()
    page.keyboard.press("Control+a")
    chosen(*range(1,9))
    page.keyboard.press("Meta+v")
    expect(btn("정지")).to_be_visible()
    assert page.evaluate("masters") == masters
    btn("정지").click()
    assert all(settings(i)==values for i in range(1,9))
    btn("실행 취소").click()
    assert settings(2) == changed

    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("선택한 마디에 붙여넣기")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    assert [settings(i) for i in range(1,9)] == [default,changed,values,values,values,default,values,default]
    bar(3).click()
    btn("설정 복사").click()
    btn("전체 기본").click()
    start.tap()
    for width in [1366,1141,1024,967,845,768,601,390,320]:
        page.set_viewport_size({"width": width,"height":900})
        assert page.evaluate("document.body.scrollWidth<=innerWidth"), width
        assert paste.evaluate("el=>el.clientWidth>=el.scrollWidth"),width
    bar(1).tap()
    bar(8).tap()
    chosen(1,8)
    btn("취소").tap()
    assert settings(8) == default
    start.tap()
    bar(6).tap()
    bar(8).tap()
    paste.tap()
    assert settings(6) == settings(8) == values
    assert settings(1) == default
    assert not errors, errors
    print("PASS: ranges, scattered bars, all, cancel, undo/redo, no-op, save, shortcuts, playback, touch")
    browser.close()
