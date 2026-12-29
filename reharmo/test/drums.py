"""Run with the built app and Playwright Chromium."""
import os
from pathlib import Path
import shutil
import subprocess
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect

url = os.environ.get("APP_URL", "http://localhost:3000/")
with sync_playwright() as p, TemporaryDirectory() as tmp:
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
            const probe=this.context.createAnalyser()
            connect.call(this,probe)
            const values=new Float32Array(probe.fftSize)
            window.peak=()=>{
                probe.getFloatTimeDomainData(values)
                return Math.max(...values.map(Math.abs))
            }
          } else if(target===window.master){
            buses.push(this)
          }
          return connect.call(this,target,...args)
        }
        const start=AudioBufferSourceNode.prototype.start
        AudioBufferSourceNode.prototype.start=function(at,...args){
          attacks.push([at,this.buffer.length,this.playbackRate.value])
          return start.call(this,at,...args)
        }
    """)
    page.goto(url)
    def btn(name):
        return page.get_by_role("button", name=name, exact=True)
    def label(name):
        return page.get_by_label(name, exact=True)

    pattern = label("드럼 패턴")
    kit = label("드럼 키트")
    expect(pattern).to_have_value('off')
    expect(pattern.locator("option")).to_have_count(17)
    expect(kit.locator("option")).to_have_count(5)
    expect(btn("드럼 패턴 미리 듣기")).to_be_disabled()
    pattern.select_option('pop')
    signatures = set()
    for key in ['0','25','16','24','40']:
        if key!='0':
            page.evaluate("attacks=[]")
            kit.select_option(key)
        expect(btn("드럼 패턴 정지")).to_be_visible()
        page.wait_for_function("peak()>.015")
        signatures.add(page.evaluate("JSON.stringify(attacks.map(hit=>hit.slice(1)))"))
        assert page.evaluate("new Set(attacks.map(hit=>hit[0])).size")==8
    assert len(signatures)==5
    pattern.select_option('swing')
    expect(page.locator(".drumLane").first.locator("i")).to_have_count(12)
    page.wait_for_function("document.querySelectorAll('.drumLane .current').length===3")
    btn("드럼 패턴 정지").click()
    btn("드럼 패턴 미리 듣기").click()
    expect(btn("드럼 패턴 미리 듣기")).to_be_visible()
    label("메트로놈").check()
    btn("재생").click()
    page.wait_for_function("document.querySelectorAll('.drumLane .current').length>=3")
    page.evaluate("window.orig=buses.slice(-5)")
    count=page.evaluate("masters")
    pattern.select_option('house')
    page.wait_for_function("orig[3].gain.value<.01")
    kit.select_option('25')
    label("드럼 볼륨").fill("0")
    page.wait_for_function("buses.at(-1).gain.value<.01")
    label("드럼 볼륨").fill("0.66")
    page.wait_for_function("buses.at(-1).gain.value>.63")
    pattern.select_option('off')
    expect(btn("정지")).to_be_visible()
    pattern.select_option('shuffle')
    assert page.evaluate("masters")==count
    assert page.evaluate("[0,1,2,4].every(i=>orig[i].gain.value>.4)")
    btn("정지").click()
    btn("실행 취소").click()
    expect(pattern).to_have_value("off")
    btn("다시 실행").click()
    expect(pattern).to_have_value("shuffle")
    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("드럼 테스트")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    expect(pattern).to_have_value("shuffle")
    expect(kit).to_have_value('25')
    page.get_by_role('tab',name='내보내기').click()
    for include in [True,False]:
        label('드럼 포함').set_checked(include)
        with page.expect_download() as job:
            btn("MIDI 저장").click()
        path=Path(tmp)/"drums.mid"
        job.value.save_as(path)
        script="""import {parseMidi} from 'midi-file';import fs from 'node:fs'
        const data=parseMidi(fs.readFileSync(process.argv[1]))
        console.log(data.tracks.some(t=>t.some(e=>e.channel===9&&e.type==='noteOn')))"""
        result=subprocess.check_output(["node","--input-type=module","-e",script,str(path)])
        assert (result.strip()==b'true')==include
    for w in [1281,1024,1001,780,390,320]:
        page.set_viewport_size({"width":w,"height":900})
        assert page.evaluate("document.body.scrollWidth<=innerWidth")
    assert not errors,errors
    print("PASS: all kit signals, previews, clock, live mute, kit and groove changes, history, save, MIDI, widths")
    browser.close()
