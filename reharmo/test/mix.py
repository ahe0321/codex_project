"""Check the four-part mixer, Web Audio levels, history, backup and MIDI reimport."""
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
    page = browser.new_page(viewport={"width":1366, "height":920})
    page.set_default_timeout(6500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:150]))
    page.add_init_script("""
      const connect=AudioNode.prototype.connect
      window.buses=[]
      window.masters=0
      AudioNode.prototype.connect=function(target,...args){
        if(target===this.context.destination){window.master=this;masters++}
        else if(target===window.master)buses.push(this)
        return connect.call(this,target,...args)
      }
      window.levelsMatch=(expected)=>expected.every((v,i)=>Math.abs(v-buses.slice(-5)[i].gain.value)<.015)
    """)
    page.goto(url)
    def btn(name):
        return page.get_by_role("button",name=name,exact=True)
    def field(name):
        return page.get_by_label(name,exact=True)
    def select(n):
        btn(f"{n}마디 반주").click()
    parts=["멜로디","코드","베이스","드럼"]
    instruments=[field(k+(" 키트" if k=="드럼" else " 악기")) for k in parts]
    volumes=[field(k+" 볼륨") for k in parts]
    def check(programs,levels):
        assert [a.input_value() for a in instruments]==programs
        assert [float(a.input_value()) for a in volumes]==levels
    default=[.8,.6,.6,.72]
    local=[.33,0,.93,.14]
    ids=['73','25','38','40']
    check(['0','4','33','0'],default)
    select(2)
    instruments[3].select_option("40")
    btn("드럼 패턴 정지").click()
    expect(field("드럼 패턴")).to_have_value("")
    btn("전체 기본").click()
    field("드럼 패턴").select_option('pop')
    select(2)
    for i,program in enumerate(ids):
        instruments[i].select_option(program)
        volumes[i].fill(str(local[i]))
    check(ids,local)
    btn("코드 볼륨 기본값 복원").click()
    check(ids,[.33,.6,.93,.14])
    btn("실행 취소").click()
    check(ids,local)
    instruments[0].select_option('')
    check(['',*ids[1:]],local)
    btn("실행 취소").click()
    check(ids,local)
    select(1)
    check(['']*4,default)
    # A continuous drag must only add one history entry.
    box=volumes[1].bounding_box()
    x,y=box["x"],box["y"]+box["height"]/2
    page.mouse.move(x+box['width']*.6,y)
    page.mouse.down()
    page.mouse.move(x+box['width']*.12,y,steps=10)
    page.mouse.up()
    assert float(volumes[1].input_value())<.4
    btn("실행 취소").click()
    check(['']*4,default)
    select(2)
    btn('마디 듣기').click()
    page.wait_for_function('levelsMatch([.33,0,.93,.14])')
    btn('마디 정지').click()
    btn('마디 초기화').click()
    check(['']*4,default)
    btn('실행 취소').click()
    check(ids,local)
    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("마디별 믹스 확인")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    with page.expect_download() as job:btn("전체 백업").click()
    backup=Path(tmp)/"backup.json"
    job.value.save_as(backup)
    data=json.loads(backup.read_text())[0]["s"]["barMix"]
    assert data["1"]=={str(i):{"program":int(ids[i]),"volume":local[i]} for i in range(4)}
    page.locator(".listItem").first.click()
    select(2)
    check(ids,local)
    select(1)
    btn("재생").click()
    count=page.evaluate('masters')
    page.wait_for_function('levelsMatch([.8,.6,.6,.72])')
    page.wait_for_function('levelsMatch([.33,0,.93,.14])')
    page.wait_for_function('levelsMatch([.8,.6,.6,.72])')
    assert page.evaluate('masters')==count
    btn("정지").click()
    page.get_by_role("tab",name="내보내기").click()
    field("멜로디 포함").check()
    with page.expect_download() as job:btn("MIDI 저장").click()
    path=Path(tmp)/"mix.mid"
    job.value.save_as(path)
    script="""import {parseMidi} from 'midi-file';import fs from 'node:fs'
    const data=parseMidi(fs.readFileSync(process.argv[1]))
    console.log(JSON.stringify(data.tracks.slice(1).map(t=>[
      t.filter(e=>e.type==='programChange').map(e=>e.programNumber),
      t.filter(e=>e.type==='controller'&&e.controllerType===7).map(e=>e.value)
    ])))"""
    actual=json.loads(subprocess.check_output(["node","--input-type=module","-e",script,str(path)]))
    assert actual==[[[0,73,0],[102,42,102]],[[4,25,4],[76,0,76]],[[33,38,33],[76,118,76]],[[0,40,0],[91,18,91]]],actual
    page.locator('input[type=file]').first.set_input_files(path)
    expect(page.locator("dialog button").filter(has_text="Melody")).to_have_count(1)
    page.locator("dialog button").filter(has_text="Melody").click()
    expect(page.locator('.source')).to_contain_text('mix.mid')
    instruments[0].select_option('32')
    select(4)
    for w in [1440,1366,1191,1024,768,411,390,320]:
        page.set_viewport_size({"width":w,"height":900})
        assert page.evaluate("document.body.scrollWidth<=innerWidth"),w
        assert instruments[0].evaluate("""el=>{
          const ctx=document.createElement('canvas').getContext('2d')
          const style=getComputedStyle(el)
          ctx.font=style.fontWeight+' '+style.fontSize+' '+style.fontFamily
          return ctx.measureText(el.selectedOptions[0].textContent).width+parseFloat(style.paddingLeft)*2+18<=el.clientWidth
        }"""),(w,instruments[0].bounding_box())
    assert not errors,errors
    print("PASS: four-part per-bar mixer, grouped undo, independent resets, save, CC7 and programs, gain transitions, MIDI reimport and widths")
    browser.close()
