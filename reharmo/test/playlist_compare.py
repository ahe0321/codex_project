"""Play whole saved lists in sequence, including repeated names at a list boundary."""
import json
import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

key = 'rihamo.pairPlaylists.v1'
pop, swing, ballad = json.loads(Path('src/barExamples.json').read_text())['presets']
a = {'name': '후렴', 'styleId': 'pop', 'preset': pop}
b = {'name': '엔딩', 'styleId': 'swing', 'preset': swing}
c = {'name': '엔딩', 'styleId': 'ballad', 'preset': ballad}
lists = [
    {'name': '긴 목록', 'pairs': [c, a, dict(b, name='브리지')]},
    {'name': '짧은 목록', 'pairs': [a, b]},
    {'name': '제외할 목록', 'pairs': [b, a]},
]

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1366, 'height': 910}, has_touch=True)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)[:160]))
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
    page.evaluate('([k,v])=>localStorage.setItem(k,JSON.stringify(v))', [key, lists])
    dialog = page.locator('dialog')

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def field(name):
        return dialog.get_by_label(name, exact=True)

    def library(tab):
        for name in [tab, '조합 비교', '저장한 조합']:
            button(name).click()

    def select():
        field('짧은 목록 목록 선택').check()
        expect(button('자동 비교 시작')).to_be_disabled()
        field('긴 목록 목록 선택').check()
        expect(dialog.locator('.autoList b')).to_have_text(['2', '1', '–'])

    def fits():
        assert dialog.evaluate('d=>d.clientWidth===d.scrollWidth')

    page.get_by_label('템포 (BPM)').fill('240')
    button('새 멜로디').click()
    storage = page.evaluate('JSON.stringify(localStorage)')
    library('멜로디 프리셋')
    button('여러 목록 이어 듣기').click()
    button('전체 선택').click()
    expect(dialog.locator('.autoList b')).to_have_text(['1', '2', '3'])
    button('전체 해제').click()
    select()
    field('시작 마디').select_option('3')
    field('끝 마디').select_option('3')
    button('자동 비교 시작').click()
    sequence = [(row['name'], pair) for row in [lists[1], lists[0]] for pair in row['pairs']]
    for i in range(6):
        title, pair = sequence[i % 5]
        after, next_pair = sequence[(i + 1) % 5]
        expect(dialog.locator('.comparePass')).to_have_text(f'{i+1}회차')
        expect(dialog.locator('.playingList')).to_have_text([title, after])
        expect(dialog.locator('.autoNow strong')).to_have_text([pair['name'], next_pair['name']])
        expect(dialog.locator('.autoNow div').last.locator('small').first).to_have_text(
            '다음 목록' if title != after else '다음 조합')
        expect(dialog.locator('.melLine rect')).to_have_count({'pop':6, 'swing':7, 'ballad':4}[pair['styleId']])
        volume = pair['preset']['bars'][0]['volumes'][0]
        page.wait_for_function(f'Math.abs(buses[0].gain.value-{volume})<.01')
        assert page.evaluate('sessions') == 1
    button('자동 비교 정지').click()
    page.wait_for_function('master.gain.value<.001')
    expect(field('시작 마디')).to_have_value('3')
    expect(field('끝 마디')).to_have_value('3')
    expect(dialog.locator('.autoList b')).to_have_text(['2', '1', '–'])
    button('돌아가기').click()
    expect(button('여러 조합 자동 비교')).to_be_visible()
    button('여러 목록 이어 듣기').click()
    field('짧은 목록 목록 선택').uncheck()
    field('짧은 목록 목록 선택').check()
    button('자동 비교 시작').click()
    expect(dialog.locator('.playingList').first).to_have_text('긴 목록')
    # Simulate a device suspending the audio clock before the fade can render.
    page.evaluate('master.context.suspend()')
    page.keyboard.press('Escape')
    page.wait_for_function('master.gain.value<.001')
    page.evaluate('master.context.resume()')
    page.wait_for_function('master.context.state === "running"')
    assert page.evaluate('master.gain.value') == 0
    assert page.evaluate('JSON.stringify(localStorage)') == storage
    expect(page.locator('.rollNote')).to_have_count(0)
    expect(page.locator('.barDots')).to_have_count(0)

    button('여러 마디 선택').click()
    button('2마디 반주').click()
    button('4마디 반주').click()
    page.set_viewport_size({'width':320, 'height':800})
    library('마디 프리셋')
    fits()
    button('여러 조합 자동 비교').tap()
    button('목록 불러오기').tap()
    button('이 목록 불러오기').tap()
    field('브리지 비교 선택').uncheck()
    button('여러 목록 이어 듣기').tap()
    select()
    fits()
    button('돌아가기').tap()
    expect(field('브리지 비교 선택')).not_to_be_checked()
    button('여러 목록 이어 듣기').tap()
    button('자동 비교 시작').tap()
    expect(dialog.locator('.arrPreview strong').first).to_have_text('3마디 · 원곡')
    expect(dialog.locator('.comparePass')).to_have_text('3회차', timeout=9000)
    expect(dialog.locator('.playingList').first).to_have_text('긴 목록')
    expect(dialog.locator('.arrPreview')).to_contain_text('80%')
    fits()
    button('현재 조합 적용').tap()
    page.wait_for_function('master.gain.value<.001')
    for action, count in [(None, 2), ('실행 취소', 0), ('다시 실행', 2)]:
        if action:
            button(action).click()
        expect(page.locator('.barDots')).to_have_count(count)
        expect(page.locator('.rollNote')).to_have_count(count * 4)
    assert page.evaluate('k=>JSON.parse(localStorage.getItem(k))', key) == lists
    assert not errors, errors
    browser.close()
    print('PASS: multiple playlists, boundaries, same-name snapshots, clock, wrap, restart, mobile gaps, apply, undo')
