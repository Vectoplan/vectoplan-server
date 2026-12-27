"""00.02: CAD and Editor clients, real HTTP routes, isolated in-memory Core."""
from contextlib import ExitStack, contextmanager
from copy import deepcopy
import hmac
import json
import math
from pathlib import Path
import secrets
import subprocess
import sys
import tempfile
import time
from types import SimpleNamespace
from urllib.error import HTTPError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "prj_scene_02"
CAD = "/api/v1/cad/core/projects/core-scene/cad-model"
SCENE = "/editor/api/cad/projects/chunk-scene/worlds/world-scene/scene"


def service(name, folder, urls, key):
    from werkzeug.serving import make_server
    sys.path.insert(0, str(Path.cwd()))
    from app import create_app

    app = create_app("testing")
    if name == "core":
        from extensions import db
        from models import CoreProject
        app.config.update(REQUIRE_INTERNAL_AUTH=True, INTERNAL_API_KEY=key)
        with app.app_context():
            assert db.engine.url.database == ":memory:"
            db.create_all()
            db.session.add(CoreProject(project_id="core-scene", app_project_id=PROJECT))
            db.session.commit()
    elif name == "cad":
        app.config.update(CORE_SERVICE_API_KEY=key, CORE_INTERNAL_URL=urls["core"])
    elif name == "editor":
        import routes.cad as routes
        app.config.update(VECTOPLAN_EDITOR_CAD_SERVICE_INTERNAL_URL=urls["cad"])

        # Only the App session is a fixture. CAD checks its signed grant and
        # Core checks the service key on each real request.
        def access(*, project_id, world_id, capability):
            assert (project_id, world_id) == ("chunk-scene", "world-scene")
            assert capability in ("view", "command")
            return SimpleNamespace(core_project_id="core-scene", app_project_id=PROJECT,
                                   public=False, demo=False, read_only=False, can_edit=True, can_command=True)
        routes.require_project_access = access
    with make_server("127.0.0.1", 0, app) as server:
        server.timeout = .2
        (folder/name).write_text(f"http://127.0.0.1:{server.server_port}", encoding="ascii")
        while folder.exists() and not (folder/(name+".stop")).exists():
            server.handle_request()


@contextmanager
def serve(name, folder, urls, key):
    cwd = ROOT/"services"/("vectoplan-"+name)
    with subprocess.Popen([sys.executable, "-B", str(Path(__file__).resolve()), name, str(folder),
                           json.dumps(urls), key], cwd=cwd, stdin=subprocess.DEVNULL) as process:
        try:
            for _ in range(400):
                if process.poll() is not None:
                    raise RuntimeError("Start fehlgeschlagen: "+name)
                if (folder/name).exists() and (folder/name).stat().st_size:
                    urls[name] = (folder/name).read_text(encoding="ascii")
                    break
                time.sleep(.1)
            else:
                raise TimeoutError(name)
            yield
        finally:
            (folder/(name+".stop")).touch()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.terminate()


def node(mode, **payload):
    return json.loads(subprocess.check_output(
        ["node", "tests/scene_roundtrip.cjs", mode], cwd=ROOT, timeout=60,
        input=json.dumps(payload).encode()))


