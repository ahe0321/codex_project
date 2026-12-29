"""Check bar settings copy and paste in a real browser."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1366, "height": 900})
    page.set_default_timeout(6500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:180]))
    page.add_init_script("""
      const connect=AudioNode.prototype.connect
      window.masters=0
      AudioNode.prototype.connect=function(target,...args){
        if(target===this.context.destination)masters++
        return connect.call(this,target,...args)
      }
    """)
    page.goto(os.environ.get("APP_URL", "http://localhost:3000/"))

    def btn(name):
        return page.get_by_role("button", name=name, exact=True)

    def select(n):
        btn(f"{n}마디 반주").click()

    def field(name):
        return page.get_by_label(name, exact=True)

    parts = ["멜로디", "코드", "베이스", "드럼"]
    instruments = [field(k + " 악기") for k in parts[:3]] + [field("드럼 키트")]
    volumes = [field(k + " 볼륨") for k in parts]
    patterns = [field(k + " 패턴") for k in parts[1:]]

    def settings():
        return ([x.input_value() for x in instruments],
                [float(x.input_value()) for x in volumes],
                [x.input_value() for x in patterns])

    chords = page.locator(".block b").all_text_contents()
    assert len(chords) == 8
    select(1)
    paste = btn("붙여넣기")
    expect(paste).to_be_disabled()
    initial = settings()
    for x, program in zip(instruments, ["73", "0", "34", "16"]):
        x.select_option(program)
    for x, volume in zip(volumes, ["0.82", "0", "0.47", "0.54"]):
        x.fill(volume)
    for x, pattern in zip(patterns, ["arpWave", "off", "sixteen"]):
        x.select_option(pattern)
    expected = settings()
    btn("설정 복사").click()
    expect(paste).to_be_enabled()
    expect(paste).to_contain_text("1마디에서")
    volumes[0].fill("0.25")
    select(3)
    assert settings() == initial
    patterns[1].select_option("walking")
    prior = settings()
    paste.click()
    assert settings() == expected
    paste.click()
    btn("실행 취소").click()
    assert settings() == prior
    btn("다시 실행").click()
    assert settings() == expected
    select(1)
    assert settings()[1][0] == 0.25
    select(4)
    page.keyboard.press("Control+v")
    assert settings() == expected
    select(1)
    page.keyboard.press("Control+c")
    updated = settings()
    select(5)
    btn("재생").click()
    masters = page.evaluate("masters")
    paste.click()
    assert settings() == updated
    expect(btn("정지")).to_be_visible()
    assert page.evaluate("masters") == masters
    btn("정지").click()
    assert page.locator(".block b").all_text_contents() == chords
    select(6)
    page.keyboard.press("Meta+c")
    select(5)
    page.keyboard.press("Meta+v")
    assert settings() == initial
    btn("실행 취소").click()
    assert settings() == updated

    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("설정 복사 확인")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    select(3)
    expect(paste).to_be_disabled()
    assert settings() == expected
    select(5)
    assert settings() == updated
    btn("설정 복사").click()
    for w in [1200, 845, 768, 601, 390, 320]:
        page.set_viewport_size({"width": w, "height": 900})
        assert page.evaluate("document.body.scrollWidth<=innerWidth"), w
        for name in ["설정 복사", "붙여넣기", "마디 듣기", "마디 초기화"]:
            expect(btn(name)).to_be_in_viewport(ratio=0.99)
    select(8)
    paste.click()
    assert settings() == updated
    assert not errors, errors
    print("PASS: snapshot, repeated paste, undo, shortcuts, live playback, save and mobile")
    browser.close()
