"""Saved pairs can rotate on their own without the source bar library."""
import json
import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

arrangements = json.loads(Path('src/barExamples.json').read_text())['presets']
saved = [
    {'name': name, 'styleId': style, 'preset': preset}
    for name, style, preset in zip(('후렴', '스윙', '엔딩'), ('pop', 'swing', 'ballad'), arrangements)
]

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
    page.goto(os.environ.get('APP_URL', 'http://localhost:3000/'))
    page.evaluate("p=>localStorage.setItem('rihamo.pairPresets.v1', JSON.stringify(p))", saved)
    dialog = page.locator('dialog')

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def modal(name):
        return dialog.get_by_role('button', name=name, exact=True)

    def field(name):
        return dialog.get_by_label(name, exact=True)

    def check(cycle, names, notes, gain):
        expect(dialog.locator('.comparePass')).to_have_text(f'{cycle}회차')
        expect(dialog.locator('.autoNow strong')).to_have_text(names)
        expect(dialog.locator('.melLine rect')).to_have_count(notes)
        page.wait_for_function(f'Math.abs(buses[0].gain.value-{gain})<.01')
        assert page.evaluate('sessions') == 1

    page.get_by_label('템포 (BPM)').fill('240')
    button('새 멜로디').click()
    storage = page.evaluate('JSON.stringify(localStorage)')
    button('멜로디 프리셋').click()
    modal('조합 비교').click()
    modal('저장한 조합').click()
    modal('여러 조합 자동 비교').click()
    order = dialog.locator('.autoList b')
    modal('전체 선택').click()
    expect(order).to_have_text(['1', '2', '3'])
    modal('전체 해제').click()
    field('스윙 비교 선택').check()
    expect(modal('자동 비교 시작')).to_be_disabled()
    field('후렴 비교 선택').check()
    expect(order).to_have_text(['2', '1', '–'])
    field('시작 마디').select_option('3')
    field('끝 마디').select_option('3')
    modal('자동 비교 시작').click()
    check(1, ['스윙', '후렴'], 7, .77)
    check(2, ['후렴', '스윙'], 6, .85)
    check(3, ['스윙', '후렴'], 7, .77)
    modal('자동 비교 정지').click()
    page.wait_for_function('master.gain.value<.001')
    expect(field('시작 마디')).to_have_value('3')
    expect(field('끝 마디')).to_have_value('3')
    expect(order).to_have_text(['2', '1', '–'])
    modal('돌아가기').click()
    expect(field('저장한 조합 프리셋')).to_have_value('스윙')
    modal('여러 조합 자동 비교').click()
    field('스윙 비교 선택').uncheck()
    field('엔딩 비교 선택').check()
    modal('자동 비교 시작').click()
    expect(dialog.locator('.autoNow strong')).to_have_text(['후렴', '엔딩'])
    page.keyboard.press('Escape')
    page.wait_for_function('master.gain.value<.001')
    expect(page.locator('.barDots')).to_have_count(0)
    expect(page.locator('.rollNote')).to_have_count(0)
    assert page.evaluate('JSON.stringify(localStorage)') == storage

    button('여러 마디 선택').click()
    button('4마디 반주').click()
    button('2마디 반주').click()
    page.set_viewport_size({'width': 320, 'height': 800})
    button('마디 프리셋').tap()
    modal('조합 비교').tap()
    modal('저장한 조합').tap()
    modal('여러 조합 자동 비교').tap()
    field('엔딩 비교 선택').check()
    field('후렴 비교 선택').check()
    assert dialog.evaluate('d=>d.clientWidth===d.scrollWidth')
    modal('자동 비교 시작').tap()
    expect(dialog.locator('.arrPreview strong').first).to_have_text('3마디 · 원곡')
    expect(dialog.locator('.comparePass')).to_have_text('2회차')
    expect(dialog.locator('.autoNow strong')).to_have_text(['후렴', '엔딩'])
    assert dialog.evaluate('d=>d.clientWidth===d.scrollWidth')
    modal('현재 조합 적용').tap()
    page.wait_for_function('master.gain.value<.001')
    for action, bars in [(None, 2), ('실행 취소', 0), ('다시 실행', 2)]:
        if action:
            button(action).click()
        expect(page.locator('.barDots')).to_have_count(bars)
        expect(page.locator('.rollNote')).to_have_count(bars * 6)
    assert page.evaluate("JSON.parse(localStorage.getItem('rihamo.pairPresets.v1'))") == saved
    assert not errors, errors
    browser.close()
    print('PASS: saved pair selection, loop order, wrap, stop, restart, cancel, mobile, gaps and undo')
