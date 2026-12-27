"""00.06: verify stable building identities through the actual service boundaries."""
from contextlib import ExitStack
from copy import deepcopy
import argparse
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile

import test_model_quantities as costs
from test_project_roundtrip import APP, CAD, SCENE, design, clients, serve
from test_quantity_roundtrip import QTY
from test_district_roundtrip import SERVICES, ROUTES, post, fixture as district_fixture

PLAN = SERVICES / "vectoplan-automatic-plan"
ROOT = SERVICES.parent


def browser_modules(**data):
    return json.loads(subprocess.check_output(["node","tests/building_links.cjs"],cwd=ROOT,
                      input=json.dumps(data).encode(),timeout=30))


def fixture(name):
    return json.loads((PLAN / "tests" / "facade" / "fixtures" / (name+".json")).read_text("utf-8"))


def assemble(plan, send):
    ring = [[80000,0],[122000,0],[122000,14000],[80000,14000]]
    mixed = dict(id="design_q123456789013_0",storey="eg",body=dict(design="box",role="building",
        automatic=plan,free_points_mm=ring,preview_base_mm=0,height_mm=9600,center_mm=[101000,7000],
        width_mm=42000,depth_mm=14000,top_pct=100,turn_deg=0,preview_color="#cccccc",
        storeys=dict(levelIds=["eg","og1","og2"],count=3,rise=3000)))
    request = browser_modules(mixed=mixed)
    # Neighbouring wing only touches a window-free section of the middle floor.
    # The envelope must split there without reassociating any upper-floor openings.
    request["query"]["model"]["parts"].append(dict(id="B2--link",buildingId="B2",
        footprint=dict(outer=[[2800,14000],[4400,14000],[4400,18000],[2800,18000]],holes=[]),
        source="manual",locked=True,baseMm=3200,topMm=6400,reference="finished",axisWallMm=365))
    home = send(request["query"])
    assert len(home["faces"])==13 and sum(f["level"]=="og1" for f in home["faces"])==5
    compare,office,edits,pins = [],[],[],[]
    for i,x in enumerate((0,22000)):
        q = fixture("office-comparison")
        building = "B"+str(i+1)
        q["frame"]["originXZMm"] = [0,0]
        q["comparison"]["buildingId"] = q["model"]["parts"][0]["buildingId"] = building
        structure = q["comparison"]["structure"]
        for polygon in [q["model"]["parts"][0]["footprint"],*structure["obstacles"],
                        *(r["footprint"] for r in structure["planes"])]:
            for point in polygon["outer"]:
                point[0] += x
        initial = send(q)
        face = next(f["id"] for f in initial["faces"] if f["levelId"]=="og1" and "south" in f["edgeIds"])
        pin = dict(faceId=face,rectMm=[3000,900,1500,1800])
        changes = dict(A=[dict(faceId=face,rectMm=[0,900,1500,1800],kind="F04")],
                       B=[dict(faceId=face,rectMm=[1500,900,1500,1800],kind="F01")])
        q["comparison"].update(fixedWindows=[pin], systems={k:dict(pitchMm=1500,edits=v) for k,v in changes.items()})
        compare.append(send(q))
        edits.append(changes)
        pins.append([pin])
        recipe = dict(kind="office",pattern="standard",stage="technical",rise=3600,count=2,
                      depth=6000,path=[[x,3000],[x+12000,3000]],params={})
        feature = dict(version=1,revision=1,key="anchor",zone="main",scope=f"site_q123456789012_{i}",recipe=recipe)
        office.append(dict(id=f"design_q123456789012_{i}_k_anchor",storey="eg",
                           body=dict(design="box",role="area",feature=feature)))
    states = browser_modules(mixed=mixed,office=office,home=home,compare=compare,edits=edits,pins=pins)
    storeys = [dict(id=key,elevationMm=i*3200,heightMm=3000) for i,key in enumerate(("eg","og1","og2"))]
    model = dict(format="vectoplan-cad-model/1",bodies=[mixed,*office],linework=states["a"],
                 building=dict(storeys=storeys,activeStoreyId="eg"),planScale=[1,-1])
    return model, states["b"], request["address"]


def partial_study():
    study = district_fixture("bar")
    study.update(runId="offset", baseRevision=0, parking={"target":0})
    study["model"]["levels"] = [dict(id=key, elevationMm=lo, topMm=hi)
        for key,lo,hi in [("eg",0,1000),("og1",1000,3000),("og2",3000,4000)]]
    parts = []
    for p in fixture("partial-contact")["model"]["parts"]:
        ring = [[x+15000,z+16000] for x,z in p["footprint"]["outer"]]
        levels = ["og1"] if p["id"]=="link" else ["eg","og1","og2"]
        parts.append(dict(id=p["id"], levelIds=levels, footprint=dict(outer=ring,holes=[]),
                          source=p.get("source","generated"), locked=True))
    study["model"].update(id="partial", buildings=[dict(id="one",use="office",parts=parts)])
    return study


