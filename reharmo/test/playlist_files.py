"""Export comparison playlists and restore them in an empty, isolated mobile profile."""
import copy
import json
import os
from pathlib import Path
import shutil
import tempfile
from playwright.sync_api import sync_playwright, expect

key = 'rihamo.pairPlaylists.v1'
bars = json.loads(Path('src/barExamples.json').read_text())['presets']
pairs = [
    {'name': name, 'styleId': style, 'preset': preset}
    for name, style, preset in zip(('산책길 후렴', '늦은 밤의 스윙', '잔잔한 피아노 엔딩'),
                                   ('pop', 'swing', 'ballad'), bars)
]
lists = [
    {'name': '후렴 편곡 후보', 'pairs': [pairs[2], pairs[0], pairs[1]]},
    {'name': '브리지 리듬 비교', 'pairs': [pairs[1], pairs[0]]},
]
errors = []

with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))

    def fresh(width):
        p = browser.new_page(viewport={'width': width, 'height': 910}, has_touch=True)
        p.on('pageerror', lambda e: errors.append(str(e)[:150]))
        p.set_default_timeout(8000)
        p.goto(os.environ.get('APP_URL', 'http://localhost:3000/'))
        return p

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def field(name):
        return page.locator('dialog').get_by_label(name, exact=True)

    def saved():
        return page.evaluate('key=>JSON.parse(localStorage.getItem(key))', key)

    def queue(tab):
        for name in [tab, '조합 비교', '저장한 조합', '여러 조합 자동 비교']:
            button(name).click()

    def fits():
        assert page.locator('dialog').evaluate('d=>d.scrollWidth<=d.clientWidth')

    def export(name):
        target = Path(folder) / name
        with page.expect_download() as download:
            button('내보내기').click()
        assert download.value.suggested_filename == '리하모-자동-비교-목록.json'
        download.value.save_as(target)
        return target

    def upload(path):
        with page.expect_file_chooser() as chooser:
            button('파일 불러오기').tap()
        chooser.value.set_files(path)

    page = fresh(1366)
    page.evaluate('([k,v])=>localStorage.setItem(k,JSON.stringify(v))', [key, lists])
    queue('멜로디 프리셋')
    button('목록 불러오기').click()
    button('이 목록 불러오기').click()
    field('늦은 밤의 스윙 비교 선택').uncheck()
    button('목록 파일').click()
    expect(page.locator('.playlistFiles')).to_contain_text('저장한 목록만')
    fits()
    full = export('전부.json')
    data = json.loads(full.read_text())
    assert data == {'format': 'rihamo-pair-playlists', 'version': 1, 'presets': lists}
    expect(field('늦은 밤의 스윙 비교 선택')).not_to_be_checked()
    button('목록 파일').click()
    button('전체 해제').click()
    expect(button('내보내기')).to_be_disabled()
    field('브리지 리듬 비교 선택').check()
    single = export('하나.json')
    assert json.loads(single.read_text())['presets'] == lists[1:]
    assert saved() == lists
    page.close()

    page = fresh(320)
    assert saved() is None
    page.locator('article').nth(1).get_by_text('적용', exact=True).click()
    page.get_by_label('템포 (BPM)').fill('240')
    queue('마디 프리셋')
    field('끝 마디').select_option('1')
    fits()
    button('목록 파일').tap()
    expect(button('내보내기')).to_be_disabled()
    upload(full)
    field('후렴 편곡 후보 선택').uncheck()
    fits()
    assert saved() is None
    button('선택 항목 추가').tap()
    assert saved() == lists[1:]
    button('목록 파일').tap()
    upload(full)
    expect(field('브리지 리듬 비교 선택')).to_be_disabled()
    button('선택 항목 추가').tap()
    assert saved() == lists
    assert page.evaluate("localStorage.getItem('rihamo.pairPresets.v1')") is None
    assert page.evaluate("localStorage.getItem('rihamo.barPresets.v1')") is None
    expect(field('끝 마디')).to_have_value('1')
    button('목록 불러오기').tap()
    button('이 목록 불러오기').tap()
    button('자동 비교 시작').tap()
    expect(page.locator('dialog .melChord').first).to_have_text('Dm7')
    for cycle, volume in enumerate(('80%', '85%', '77%', '80%')):
        expect(page.locator('.comparePass')).to_have_text(f'{cycle + 1}회차')
        names = [lists[0]['pairs'][i % 3]['name'] for i in (cycle, cycle + 1)]
        expect(page.locator('.autoNow strong')).to_have_text(names)
        expect(page.locator('.arrPreview')).to_contain_text(volume)
    button('자동 비교 정지').tap()
    button('목록 파일').tap()
    invalid = copy.deepcopy(data)
    invalid['presets'][1]['pairs'][1]['preset']['bars'][1]['volumes'][0] = -1
    bad = Path(folder) / '오류.json'
    bad.write_text(json.dumps(invalid))
    upload(bad)
    expect(page.locator('.fileError')).to_contain_text('2번째 비교 목록')
    assert saved() == lists
    reverse = copy.deepcopy(lists[0])
    reverse['pairs'].reverse()
    conflict = Path(folder) / '순서 변경.json'
    conflict.write_text(json.dumps({**data, 'presets': [reverse]}))
    upload(conflict)
    expect(field('후렴 편곡 후보 (2) 선택')).to_be_checked()
    button('선택 항목 추가').tap()
    expected = [{**reverse, 'name': '후렴 편곡 후보 (2)'}, *lists]
    assert saved() == expected
    expect(page.locator('.playlistActive strong')).to_have_text('후렴 편곡 후보')
    button('목록 파일').tap()
    upload(conflict)
    expect(button('선택 항목 추가')).to_be_disabled()
    page.reload()
    queue('멜로디 프리셋')
    button('목록 불러오기').tap()
    expect(field('저장한 비교 목록')).to_have_value('후렴 편곡 후보 (2)')
    expect(page.locator('dialog ol strong')).to_have_text([p['name'] for p in reverse['pairs']])
    assert saved() == expected and not errors, errors
    browser.close()
    print('PASS: full/partial playlist downloads, mobile import, rotation, conflicts, validation and reload')
