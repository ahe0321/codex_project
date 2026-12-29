"""Exercise accompaniment controls, solo notes and live Web Audio routing."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

url = os.environ.get("APP_URL", "http://localhost:3000/")
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1366, "height": 900})
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""
        window.masters=0
        window.buses=[]
        window.attacks=[]
        const connect=AudioNode.prototype.connect
        AudioNode.prototype.connect=function(target,...args){
          if(target===this.context.destination){
            window.master=this
            masters++
          } else if(target===window.master){
            buses.push(this)
          }
          return connect.call(this,target,...args)
        }
        const start=AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start=function(at,...args){
          attacks.push(at)
          return start.call(this,at,...args)
        }
    """)
    page.goto(url)

    def btn(name):
        return page.get_by_role("button", name=name, exact=True)

    chord = page.get_by_label("코드 패턴", exact=True)
    bass = page.get_by_label("베이스 패턴", exact=True)

    def check(c, b):
        expect(chord).to_have_value(c)
        expect(bass).to_have_value(b)

    check('hold', 'hold')
    for selector in (chord, bass):
        expect(selector.locator("option")).to_have_count(12)
    chord.select_option("arpWave")
    expect(btn("코드 패턴 정지")).to_be_visible()
    assert page.evaluate("new Set(attacks).size") == 8
    btn("코드 패턴 정지").click()
    page.evaluate('attacks=[]')
    bass.select_option("walking")
    expect(btn("베이스 패턴 정지")).to_be_visible()
    assert page.evaluate("new Set(attacks).size") == 4
    expect(btn("베이스 패턴 미리 듣기")).to_be_visible()
    check("arpWave", "walking")
    btn("코드 패턴 미리 듣기").click()
    btn("재생").click()
    expect(btn("코드 패턴 미리 듣기")).to_be_disabled()
    cursor = "parseFloat(document.querySelector('.cursor').style.left)"
    page.wait_for_function(cursor + ">1")
    pos = page.evaluate(cursor)
    count = page.evaluate("masters")
    page.evaluate("window.original=buses.slice(-5)")
    chord.select_option("strumBoth")
    check("strumBoth", "walking")
    page.wait_for_function("original[1].gain.value<.01")
    assert page.evaluate("original[0].gain.value>.5 && original[2].gain.value>.5")
    bass.select_option("octave")
    page.wait_for_function("original[2].gain.value<.01")
    assert page.evaluate("original[0].gain.value>.5 && buses.at(-2).gain.value>.5")
    assert page.evaluate("masters") == count
    page.wait_for_function(cursor + ">" + str(pos + .5))
    btn("정지").click()
    btn("실행 취소").click()
    check("strumBoth", "walking")
    btn("다시 실행").click()
    check("strumBoth", "octave")
    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("반주 확인")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    check("strumBoth", "octave")
    page.locator("article").first.get_by_text("미리 듣기").click()
    bass.select_option("double")
    page.locator(".transport .primary").click()
    check("strumBoth", "double")
    for w in [1366, 1101, 1024, 830, 390, 320]:
        page.set_viewport_size({"width":w,"height":900})
        assert page.evaluate("document.body.scrollWidth<=innerWidth")
        for selector in (bass, chord):
            assert selector.evaluate("""el=>{
                const ctx=document.createElement('canvas').getContext('2d')
                const style=getComputedStyle(el)
                ctx.font=style.fontSize+' '+style.fontFamily
                const width=ctx.measureText(el.selectedOptions[0].textContent).width
                return width + parseFloat(style.paddingLeft) + 20 <= el.clientWidth
            }"""), (w,selector.input_value(),selector.bounding_box())
    assert not errors, errors
    print("PASS: solo attacks, live track isolation, history, restore, preset preview and layout")
    browser.close()
