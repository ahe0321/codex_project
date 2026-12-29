"""Check independent named combinations, capture during playback, and reuse in another song."""
import json
import os
from pathlib import Path
import shutil
from playwright.sync_api import sync_playwright, expect

key = 'rihamo.pairPresets.v1'
bars = json.loads(Path('src/barExamples.json').read_text())['presets'][0]['bars']
source = {'name': '나의 두 마디', 'bars': bars}
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1366, 'height': 930}, has_touch=True)
    page.set_default_timeout(7500)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)[:120]))
    page.add_init_script("""
      const connect=AudioNode.prototype.connect
      AudioNode.prototype.connect=function(target,...args){
        if(target===this.context.destination) window.master=this
        return connect.call(this,target,...args)
      }
    """)
    page.goto(os.environ.get('APP_URL','http://localhost:3000/'))
    dialog = page.locator('dialog')
    def btn(name):
        return page.get_by_role('button',name=name,exact=True)
    def modal(name):
        return dialog.get_by_role('button',name=name,exact=True)
    def field(name):
        return dialog.get_by_label(name,exact=True)
    def library():
        return page.evaluate('k=>JSON.parse(localStorage.getItem(k))', key)
    def phrase():
        return page.evaluate("JSON.parse(localStorage.getItem('rihamo.phrases.v1'))[0].s")
    def silent():
        page.wait_for_function('master.gain.value<.001')

    # Save a different song for the destination, with a different progression and tempo.
    page.locator('article').nth(1).get_by_text('적용',exact=True).click()
    btn('프레이즈 저장').click()
    dialog.locator('input').fill('다른 곡')
    modal('저장').click()
    before = phrase()
    assert before['cs'][0]['r']==2
    page.reload()
    page.evaluate("p=>localStorage.setItem('rihamo.barPresets.v1',JSON.stringify([p]))",source)
    page.get_by_label('템포 (BPM)').fill('200')
    btn('멜로디 프리셋').click()
    modal('조합 비교').click()
    field('끝 마디').select_option('1')
    field('2번 멜로디 프리셋').select_option('wave')
    field('2번 마디 프리셋').select_option(label=source['name'])
    modal('조합 비교 시작').click()
    expect(dialog.locator('.comparePass')).to_have_text('2회차')
    modal('현재 조합 저장').click()
    silent()
    expect(dialog.locator('.pairSummary')).to_contain_text('물결 아르페지오')
    expect(modal('저장')).to_be_disabled()
    modal('다음 마디 설정').click()
    field('조합 프리셋 이름').fill('  여름 후렴  ')
    modal('저장').click()
    original = library()
    assert original == [{'name':'여름 후렴','styleId':'wave','preset':source}]
    modal('1번 조합 저장').click()
    field('조합 프리셋 이름').fill('여름 후렴')
    modal('저장').click()
    expect(modal('덮어쓰기')).to_be_visible()
    modal('취소').click()
    assert library()==original
    field('조합 프리셋 이름').fill('두 번째')
    modal('저장').click()
    assert len(library())==2
    modal('취소').click()
    expect(page.locator('.barDots')).to_have_count(0)

    btn('마디 프리셋').click()
    modal('마디 프리셋 삭제').click()
    modal('삭제').click()
    page.reload()
    btn('프레이즈 목록').click()
    page.locator('.listItem').first.click()
    btn('마디 프리셋').click()
    modal('조합 비교').click()
    modal('저장한 조합').click()
    field('저장한 조합 프리셋').select_option('여름 후렴')
    field('끝 마디').select_option('3')
    expect(dialog.locator('.melChord').first).to_have_text('Dm7')
    expect(dialog.locator('.melLine rect')).to_have_count(24)
    modal('조합 미리 듣기').click()
    expect(dialog.locator('.arrPreview')).to_contain_text('85%')
    modal('원곡 듣기').click()
    expect(dialog.locator('.arrPreview')).to_contain_text('원곡')
    modal('비교에 추가').click()
    silent()
    expect(dialog.locator('.pairTag')).to_have_text('여름 후렴')
    expect(field('3번 멜로디 프리셋')).to_have_value('wave')
    expect(field('3번 마디 프리셋').locator('option:checked')).to_contain_text('나의 두 마디')
    modal('저장한 조합').click()
    field('저장한 조합 프리셋').select_option('여름 후렴')
    modal('조합 적용').click()
    expect(page.locator('.barDots')).to_have_count(3)
    btn('실행 취소').click()
    expect(page.locator('.barDots')).to_have_count(0)
    btn('다시 실행').click()
    btn('프레이즈 저장').click()
    modal('덮어쓰기').click()
    after = phrase()
    assert after['cs']==before['cs'] and after['bpm']==before['bpm']
    assert [n for n in after['notes'] if n['t']>=12]==[n for n in before['notes'] if n['t']>=12]
    assert {n['p']%12 for n in after['notes'] if n['t']<4}<={2,5,9,0}
    for i in range(3):
        bar = bars[i%2]
        assert after['barPatterns'][str(i)]==dict(zip(('chord','bass','drums'),bar['patterns']))
        for t in range(4):
            assert after['barMix'][str(i)][str(t)]=={'program':bar['programs'][t],'volume':bar['volumes'][t]}

    page.set_viewport_size({'width':320,'height':780})
    btn('멜로디 프리셋').tap()
    modal('조합 비교').tap()
    modal('저장한 조합').tap()
    assert dialog.evaluate('d=>d.scrollWidth<=d.clientWidth')
    modal('조합 프리셋 삭제').tap()
    modal('취소').tap()
    assert len(library())==2
    modal('조합 프리셋 삭제').tap()
    modal('삭제').tap()
    assert library()==original
    modal('취소').tap()
    expect(page.locator('.barDots')).to_have_count(3)
    assert not errors, errors
    print('PASS: snapshot during comparison, independent library, cross-song playback, apply, undo, mobile and deletion')
    browser.close()
