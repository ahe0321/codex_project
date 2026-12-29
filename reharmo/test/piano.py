"""Test rendering and editing the piano roll in the built app on port 3000."""
import json
import os
import shutil
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

url = os.environ.get("APP_URL", "http://localhost:3000/")
with sync_playwright() as p, TemporaryDirectory() as tmp:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1440, "height": 940})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.set_default_timeout(3500)
    page.goto(url)

    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def point(t, pitch):
        box = page.locator(f'[data-row="{pitch}"]').bounding_box()
        return (box["x"] + box["width"] * t / 32, box["y"]+box["height"]/2)

    def drag(a, b):
        page.mouse.move(*a)
        page.mouse.down()
        page.mouse.move(*b, steps=7)
        page.mouse.up()

    def check(n, label):
        expect(notes.nth(n)).to_have_attribute("aria-label", label)

    def notes_file(path):
        # Decode the exported file in a fresh process, independent of the browser state.
        script = """import {decode} from './src/audio.js';
        import fs from 'node:fs';
        console.log(JSON.stringify(decode(fs.readFileSync(process.argv[1])).tracks[0]))"""
        return json.loads(subprocess.check_output(["node", "--input-type=module","-e",script,str(path)]))

    notes = page.locator(".rollNote")
    button("멜로디 편집").click()
    expect(notes).to_have_count(39)
    # Change the example without first loading a file.
    drag(point(.25,69), point(.25,70))
    expect(notes.first).to_have_attribute("data-pitch","70")
    page.keyboard.press("Control+z")
    expect(notes.first).to_have_attribute("data-pitch","69")
    button("새 멜로디").click()
    expect(notes).to_have_count(0)
    expect(page.locator("article strong").first).to_have_text("멜로디 없음")
    page.mouse.click(*point(.2,60))
    check(0, "C4 · 0박부터 0.5박")
    expect(page.locator("article strong").first).to_contain_text("100점")
    drag(point(1.1,62),point(2.4,62))
    check(1, "D4 · 1박부터 1.5박")
    drag(point(1.3,62),point(2.3,64))
    check(1, "E4 · 2박부터 1.5박")
    drag(point(3.4,64),point(3.9,64))
    check(1, "E4 · 2박부터 2박")
    page.keyboard.press("ArrowUp")
    check(1, "F4 · 2박부터 2박")
    page.keyboard.press("Shift+ArrowLeft")
    check(1, "F4 · 2박부터 1.5박")
    page.keyboard.press("Delete")
    expect(notes).to_have_count(1)
    expect(page.locator(".block")).to_have_count(8)
    page.keyboard.press("Control+z")
    check(1, "F4 · 2박부터 1.5박")
    page.keyboard.press("Control+y")
    expect(notes).to_have_count(1)
    page.mouse.click(*point(.24,60),button="right")
    expect(notes).to_have_count(0)
    page.get_by_label("입력 눈금").select_option("0.25")
    page.mouse.click(*point(.34,63))
    check(0,"E♭4 · 0.25박부터 0.25박")
    button("지우개").click()
    page.mouse.click(*point(.36,63))
    expect(notes).to_have_count(0)
    button("그리기").click()
    page.mouse.click(*point(.35,60))
    drag(point(1.3,65),point(2.4,65))
    check(1,"F4 · 1.25박부터 1.25박")
    button("재생").click()
    page.wait_for_function("parseFloat(document.querySelector('.cursor').style.left)>1")
    button("정지").click()
    button("편집 완료").click()
    expect(page.locator(".pitch")).to_have_count(2)
    button("프레이즈 저장").click()
    page.locator("dialog input").fill("피아노 롤 확인")
    button("저장").click()
    page.reload()
    button("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    button("멜로디 편집").click()
    check(0,"C4 · 0.25박부터 0.25박")
    check(1,"F4 · 1.25박부터 1.25박")
    page.get_by_role("tab",name="내보내기").click()
    expect(page.get_by_label("멜로디 포함")).to_be_checked()
    with page.expect_download() as wait:
        button("MIDI 저장").click()
    path=Path(tmp)/"edited.mid"
    wait.value.save_as(path)
    track=notes_file(path)
    assert track["name"]=="Melody"
    assert [(a["t"],a["p"],a["d"]) for a in track["notes"]]==[(.25,60,.25),(1.25,65,1.25)]
    button("마디 추가").click()
    expect(page.locator(".block")).to_have_count(9)
    button("실행 취소").click()
    button("한 옥타브 위로").click()
    expect(page.locator('[data-row="60"]')).to_have_count(0)
    button("한 옥타브 아래로").click()
    expect(notes).to_have_count(2)
    button("새 멜로디").click()
    button("프레이즈 저장").click()
    page.locator("dialog input").fill("빈 롤")
    button("저장").click()
    page.reload()
    button("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    expect(page.locator(".rollSurface")).to_be_visible()
    expect(notes).to_have_count(0)
    page=browser.new_page(has_touch=True, is_mobile=True,viewport={"width":390,"height":844})
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(url)
    button("새 멜로디").tap()
    notes=page.locator(".rollNote")
    page.touchscreen.tap(*point(.2,60))
    check(0,"C4 · 0박부터 0.5박")
    button("음표 삭제").tap()
    expect(notes).to_have_count(0)
    for width in [320,360,390,460,700,800,1200]:
        page.set_viewport_size({"width":width,"height":860})
        assert page.evaluate("document.body.scrollWidth<=innerWidth"),width
    assert not errors,errors
    print("PASS: drag, resize, keyboard, undo, erase, play, persist, MIDI pitches and timing, bars, empty state, touch")
    browser.close()
