"""Save playlist order, restore both levels in a different song, and manage snapshots."""
import json
import os
from pathlib import Path
import shutil

from playwright.sync_api import expect, sync_playwright

playlists = 'rihamo.pairPlaylists.v1'
sequences = 'rihamo.playlistSequences.v1'
pop, swing, ballad = json.loads(Path('src/barExamples.json').read_text())['presets']
a = {'name': '후렴', 'styleId': 'pop', 'preset': pop}
b = {'name': '엔딩', 'styleId': 'swing', 'preset': swing}
c = {'name': '엔딩', 'styleId': 'ballad', 'preset': ballad}
long = {'name': '후렴 후보', 'pairs': [c, a, dict(b, name='브리지')]}
short = {'name': '리듬 비교', 'pairs': [a, b]}
source = [long, short, {'name': '제외', 'pairs': [b, a]}]

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1366, 'height': 910}, has_touch=True)
    page.set_default_timeout(10000)
    errors = []
    page.on('pageerror', lambda err: errors.append(str(err)[:160]))
    page.goto(os.environ.get('APP_URL', 'http://localhost:3000/'))
    dialog = page.locator('dialog')

    def read(key):
        return page.evaluate('k=>JSON.parse(localStorage.getItem(k))', key)

    def set_lists(rows):
        page.evaluate('([k,v])=>localStorage.setItem(k, JSON.stringify(v))', [playlists, rows])

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def field(name):
        return dialog.get_by_label(name, exact=True)

    def open_queue(tab):
        for name in (tab, '조합 비교', '저장한 조합', '여러 목록 이어 듣기'):
            button(name).click()

    def fits():
        assert dialog.evaluate('d=>d.clientWidth===d.scrollWidth')

    set_lists(source)
    open_queue('멜로디 프리셋')
    field('시작 마디').select_option('3')
    field('끝 마디').select_option('5')
    field('리듬 비교 목록 선택').check()
    expect(button('이어 듣기 저장')).to_be_disabled()
    expect(button('이어 듣기 불러오기')).to_be_disabled()
    field('후렴 후보 목록 선택').check()
    button('이어 듣기 저장').click()
    expect(dialog.locator('ol strong')).to_have_text(['리듬 비교', '후렴 후보'])
    expect(dialog.locator('ol small').first).to_contain_text('후렴 → 엔딩')
    field('이어 듣기 프리셋 이름').fill('  ')
    expect(button('저장')).to_be_disabled()
    field('이어 듣기 프리셋 이름').fill('  내 순서  ')
    button('저장').click()
    original = {'name': '내 순서', 'lists': [short, long]}
    assert read(sequences) == [original]
    field('리듬 비교 목록 선택').uncheck()
    field('리듬 비교 목록 선택').check()
    expect(dialog.locator('.playlistActive')).to_contain_text('미저장')
    button('이어 듣기 저장').click()
    button('저장').click()
    expect(button('덮어쓰기')).to_be_visible()
    button('취소').click()
    assert read(sequences) == [original]
    field('이어 듣기 프리셋 이름').fill('사본')
    button('저장').click()
    field('제외 목록 선택').check()
    button('이어 듣기 저장').click()
    button('저장').click()
    button('덮어쓰기').click()
    changed = {'name': '사본', 'lists': source}
    assert read(sequences) == [changed, original]
    assert read(playlists) == source
    button('프리셋 닫기').click()
    expect(dialog.locator('input:checked')).to_have_count(0)
    page.keyboard.press('Escape')
    expect(page.locator('.barDots')).to_have_count(0)

    # No original playlist or pair library is needed.
    page.evaluate('k=>localStorage.removeItem(k)', playlists)
    page.reload()
    page.locator('article').nth(1).get_by_text('적용', exact=True).click()
    page.get_by_label('템포 (BPM)').fill('240')
    page.set_viewport_size({'width': 320, 'height': 800})
    open_queue('마디 프리셋')
    field('끝 마디').select_option('1')
    button('이어 듣기 불러오기').tap()
    field('저장한 이어 듣기 프리셋').select_option('내 순서')
    expect(dialog.locator('ol strong')).to_have_text(['리듬 비교', '후렴 후보'])
    fits()
    button('이 프리셋 불러오기').tap()
    expect(field('시작 마디')).to_have_value('1')
    expect(field('끝 마디')).to_have_value('1')
    expect(dialog.locator('.autoList b')).to_have_text(['1', '2'])
    fits()
    button('자동 비교 시작').tap()
    expect(dialog.locator('.melChord').first).to_have_text('Dm7')
    order = [(item['name'], pair) for item in original['lists'] for pair in item['pairs']]
    for i, (name, pair) in enumerate(order + order[:1]):
        expect(dialog.locator('.comparePass')).to_have_text(f'{i+1}회차')
        expect(dialog.locator('.playingList').first).to_have_text(name)
        expect(dialog.locator('.autoNow strong').first).to_have_text(pair['name'])
        expect(dialog.locator('.arrPreview')).to_contain_text(
            {'swing': '77%', 'pop': '85%', 'ballad': '80%'}[pair['styleId']])
    button('자동 비교 정지').tap()
    expect(dialog.locator('.playlistActive strong')).to_have_text('내 순서')
    page.keyboard.press('Escape')
    assert read(playlists) is None and read(sequences) == [changed, original]
    expect(page.locator('.barDots')).to_have_count(0)

    # Same-named playlists in the library must not shadow the saved snapshot.
    collision = [dict(long, name='리듬 비교')]
    set_lists(collision)
    open_queue('멜로디 프리셋')
    button('이어 듣기 불러오기').tap()
    field('저장한 이어 듣기 프리셋').select_option('내 순서')
    button('이 프리셋 불러오기').tap()
    expect(dialog.locator('.autoList small').first).to_contain_text('후렴 → 엔딩')
    button('이어 듣기 불러오기').tap()
    button('이어 듣기 프리셋 삭제').tap()
    button('취소').tap()
    assert read(sequences) == [changed, original]
    button('이어 듣기 프리셋 삭제').tap()
    button('삭제').tap()
    assert read(sequences) == [changed]
    assert read(playlists) == collision
    assert not errors, errors
    browser.close()
    print('PASS: ordered snapshots, overwrite, save as, missing originals, cross-song mobile loop, deletion')
