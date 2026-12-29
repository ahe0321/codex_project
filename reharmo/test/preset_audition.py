"""Compare preset audition audio with normal playback and verify transport isolation."""
import os
import shutil
from playwright.sync_api import expect, sync_playwright

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1366, "height": 920}, has_touch=True)
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:160]))
    page.add_init_script("""
      const bars = [
        {programs:[73,25,34,16], volumes:[.85,.58,.64,.69], patterns:['arpWave','octave','sixteen']},
        {programs:[40,4,38,25], volumes:[.65,0,.5,.31], patterns:['strumPop','off','pop']}
      ]
      localStorage.setItem('rihamo.barPresets.v1',JSON.stringify([
        {name:'두 마디',bars}, {name:'한 마디',bars:bars.slice(0,1)}
      ]))
      localStorage.setItem('rihamo.pastePresets.v1',JSON.stringify([
        {name:'드럼만',fields:['3.program','3.pattern','3.volume']}
      ]))
      // Record sample identity and playback rate per bus, without modifying audio.
      const outputs = new WeakMap(), samples = new Map()
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function(target,...args){
        outputs.set(this,target)
        if(target===this.context.destination) {
          window.master=this
          window.buses=[]
          window.hits=[[],[],[],[]]
        } else if(target===window.master) buses.push(this)
        return connect.call(this,target,...args)
      }
      const start=AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start=function(...args){
        let out=this
        while(out && !buses.includes(out)) out=outputs.get(out)
        if(!samples.has(this.buffer)) samples.set(this.buffer,samples.size)
        if(out) hits[buses.indexOf(out)].push([samples.get(this.buffer),this.playbackRate.value])
        return start.apply(this,args)
      }
      window.levels = list=>list.every((v,i)=>Math.abs(v-buses[i].gain.value)<.01)
    """)
    page.goto(os.environ.get("APP_URL", "http://localhost:3000/"))
    dialog = page.locator("dialog")

    def btn(name):
        return page.get_by_role("button", name=name, exact=True)

    def modal(name):
        return dialog.get_by_role("button", name=name, exact=True)

    def choice(label, value):
        dialog.get_by_label(label, exact=True).select_option(value)

    def preview():
        modal("프리셋 미리 듣기").click()
        page.wait_for_function("document.querySelector('.arrListen progress').value>0")

    def silent():
        page.wait_for_function("master.gain.value<0.001")

    def bar(n):
        btn(f"{n}마디 반주").click()

    def store():
        return page.evaluate("JSON.stringify(localStorage)")

    page.get_by_label("템포 (BPM)").fill("260")
    bar(3)
    cursor = page.locator(".cursor").get_attribute("style")
    original_store = store()
    btn("마디 프리셋").click()
    preview()
    page.wait_for_function('levels([.85,.58,.64,.69])')
    expect(dialog.locator(".arrPreview strong").first).to_have_text("3마디 · 프리셋")
    assert dialog.locator(".arrChord").inner_text() == page.locator(".block b").nth(2).inner_text()
    page.wait_for_function("levels([.65,0,.5,.31])")
    expect(dialog.locator(".arrPreview strong").first).to_have_text("4마디 · 프리셋")
    modal("프리셋 미리 듣기").wait_for()
    silent()
    assert page.locator(".cursor").get_attribute("style") == cursor
    assert store() == original_store
    assert page.locator(".barDots").count() == 0
    preview()
    modal("원곡 듣기").click()
    page.wait_for_function("levels([.8,.6,.6,.72])")
    expect(dialog.locator(".arrPreview strong").first).to_have_text("3마디 · 원곡")
    modal("원곡 정지").click()
    silent()
    choice("시작 마디", "8")
    expect(modal("프리셋 미리 듣기")).to_be_disabled()
    choice("시작 마디","2")
    choice("끝 마디","6")
    preview()
    choice("적용 항목", "드럼만")
    silent()
    preview()
    page.wait_for_function("levels([.8,.6,.6,.69])")
    choice("저장한 마디 프리셋","한 마디")
    silent()
    choice("적용 항목","")
    preview()
    choice("끝 마디","5")
    silent()
    preview()
    modal("파일").click()
    silent()
    page.keyboard.press("Escape")
    assert store() == original_store
    btn("실행 취소").click()
    expect(page.get_by_label("템포 (BPM)")).to_have_value("120")
    btn("다시 실행").click()
    btn("여러 마디 선택").click()
    bar(5)
    bar(3)
    btn("마디 프리셋").click()
    preview()
    page.wait_for_function("levels([.8,.6,.6,.72])")
    expect(dialog.locator(".arrPreview strong").first).to_have_text("4마디 · 원곡")
    page.wait_for_function("levels([.65,0,.5,.31])")
    page.keyboard.press("Escape")
    silent()
    for i in [3,5]:
        expect(btn(f"{i}마디 반주")).to_have_attribute("aria-pressed","true")
    btn("취소").click()
    bar(2)
    btn("재생").click()
    btn("마디 프리셋").click()
    preview()
    modal("취소").click()
    silent()
    expect(btn("재생")).to_be_visible()
    page.set_viewport_size({"width":320,"height":780})
    btn("마디 프리셋").tap()
    choice("저장한 마디 프리셋","한 마디")
    modal("프리셋 미리 듣기").tap()
    assert dialog.evaluate("d=>d.scrollWidth<=d.clientWidth")
    modal("프리셋 미리 듣기").wait_for()
    heard = page.evaluate("hits")
    assert all(heard)
    preview()
    modal("마디에 적용").tap()
    silent()
    expect(page.locator(".barDots")).to_have_count(1)
    btn("마디 듣기").tap()
    btn("마디 정지").wait_for()
    btn("마디 듣기").wait_for()
    assert heard == page.evaluate("hits")
    btn("실행 취소").click()
    expect(page.locator(".barDots")).to_have_count(0)
    assert not errors,errors
    browser.close()
    print("PASS: same Web Audio samples, rates and levels, original, filters, gaps, history, stop, apply, mobile")
