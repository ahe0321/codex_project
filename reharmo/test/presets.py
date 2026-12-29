"""Named paste field presets across clips, reloads, repeat paste and mobile."""
import os
import shutil
from playwright.sync_api import sync_playwright, expect

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=shutil.which("chromium"))
    page = browser.new_page(viewport={"width":1366, "height":950}, has_touch=True)
    page.set_default_timeout(6000)
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)[:140]))
    page.goto(os.environ.get("APP_URL", "http://localhost:3000/"))

    def btn(name):
        return page.get_by_role("button",name=name,exact=True)

    def field(name):
        return page.get_by_label(name,exact=True)

    def bar(n):
        btn(f"{n}마디 반주").click()

    def saved():
        return page.evaluate("JSON.parse(localStorage.getItem('rihamo.pastePresets.v1'))")

    def name_dialog(name):
        btn("프리셋 저장").click()
        expect(field("프리셋 이름")).to_be_focused()
        field("프리셋 이름").fill(name)

    def choose():
        for field_name in ["베이스 볼륨", "드럼 반주 패턴"]:
            field(field_name+" 붙여넣기").check()

    dialog=page.locator("dialog")
    checked=page.locator("#pasteChecklist td input:checked")
    load=btn("리듬 조합 불러오기")
    bar(1)
    field("베이스 볼륨").fill("0.24")
    field("드럼 패턴").select_option("pop")
    btn("설정 복사").click()
    btn("붙여넣기 옵션").click()
    btn("모두 해제").click()
    expect(btn("프리셋 저장")).to_be_disabled()
    choose()
    name_dialog("   ")
    expect(btn("저장")).to_be_disabled()
    field("프리셋 이름").fill("  리듬 조합  ")
    page.keyboard.press("Control+a")
    page.keyboard.press("Control+c")
    page.keyboard.press("Control+v")
    expect(field("프리셋 이름")).to_have_value("  리듬 조합  ")
    page.keyboard.press("Enter")
    expect(load).to_have_attribute("aria-pressed","true")
    assert saved()==[{"name":"리듬 조합","fields":["2.volume","3.pattern"]}]
    field("코드 악기 붙여넣기").check()
    expect(load).to_have_attribute("aria-pressed","false")
    load.click()
    expect(checked).to_have_count(2)
    name_dialog("리듬 조합")
    expect(btn("저장")).to_be_disabled()
    page.keyboard.press("Escape")
    btn("모두 선택").click()
    name_dialog("전체")
    btn("저장").click()
    expect(load).to_have_attribute("aria-pressed","false")
    page.reload()
    bar(1)
    field("베이스 볼륨").fill("0.32")
    field("드럼 패턴").select_option("shuffle")
    field("멜로디 악기").select_option("73")
    bar(2)
    field("베이스 볼륨").fill("0")
    field("드럼 패턴").select_option("sixteen")
    bar(1)
    btn("설정 복사").click()
    bar(4)
    btn("붙여넣기 옵션").click()
    expect(checked).to_have_count(11)
    load.click()
    expect(checked).to_have_count(2)
    expect(field("베이스 볼륨")).to_have_value("0.6")
    expect(field("드럼 패턴")).to_have_value("")
    page.keyboard.press("Control+v")
    expect(field("베이스 볼륨")).to_have_value("0.32")
    expect(field("드럼 패턴")).to_have_value("shuffle")
    expect(field("멜로디 악기")).to_have_value("")
    btn("실행 취소").click()
    expect(field("베이스 볼륨")).to_have_value("0.6")

    bar(1)
    btn("2마디 반주").click(modifiers=["Shift"])
    btn("선택 복사").click()
    bar(4)
    field("끝 마디").select_option("8")
    expect(checked).to_have_count(11)
    load.click()
    btn("반복 붙여넣기").click()
    for n in range(4,9):
        bar(n)
        expect(field("베이스 볼륨")).to_have_value("0" if n%2 else "0.32")
        expect(field("드럼 패턴")).to_have_value("sixteen" if n%2 else "shuffle")
        expect(field("멜로디 악기")).to_have_value("")

    btn("모두 해제").click()
    field("멜로디 전체 선택").check()
    name_dialog("리듬 조합")
    btn("저장").click()
    expect(dialog).to_contain_text("저장된 선택")
    btn("취소").click()
    assert saved()[1]["fields"]==["2.volume","3.pattern"]
    name_dialog("리듬 조합")
    btn("저장").click()
    btn("덮어쓰기").click()
    expect(load).to_have_attribute("aria-pressed","true")
    assert saved()[0]=={"name":"리듬 조합","fields":["0.program","0.volume"]}
    assert len(saved())==2
    page.set_viewport_size({"width":320,"height":870})
    btn("전체 불러오기").tap()
    expect(checked).to_have_count(11)
    load.tap()
    expect(checked).to_have_count(2)
    btn("리듬 조합 삭제").tap()
    btn("취소").tap()
    expect(load).to_be_visible()
    btn("리듬 조합 삭제").tap()
    btn("삭제").tap()
    expect(load).to_have_count(0)
    expect(checked).to_have_count(2)
    assert len(saved())==1
    long_name="가"*40
    name_dialog(long_name)
    btn("저장").tap()
    for w in [320,390,660,741,1366]:
        page.set_viewport_size({"width":w,"height":950})
        assert page.evaluate("document.body.scrollWidth<=innerWidth"),w
        assert page.locator(".presetBar").evaluate("e=>e.scrollWidth<=e.clientWidth"),w

    # A failed storage write must not falsely confirm the change.
    page.evaluate("""()=>{const put=Storage.prototype.setItem
      Storage.prototype.setItem=function(k,v){
        if(k==='rihamo.pastePresets.v1') throw new DOMException('Full','QuotaExceededError')
        return put.call(this,k,v)
      }}""")
    name_dialog("공간 부족")
    btn("저장").click()
    expect(dialog.get_by_role("alert")).to_contain_text("저장하지 못했어요")
    btn("취소").click()
    assert len(saved())==2
    assert not errors,errors
    print("PASS: saved IDs, reload, fresh source, keyboard, repeat, overwrite, delete, mobile and storage errors")
    browser.close()
