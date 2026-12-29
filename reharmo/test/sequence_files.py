"""Transfer complete sequence snapshots between isolated desktop and mobile profiles."""
import copy
import json
import os
from pathlib import Path
import shutil
import tempfile

from playwright.sync_api import sync_playwright, expect

key = 'rihamo.playlistSequences.v1'
pop, swing, ballad = json.loads(Path('src/barExamples.json').read_text())['presets']
a = {'name': '후렴', 'styleId': 'pop', 'preset': pop}
b = {'name': '엔딩', 'styleId': 'swing', 'preset': swing}
c = {'name': '엔딩', 'styleId': 'ballad', 'preset': ballad}
short = {'name': '리듬 비교', 'pairs': [a, b]}
long = {'name': '후렴 후보', 'pairs': [c, a, dict(b, name='브리지')]}
source = [{'name': '리듬부터', 'lists': [short, long]}, {'name': '후렴부터', 'lists': [long, short]}]
errors = []

with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))

    def fresh(width):
        p = browser.new_page(viewport={'width': width, 'height': 920}, has_touch=True)
        p.on('pageerror', lambda err: errors.append(str(err)[:160]))
        p.set_default_timeout(10000)
        p.goto(os.environ.get('APP_URL', 'http://localhost:3000/'))
        return p

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def field(name):
        return page.locator('dialog').get_by_label(name, exact=True)

    def queue(tab):
        for name in (tab, '조합 비교', '저장한 조합', '여러 목록 이어 듣기'):
            button(name).click()

    def saved():
        return page.evaluate('k=>JSON.parse(localStorage.getItem(k))', key)

    def fits():
        assert page.locator('dialog').evaluate('d=>d.scrollWidth===d.clientWidth')

    def export(name):
        path = Path(folder) / name
        with page.expect_download() as download:
            button('내보내기').click()
        assert download.value.suggested_filename == '리하모-이어-듣기-프리셋.json'
        download.value.save_as(path)
        return path

    def upload(path):
        with page.expect_file_chooser() as chooser:
            button('파일 불러오기').tap()
        chooser.value.set_files(path)

    page = fresh(1366)
    page.evaluate('([k,v])=>localStorage.setItem(k,JSON.stringify(v))', [key, source])
    queue('멜로디 프리셋')
    button('이어 듣기 불러오기').click()
    button('이 프리셋 불러오기').click()
    field('후렴 후보 목록 선택').uncheck()
    button('이어 듣기 파일').click()
    expect(page.locator('.playlistFiles')).to_contain_text('저장한 프리셋만')
    full = export('전체.json')
    data = json.loads(full.read_text())
    assert data == {'format': 'rihamo-playlist-sequences', 'version': 1, 'presets': source}
    expect(field('후렴 후보 목록 선택')).not_to_be_checked()
    button('이어 듣기 파일').click()
    button('전체 해제').click()
    expect(button('내보내기')).to_be_disabled()
    field('후렴부터 선택').check()
    single = export('하나.json')
    assert json.loads(single.read_text())['presets'] == source[1:]
    assert saved() == source
    page.close()

    page = fresh(320)
    assert saved() is None
    page.locator('article').nth(1).get_by_text('적용', exact=True).click()
    page.get_by_label('템포 (BPM)').fill('240')
    queue('마디 프리셋')
    field('끝 마디').select_option('1')
    fits()
    button('이어 듣기 파일').tap()
    expect(button('내보내기')).to_be_disabled()
    upload(full)
    expect(page.locator('.fileRows small').first).to_contain_text('리듬 비교 → 후렴 후보')
    field('리듬부터 선택').uncheck()
    fits()
    assert saved() is None
    button('선택 항목 추가').tap()
    assert saved() == source[1:]
    button('이어 듣기 파일').tap()
    upload(full)
    expect(field('후렴부터 선택')).to_be_disabled()
    button('선택 항목 추가').tap()
    assert saved() == source
    for library in ('barPresets', 'pairPresets', 'pairPlaylists'):
        assert page.evaluate('k=>localStorage.getItem(k)', 'rihamo.' + library + '.v1') is None
    expect(field('끝 마디')).to_have_value('1')
    button('이어 듣기 불러오기').tap()
    button('이 프리셋 불러오기').tap()
    button('자동 비교 시작').tap()
    expect(page.locator('dialog .melChord').first).to_have_text('Dm7')
    order = [(item['name'], pair) for item in source[0]['lists'] for pair in item['pairs']]
    for i, (name, pair) in enumerate(order + order[:1]):
        expect(page.locator('.comparePass')).to_have_text(f'{i+1}회차')
        expect(page.locator('.playingList').first).to_have_text(name)
        expect(page.locator('.autoNow strong').first).to_have_text(pair['name'])
        expect(page.locator('.arrPreview')).to_contain_text(
            {'swing': '77%', 'pop': '85%', 'ballad': '80%'}[pair['styleId']])
    button('자동 비교 정지').tap()
    button('이어 듣기 파일').tap()
    invalid = copy.deepcopy(data)
    invalid['presets'][1]['lists'][1]['pairs'][0]['preset']['bars'][1]['volumes'][0] = -1
    bad = Path(folder) / '오류.json'
    bad.write_text(json.dumps(invalid))
    upload(bad)
    expect(page.locator('.fileError')).to_contain_text('2번째 이어 듣기 프리셋')
    assert saved() == source
    changed = copy.deepcopy(source[0])
    changed['lists'].reverse()
    conflict = Path(folder) / '순서 변경.json'
    conflict.write_text(json.dumps({**data, 'presets': [changed]}))
    upload(conflict)
    expect(field('리듬부터 (2) 선택')).to_be_checked()
    button('선택 항목 추가').tap()
    expected = [{**changed, 'name': '리듬부터 (2)'}, *source]
    assert saved() == expected
    expect(page.locator('.playlistActive strong')).to_have_text('리듬부터')
    button('이어 듣기 파일').tap()
    upload(conflict)
    expect(button('선택 항목 추가')).to_be_disabled()
    page.reload()
    queue('멜로디 프리셋')
    button('이어 듣기 불러오기').tap()
    expect(field('저장한 이어 듣기 프리셋')).to_have_value('리듬부터 (2)')
    expect(page.locator('dialog ol strong')).to_have_text(['후렴 후보', '리듬 비교'])
    assert saved() == expected and not errors, errors
    browser.close()
    print('PASS: sequence files, selective transfer, empty mobile profile, playback, validation, conflicts and reload')
