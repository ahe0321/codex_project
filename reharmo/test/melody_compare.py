"""Check automatic melody preview, sequencing, playback lifecycle and applying one take."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    page = browser.new_page(viewport={'width': 1366, 'height': 920}, has_touch=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)[:180]))
    page.add_init_script("""
      window.sessions = 0
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function(next, ...args) {
        if (next === this.context.destination) {
          window.master = this
          sessions++
        }
        return connect.call(this, next, ...args)
      }
    """)
    page.goto(os.environ.get('APP_URL', 'http://localhost:3000/'))
    dialog = page.locator('dialog')
    notes = page.locator('.rollNote')

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def modal(name):
        return dialog.get_by_role('button', name=name, exact=True)

    def field(name):
        return dialog.get_by_label(name, exact=True)

    def silent():
        page.wait_for_function('master.gain.value<.001')

    def check_pass(number, current, following, count):
        expect(dialog.locator('.comparePass')).to_have_text(f'{number}회차')
        assert dialog.locator('.autoNow strong').all_text_contents() == [current, following]
        expect(dialog.locator('.melLine rect')).to_have_count(count)
        assert page.evaluate('sessions') == 1

    page.get_by_label('템포 (BPM)').fill('240')
    button('멜로디 편집').click()
    before = notes.evaluate_all('els=>els.map(n=>n.getAttribute("aria-label"))')
    storage = page.evaluate('JSON.stringify(localStorage)')
    button('멜로디 프리셋').click()
    modal('자동 비교').click()
    modal('전체 선택').click()
    expect(dialog.locator('input:checked')).to_have_count(6)
    modal('전체 해제').click()
    field('재즈 스윙 비교 선택').check()
    expect(modal('자동 비교 시작')).to_be_disabled()
    field('서정적인 발라드 비교 선택').check()
    field('물결 아르페지오 비교 선택').check()
    field('시작 마디').select_option('3')
    field('끝 마디').select_option('3')
    assert dialog.locator('.autoList b').all_text_contents() == ['2', '–', '3', '1', '–', '–']
    modal('자동 비교 시작').click()
    check_pass(1, '재즈 스윙', '서정적인 발라드', 7)
    check_pass(2, '서정적인 발라드', '물결 아르페지오', 4)
    check_pass(3, '물결 아르페지오', '재즈 스윙', 8)
    check_pass(4, '재즈 스윙', '서정적인 발라드', 7)
    modal('자동 비교 정지').click()
    silent()
    expect(field('시작 마디')).to_have_value('3')
    expect(field('끝 마디')).to_have_value('3')
    expect(dialog.locator('input:checked')).to_have_count(3)
    modal('돌아가기').click()
    expect(modal('재즈 스윙')).to_have_attribute('aria-pressed', 'true')
    modal('자동 비교').click()
    field('서정적인 발라드 비교 선택').uncheck()
    field('끝 마디').select_option('4')
    modal('자동 비교 시작').click()
    expect(dialog.locator('.melLine rect')).to_have_count(14)
    modal('취소').click()
    silent()
    assert notes.evaluate_all('els=>els.map(n=>n.getAttribute("aria-label"))') == before
    assert page.evaluate('JSON.stringify(localStorage)') == storage

    button('새 멜로디').click()
    button('여러 마디 선택').click()
    button('2마디 반주').click()
    button('4마디 반주').click()
    page.set_viewport_size({'width': 320, 'height': 750})
    button('멜로디 프리셋').tap()
    modal('자동 비교').tap()
    field('팝 리프 비교 선택').check()
    field('물결 아르페지오 비교 선택').check()
    assert dialog.evaluate('el=>el.scrollWidth<=el.clientWidth')
    modal('자동 비교 시작').tap()
    expect(dialog.locator('.comparePass')).to_have_text('2회차')
    expect(dialog.locator('.melLine rect')).to_have_count(16)
    assert dialog.evaluate('el=>el.scrollWidth<=el.clientWidth')
    modal('현재 멜로디 적용').tap()
    silent()
    expect(notes).to_have_count(16)
    button('프레이즈 저장').click()
    dialog.locator('input').fill('마디별 멜로디 비교')
    modal('저장').click()
    saved = page.evaluate("JSON.parse(localStorage.getItem('rihamo.phrases.v1'))[0].s")
    assert [n['t'] for n in saved['notes']] == [b + i/2 for b in (4, 12) for i in range(8)]
    button('실행 취소').click()
    expect(notes).to_have_count(0)
    button('멜로디 프리셋').tap()
    modal('자동 비교').tap()
    modal('전체 선택').tap()
    modal('자동 비교 시작').tap()
    page.keyboard.press('Escape')
    silent()
    expect(notes).to_have_count(0)
    assert not errors, errors
    browser.close()
    print('PASS: melody order, wrap, retained selections, stop, cancel, mobile, sparse apply, undo, Escape')
