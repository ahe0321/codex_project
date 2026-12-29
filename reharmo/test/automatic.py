"""Automatic preset audition on one Web Audio transport and non-destructive melody generation."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width':1366,'height':920})
    page.set_default_timeout(7000)
    errors=[]
    page.on('pageerror', lambda error: errors.append(str(error)[:160]))
    page.add_init_script("""
      const a={programs:[73,25,34,16],volumes:[.85,.58,.64,.69],patterns:['arpWave','octave','sixteen']}
      const b={programs:[40,4,38,25],volumes:[.65,0,.5,.31],patterns:['strumPop','off','pop']}
      const c={programs:[65,4,32,40],volumes:[.37,.4,.55,.44],patterns:['sync','walking','swing']}
      localStorage.setItem('rihamo.barPresets.v1', JSON.stringify([
        {name:'후렴',bars:[a,b]}, {name:'스윙',bars:[c]}, {name:'긴 구간',bars:[b,c,a]}
      ]))
      window.masters=0
      const connect=AudioNode.prototype.connect
      AudioNode.prototype.connect=function(next,...args){
        if(next===this.context.destination){
          window.master=this
          masters++
          window.buses=[]
        } else if (next===window.master) buses.push(this)
        return connect.call(this,next,...args)
      }
    """)
    page.goto(os.environ.get('APP_URL','http://localhost:3000/'))
    dialog=page.locator('dialog')
    def btn(name):
        return page.get_by_role('button',name=name,exact=True)
    def modal(name):
        return dialog.get_by_role('button',name=name,exact=True)
    def field(name):
        return dialog.get_by_label(name,exact=True)
    def silent():
        page.wait_for_function("master.gain.value < .001")
    def check_pass(number, name, following, volume):
        expect(dialog.locator('.comparePass')).to_have_text(f'{number}회차')
        assert dialog.locator('.autoNow strong').all_text_contents()==[name,following]
        page.wait_for_function(f'Math.abs(buses[0].gain.value - {volume})<.01')
        assert page.evaluate('masters')==1

    page.get_by_label('템포 (BPM)').fill('240')
    before=page.evaluate('JSON.stringify(localStorage)')
    btn('마디 프리셋').click()
    modal('자동 비교').click()
    modal('전체 선택').click()
    modal('전체 해제').click()
    field('스윙 비교 선택').check()
    expect(modal('자동 비교 시작')).to_be_disabled()
    field('후렴 비교 선택').check()
    field('시작 마디').select_option('3')
    expect(field('끝 마디')).to_have_value('4')
    assert dialog.locator('.autoList b').all_text_contents()==['2','1','–']
    modal('자동 비교 시작').click()
    check_pass(1,'스윙','후렴',.37)
    check_pass(2,'후렴','스윙',.85)
    page.wait_for_function('Math.abs(buses[0].gain.value-.65)<.01')
    check_pass(3,'스윙','후렴',.37)
    modal('자동 비교 정지').click()
    silent()
    expect(field('스윙 비교 선택')).to_be_checked()
    assert page.evaluate('JSON.stringify(localStorage)')==before
    assert page.locator('.barDots').count()==0
    field('끝 마디').select_option('3')
    modal('자동 비교 시작').click()
    expect(dialog.locator('.comparePass')).to_have_text('2회차')
    modal('현재 프리셋 적용').click()
    silent()
    expect(page.locator('.barDots')).to_have_count(1)
    btn('3마디 반주').click()
    expect(page.get_by_label('멜로디 악기',exact=True)).to_have_value('73')
    btn('실행 취소').click()
    expect(page.locator('.barDots')).to_have_count(0)

    page.reload()
    btn('멜로디 편집').click()
    notes=page.locator('.rollNote')
    original=notes.count()
    btn('멜로디 프리셋').click()
    expect(dialog.locator('.melStyles button')).to_have_count(6)
    modal('원곡 듣기').click()
    modal('멜로디 미리 듣기').click()
    modal('팝 리프').click()
    silent()
    modal('취소').click()
    expect(notes).to_have_count(original)
    btn('새 멜로디').click()
    btn('멜로디 프리셋').click()
    field('시작 마디').select_option('2')
    field('끝 마디').select_option('4')
    modal('물결 아르페지오').click()
    expect(dialog.locator('.melLine rect')).to_have_count(24)
    modal('멜로디 미리 듣기').click()
    modal('멜로디 적용').click()
    silent()
    expect(notes).to_have_count(24)
    btn('실행 취소').click()
    expect(notes).to_have_count(0)
    btn('여러 마디 선택').click()
    btn('4마디 반주').click()
    btn('2마디 반주').click()
    page.set_viewport_size({'width':320,'height':840})
    btn('멜로디 프리셋').click()
    modal('재즈 스윙').click()
    assert dialog.evaluate('el=>el.scrollWidth<=el.clientWidth')
    expect(dialog.locator('.melLine rect')).to_have_count(14)
    modal('멜로디 적용').click()
    expect(notes).to_have_count(14)
    btn('프레이즈 저장').click()
    dialog.locator('input').fill('스윙')
    modal('저장').click()
    saved=page.evaluate("JSON.parse(localStorage.getItem('rihamo.phrases.v1'))[0].s")
    assert {int(n['t']//4) for n in saved['notes']}=={1,3}
    assert not errors, errors
    browser.close()
    print('PASS: auto order, audio continuity, wrap, apply/undo, melodic preview, editing and sparse selection')
