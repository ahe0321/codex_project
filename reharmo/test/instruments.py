"""Run with Chromium and the built app served on port 3000."""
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
    page = browser.new_page(viewport={"width": 1366, "height": 900})
    page.set_default_timeout(4500)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.add_init_script("""
      const connect=AudioNode.prototype.connect
      const start=AudioBufferSourceNode.prototype.start
      window.started=[]
      window.masters=0
      AudioBufferSourceNode.prototype.start=function(...args){
        started.push([this.buffer.length,this.playbackRate.value])
        return start.apply(this,args)
      }
      AudioNode.prototype.connect=function(target,...args){
        if(target===this.context.destination){
          masters++
          const probe=this.context.createAnalyser()
          connect.call(this,probe)
          const values=new Float32Array(probe.fftSize)
          window.peak=()=>{
            probe.getFloatTimeDomainData(values)
            return Math.max(...values.map(Math.abs))
          }
        }
        return connect.call(this,target,...args)
      }
    """)
    page.goto(url)

    def btn(name):
        return page.get_by_role("button",name=name,exact=True)

    def parts():
        return page.locator(".channel select").evaluate_all("els=>els.map(el=>Number(el.value))")

    def instrument(name):
        return page.get_by_label(name+" 악기",exact=True)

    assert parts()==[0,4,33]
    for label in ["멜로디","코드","베이스"]:
        expect(instrument(label).locator("option")).to_have_count(27)
    btn("멜로디 악기 미리 듣기").click()
    page.wait_for_function("window.peak && peak()>.003")
    piano=page.evaluate("started.at(-1)")
    instrument("멜로디").select_option("73")
    page.wait_for_function("peak()>.003")
    flute=page.evaluate("started.at(-1)")
    assert piano!=flute
    assert parts()==[73,4,33]
    instrument("코드").select_option("24")
    page.wait_for_function("peak()>.003")
    btn("재생").click()
    cursor="parseFloat(document.querySelector('.cursor').style.left)"
    page.wait_for_function(cursor+">1")
    count=page.evaluate("masters")
    start=page.evaluate(cursor)
    voices=page.evaluate("started.length")
    instrument("베이스").select_option("38")
    assert page.evaluate("started.length")>voices
    assert page.evaluate("masters")==count
    page.wait_for_function(cursor+">"+str(start+.3))
    btn("정지").click()
    assert parts()==[73,24,38]
    btn("실행 취소").click()
    assert parts()==[73,24,33]
    btn("다시 실행").click()
    assert parts()==[73,24,38]
    btn("프레이즈 저장").click()
    page.locator("dialog input").fill("악기 확인")
    btn("저장").click()
    page.reload()
    btn("프레이즈 목록").click()
    page.locator(".listItem").first.click()
    assert parts()==[73,24,38]
    page.locator('article').first.get_by_text('미리 듣기').click()
    instrument('코드').select_option('48')
    assert parts()==[73,48,38]
    page.locator('.transport .primary').click()
    assert parts()==[73,48,38]
    btn('멜로디 편집').click()
    btn("B4 듣기").click()
    assert page.evaluate("started.at(-1)")==flute
    btn("편집 완료").click()
    page.get_by_role('tab',name='내보내기').click()
    page.get_by_label("멜로디 포함").check()
    with page.expect_download() as job:btn("MIDI 저장").click()
    path=Path(tmp)/"selected.mid"
    job.value.save_as(path)
    script="""import {parseMidi} from 'midi-file';import fs from 'node:fs'
    const data=parseMidi(fs.readFileSync(process.argv[1]))
    console.log(JSON.stringify(data.tracks.flatMap(t=>t.filter(e=>e.type==='programChange').map(e=>e.programNumber))))"""
    assert json.loads(subprocess.check_output(["node","--input-type=module","-e",script,str(path)]))==[73,48,38]
    assert not errors,errors
    print("PASS: signal, instrument audition, live switching, undo/redo, restore, preview, piano roll and MIDI")
    browser.close()
