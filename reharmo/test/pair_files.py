"""Download pair presets, import into a separate browser profile and use the snapshots."""
import copy
import json
import os
from pathlib import Path
import shutil
import tempfile
from playwright.sync_api import sync_playwright, expect

key = 'rihamo.pairPresets.v1'
source = json.loads(Path('src/barExamples.json').read_text())['presets'][0]
source['name'] = '두 마디 반주'
source['bars'][1]['volumes'][0] = .36
errors = []

with sync_playwright() as pw, tempfile.TemporaryDirectory() as folder:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))

    def fresh(width):
        page = browser.new_page(viewport={'width':width, 'height':900}, has_touch=True)
        page.on('pageerror',lambda e:errors.append(str(e)[:200]))
        page.set_default_timeout(7500)
        page.goto(os.environ.get('APP_URL','http://localhost:3000/'))
        return page

    def button(name):
        return page.get_by_role('button',name=name,exact=True)

    def modal(name):
        return page.locator('dialog').get_by_role('button',name=name,exact=True)

    def field(name):
        return page.locator('dialog').get_by_label(name,exact=True)

    def saved():
        return page.evaluate('key=>JSON.parse(localStorage.getItem(key))',key)

    def export(filename):
        path=Path(folder)/filename
        with page.expect_download() as download:
            modal('내보내기').click()
        assert download.value.suggested_filename == '리하모-조합-프리셋.json'
        download.value.save_as(path)
        return path

    def upload(path):
        with page.expect_file_chooser() as chooser:
            modal('파일 불러오기').tap()
        chooser.value.set_files(path)

    page=fresh(1366)
    page.evaluate("p=>localStorage.setItem('rihamo.barPresets.v1',JSON.stringify([p]))", source)
    button('멜로디 프리셋').click()
    modal('조합 비교').click()
    for i, label in enumerate(['팝 🎹','산책길'],1):
        modal(f'{i}번 조합 저장').click()
        field('조합 프리셋 이름').fill(label)
        modal('저장').click()
    original=saved()
    assert len(original)==2 and all(row['preset']==source for row in original)
    modal('조합 파일').click()
    full=export('전부.json')
    data=json.loads(full.read_text())
    assert data=={'format':'rihamo-pair-presets','version':1,'presets':original}
    modal('조합 파일').click()
    modal('전체 해제').click()
    expect(modal('내보내기')).to_be_disabled()
    field('팝 🎹 선택').check()
    single=export('하나.json')
    assert json.loads(single.read_text())['presets']==original[1:]
    assert saved()==original
    page.close()

    page=fresh(320)
    assert saved() is None
    button('마디 프리셋').tap()
    modal('조합 비교').tap()
    modal('저장한 조합').tap()
    modal('조합 파일').tap()
    expect(modal('내보내기')).to_be_disabled()
    upload(full)
    field('산책길 선택').uncheck()
    assert saved() is None
    assert page.locator('dialog').evaluate('d=>d.scrollWidth<=d.clientWidth')
    modal('선택 항목 추가').tap()
    assert saved()==original[1:]
    modal('조합 파일').tap()
    upload(full)
    expect(field('팝 🎹 선택')).to_be_disabled()
    modal('선택 항목 추가').tap()
    assert saved()==original
    assert page.evaluate("localStorage.getItem('rihamo.barPresets.v1')") is None

    modal('조합 파일').tap()
    invalid=copy.deepcopy(data)
    invalid['presets'][1]['preset']['bars'][1]['volumes'][1]=-1
    bad=Path(folder)/'오류.json'
    bad.write_text(json.dumps(invalid))
    upload(bad)
    expect(page.locator('.fileError')).to_contain_text('2번째')
    assert saved()==original
    changed=copy.deepcopy(original[0])
    changed['styleId']='wave'
    conflict=Path(folder)/'이름 충돌.json'
    conflict.write_text(json.dumps({**data,'presets':[changed]}))
    upload(conflict)
    expect(field('산책길 (2) 선택')).to_be_checked()
    assert saved()==original
    modal('선택 항목 추가').tap()
    expected=[{**changed,'name':'산책길 (2)'},*original]
    assert saved()==expected
    expect(field('저장한 조합 프리셋')).to_have_value('산책길 (2)')
    modal('조합 파일').tap()
    upload(conflict)
    expect(modal('선택 항목 추가')).to_be_disabled()
    assert saved()==expected
    page.reload()
    button('멜로디 프리셋').tap()
    modal('조합 비교').tap()
    modal('저장한 조합').tap()
    field('끝 마디').select_option('2')
    expect(page.locator('.melLine rect')).to_have_count(16)
    modal('조합 미리 듣기').tap()
    expect(page.locator('.arrPreview')).to_contain_text('36%')
    modal('조합 적용').tap()
    expect(page.locator('.barDots')).to_have_count(2)
    button('실행 취소').tap()
    expect(page.locator('.barDots')).to_have_count(0)
    assert saved()==expected and not errors,errors
    browser.close()
    print('PASS: isolated profiles, full and selective files, duplicates, rename, invalid rows, mobile, playback and undo')