def check_browser(url, grant):
    from playwright.sync_api import sync_playwright, expect
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=os.environ.get("VP_CHROMIUM"))
        try:
            page = browser.new_page(locale="de-DE")
            page.route("**/*", lambda route: route.continue_()
                       if route.request.url.startswith(url+"/") else route.abort())
            page.goto(url+"/lv?project_public_id="+APP+"#model_access="+grant)
            page.locator("#model-open").click()
            for warning in ("Grundriss unvollständig", "Fassade und Gebäude"):
                expect(page.locator("#model-message")).to_contain_text(warning, timeout=12000)
        finally:
            browser.close()
    print("OK  Chromium LV: incomplete furnishing and disputed assignments visible", flush=True)


def exercise(urls, keys, folder, browser):
    call, login = clients(urls,keys)
    owner, reader = login("owner"), login("reader")
    def send(q):
        results = []
        for name in ("cad","editor"):
            value = post(urls,name,q,timeout=36)
            value.pop("elapsedMs",None)
            results.append(value)
        assert results[0] == results[1], q["schema"]
        return results[0]

    catalog = {"schema":"vp-floor-catalog/1","count":3}
    program = call("cad",ROUTES["cad"],{},"POST",catalog)[1]["templates"][2]["program"]
    query = json.loads((PLAN / "tests" / "fixtures" / "rectangle.json").read_text())
    query.update(program=program,placeFurniture=True)
    query["options"]["count"] = 3
    for zone in program["zones"]:
        for room in zone["rooms"]:
            room["furnishing"] = {}
    plan = send(query)["variants"][0]
    assert plan["programReport"]["placedRooms"] == 30
    model, alternative, links = assemble(plan,send)
    model["bodies"].extend(design()["bodies"])
    offset = model["districtStudy"] = partial_study()
    district, = send(offset)["variants"]
    contact, = send(fixture("partial-contact"))["variants"]
    assert district["envelope"]["totals"]["contactM2"] == contact["totals"]["contactM2"] == 12
    assert contact["bindings"]["north"]["openingIds"]==["entry"]
    assert all(f["locked"] for f in contact["faces"] if "north" in f["edgeIds"])
    print("OK  both proxies, mixed use, two office hosts, partial contact and entrance", flush=True)

    def current():
        return call("cad", CAD, owner["cad"])[1]
    def facts():
        return call("core", QTY, {"X-Service-API-Key":keys["core"]})[1]
    def saved(n, expected):
        item = json.loads((folder/"published").read_text("utf-8"))
        assert item["sequence"] == item["version"] == n
        live = current()
        assert live["revision"] == n and live["model"] == item["model"]
        # Editor issues a fresh idempotency key for each change.
        if n in (2,4):
            expected = dict(expected,changeId=live["model"]["changeId"])
        assert live["model"] == expected, [k for k in live["model"].keys() | expected.keys()
                                           if live["model"].get(k)!=expected.get(k)]
        scene = call("editor", SCENE, reader["editor"])[1]
        assert all(scene[k]==expected[k] for k in ("bodies","linework","districtStudy"))
        return scene

    first = dict(revision=0,model=model)
    call("cad",CAD,reader["cad"],"PUT",first,403)
    call("cad",CAD,owner["cad_write"],"PUT",first)
    scene = saved(1,model)
    focus, other = (item["body"]["feature"]["scope"] for item in model["bodies"][1:3])
    def measure(system):
        report = facts()
        assert not report["issues"], report["issues"][:4]
        rows = report["rows"]
        assert {r["id"] for r in rows if r["sourceKind"]=="chunk"} == {"chunk/native-wall"}
        for scope,active in [(focus,system),(other,"A")]:
            shell = [r for r in rows if r.get("featureScope")==scope and r["sourceKind"]=="facade"]
            assert {r["facade"]["system"] for r in shell}=={active}
            assert {r["buildingLink"]["levelId"] for r in shell}=={"eg","og1"}
        housing = [r for r in rows if r.get("facade",{}).get("system")=="residential"]
        assert {r["floor"] for r in housing}=={"eg","og1","og2"}
        assert len({r["buildingLink"]["boundaryId"] for r in housing})==13
        external = {(v["storeyId"],v["portalId"]) for f in links for v in f["portals"] if v["exterior"]}
        assert all((r["floor"],r["buildingLink"]["portalId"]) in external
                   for r in housing if "portalId" in r["buildingLink"])
        values = [r["buildingLink"] for r in rows if r["id"].startswith("plan/") and "buildingLink" in r]
        for field,key in [("portals","portalId"),("rooms","roomId")]:
            actual = [v for v in values if key in v and (field=="portals" or "portalId" not in v)]
            expected = [v for floor in links for v in floor[field]]
            if field=="rooms":
                expected.extend(v for floor in links for v in floor["units"])
            # One authored room can have several measured floor faces.
            assert {v[key] for v in actual}=={v[key] for v in expected} and all(v in actual for v in expected), (
                field,len(actual),len(expected),next((v for v in expected if v not in actual),None))
            if field=="rooms":
                assert sum(v.get("furnitureCount",0) for v in actual)==sum(v.get("furnitureCount",0) for v in expected)
            else:
                assert len(actual)==len(expected)
        return {r["id"]:r for r in rows}
    initial = measure("A")
    new = dict(model,linework=alternative)
    def switch(n):
        call("editor",SCENE,owner["editor_write"],"POST",dict(revision=n,linework=alternative))
        return saved(n+1,new)
    switch(1)
    changed = measure("B")
    def primary(rows):
        return {k:v for k,v in rows.items() if not k.startswith("facade/"+focus+"/")}
    assert primary(initial)==primary(changed) and changed!=initial
    call("cad",CAD,owner["cad_write"],"PUT",first,409)
    call("cad",CAD,owner["cad_write"],"PUT",dict(revision=2,model=model))
    saved(3,model)
    assert measure("A")==initial
    scene = switch(3)
    assert measure("B")==changed
    assert send(scene["districtStudy"])["variants"] == [district]
    print("OK  App, CAD, Core, Chunk, Editor and Filecloud: A/B/undo/redo, four exact versions",flush=True)

    for path,bad in [(("active",),"C"),(("basis",),"0"*64),(("origin",0),100),
                     (("binding","schema"),"vp-building-link/9"),(("binding","hostId"),model["bodies"][2]["id"]),
                     (("entry","xMm"),30),(("pins",0,"faceId"),"other"),(("edits","A",0,"kind"),"F01")]:
        rows = deepcopy(alternative)
        rules = rows[0]["study"]["rules"]
        book = json.loads(rules["facadeDesign"])
        obj = book["records"][0][1]
        for field in path[:-1]:
            obj = obj[field]
        obj[path[-1]] = bad
        rules["facadeDesign"] = json.dumps(book)
        call("editor",SCENE,owner["editor_write"],"POST",dict(revision=4,linework=rows),422)
    invalid = deepcopy(new)
    rules = invalid["linework"][1]["study"]["rules"]
    home = json.loads(rules["facadeDesign"])
    opening = next(f for f in home["records"][0][1]["scene"]["faces"] if f["portalIds"])
    opening["portalIds"][0]="L0-door999"
    rules["facadeDesign"] = json.dumps(home)
    call("cad",CAD,owner["cad_write"],"PUT",dict(revision=4,model=invalid),422)
    invalid = deepcopy(new)
    invalid["bodies"][0]["body"]["automatic"]["overrides"][0]["value"]["furniture"]["rooms"][0]["owner"]="unknown"
    call("cad",CAD,owner["cad_write"],"PUT",dict(revision=4,model=invalid),422)
    saved(4,new)
    uncertain = deepcopy(new)
    bodies = uncertain["bodies"]
    bodies[1]["id"],bodies[2]["id"] = bodies[2]["id"],bodies[1]["id"]
    bodies[0]["body"]["automatic"]["overrides"][0]["value"]["furniture"]["rooms"][0]["partial"] = True
    call("cad",CAD,owner["cad_write"],"PUT",dict(revision=4,model=uncertain))
    saved(5,uncertain)
    report = facts()
    assert {i["id"] for i in report["issues"]} == {"facade/"+focus,"facade/"+other,"plan/"+bodies[0]["id"]}
    assert not any(r.get("featureScope") in (focus,other) for r in report["rows"] if r["sourceKind"]=="facade")
    assert any(r["sourceKind"]=="facade" for r in report["rows"])
    lv = call("lv","/v1/lvs",owner["lv"],"POST",dict(name="Gebäudebezug"),(200,201))[1]
    preview = call("lv","/v1/lvs/"+lv["public_id"]+"/model/preview",owner["lv"],"POST",dict(settings={}))[1]
    assert {r["id"] for r in preview["model"]["rows"]} == {r["id"] for r in report["rows"]}
    assert preview["model"]["issues"]==report["issues"]
    if browser:
        check_browser(urls["lv"], owner["lv"]["X-Model-Access"])
    print("OK  invalid writes rejected, both mismatched hosts isolated, remaining quantities reach LV",flush=True)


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
