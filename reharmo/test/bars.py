"""Run against the built app to check per-measure patterns and the live transport."""
import json
import os
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p, TemporaryDirectory() as tmp:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width":1366,"height":900})
    page.set_default_timeout(5000)
    errors = []
    page.on("pageerror",lambda e:errors.append(str(e)))
    page.add_init_script("""
      const connect=AudioNode.prototype.connect
      const start=AudioBufferSourceNode.prototype.start
      window.buses=[]
      window.hits=[]
      window.masters=0
      AudioNode.prototype.connect=function(target,...args){
        if(target===this.context.destination){window.master=this;masters++}
        else if(target===window.master)buses.push(this)
        return connect.call(this,target,...args)
      }
      AudioBufferSourceNode.prototype.start=function(t,...args){
        hits.push(t)
        return start.call(this,t,...args)
      }
    """)
    page.goto(os.environ.get("APP_URL","http://localhost:3000/"))
    def btn(name):
        return page.get_by_role('button',name=name,exact=True)
    def bar(n):
        btn(f"{n}마디 반주").click()
    def check(*values):
        for selector,value in zip((chord,bass,drums),values):
            expect(selector).to_have_value(value)

    chord,bass,drums = [page.get_by_label(k+' 패턴',exact=True) for k in ['코드','베이스','드럼']]
    check("hold","hold","off")
    bar(1)
    check("","","")
    chord.select_option('arpWave')
    assert page.evaluate("new Set(hits).size")==8
    bass.select_option('off')
    expect(btn("베이스 패턴 미리 듣기")).to_be_disabled()
    btn("2마디 선택").click()
    drums.select_option('shuffle')
    bass.select_option('walking')
    check("","walking","shuffle")
    expect(page.locator(".barDots")).to_have_count(2)
    btn("전체 기본").click()
    check("hold","hold","off")
    chord.select_option("strumBoth")
    bar(1)
    check('arpWave','off','')
    bar(2)
    expect(chord.locator('option:checked')).to_contain_text('다운·업 스트로크')
    btn("마디 초기화").click()
    check("","","")
    btn("실행 취소").click()
    check("","walking","shuffle")
    btn("다시 실행").click()
    check("","","")
    btn("실행 취소").click()
    bass.select_option('')
    check("","","shuffle")
    btn('마디 듣기').click()
    expect(btn('마디 정지')).to_be_visible()
    page.wait_for_function("parseFloat(document.querySelector('.cursor').style.left)>13")
    expect(btn('마디 듣기')).to_be_visible()
    assert page.evaluate("parseFloat(document.querySelector('.cursor').style.left)")==12.5
    btn('2박 뒤에서 분할').click()
    check("","","shuffle")
    btn('실행 취소').click()
    btn('프레이즈 저장').click()
    page.locator('dialog input').fill('마디별 반주')
    btn("저장").click()
    page.reload()
    btn('프레이즈 목록').click()
    with page.expect_download() as job:
        btn('전체 백업').click()
    path=Path(tmp)/'saved.json'
    job.value.save_as(path)
    model=json.loads(path.read_text())[0]['s']
    assert model['barPatterns']=={'0':{'chord':'arpWave','bass':'off'},'1':{'drums':'shuffle'}}
    page.locator('.listItem').first.click()
    check("strumBoth","hold","off")
    bar(1)
    check("arpWave","off","")
    bar(2)
    check("","","shuffle")
    page.get_by_role('tab',name='내보내기').click()
    expect(page.get_by_label("드럼 포함")).to_be_checked()
    bar(1)
    btn("재생").click()
    page.wait_for_function("parseFloat(document.querySelector('.cursor').style.left)>1")
    buses,masters=page.evaluate("[buses.length,masters]")
    bar(7)
    chord.select_option('off')
    drums.select_option('rock')
    assert page.evaluate("[buses.length,masters]")==[buses,masters]
    page.wait_for_function("document.querySelector('.barList .now')?.innerText.trim()==='2'")
    expect(page.locator('.drumLane').first.locator('i')).to_have_count(12)
    btn("정지").click()
    check('off','','rock')
    btn('전체 기본').click()
    bass.select_option('double')
    bar(4)
    for w in [1281,1100,1001,845,741,411,390,320]:
        page.set_viewport_size({'width':w,'height':850})
        assert page.evaluate('document.body.scrollWidth<=innerWidth')
        assert bass.evaluate("""el=>{
          const ctx=document.createElement('canvas').getContext('2d')
          const style=getComputedStyle(el)
          ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily
          const width=ctx.measureText(el.selectedOptions[0].textContent).width
          return width+parseFloat(style.paddingLeft)*2+18<=el.clientWidth
        }"""),(w,bass.bounding_box())
    bar(8)
    drums.select_option('house')
    expect(btn('8마디 반주')).to_have_attribute("aria-pressed","true")
    assert not errors,errors
    print("PASS: independent measures, inheritance, reset, audition, split, undo/redo, save, backup, live switching and mobile")
    browser.close()
