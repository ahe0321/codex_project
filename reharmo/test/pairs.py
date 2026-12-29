"""Combined melody and arrangement preview, controller, library and atomic history."""
import json
import os
import shutil
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

saved = json.loads(Path('src/barExamples.json').read_text())['presets'][:2]
saved[0]['name'], saved[1]['name'] = '내 후렴', '내 스윙'

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1366, 'height': 940}, has_touch=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)[:180]))
    page.add_init_script("""
      window.sessions=0
      const connect=AudioNode.prototype.connect
      AudioNode.prototype.connect=function(target,...args){
        if(target===this.context.destination){
          window.master=this
          window.buses=[]
          sessions++
        } else if(target===window.master) buses.push(this)
        return connect.call(this,target,...args)
      }
    """)
    page.goto(os.environ.get('APP_URL','http://localhost:3000/'))
    page.evaluate("p=>localStorage.setItem('rihamo.barPresets.v1',JSON.stringify(p))", saved)
    dialog=page.locator('dialog')
    def button(name):
        return page.get_by_role('button',name=name,exact=True)
    def modal(name):
        return dialog.get_by_role('button',name=name,exact=True)
    def field(name):
        return dialog.get_by_label(name,exact=True)
    def silent():
        page.wait_for_function('master.gain.value<.001')
    def pair(i,style,arrangement):
        field(f'{i}번 멜로디 프리셋').select_option(label=style)
        field(f'{i}번 마디 프리셋').select_option(label=arrangement)
    def check(i,styles,presets,notes,level):
        expect(dialog.locator('.comparePass')).to_have_text(f'{i}회차')
        assert dialog.locator('.autoNow strong').all_text_contents()==styles
        assert dialog.locator('.autoNow span').all_text_contents()==presets
        expect(dialog.locator('.melLine rect')).to_have_count(notes)
        page.wait_for_function(f'Math.abs(buses[0].gain.value-{level})<.01')
        assert page.evaluate('sessions')==1

    page.get_by_label('템포 (BPM)').fill('240')
    button('새 멜로디').click()
    storage=page.evaluate('JSON.stringify(localStorage)')
    button('멜로디 프리셋').click()
    modal('조합 비교').click()
    field('시작 마디').select_option('3')
    field('끝 마디').select_option('3')
    modal('2번 조합 삭제').click()
    expect(modal('조합 비교 시작')).to_be_disabled()
    modal('조합 추가').click()
    pair(1,'재즈 스윙','내 스윙')
    pair(2,'재즈 스윙','내 스윙')
    expect(modal('조합 비교 시작')).to_be_disabled()
    pair(2,'물결 아르페지오','내 후렴')
    modal('2번 조합 위로').click()
    modal('조합 추가').click()
    pair(3,'서정적인 발라드','내 스윙')
    modal('조합 비교 시작').click()
    check(1,['물결 아르페지오','재즈 스윙'],['내 후렴','내 스윙'],8,.85)
    check(2,['재즈 스윙','서정적인 발라드'],['내 스윙','내 스윙'],7,.77)
    check(3,['서정적인 발라드','물결 아르페지오'],['내 스윙','내 후렴'],4,.77)
    check(4,['물결 아르페지오','재즈 스윙'],['내 후렴','내 스윙'],8,.85)
    modal('자동 비교 정지').click()
    silent()
    expect(field('시작 마디')).to_have_value('3')
    expect(field('끝 마디')).to_have_value('3')
    expect(dialog.locator('.pairRow')).to_have_count(3)
    expect(field('1번 멜로디 프리셋')).to_have_value('wave')
    modal('조합 비교 시작').click()
    page.keyboard.press('Escape')
    silent()
    expect(page.locator('.barDots')).to_have_count(0)
    expect(page.locator('.rollNote')).to_have_count(0)
    assert page.evaluate('JSON.stringify(localStorage)')==storage

    button('여러 마디 선택').click()
    button('4마디 반주').click()
    button('2마디 반주').click()
    page.set_viewport_size({'width':320,'height':800})
    button('마디 프리셋').tap()
    modal('조합 비교').tap()
    assert dialog.evaluate('d=>d.clientWidth===d.scrollWidth')
    pair(1,'팝 리프','내 스윙')
    pair(2,'물결 아르페지오','내 후렴')
    modal('조합 비교 시작').tap()
    expect(dialog.locator('.arrPreview strong').first).to_have_text('3마디 · 원곡')
    expect(dialog.locator('.comparePass')).to_have_text('2회차')
    expect(dialog.locator('.melLine rect')).to_have_count(16)
    assert dialog.evaluate('d=>d.clientWidth===d.scrollWidth')
    modal('현재 조합 적용').tap()
    silent()
    for action,number in [(None,2),('실행 취소',0),('다시 실행',2)]:
        if action:
            button(action).click()
        expect(page.locator('.barDots')).to_have_count(number)
        expect(page.locator('.rollNote')).to_have_count(number*8)
    button('프레이즈 저장').click()
    dialog.locator('input').fill('조합 비교')
    modal('저장').click()
    song=page.evaluate("JSON.parse(localStorage.getItem('rihamo.phrases.v1'))[0].s")
    assert [n['t'] for n in song['notes']]==[b+i/2 for b in (4,12) for i in range(8)]
    assert set(song['barMix'])==set(song['barPatterns'])=={'1','3'}
    for index,bar in zip(('1','3'),saved[0]['bars']):
        for t in range(4):
            assert song['barMix'][index][str(t)]=={'program':bar['programs'][t],'volume':bar['volumes'][t]}
        assert song['barPatterns'][index]==dict(zip(('chord','bass','drums'),bar['patterns']))
    assert not errors, errors
    browser.close()
    print('PASS: pair editor, saved presets, live rotation, wrap, cancel, mobile, gaps, atomic apply/undo/redo and save')
