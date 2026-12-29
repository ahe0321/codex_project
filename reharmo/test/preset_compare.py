"""Verify continuous A/B playback in Chromium, including a switch at the loop seam."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width": 1366, "height": 940}, has_touch=True)
    page.set_default_timeout(6500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:120]))
    page.add_init_script("""
      const a = {programs:[73,25,34,16],volumes:[.85,.58,.64,.69],patterns:['arpWave','octave','sixteen']}
      const b = {programs:[40,4,38,25],volumes:[.65,0,.5,.31],patterns:['strumPop','off','pop']}
      const c = {programs:[65,4,32,40],volumes:[.37,.4,.55,.44],patterns:['sync','walking','swing']}
      localStorage.setItem('rihamo.barPresets.v1', JSON.stringify([
        {name:'후렴',bars:[a,b]}, {name:'스윙',bars:[c]}, {name:'긴 구간',bars:[b,c,a]}
      ]))
      localStorage.setItem('rihamo.pastePresets.v1',JSON.stringify([{name:'드럼만',fields:['3.volume','3.pattern','3.program']}]))
      window.masters=0
      const connect = AudioNode.prototype.connect
      const edges = new WeakMap()
      AudioNode.prototype.connect=function(next,...args) {
        edges.set(this,next)
        if(next===this.context.destination) {
          window.master=this
          masters++
          window.buses=[]
          window.attacks=[]
        } else if(next===window.master) buses.push(this)
        return connect.call(this,next,...args)
      }
      const start=AudioBufferSourceNode.prototype.start, stop=AudioBufferSourceNode.prototype.stop
      const records=new WeakMap()
      AudioBufferSourceNode.prototype.start=function(at,...rest) {
        let bus=this
        while(bus && !buses.includes(bus))bus=edges.get(bus)
        const record={at,bus,stop:Infinity}
        records.set(this,record)
        attacks.push(record)
        return start.call(this,at,...rest)
      }
      AudioBufferSourceNode.prototype.stop=function(at) {
        const record=records.get(this)
        if(record) record.stop=at
        return stop.call(this,at)
      }
      window.currentLevels=()=>buses.map(b=>b.gain.value).filter(v=>v>.002).sort((a,b)=>a-b)
      window.matches=levels=>{
        const actual=currentLevels()
        return actual.length===levels.length && levels.every((x,i)=>Math.abs(actual[i]-x)<.01)
      }
    """)
    page.goto(os.environ.get("APP_URL", "http://localhost:3000/"))
    dialog = page.locator("dialog")
    def button(name):
        return page.get_by_role("button", name=name, exact=True)
    def modal(name):
        return dialog.get_by_role("button", name=name, exact=True)
    def field(name):
        return dialog.get_by_label(name, exact=True)
    def bar(n):
        button(f"{n}마디 반주").click()
    def silent():
        page.wait_for_function("master.gain.value<.001")
    def active(name):
        expect(modal(name)).to_have_attribute("aria-pressed","true")
    def check_range():
        expect(field("시작 마디")).to_have_value("3")
        expect(field("끝 마디")).to_have_value("4")
        assert page.evaluate("masters") == 1

    page.get_by_label("템포 (BPM)").fill("240")
    bar(3)
    before = page.evaluate("JSON.stringify(localStorage)")
    cursor = page.locator(".cursor").get_attribute("style")
    button("마디 프리셋").click()
    modal("반복 비교").click()
    active("후렴")
    page.wait_for_function("matches([.45,.58,.64,.69,.85])")
    page.wait_for_function("matches([.31,.45,.50,.65])")
    expect(dialog.locator(".comparePass")).to_have_text("2회차")
    page.wait_for_function("matches([.45,.58,.64,.69,.85])")
    page.wait_for_function("document.querySelector('progress').value>.12")
    modal("스윙").click()
    active("스윙")
    check_range()
    page.wait_for_function("matches([.37,.4,.44,.45,.55])")
    assert page.locator("progress").evaluate("el=>el.value") > .12
    modal("원곡 듣기").click()
    page.wait_for_function("matches([.45,.6,.6,.72,.8])")
    modal("프리셋 듣기").click()
    page.wait_for_function("matches([.37,.4,.44,.45,.55])")
    modal("다음 프리셋").click()
    active("긴 구간")
    check_range()
    expect(dialog).to_contain_text("앞 2개 마디")
    modal("이전 프리셋").click()
    active("스윙")
    field("적용 항목").select_option("드럼만")
    page.wait_for_function("matches([.44,.45,.6,.6,.8])")
    field("저장한 마디 프리셋").select_option("후렴")
    active("후렴")
    check_range()
    modal("반복 정지").click()
    silent()
    modal("취소").click()
    assert page.locator(".cursor").get_attribute("style")==cursor
    assert page.evaluate("JSON.stringify(localStorage)")==before
    assert page.locator(".barDots").count()==0

    # Switch from one instrument to another after the next downbeat was
    # scheduled. Check actual Web Audio stop times against that downbeat.
    bar(8)
    button("마디 프리셋").click()
    field("저장한 마디 프리셋").select_option("스윙")
    modal("반복 비교").click()
    page.wait_for_function("attacks.length>0")
    page.evaluate("""async () => {
      const seam=attacks[0].at+1
      window.seam=seam
      while (master.context.currentTime < seam-.085) await new Promise(res=>setTimeout(res,4))
      document.querySelector('.quickPresets div button').click()
    }""")
    active("후렴")
    expect(dialog.locator(".comparePass")).to_have_text("2회차")
    page.wait_for_function("matches([.45,.58,.64,.69,.85])")
    result = page.evaluate("""()=>{
      const old=attacks.filter(a=>a.bus===buses[0] && Math.abs(a.at-seam)<.002)
      const fresh=attacks.filter(a=>a.bus===buses[5] && Math.abs(a.at-seam)<.002)
      return [old.length,old.every(a=>a.stop<=a.at),fresh.some(a=>a.stop>a.at)]
    }""")
    assert result[0] and result[1] and result[2], result
    modal("마디에 적용").click()
    silent()
    expect(page.get_by_label("멜로디 악기",exact=True)).to_have_value("73")
    expect(page.locator(".barDots")).to_have_count(1)
    button("실행 취소").click()
    expect(page.locator(".barDots")).to_have_count(0)

    page.set_viewport_size({"width":320,"height":830})
    button("여러 마디 선택").tap()
    bar(6)
    bar(4)
    button("마디 프리셋").tap()
    modal("반복 비교").tap()
    modal("스윙").tap()
    expect(dialog.locator(".arrPreview strong").first).to_have_text("5마디 · 원곡")
    expect(dialog.locator(".arrPreview strong").first).to_have_text("6마디 · 프리셋")
    assert dialog.evaluate("el=>el.scrollWidth<=el.clientWidth")
    page.keyboard.press("Escape")
    silent()
    for n in [4,6]:
        expect(button(f"{n}마디 반주")).to_have_attribute("aria-pressed","true")
    assert not errors, errors
    browser.close()
    print("PASS: phase, loop seam, channel volume, A/B, preset length, filters, apply, mobile, gaps and Escape")