def check(urls, key, prepared):
    expiry = int(time.time())+300
    signature = hmac.digest(key.encode(), f"cad-model-v1:core-scene:rw:{expiry}".encode(), "sha256").hex()
    grant = {"X-CAD-Access":f"rw.{expiry}.{signature}", "X-Vectoplan-Project-Id":PROJECT}
    internal = {"X-Service-API-Key":key}

    def call(service, path, method="GET", data=None, status=200, headers=None):
        auth = internal if service=="core" else grant
        request = Request(urls[service]+path, method=method, headers={
            **auth, "Content-Type":"application/json", **(headers or {})},
            data=None if data is None else json.dumps(data, allow_nan=False).encode())
        try:
            response = urlopen(request, timeout=20)
        except HTTPError as error:
            response = error
        with response:
            result = None if response.status == 304 else json.load(response)
            assert response.status == status, (path, status, response.status, str(result)[:400])
            return result

    for operation, volume in (("union",1.5), ("intersect",.5)):
        result = call("cad","/api/v1/cad/model/boolean","POST",
                      dict(parts=prepared["solids"],operation=operation))
        assert len(result["parts"]) == 1 and math.isclose(result["parts"][0]["volume"],volume)
        assert math.isclose(result["overlap"],.5)
    print("CAD  cube 1 m³ / 6 m², union 1.5 m³, intersection 0.5 m³")

    def snapshot(version, moved=False, stale=False, edited=False):
        cad = call("cad",CAD)
        assert cad["revision"] == version
        assert cad == call("core","/api/v1/projects/core-scene/cad-model?delivery=1")
        scene = call("editor",SCENE)
        assert scene["revision"] == version
        saved = node("read",model=cad["model"],scene=scene,moved=moved,stale=stale,edited=edited)
        assert saved["building"]["storeys"][1]["floorBuildUpMm"] == (220 if version in (3,4) else 170)
        facts = call("core","/api/v1/projects/by-app/"+PROJECT+"/quantities")
        assert facts["source"]["cad"] == version
        # Only the intersecting pair is held for review. Check all seven IDs.
        free = {r["id"]:r for r in facts["rows"] if r.get("measureBasis")}
        assert set(free) == {"cad/"+r["id"] for r in model["bodies"][1:]}
        cubes = {"cad/design_cube", "cad/design_other"}
        expected = cubes | ({"plan/import-17"} if stale else set())
        assert len(facts["issues"]) == len(expected) and {i["id"] for i in facts["issues"]} == expected
        if stale:
            advisory, = [i for i in facts["issues"] if i["id"]=="plan/import-17"]
            assert advisory["advisory"] and "Fachbericht" in advisory["reason"]
        for key in cubes:
            row = free[key]
            assert row["volume"] == 1 and row["surfaceArea"] == 6 and row["blocked"]
            assert set(row["overlaps"]) == cubes-{key}
        assert free["cad/design_face"]["area"] == 4 and "volume" not in free["cad/design_face"]
        for i in range(4):
            beam = free[f"cad/design_beam{i}"]
            assert beam["arrayIndex"] == i and beam["floor"] == "og" and beam["volume"] == .2464
            assert not beam.get("blocked") and beam["manualAssignment"]
        windows = [r for r in facts["rows"] if r["role"]=="window"]
        assert len(windows)==1 and windows[0]["host"]=="plan/import-17/og/wall0", windows
        assert math.isclose(windows[0]["area"],1.32 if edited else 1.56), windows
        print(f"v{version}  CAD = Core = Editor, 4 linked beams, face 4 m², 1 window, "
              f"base {3775 if moved else 3525} mm, stale={stale}, quantity issues={len(facts['issues'])}")
        return saved

    model = prepared["model"]
    first = dict(revision=0,model=dict(model,changeId="cad-1"))
    for _ in range(2):
        assert call("cad",CAD,"PUT",first)["revision"]==1
    snapshot(1)
    call("editor",SCENE,"POST",dict(id="design_beam1",revision=1,height=450),status=409)
    tag = {"If-None-Match":'"cad-core-scene-1-pending"'}
    call("editor",SCENE,status=304,headers=tag)
    move = dict(id="import-17",revision=1,dx=300,dy=250,dz=-400)
    assert call("editor",SCENE,"POST",move)["revision"]==2
    call("editor",SCENE,"POST",move,status=409)
    assert call("editor",SCENE,headers=tag)["revision"]==2
    before_finish = snapshot(2,True)
    change = dict(revision=2,floorBuildUp=dict(storey="og",mm=220))
    assert call("editor",SCENE,"POST",change)["revision"]==3
    saved = snapshot(3,True,True)
    call("cad",CAD,"PUT",dict(revision=1,model=model),status=409)
    assert call("cad",CAD,"PUT",dict(revision=3,model=dict(saved,changeId="cad-4")))["revision"]==4
    snapshot(4,True,True)
    for problem in ("identity","index","frame","storey","opening","scale"):
        bad = deepcopy(saved)
        rows = bad["bodies"]
        if problem=="identity":
            rows[1]["id"]=rows[0]["id"]
        elif problem=="index":
            rows[-1]["body"]["array_member"]["index"]=1
        elif problem=="frame":
            rows[-1]["body"]["array_member"]["frame"][0]=[0,0,0]
        elif problem=="storey":
            rows[0]["storey"]="unknown"
        elif problem=="opening":
            rows[0]["body"]["automatic"]["windows"][0]["wall"]=10
        else:
            bad["planScale"]=[0,-1]
        call("cad",CAD,"PUT",dict(revision=4,model=bad),status=422)
    assert call("cad",CAD)==dict(ok=True,revision=4,filecloudPending=True,model=dict(saved,changeId="cad-4"))
    # Undo the floor change, then edit the existing window on its actual
    # storey via CAD's override command. Editor must resolve the same variant.
    call("cad",CAD,"PUT",dict(revision=4,model=dict(before_finish,changeId="undo")))
    restored = snapshot(5,True)
    changed = node("edit",model=restored)
    call("cad",CAD,"PUT",dict(revision=5,model=dict(changed,changeId="window")))
    snapshot(6,True,True,True)
    print("OK  idempotence, ETag, revision conflicts and 6 invalid updates")


def main():
    if not __debug__:
        raise RuntimeError("Tests require Python assertions")
    prepared = node("create")
    key, urls = secrets.token_hex(24), {}
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        for name in ("core","cad","editor"):
            stack.enter_context(serve(name,Path(tmp),urls,key))
        check(urls,key,prepared)


if __name__=="__main__":
    if len(sys.argv)==5:
        service(sys.argv[1],Path(sys.argv[2]),json.loads(sys.argv[3]),sys.argv[4])
    else:
        main()
