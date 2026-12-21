"""Exercise both running proxies with synthetic inputs, without project access."""
import argparse
import json
from pathlib import Path
from urllib.request import Request, urlopen

FIXTURES = Path(__file__).resolve().parents[1] / "tests" / "fixtures"


def compare(cad, editor):
    data = (FIXTURES / "rectangle.json").read_bytes()
    ids = set()
    assets = set()
    for url, prefix, static in [(cad, "/api/v1/cad", "/static/cad"), (editor, "/editor/api/cad", "/static")]:
        req = Request(url + prefix + "/automation/plan/variants", data=data,
                      headers={"Content-Type": "application/json"})
        with urlopen(req, timeout=16) as res:
            result = json.load(res)
        assert result["ok"] and 1 <= len(result["variants"]) <= 3
        ids.add(result["requestId"])
        for f in result["variants"]:
            assert f["schema"] == "vp-floor/1"
            assert f["options"]["count"] == 7 and f["metrics"]["gross"] == 588
            assert f["cores"] and f["doors"] and f["windows"]
        with urlopen(url + static + "/automatic_plan.js", timeout=12) as res:
            assets.add(res.read())
        print(url, len(result["variants"]), "variants in", result["elapsedMs"], "ms")
    assert len(assets) == len(ids) == 1 and b"VPPlan" in assets.pop()


def browser_check(cad):
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=["--enable-gpu"])
        # A fresh browser with the CAD sample never loads a real project.
        page = browser.new_page(viewport={"width": 1440, "height": 880}, locale="de-DE")
        page.set_default_timeout(18000)
        errors, requests = [], []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.on("response", lambda r: requests.append(r.status) if "plan/variants" in r.url else None)
        page.goto(cad + "/cad?sample=1&design=1&view=3d")
        page.locator(".studio-object").first.wait_for()
        page.locator('[data-quick="world"]').hover()
        page.locator('#cad-quick-menu button[data-choice="line"]').click()
        page.locator("#world-panel").wait_for()
        mouse = page.mouse
        mouse.move(590, 440)
        for _ in range(11):
            mouse.wheel(0, 480)
            page.wait_for_timeout(100)
        for x, y in [(250, 620), (450, 280), (875, 465)]:
            mouse.click(x, y)
        page.wait_for_timeout(300)
        page.keyboard.press("Escape")
        for selector, value in [("#line-count", "6"), ("#road-width", "12,000")]:
            page.locator(selector).fill(value)
            page.keyboard.press("Tab")
        page.locator("#line-roof").select_option("flat")
        page.locator(".ap-title").first.wait_for()
        page.locator(".ap-tabs button").first.wait_for()
        assert page.locator(".ap-tabs button").count() > 1
        page.locator(".ap-tabs button").nth(1).click()
        page.locator('.ap-tabs button[aria-pressed=true]').nth(0).wait_for()
        page.locator("#path-done").click()
        page.locator(".ap-operate").first.wait_for()
        assert page.locator(".ap-view [name=level]").count()==0
        page.locator("button[data-space=plan]").click()
        page.locator("#plan-svg .ap-drawing").first.wait_for()
        assert page.locator("#plan-svg .ap-drawing text").count()>2
        page.locator("button[data-space=model]").click()
        page.get_by_text("Gebäudelinie bearbeiten", exact=True).first.click()
        page.locator(".ap-tabs button").first.wait_for()
        count=len(requests)
        page.wait_for_timeout(500)
        assert count==len(requests) and all(s==200 for s in requests), requests
        page.locator("#path-done").click()
        page.wait_for_timeout(400)
        page.reload()
        page.locator(".studio-object").first.wait_for()
        levels=page.locator("#studio-active")
        assert levels.locator("option").count()==6
        levels.select_option(index=2)
        selected=levels.input_value()
        parts=page.locator(f'.ap-parts[data-storey="{selected}"]').first
        parts.locator("summary").first.click()
        parts.locator("details summary").first.wait_for()
        assert all(label in parts.inner_text() for label in ["Wände", "Türen", "Räume", "Treppen und Aufzüge"])
        parts.locator("details summary").first.click()
        parts.locator("button[data-part=space0]").click()
        page.locator("button[data-space=plan]").click()
        page.locator("#plan-svg .ap-drawing").first.wait_for()
        assert page.locator("#plan-svg [data-part=space0]").first.get_attribute("fill")=="#ffcd85"
        assert page.locator("#plan-svg .primitive:has(> .ap-drawing)").get_attribute("data-storey")==selected
        levels.select_option("upper_floor_5")
        page.locator('#plan-svg .primitive[data-storey="upper_floor_5"] > .ap-drawing').wait_for()
        selected=levels.input_value()
        page.locator("button[data-studio-view=split]").click()
        assert page.locator("#plan-svg .ap-drawing").count()==1
        assert not page.locator("#plan-svg .primitive[data-storey]:not([data-storey=upper_floor_5])").count()
        page.locator("button[data-studio-view=model]").click()
        page.reload()
        page.locator(".studio-object").first.wait_for()
        assert levels.input_value()==selected and levels.locator("option").count()==6
        assert not errors, errors
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--cad", default="http://127.0.0.1:8104")
    parser.add_argument("--editor", default="http://127.0.0.1:8100")
    parser.add_argument("--browser", action="store_true")
    args = parser.parse_args()
    compare(args.cad, args.editor)
    if args.browser:
        browser_check(args.cad)
