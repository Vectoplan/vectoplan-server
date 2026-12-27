"""00.05: exercise District via both proxies and the project-bound design round trip."""
from contextlib import ExitStack
from copy import deepcopy
import argparse
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import test_model_quantities as costs
from test_project_roundtrip import APP, CORE, CAD, SCENE, SOURCE, clients, design, serve
from test_quantity_roundtrip import QTY

SERVICES = Path(__file__).resolve().parents[1] / "services"
ROUTES = {"automatic-plan":"/api/v1/variants", "cad":"/api/v1/cad/automation/plan/variants",
          "editor":"/editor/api/cad/automation/plan/variants"}


def fixture(name):
    path = SERVICES / "vectoplan-automatic-plan/tests/district/fixtures" / (name+".json")
    return json.loads(path.read_text("utf-8"))


def post(urls, name, data, status=200, *, timeout=18):
    body = data if isinstance(data, bytes) else json.dumps(data).encode()
    req = Request(urls[name]+ROUTES[name], data=body, headers={"Content-Type":"application/json"})
    try:
        response = urlopen(req, timeout=timeout)
    except HTTPError as exc:
        response = exc
    with response:
        result = json.load(response)
        assert response.status == status and response.headers.get("Cache-Control") == "no-store", (
            name, response.status, result.get("error"))
        return result


def browser_test(urls, query, selected):
    """Use a minimal local host for the real mirrored dialog, preview reader and HTTP transport."""
    from playwright.sync_api import sync_playwright, expect
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=os.environ.get("VP_CHROMIUM"))
        summaries = []
        for name in ("cad", "editor"):
            assets = SERVICES / ("vectoplan-"+name) / ("static/cad" if name == "cad" else "static")
            page = browser.new_page(locale="de-DE")
            page.set_default_timeout(16000)
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.route("**/district-test", lambda route: route.fulfill(content_type="text/html", body="<main></main>"))
            page.goto(urls[name]+"/district-test")
            for file in ("site_dialog.js","district/preview.js","district/dialog.js","drafting.js"):
                page.add_script_tag(path=str(assets/file))
            page.add_style_tag(path=str(assets/"district/dialog.css"))
            page.evaluate("""([url,editor])=>{
                window.rev=0;window.applied=[];
                const host=document.querySelector("main");
                VPDraft.mount({root:host,host,editor,locked:()=>false,rows:()=>[],
                  level:()=>"eg",floors:()=>[{id:"eg",elevationMm:0}],surface:()=>false,
                  planUrl:url,districtRevision:()=>rev,districtStudy:()=>applied[0],
                  applyDistrict:v=>applied.push(v)
                })
            }""", [ROUTES[name],name=="editor"])
            page.locator("button.vp-district").click()
            page.locator("button.vp-d-open").click()
            dialog = page.locator("dialog.vp-d-dialog")
            status = dialog.locator("[role=status]")
            box = dialog.locator("textarea")
            box.fill(json.dumps(fixture("bridge-garage")))
            dialog.locator("[data-check]").click()
            expect(status).to_contain_text("2 Konflikte", timeout=14000)
            expect(status).to_contain_text("1 offene Prüfung")
            summary = dialog.locator("[data-summary]").inner_text()
            assert all(text in summary for text in ("bridge", "og1", "gesperrt", "Station 18000 mm",
                       "1550 mm", "2100 mm", "RAMP_MANOEUVRE", "36 m² Kontakt", "2.928 m²"))
            summaries.append(summary)
            level = dialog.get_by_label("Geprüftes Geschoss")
            assert level.input_value()=="og1" and dialog.locator("svg path").count()==4
            level.select_option("eg")
            assert dialog.locator("svg path").count()==3
            assert not dialog.locator("[data-apply]").is_visible()
            box.fill(json.dumps(query))
            dialog.locator("[data-search]").click()
            expect(status).to_contain_text("3 Varianten", timeout=16000)
            apply = dialog.locator("[data-apply]")
            assert apply.is_disabled()
            dialog.locator("[data-choices] button").last.click()
            assert dialog.locator("svg path").last.get_attribute("d").count("M")==2
            dialog.locator("[data-undo]").click()
            assert apply.is_disabled()
            dialog.locator("[data-redo]").click()
            assert apply.is_enabled()
            if name == "cad":
                page.evaluate("rev=1")
                apply.click()
                expect(status).to_contain_text("geändert")
                assert not page.evaluate("applied")
                page.evaluate("rev=0")
                dialog.locator("[data-close]").click()
                page.locator("button.vp-d-open").click()
                box.fill(json.dumps(query))
                dialog.locator("[data-search]").click()
                dialog.locator("[data-choices] button").last.click()
            apply.click()
            expect(dialog).to_have_count(0, timeout=14000)
            assert page.evaluate("applied") == [selected]
            page.locator("button.vp-d-open").click()
            expect(status).to_contain_text("Berechnet")
            assert selected["model"]["id"] in dialog.locator("[data-summary]").inner_text()
            assert not errors, errors
            page.close()
        browser.close()
        assert summaries[0] == summaries[1]
        print("OK  Chromium: same bridge report, explicit choice, undo/redo, stale refusal and reopen", flush=True)


