"""Save, edit, restore and audition an ordered comparison playlist on a different song."""
import json
import os
import shutil
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

pair_key = 'rihamo.pairPresets.v1'
list_key = 'rihamo.pairPlaylists.v1'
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
    page.on('pageerror', lambda error: errors.append(str(error)[:180]))
    page.goto(os.environ.get('APP_URL', 'http://localhost:3000/'))
    page.evaluate('([k,v])=>localStorage.setItem(k,JSON.stringify(v))', [pair_key, saved])
    dialog = page.locator('dialog')

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def field(name):
        return dialog.get_by_label(name, exact=True)

    def read(key):
        return page.evaluate('key=>JSON.parse(localStorage.getItem(key))', key)

    def open_queue(tab):
        for name in (tab, '조합 비교', '저장한 조합', '여러 조합 자동 비교'):
            button(name).click()

    def fits():
        assert dialog.evaluate('d=>d.scrollWidth===d.clientWidth')

    open_queue('멜로디 프리셋')
    field('시작 마디').select_option('3')
    field('끝 마디').select_option('5')
    field('스윙 비교 선택').check()
    expect(button('목록 저장')).to_be_disabled()
    expect(button('목록 불러오기')).to_be_disabled()
    field('후렴 비교 선택').check()
    button('목록 저장').click()
    expect(dialog.locator('ol strong')).to_have_text(['스윙', '후렴'])
    field('비교 목록 이름').fill('  ')
    expect(button('저장')).to_be_disabled()
    field('비교 목록 이름').fill('  후렴 후보  ')
    button('저장').click()
    original = {'name': '후렴 후보', 'pairs': [saved[1], saved[0]]}
    assert read(list_key) == [original]
    field('엔딩 비교 선택').check()
    expect(dialog.locator('.playlistActive')).to_contain_text('미저장')
    button('목록 저장').click()
    button('저장').click()
    expect(button('덮어쓰기')).to_be_visible()
    button('취소').click()
    assert read(list_key) == [original]
    field('비교 목록 이름').fill('모두')
    button('저장').click()
    field('스윙 비교 선택').uncheck()
    field('스윙 비교 선택').check()
    button('목록 저장').click()
    button('저장').click()
    button('덮어쓰기').click()
    edited = {'name': '모두', 'pairs': [saved[0], saved[2], saved[1]]}
    assert read(list_key) == [edited, original]
    assert read(pair_key) == saved
    button('목록 닫기').click()
    expect(dialog.locator('input:checked')).to_have_count(0)
    page.keyboard.press('Escape')
    expect(page.locator('.barDots')).to_have_count(0)

    # No original pairs or bar presets are present when the song changes.
    page.evaluate('k=>localStorage.removeItem(k)', pair_key)
    page.reload()
    page.locator('article').nth(1).get_by_text('적용', exact=True).click()
    page.get_by_label('템포 (BPM)').fill('240')
    page.set_viewport_size({'width': 320, 'height': 800})
    open_queue('마디 프리셋')
    field('끝 마디').select_option('1')
    button('목록 불러오기').tap()
    field('저장한 비교 목록').select_option('후렴 후보')
    expect(dialog.locator('ol strong')).to_have_text(['스윙', '후렴'])
    fits()
    button('이 목록 불러오기').tap()
    expect(field('시작 마디')).to_have_value('1')
    expect(field('끝 마디')).to_have_value('1')
    expect(dialog.locator('.autoList span')).to_have_text(['스윙', '후렴'])
    expect(dialog.locator('.autoList b')).to_have_text(['1', '2'])
    fits()
    button('자동 비교 시작').tap()
    expect(dialog.locator('.melChord').first).to_have_text('Dm7')
    for i, names, volume in [(1, ['스윙', '후렴'], '77%'), (2, ['후렴', '스윙'], '85%'),
                             (3, ['스윙', '후렴'], '77%')]:
        expect(dialog.locator('.comparePass')).to_have_text(f'{i}회차')
        expect(dialog.locator('.autoNow strong')).to_have_text(names)
        expect(dialog.locator('.arrPreview')).to_contain_text(volume)
    button('자동 비교 정지').tap()
    expect(dialog.locator('.playlistActive strong')).to_have_text('후렴 후보')
    button('자동 비교 시작').tap()
    button('현재 조합 적용').tap()
    expect(page.locator('.barDots')).to_have_count(1)
    button('실행 취소').click()
    expect(page.locator('.barDots')).to_have_count(0)
    assert read(pair_key) is None
    assert read(list_key) == [edited, original]

    # A same-named individual preset must not silently replace the snapshot.
    collision = dict(saved[2], name='스윙')
    page.evaluate('([k,v])=>localStorage.setItem(k,JSON.stringify(v))', [pair_key, [collision]])
    open_queue('멜로디 프리셋')
    button('목록 불러오기').tap()
    field('저장한 비교 목록').select_option('후렴 후보')
    button('이 목록 불러오기').tap()
    expect(dialog.locator('.autoList small').first).to_contain_text('재즈 스윙')
    button('목록 불러오기').tap()
    button('비교 목록 삭제').tap()
    button('취소').tap()
    assert read(list_key) == [edited, original]
    button('비교 목록 삭제').tap()
    button('삭제').tap()
    assert read(list_key) == [edited]
    assert read(pair_key) == [collision]
    assert not errors, errors
    browser.close()
    print('PASS: playlist save, overwrite, reload, missing pairs, changed song, rotation, undo, deletion')
