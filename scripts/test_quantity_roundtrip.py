"""00.04: release only independently measured quantities into a project LV."""
from contextlib import ExitStack
import argparse
from decimal import Decimal
import json
import math
import os
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile

import test_model_quantities as costs
from test_project_roundtrip import APP, CAD, SCENE, SOURCE, clients, design, serve

ROOT = Path(__file__).resolve().parents[1]
CUBES = {"cad/design_cube", "cad/design_other"}
FLOOR = "plan/import-17/og/wall0"
NATIVE = "chunk/native-wall"
FEATURE = "cad/" + SOURCE
IMPORTED = "import/doc04/part"
QTY = "/api/v1/projects/by-app/" + APP + "/quantities"


def check_browser(url, grant):
    """Open the served LV bundle with the same project access as the HTTP test."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as runtime:
        browser = runtime.chromium.launch(executable_path=os.environ.get("VP_CHROMIUM"))
        try:
            page = browser.new_page(locale="de-DE")
            page.set_default_timeout(12000)
            page.route("**/*", lambda route: route.continue_()
                       if route.request.url.startswith(url+"/") else route.abort())
            errors = []
            page.on("pageerror", lambda exc: errors.append(str(exc)))
            page.goto(url+"/lv?project_public_id="+APP+"#model_access="+grant)
            page.locator("#model-open").click()
            conflict = page.locator("#model-page .mq-overview > tbody > tr").filter(
                has_text="Überlagerung im CAD auflösen").first
            conflict.wait_for()
            assert conflict.locator(".mq-target").is_disabled()
            assert conflict.locator("td").nth(2).inner_text() == "–"
            assert page.locator("#model-apply").is_disabled()
            conflict.locator(".mq-expand").click()
            page.get_by_text("Überschneidung mit cad/design_other", exact=True).wait_for()
            assert page.get_by_text("Freie Fläche", exact=False).count()
            assert not errors, errors
        finally:
            browser.close()
    print("OK  Chromium LV: no conflict sum, no apply, CAD references visible", flush=True)


def exercise(urls, keys, browser):
    call, login = clients(urls, keys)
    owner, reader = login("owner"), login("reader")
    service = {"X-Service-API-Key": keys["core"]}
    model = json.loads(subprocess.check_output(
        ["node", "-e", "console.log(JSON.stringify(require('./tests/scene_fixture.cjs').project()))"],
        cwd=ROOT, timeout=20))
    model["bodies"].extend(design()["bodies"])
    facade = json.loads(subprocess.check_output([sys.executable, "-B", "-c",
        "import runpy,json; print(json.dumps(runpy.run_path('tests/test_facade_quantities.py')['example']()))"],
        cwd=ROOT/"services/vectoplan-core", timeout=20))
    for field in ("bodies", "linework"):
        model[field].extend(facade[field])
    model["changeId"] = "quantity-1"
    result = call("cad", CAD, owner["cad_write"], "PUT", dict(revision=0, model=model))[1]
    assert result["revision"] == 1
    assert call("editor", SCENE, reader["editor"])[1]["bodies"] == model["bodies"]
    facts = call("core", QTY, service)[1]
    assert facts["complete"] and facts["source"]["cad"] == 1
    assert {q["id"] for q in facts["issues"]} == CUBES, facts["issues"]
    assert {r["id"] for r in facts["rows"] if r["sourceKind"]=="chunk"} == {NATIVE}
    assert not any(r["id"] == "chunk/world-glass" for r in facts["rows"])
    mullions = [r for r in facts["rows"] if r["role"] == "facade_mullion"]
    assert sum(Decimal(str(r["length"])) for r in mullions) == Decimal("10.8")
    assert all(r["sourceKind"] == "facade" for r in mullions)
    imported, = [r for r in facts["rows"] if r["sourceKind"] == "import"]
    assert imported["id"] == IMPORTED and imported["volume"] == 1 and imported["manualAssignment"]
    etag = {**service, "If-None-Match": '"'+facts["etag"]+'"'}
    call("core", QTY, etag, expected=304)
    print("OK  CAD drawing, Editor session, Chunk projection and repeated native cells, Core 304", flush=True)

    def lv(path, data=None, expected=200, method=None):
        return call("lv", path, owner["lv"], method or ("GET" if data is None else "POST"), data, expected)[1]

    base = "/v1/lvs/" + lv("/v1/lvs", {"name":"Mengenabgleich"}, (200, 201))["public_id"]
    link = base + "/model/"
    call("lv", link+"status", reader["lv"], expected=403)
    call("lv", link+"status", {**owner["lv"], "X-Vectoplan-Project-Id":"prj_other"}, expected=403)
    preview = lv(link+"preview", {"settings":dict(routing=True)})
    assert all(not r["target"] for r in preview["model"]["rows"] if r.get("manualAssignment"))
    target = next(k for k,t in preview["targets"].items() if t["kind"] in ("new", "title"))
    selected = {FLOOR, NATIVE, FEATURE, IMPORTED, "cad/design_face", *CUBES, *(r["id"] for r in mullions),
                *("cad/design_beam"+str(i) for i in range(4))}
    settings = dict(initial=True, auto=True, split=True, routing=False,
                    exceptions={k:target for k in sorted(selected)},
                    phases={r["id"]:"skip" for r in facts["rows"] if r["id"] not in selected})
    opts = dict(settings=settings)

    def by_part(run):
        pairs = [(p["id"], (g,p)) for g in run["groups"].values() for p in g["parts"]]
        assert len(dict(pairs)) == len(pairs)
        return dict(pairs)

    before = lv(link+"preview", opts)
    assert not before["blockers"], before["blockers"]
    parts = by_part(before)
    assert set(parts) == selected-CUBES, (list(parts), before["issues"])
    assert parts[IMPORTED][1]["documentId"] == "doc04" and parts[IMPORTED][0]["unit"] == "St"
    assert all(parts[r["id"]][1]["measure"] == "length" for r in mullions)
    assert sum(Decimal(parts[r["id"]][1]["quantity"]) for r in mullions) == Decimal("10.8")
    for key,area,kind in ((FLOOR,"16.44","floor"),(FEATURE,"12","recipe"),
                          (NATIVE,"6","chunk"),("cad/design_face","4","manual")):
        group, part = parts[key]
        assert part["sourceKind"] == kind and part["measure"] == "area"
        assert group["unit"] == "m²" and Decimal(part["quantity"]) == Decimal(area)
    group, beam = parts["cad/design_beam0"]
    assert beam["arrayIndex"] == 0 and group["floor"] == "og" and len(group["parts"]) == 4
    assert group["unit"] == "m³" and group["quantity"] == "0.986"
    assert sum(Decimal(p["quantity"]) for p in group["parts"]) == Decimal("0.9856")
    assert not lv(base+"/items")["items"]
    print("OK  16.44 m² net wall, 12 m² recipe, 6 m² Chunk, 4 m² sheet, 4 parts 0.9856 m³", flush=True)

    def edit(revision, **fields):
        saved = call("editor", SCENE, owner["editor_write"], "POST",
                     dict(id="design_other", revision=revision, **fields))[1]
        assert saved["revision"] == revision+1
        assert call("cad", CAD, owner["cad"])[1]["revision"] == revision+1

    edit(1, dx=500)  # Touching faces are permitted.
    assert call("core", QTY, etag)[1]["source"]["cad"] == 2
    lv(link+"apply", dict(opts,token=before["token"]), 409)
    assert not lv(base+"/items")["items"]
    current = lv(link+"preview", opts)
    assert not current["blockers"] and not current["issues"], current["issues"]
    assert set(by_part(current)) == selected
    assert lv(link+"apply", dict(opts,token=current["token"]))["revision"] == 1
    original = lv(link+"history/1")
    linked = by_part(lv(link+"status?details=1"))
    assert linked[FLOOR][1]["local"] == "wall0" and linked[FLOOR][1]["floor"] == "og"
    assert linked[mullions[0]["id"]][1]["sourceId"] == mullions[0]["sourceId"]
    assert "quantity" not in linked[FLOOR][1]
    group, part = by_part(original)["cad/design_cube"]
    assert group["quantity"] == "2.000" and part["floor"] == "eg"
    position = group["item"]
    lv("/v1/items/"+position, dict(unit_price="60"), method="PATCH")
    assert lv(link+"check", {})["revision"] == 1
    edit(2, height=1500)
    assert lv(link+"check", {})["revision"] == 2
    after = lv(link+"history/2")
    group, part = by_part(after)["cad/design_other"]
    assert group["quantity"] == "2.500" and group["item"] == position and Decimal(group["ep"]) == 60
    assert Decimal(part["quantity"]) == Decimal("1.5") and after["model"]["source"]["cad"] == 3
    assert by_part(lv(link+"history/1"))["cad/design_cube"][0]["quantity"] == "2.000"
    print("OK  stale preview 409, LV v1 2.000 -> v2 2.500 m³, same item and manual unit price", flush=True)

    edit(3, dx=-500)
    lv(link+"check", {}, 409)
    assert lv(link+"status")["revision"] == 2
    assert lv(link+"preview", opts)["blockers"]
    if browser:
        check_browser(urls["lv"], owner["lv"]["X-Model-Access"])
    assert not lv(link+"pause", {})["active"]
    # ModelLink.revision also protects edits to the settings. Pausing advances
    # that lock, but does not insert a quantity run into the history.
    pause_status = lv(link+"status?details=1")
    assert not pause_status["active"] and not pause_status["settings"]["auto"]
    assert [r["revision"] for r in pause_status["history"]] == [2,1]
    edit(4, dx=500, height=2000)
    paused = lv(link+"check", {})
    assert not paused["active"] and paused["revision"] == pause_status["revision"], paused
    assert lv(link+"status?details=1")["history"] == pause_status["history"]
    final = lv(link+"preview", opts)
    assert by_part(final)["cad/design_other"][0]["quantity"] == "3.000"
    revision = lv(link+"apply", dict(opts,token=final["token"]))["revision"]
    assert revision == paused["revision"]+1
    group = by_part(lv(link+"history/"+str(revision)))["cad/design_other"][0]
    assert group["quantity"] == "3.000" and Decimal(group["ep"]) == 60 and group["item"] == position
    print("OK  overlap freezes linked quantity, pause retained, third LV run 3.000 m³", flush=True)

    # Explicit union of the original two cubes in CAD. Core must measure the
    # resulting solid independently, with neither operand left as an extra row.
    solids = []
    for row in model["bodies"]:
        if "cad/"+row["id"] in CUBES:
            mesh = row["body"]["mesh_mm"]
            triangles = [t for a,b,c,d in mesh["faces"] for t in ([a,b,c],[a,c,d])]
            solids.append(dict(vertices=mesh["vertices"], triangles=triangles))
    union = call("cad", "/api/v1/cad/model/boolean", owner["cad"], "POST",
                 dict(parts=solids, operation="union"))[1]
    solid, = union["parts"]
    assert math.isclose(union["overlap"], .5) and math.isclose(solid["volume"], 1.5)
    cube = next(r for r in model["bodies"] if r["id"] == "design_cube")
    cube["body"]["mesh_mm"] = {k:solid[k] for k in ("vertices", "faces")}
    model["bodies"] = [r for r in model["bodies"] if r["id"] != "design_other"]
    model["changeId"] = "union-6"
    assert call("cad", CAD, owner["cad_write"], "PUT", dict(revision=5, model=model))[1]["revision"] == 6
    assert call("editor", SCENE, owner["editor"])[1]["bodies"] == model["bodies"]
    released = lv(link+"preview", opts)
    assert not released["blockers"] and not released["issues"], (released["blockers"],released["issues"])
    assert "cad/design_other" not in by_part(released)
    assert by_part(released)["cad/design_cube"][0]["quantity"] == "1.500"
    result = lv(link+"apply", dict(opts,token=released["token"]))
    stored = lv(link+"history/"+str(result["revision"]))
    group, part = by_part(stored)["cad/design_cube"]
    assert group["item"] == position and Decimal(group["ep"]) == 60
    assert group["quantity"] == "1.500" and part["measureBasis"] == "solid"
    print("OK  CAD union -> Editor -> Core -> LV 1.500 m³, facade 10.8 m, one separate import", flush=True)


def main():
    if not __debug__:
        raise RuntimeError("Tests require Python assertions")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--browser", action="store_true", help="Check the served LV dialog in Chromium")
    args = parser.parse_args()
    keys = {k:secrets.token_hex(24) for k in ("owner","reader","core","chunk","editor","filecloud","lv")}
    urls = {}
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        env = dict(os.environ, VECTOPLAN_MODEL_KEY=keys["lv"])
        urls["library"] = stack.enter_context(costs.serve("library", costs.LIBRARY, env))
        for service in ("app","chunk","filecloud","core","cad","editor","lv"):
            stack.enter_context(serve(service, Path(tmp), urls, keys))
        exercise(urls, keys, args.browser)


if __name__ == "__main__":
    main()