def exercise(urls, keys, folder, browser):
    call, login = clients(urls,keys)
    owner, reader = login("owner"), login("reader")
    def current():
        return call("cad", CAD, owner["cad"])[1]
    def quantities():
        report = call("core", QTY, {"X-Service-API-Key":keys["core"]})[1]
        rows = {r["id"]:r for r in report["rows"]}
        assert len(rows)==len(report["rows"]) and "cad/"+SOURCE in rows, (list(rows), report["issues"])
        return rows
    def published(n, expected):
        item = json.loads((folder/"published").read_text("utf-8"))
        assert item["sequence"] == item["version"] == n and item["model"] == expected
        assert current()["revision"] == n and current()["model"] == expected

    zero = current()
    bridge = fixture("bridge-garage")
    reference = post(urls,"automatic-plan",bridge)
    row, = reference["variants"]
    assert row["geometry"]["floorAreasM2"] == [720,768,720,720]
    assert row["envelope"]["totals"]["contactM2"] == 36
    assert [part["id"] for part in row["parts"] if part["locked"]] == ["bridge"]
    query = dict(fixture("search"),baseRevision=0)
    generated = post(urls,"automatic-plan",query)
    courtyard = generated["variants"][-1]
    assert courtyard["family"] == "court" and courtyard["model"]["buildings"][0]["parts"][0]["footprint"]["holes"]
    selected = {k:query[k] for k in ("schema","runId","baseRevision","site","frame","rules")}
    selected.update(operation="check",parking={"target":query["parking"]["target"]},model=courtyard["model"])
    site = dict(schema="vp-site/1", mode="area", kind="office", divide=False, rules=dict(parking=0),
                buildingCount=1,points=[[0,0],[100000,0],[100000,85000],[0,85000]])
    house = fixture("legacy-house")
    outline, = house["linework"]
    body = house["bodies"][0]["body"]
    legacy = dict(schema="vp-site-check/1", mode="area", divide=False, kind="house",points=outline["ring"],
                  rules=dict(parking=outline["study"]["rules"]["parking"]),
                  buildings=[dict(id=house["bodies"][0]["id"], count=body["storeys"]["count"],
                                  units=len(body["automatic"]["units"]),wall=0,
                                  ring=body["free_points_mm"],height=body["height_mm"])])
    for name in ("cad","editor"):
        assert post(urls,name,bridge) == reference
        assert post(urls,name,query) == generated
        assert post(urls,name,site)["variants"]
        metrics = post(urls,name,legacy)["variants"][0]["metrics"]
        assert (metrics["floorArea"],metrics["units"],metrics["required"]) == (240,1,2)
        assert post(urls,name,dict(bridge,operation="masterplan"),422)["error"]["path"] == "$.operation"
        assert post(urls,name,dict(bridge,schema="vp-district/9"),422)["error"]["path"] == "$.schema"
        assert post(urls,name,b'{"schema":"vp-district/1","schema":"vp-site/1"}',422)["error"]["code"]=="DUPLICATE_KEY"
        assert post(urls,name,b' '*98305,413)["error"]["code"]=="REQUEST_TOO_LARGE"
    print("OK  identical check, bounded search, legacy Site, contract and size errors", flush=True)
    if browser:
        browser_test(urls, query, selected)
    model = dict(design(),districtStudy=selected,lockedGroups=["manual_77"])
    first = dict(revision=0,model=model)
    call("cad",CAD,reader["cad"],"PUT",first,403)
    call("editor",SCENE,reader["editor"],"POST",dict(revision=0,districtStudy=selected),403)
    bad = deepcopy(first)
    bad["model"]["districtStudy"]["model"]["levels"][0]["topMm"] = -1
    call("cad",CAD,owner["cad_write"],"PUT",bad,422)
    assert current() == zero and zero["revision"] == 0 and not (folder/"published").exists()
    call("cad",CAD,owner["cad_write"],"PUT",first)
    published(1,model)
    previous = quantities()
    scene = call("editor",SCENE,reader["editor"])[1]
    assert scene["districtStudy"] == selected and scene["bodies"] == model["bodies"]
    remeasured, = post(urls,"editor",scene["districtStudy"])["variants"]
    assert all(courtyard[k]==v for k,v in remeasured.items())
    call("cad",CAD,owner["cad_write"],"PUT",dict(revision=1,model=design()),409)
    call("editor",SCENE,owner["editor_write"],"POST",dict(revision=1,id=SOURCE,color="#224466"))
    reopened = current()["model"]
    assert reopened["lockedGroups"] == model["lockedGroups"] and reopened["districtStudy"] == selected
    assert reopened["bodies"][0]["body"]["preview_color"] == "#224466"
    published(2,reopened)
    edited = quantities()
    assert edited==previous
    call("cad",CAD,owner["cad_write"],"PUT",dict(revision=1,model=model),409)
    other = dict(selected, model=generated["variants"][0]["model"])
    call("editor",SCENE,owner["editor_write"],"POST",dict(revision=2,districtStudy=other),409)
    published(2,reopened)
    other = dict(other,baseRevision=2)
    call("editor",SCENE,owner["editor_write"],"POST",dict(revision=2,districtStudy=other))
    final = current()["model"]
    assert final["districtStudy"] == other and final["bodies"] == reopened["bodies"]
    published(3,final)
    after_edit = quantities()
    assert after_edit == edited
    lv = call("lv","/v1/lvs",owner["lv"],"POST",dict(name="District"),(200,201))[1]
    preview = call("lv","/v1/lvs/"+lv["public_id"]+"/model/preview",owner["lv"],"POST",dict(settings={}))[1]
    assert {r["id"] for r in preview["model"]["rows"]} == set(previous)
    cad = owner["cad_write"]
    config = dict(project=APP,core=CORE,prefix=urls["cad"]+"/api/v1/cad",district=other,
                  grant=dict(cad_access=cad["X-CAD-Access"],cad_publication=cad["X-Vectoplan-Filecloud-Access"]))
    subprocess.run(["node","tests/project_offline.cjs"],cwd=SERVICES.parent,timeout=30,
                   input=json.dumps(config).encode(),check=True)
    restored = current()["model"]
    assert restored["districtStudy"] == dict(other,baseRevision=4)
    assert restored["lockedGroups"] == ["manual_77"] and quantities() == previous
    published(5,restored)
    print("OK  App grants, CAD -> Core -> Editor -> Core -> CAD, 5 Filecloud versions, 409, Chunk/LV isolation")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser",action="store_true")
    args = parser.parse_args()
    if not __debug__:
        raise RuntimeError("Tests require Python assertions")
    keys = {k:secrets.token_hex(24) for k in ("owner","reader","core","chunk","editor","filecloud","lv")}
    urls = {}
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        folder = Path(tmp)
        urls["library"] = stack.enter_context(costs.serve("library", costs.LIBRARY, dict(os.environ,VECTOPLAN_MODEL_KEY=keys["lv"])))
        for service in ("app","chunk","filecloud","core","automatic-plan","cad","editor","lv"):
            stack.enter_context(serve(service,folder,urls,keys))
        exercise(urls,keys,folder,args.browser)


if __name__ == "__main__":
    main()
