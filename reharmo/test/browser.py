"""Run with the built app served on port 3000 and Python Playwright installed."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
from tempfile import TemporaryDirectory
import os,shutil
with sync_playwright() as p, TemporaryDirectory() as tmp:
 browser=p.chromium.launch(executable_path=shutil.which('chromium'))
 page=browser.new_page(viewport={'width':1366,'height':940})
 page.set_default_timeout(3500)
 errors=[]
 page.on('pageerror',lambda err: errors.append(str(err)))
 page.on("console",lambda msg:print(msg.text[:250]) if msg.type=='error' else None)
 # Measure the actual signal in parallel with Chromium's output node.
 page.add_init_script("""
 const nativeConnect = AudioNode.prototype.connect;
 AudioNode.prototype.connect = function(target,...rest){
   if(target === this.context.destination){
     const probe = this.context.createAnalyser()
     nativeConnect.call(this,probe)
     const buffer = new Float32Array(probe.fftSize)
     window.readPeak = () => {
       probe.getFloatTimeDomainData(buffer)
       return Math.max(...buffer.map(Math.abs))
     }
   }
   return nativeConnect.call(this,target,...rest)
 }
 """)
 page.goto(os.environ.get('APP_URL','http://localhost:3000/'))
 def btn(name): return page.get_by_role('button',name=name,exact=True)
 def tab(name): page.get_by_role('tab',name=name,exact=True).click()
 def blocks(): return page.locator('.block b').all_inner_texts()
 def stop():
  if page.locator('.transport .primary').inner_text()=='정지':page.locator('.transport .primary').click()
 def capture(name):
  if 'CAPTURES' in os.environ:
   page.screenshot(path=os.environ['CAPTURES']+'/'+name+'.png')
 expect(page.locator('article')).to_have_count(15)
 page.evaluate('document.fonts.ready')
 capture('main')
 orig=blocks()
 btn('재생').click()
 page.wait_for_function("parseFloat(document.querySelector('.cursor').style.left)>1")
 page.wait_for_function('window.readPeak && readPeak() > 0.008')
 print('Web Audio peak',page.evaluate('readPeak()'))
 stop()
 btn('처음으로').click()
 page.locator('article').nth(1).get_by_text('미리 듣기').click()
 assert blocks()[0]=='Dm7'
 stop()
 assert blocks()==orig
 page.locator('article').nth(1).get_by_text('적용',exact=True).click()
 assert blocks()[0]=='Dm7'
 btn('실행 취소').click()
 assert blocks()==orig
 btn('3번 코드 Em7').click()
 page.locator('.choices button').filter(has_text='CM7').click()
 assert blocks()[2]=='CM7'
 stop()
 btn('2박 뒤에서 분할').click()
 assert blocks()[2:4]==['CM7','CM7']
 capture('edit')
 page.keyboard.press('Control+z')
 page.keyboard.press('Control+z')
 assert blocks()==orig
 tab('코드 가공')
 page.locator('details[open] article').first.get_by_text('적용',exact=True).click()
 assert blocks()[2]=='E7'
 btn('실행 취소').click()
 tab('전조')
 page.locator('article').last.get_by_text('적용',exact=True).click()
 assert blocks()[3]=='Bm'
 btn('실행 취소').click()
 btn('프레이즈 저장').click()
 page.locator('dialog input').fill('검증용')
 btn('저장').click()
 btn('프레이즈 목록').click()
 expect(page.locator('dialog')).to_contain_text('검증용')
 with page.expect_download() as wait:btn('전체 백업').click()
 backup=Path(tmp)/'phrases.json'
 wait.value.save_as(backup)
 btn('닫기').click()
 tab('내보내기')
 page.get_by_label('멜로디 포함').check()
 with page.expect_download() as wait:btn('MIDI 저장').click()
 midi=Path(tmp)/'test.mid'
 wait.value.save_as(midi)
 assert midi.read_bytes()[:4]==b'MThd'
 page.locator('input[type=file]').first.set_input_files(midi)
 page.locator('dialog button').filter(has_text='Melody').click()
 expect(page.locator('.source')).to_contain_text('test.mid')
 btn('프레이즈 목록').click()
 page.locator('input[type=file]').last.set_input_files(backup)
 btn('프레이즈 목록').click()
 expect(page.locator('.listItem')).to_have_count(2)
 page.locator('.listItem').first.click()
 assert blocks()==orig
 btn('다크 모드').click()
 capture('dark')
 btn('라이트 모드').click()
 for width in [320,360,390,480,768,845,1024,1090,1180,1280,1600]:
  page.set_viewport_size({'width':width,'height':850})
  assert page.evaluate('document.body.scrollWidth<=window.innerWidth'),width
 page.set_viewport_size({'width':390,'height':844})
 page.evaluate("window.scrollTo(0,0)")
 capture('phone')
 btn('2박 뒤에서 분할').click()
 assert len(blocks())==9
 tab('내보내기')
 expect(page.get_by_role('button',name='MIDI 저장')).to_be_visible()
 assert not errors,errors
 print('PASS: playback, preview, apply, editing, undo, reharmonization, modulation, save, MIDI and backup round-trips, responsive widths')
 browser.close()
