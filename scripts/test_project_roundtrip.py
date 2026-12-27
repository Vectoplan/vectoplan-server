"""00.03: authorized cross-service round trip without any live accounts or projects."""
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack, contextmanager
import subprocess
import time
import hmac
import os
import json
from pathlib import Path
import secrets
import sys
import tempfile
from urllib.parse import urlsplit, parse_qs
from urllib.error import HTTPError
from urllib.request import Request, urlopen, HTTPRedirectHandler, build_opener

APP, CORE, CHUNK = "prj_scene_03", "core-scene-03", "chunk-scene-03"
UNIVERSE, WORLD = "universe-scene-03", "world-scene-03"
SOURCE = "design_manual_77_k_north"
CAD = "/api/v1/cad/core/projects/"+CORE+"/cad-model"
SCENE = "/editor/api/cad/projects/"+CHUNK+"/worlds/"+WORLD+"/scene"


def workspace_app(keys):
    from flask import Flask, request, jsonify
    from extensions import db
    from models.projects import Project
    from models.project_access import ProjectMembership
    from services import project_permissions
    from services.workspace_embed_service import WORKSPACE_CAD2D, WORKSPACE_EDITOR3D, WORKSPACE_LV, build_workspace_embed_result
    app = Flask(__name__)
    app.config.update(TESTING=True, SQLALCHEMY_DATABASE_URI="sqlite:///:memory:",
                      VECTOPLAN_APP_CORE_SERVICE_API_KEY=keys["core"],
                      VECTOPLAN_EDITOR_ACCESS_TICKET_SECRET=keys["editor"],
                      VECTOPLAN_FILECLOUD_ACCESS_TICKET_SECRET=keys["filecloud"])
    db.init_app(app)
    with app.app_context():
        db.create_all()
        project = Project(public_id=APP, owner_user_id=1, auth_owner_user_id="usr_owner", name="Scene",
                          chunk_project_id=CHUNK, chunk_universe_id=UNIVERSE, chunk_world_id=WORLD,
                          chunk_status="ready", chunk_provisioning_status="ready",
                          chunk_access_sync_status="ready", auth_account_id="office03")
        db.session.add(project)
        db.session.flush()
        db.session.add(ProjectMembership(project_id=project.id, user_id=2, role="viewer", can_view=True, can_embed=True))
        db.session.commit()

    @app.get("/test/workspace")
    def workspace():
        # Simulate the external login only. Resolve both roles from persisted App membership.
        uid, user = {keys["owner"]:(1,"usr_owner"), keys["reader"]:(2,"usr_reader")}[request.cookies["test_login"]]
        project = Project.query.filter_by(public_id=APP).one()
        project_permissions.get_current_user_context = lambda **_: dict(
            id=uid, user_id=uid, authenticated=True, persistent=True, auth_user_id=user)
        access = project_permissions.serialize_project_permissions(project, user_id=uid)
        payload = dict(public_id=APP, name=project.name, chunk_status="ready", chunk_ready=True,
                       chunk_access_sync_status="ready", access=access, service_refs={
            "chunk":dict(status="ready", chunk_project_id=CHUNK, chunk_world_id=WORLD,
                         chunk_universe_id=UNIVERSE, chunk_access_sync_status="ready"),
            "core":dict(status="ready", core_project_id=CORE)})
        results = {}
        workspaces = [("editor", WORKSPACE_EDITOR3D), ("cad", WORKSPACE_CAD2D)]
        if "lv" in keys:
            app.config["VECTOPLAN_MODEL_KEY"] = keys["lv"]
            workspaces.append(("lv", WORKSPACE_LV))
        for name, workspace in workspaces:
            result = build_workspace_embed_result(workspace, project_payload=payload, project=project,
                current_user=dict(authenticated=True,persistent=True,auth_user_id=user),
                include_chunk_hints=True)
            assert result.ok, result.code
            results[name] = result.url
        return jsonify(results)
    return app


def chunk_app(keys,folder):
    from flask import Flask, request, abort
    from extensions import db
    from models.project import Project
    from models.universe import Universe
    from models.world import WorldInstance
    from models.event import ChunkEvent, WorldCommandLog
    from routes.chunks import chunks_bp
    app = Flask(__name__)
    app.config.update(TESTING=True, SQLALCHEMY_DATABASE_URI="sqlite:///:memory:")
    db.init_app(app)
    app.register_blueprint(chunks_bp)

    @app.before_request
    def require_binding():
        expected = {"X-Service-API-Key":keys["chunk"],"X-Service-ID":"vectoplan-core",
                    "X-Vectoplan-App-Project-Id":APP, "X-Vectoplan-Chunk-Project-Id":CHUNK}
        if any(request.headers.get(k)!=v for k,v in expected.items()):
            abort(403)

    @app.after_request
    def projection(response):
        if response.status_code == 200 and response.json.get("placements"):
            assert any(p["semantics"].get("model", {}).get("cadProjection", {}).get("sourceId") == SOURCE
                       for p in response.json["placements"])
            (folder/"projection").touch()
        return response

    with app.app_context():
        from sqlalchemy import event as sql_event
        @sql_event.listens_for(db.engine, "connect")
        def postgres_json(connection, _):
            connection.create_function("jsonb_typeof", 1, lambda value: "array" if value and value.startswith("[") else "object")
            connection.create_function("jsonb_array_length", 1, lambda value: len(json.loads(value or "[]")))
        db.create_all()
        p = Project.create(project_id=CHUNK,name="Scene",external_app_project_id=APP,owner_auth_user_id="usr_owner")
        p.id = 1
        db.session.add(p)
        db.session.flush()
        u = Universe.create(project_db_id=p.id,universe_id=UNIVERSE)
        u.id = 1
        db.session.add(u)
        db.session.flush()
        w = WorldInstance.create(project_db_id=p.id,universe_db_id=u.id,world_id=WORLD)
        w.id = 1
        db.session.add(w)
        db.session.flush()
        common = dict(project_db_id=p.id,universe_db_id=u.id,world_db_id=w.id,
                      user_id="usr_owner",command_type="PlaceObject",command_id="cmd-scene",
                      object_instance_id="world-glass",object_type_id="wall")
        ref = dict(schema="vp-cad-projection/1",scope="manual_77",key="north",revision=3,sourceId=SOURCE)
        log = WorldCommandLog.create(**common,request_payload_json={
            "metadata":{"source":"vectoplan-editor","cadProjection":ref}})
        log.id = 1
        db.session.add(log)
        db.session.flush()
        event = ChunkEvent.create(**common,command_log_db_id=log.id,chunk_x=0,chunk_y=0,chunk_z=0,
            position_x=1,position_y=1,position_z=1,block_after_type_id="glass")
        event.id = 1
        db.session.add(event)
        if "lv" in keys:
            # One independent native wall spans two cells of the same Chunk.
            native = dict(common, object_instance_id="native-wall", object_type_id="vplib_wall_segment",
                          command_id="cmd-native")
            metadata = dict(source="vectoplan-editor", storeyId="eg", definitionValues={
                "geometry.profile_id":"wall_segment", "dimensions.height_mm":3000,
                "dimensions.length_mm":2000, "dimensions.thickness_mm":240})
            wall = WorldCommandLog.create(**native, request_payload_json={"metadata":metadata})
            wall.id = 2
            db.session.add(wall)
            db.session.flush()
            for x in (2,3):
                cell = ChunkEvent.create(**native, command_log_db_id=wall.id, chunk_x=0, chunk_y=0, chunk_z=0,
                    position_x=x, position_y=1, position_z=5, block_after_type_id="wall")
                cell.id = x
                cell.object_footprint_json = {"type":"Box"}
                db.session.add(cell)
        db.session.commit()
    return app


def make_service(name, folder, keys, urls):
    from flask import request, jsonify
    if name == "app":
        return workspace_app(keys)
    if name == "chunk":
        return chunk_app(keys,folder)
    if name == "lv":
        os.environ.update(VECTOPLAN_MODEL_KEY=keys["lv"], VECTOPLAN_LV_CORE_API_KEY=keys["core"],
                          VECTOPLAN_CORE_INTERNAL_URL=urls["core"], VECTOPLAN_MODEL_POLL_SECONDS="0",
                          VECTOPLAN_LIBRARY_INTERNAL_URL=urls["library"],
                          VECTOPLAN_FILECLOUD_INTERNAL_URL=urls["filecloud"])
    from app import create_app
    if name == "automatic-plan":
        app = create_app()

        @app.before_request
        def private_solver():
            assert not any(h in request.headers for h in ("Authorization", "Cookie", "X-CAD-Access",
                           "X-Vectoplan-Filecloud-Access", "X-Service-API-Key"))
        return app
    if name == "filecloud":
        from extensions import db
        from models import FileNode, FileVersion, Publication
        app = create_app("testing", dict(SQLALCHEMY_DATABASE_URI="sqlite:///:memory:", AUTO_CREATE_SCHEMA=True,
            AUTH_REQUIRED=True, PROJECT_ACCESS_REQUIRED=True, BOOTSTRAP_DEVELOPMENT_DEFAULTS=False,
            VECTOPLAN_FILECLOUD_ACCESS_TICKET_SECRET=keys["filecloud"]))

        @app.before_request
        def availability():
            if request.path == "/api/v1/project-files":
                assert not any(h in request.headers for h in ("Authorization","Cookie","X-Service-API-Key","X-CAD-Access"))
                assert request.headers.get("X-Vectoplan-Filecloud-Access")
                if (folder/"down").exists():
                    return jsonify(error="unavailable"),503

        @app.after_request
        def record(response):
            if request.path == "/api/v1/project-files" and response.status_code == 200:
                records = list(db.session.scalars(db.select(Publication)))
                assert len(records)==1
                item = records[0]
                node = db.session.get(FileNode,item.node_id)
                assert node.project.external_id == APP and item.object_id == CORE and item.kind == "design"
                actual = dict(version=node.version, previous=db.session.query(FileVersion).count(),
                              sequence=item.sequence, model=json.loads(node.content))
                (folder/"published").write_text(json.dumps(actual),encoding="utf-8")
                if (folder/"lost").exists():
                    return app.make_response((jsonify(error="receipt_lost"),503))
            return response
        return app
    app = create_app("testing")
    if name in ("cad", "editor") and "automatic-plan" in urls:
        app.config.update(AUTOMATIC_PLAN_INTERNAL_URL=urls["automatic-plan"],
                          VECTOPLAN_EDITOR_AUTOMATIC_PLAN_INTERNAL_URL=urls["automatic-plan"])
    if name == "lv":
        from extensions import db
        with app.app_context():
            assert db.engine.url.get_backend_name() == "sqlite"
            db.create_all()
    if name == "core":
        from extensions import db
        from models import CoreProject
        app.config.update(REQUIRE_INTERNAL_AUTH=True,INTERNAL_API_KEY=keys["core"],
                          CHUNK_INTERNAL_URL=urls["chunk"],CHUNK_SERVICE_API_KEY=keys["chunk"])
        with app.app_context():
            assert db.engine.url.database == ":memory:"
            db.create_all()
            project = CoreProject(project_id=CORE, app_project_id=APP, chunk_project_id=CHUNK,
                                  chunk_universe_id=UNIVERSE, chunk_world_id=WORLD)
            db.session.add(project)
            if "lv" in keys:
                # Already converted bridge document, metres and Z up. No external converter.
                from hashlib import sha256
                from models import CadDocument
                vertices = [[x,y,z] for z in (0,1) for x,y in ((10,0),(11,0),(11,1),(10,1))]
                faces = [[3,2,1,0],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]]
                triangles = [t for a,b,c,d in faces for t in ([a,b,c],[a,c,d])]
                mesh = dict(kind="mesh",vertices=vertices,triangles=triangles)
                bridge = dict(schemaVersion="cad-bridge-model/0.1", coordinateFrame=dict(lengthUnit="m"),
                              geometries=[dict(id="geo",representation=mesh)],
                              elements=[dict(id="part", geometryRefs=["geo"])])
                db.session.add(CadDocument(project=project,document_id="doc04",filename="sample.cadbridge",
                    source_format="cadbridge",status="ready",units="m",unit_scale_mm=1000,
                    sha256=sha256(json.dumps(bridge).encode()).hexdigest(),metadata_json={"bridgeModel":bridge}))
            db.session.commit()

        @app.before_request
        def boundary():
            assert "Cookie" not in request.headers and "X-Vectoplan-Filecloud-Access" not in request.headers
    if name == "cad":
        app.config.update(CORE_SERVICE_API_KEY=keys["core"],CORE_INTERNAL_URL=urls["core"],
                          VECTOPLAN_FILECLOUD_INTERNAL_URL=urls["filecloud"])

        @app.before_request
        def boundary():
            assert not any(h in request.headers for h in ("Cookie","Authorization","X-Service-API-Key"))
            if request.method=="GET":
                assert "X-Vectoplan-Filecloud-Access" not in request.headers
    if name == "editor":
        app.config.update(VECTOPLAN_EDITOR_ACCESS_TICKET_SECRET=keys["editor"],
                          VECTOPLAN_EDITOR_CAD_SERVICE_INTERNAL_URL=urls["cad"])
    return app


def run_service(name, folder):
    from werkzeug.serving import make_server, WSGIRequestHandler
    sys.path.insert(0,str(Path.cwd()))
    options = json.load(sys.stdin)
    app = make_service(name,folder,**options)

    class Quiet(WSGIRequestHandler):
        def log_request(self,*args,**kwargs):
            pass  # The Editor login URL includes a short-lived access ticket.

    with make_server("127.0.0.1",0,app,request_handler=Quiet) as server:
        server.timeout = .2
        (folder/name).write_text(f"http://127.0.0.1:{server.server_port}", encoding="ascii")
        while folder.exists() and not (folder/(name+".stop")).exists():
            server.handle_request()


@contextmanager
def serve(name, folder, urls, keys):
    cwd = Path(__file__).resolve().parents[1]/"services"/("vectoplan-"+name)
    with subprocess.Popen([sys.executable,"-B",str(Path(__file__).resolve()),name,str(folder)],
                          cwd=cwd,stdin=subprocess.PIPE) as proc:
        try:
            proc.stdin.write(json.dumps(dict(keys=keys,urls=urls)).encode())
            proc.stdin.close()
            for _ in range(450):
                if proc.poll() is not None:
                    raise RuntimeError("Start failed: "+name)
                if (folder/name).exists() and (folder/name).stat().st_size:
                    urls[name]=(folder/name).read_text(encoding="ascii")
                    break
                time.sleep(.1)
            else:
                raise TimeoutError(name)
            yield
        finally:
            (folder/(name+".stop")).touch()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.terminate()


def design():
    points = [[0,0],[4000,0],[4000,50],[0,50]]
    mesh = dict(vertices=[[x,y,z] for y in (0,3000) for x,z in points],
                faces=[[0,1,2,3],[7,6,5,4],[1,0,4,5],[2,1,5,6],[3,2,6,7],[0,3,7,4]])
    feature = dict(version=1,revision=3,scope="manual_77",key="north",zone="hall")
    body = dict(design="box",feature=feature,role="wall",material_ref="glass",mesh_mm=mesh,
                center_mm=[2000,25],width_mm=4000,depth_mm=50,height_mm=3000,preview_base_mm=0,
                preview_color="#abcabc",turn_deg=0,radius_mm=0,top_pct=100,slope_mm=0,label="Nordfront")
    return dict(format="vectoplan-cad-model/1",changeId="one",planScale=[1,-1],
                building=dict(activeStoreyId="eg",storeys=[dict(id="eg",elevationMm=0,heightMm=3000)]),
                bodies=[dict(id=SOURCE,storey="eg",body=body)])


def clients(urls,keys):
    def call(service,path,headers,method="GET",data=None,expected=200):
        req=Request(urls[service]+path,method=method,headers={"Content-Type":"application/json",**headers},
                    data=json.dumps(data).encode() if data is not None else None)
        try:
            response=urlopen(req,timeout=18)
        except HTTPError as error:
            response=error
        with response:
            value=json.load(response) if "application/json" in response.headers.get("Content-Type","") else {}
            assert response.status in (expected if isinstance(expected,tuple) else (expected,)), (
                service,path,expected,response.status,value.get("error"),value.get("message"))
            return response.status,value

    def login(role):
        urls_for_user=call("app","/test/workspace",{"Cookie":"test_login="+keys[role]})[1]
        grants={}
        for name,value in urls_for_user.items():
            parsed=urlsplit(value)
            fragment=parse_qs(parsed.fragment)
            if name == "lv":
                grants[name] = {"X-Model-Access":fragment["model_access"][0],"X-Vectoplan-Project-Id":APP}
                continue
            assert "cad_publication" not in parsed.query and "cad_access" not in parsed.query
            assert ("cad_publication" in fragment)==(role=="owner")
            headers={"X-CAD-Access":fragment["cad_access"][0],"X-Vectoplan-Project-Id":APP}
            assert headers["X-CAD-Access"].startswith("rw." if role=="owner" else "ro.")
            if name=="editor":
                class NoRedirect(HTTPRedirectHandler):
                    def redirect_request(self,*args,**kwargs):
                        return None
                try:
                    build_opener(NoRedirect).open(urls[name]+"/editor/?"+parsed.query,timeout=15)
                except HTTPError as error:
                    assert error.code==303, error.code
                    assert "vp_access_ticket" not in error.headers["Location"]
                    headers["Cookie"]=error.headers["Set-Cookie"].split(";")[0]
                    error.close()
                else:
                    raise AssertionError("Missing Editor ticket exchange")
            grants[name]=headers
            if role=="owner":
                grants[name+"_write"]={**headers,"X-Vectoplan-Filecloud-Access":fragment["cad_publication"][0]}
        return grants

    return call, login


def exercise(urls,keys,folder):
    call, login = clients(urls, keys)
    def check_file(revision):
        saved=json.loads((folder/"published").read_text(encoding="utf-8"))
        assert (saved["version"],saved["sequence"],saved["previous"])==(revision,revision,revision-1), saved.keys()
        live=call("cad",CAD,owner["cad"])[1]
        assert saved["model"]==live["model"] and live["revision"]==revision and not live["filecloudPending"]

    owner, reader=login("owner"),login("reader")
    edit, cad=owner["editor_write"],owner["cad_write"]
    model=design()
    first=dict(revision=0,model=model)
    call("cad",CAD,reader["cad"],"PUT",first,403)
    call("editor",SCENE,reader["editor"],"POST",dict(revision=0),403)
    call("editor",SCENE.replace(WORLD,"world-other"),owner["editor"],expected=403)
    call("editor",SCENE.replace(CHUNK,"chunk-other"),owner["editor"],expected=401)
    call("cad",CAD,{**cad,"X-Vectoplan-Project-Id":"prj_other"},"PUT",first,403)
    expired=int(time.time())-5
    sig=hmac.digest(keys["core"].encode(), f"cad-model-v1:{CORE}:rw:{expired}".encode(),"sha256").hex()
    call("cad",CAD,{"X-CAD-Access":f"rw.{expired}.{sig}"},"PUT",first,403)
    assert call("cad",CAD,owner["cad"])[1]["revision"]==0
    print("OK  App membership, Editor cookie, reader, wrong project/world, expired access",flush=True)
    saved=call("cad",CAD,cad,"PUT",first)[1]
    assert saved["filecloud"]=="created",saved
    check_file(1)
    assert call("editor",SCENE,reader["editor"])[1]["bodies"]==model["bodies"]
    facts=call("core","/api/v1/projects/by-app/"+APP+"/quantities",{"X-Service-API-Key":keys["core"]})[1]
    assert not facts["issues"] and len(facts["rows"])==1,str(facts)[:500]
    assert facts["rows"][0]["id"]=="cad/"+SOURCE and facts["rows"][0]["area"]==12
    assert (folder/"projection").exists()
    print("OK  CAD v1, Filecloud v1, one 12 m² wall despite real Chunk projection",flush=True)
    (folder/"down").touch()
    patch=dict(id=SOURCE,revision=1,color="#aaccee")
    saved=call("editor",SCENE,edit,"POST",patch)[1]
    assert saved["revision"]==2 and saved["filecloudPending"],saved
    assert call("cad",CAD,reader["cad"])[1]["filecloudPending"]
    assert call("editor",SCENE,reader["editor"])[1]["filecloudPending"]
    call("cad",CAD,cad,"PUT",first,409)
    call("editor",SCENE,edit,"POST",patch,409)
    call("cad",CAD+"/delivery",reader["cad"],"POST",{},403)
    call("editor",SCENE,reader["editor"],"POST",dict(revision=2,retryDelivery=True),403)
    (folder/"down").unlink()
    retry=dict(revision=2,retryDelivery=True)
    (folder/"lost").touch()
    assert call("editor",SCENE,edit,"POST",retry)[1]["filecloudPending"]
    (folder/"lost").unlink()
    assert not call("editor",SCENE,edit,"POST",retry)[1]["filecloudPending"]
    check_file(2)
    assert not call("cad",CAD+"/delivery",cad,"POST",{})[1]["filecloudPending"]
    check_file(2)
    print("OK  v2 survives outage, lost acknowledgement, repeat delivery and stale changes",flush=True)
    previous=call("cad",CAD,owner["cad"])[1]["model"]
    previous["changeId"]="concurrent-cad"
    with ThreadPoolExecutor(max_workers=2) as pool:
        a=pool.submit(call,"cad",CAD,cad,"PUT",dict(revision=2,model=previous),(200,409))
        b=pool.submit(call,"editor",SCENE,edit,"POST",dict(revision=2,id=SOURCE,color="#ffeecc"),(200,409))
        assert sorted([a.result()[0],b.result()[0]])==[200,409]
    check_file(3)
    print("OK  two clients, one v3, one 409",flush=True)
    for version in (3,4):
        pending=call("editor",SCENE,owner["editor"],"POST",dict(
            revision=version,id=SOURCE,color="#ff000"+str(version)))[1]
        assert pending["filecloudPending"]
    assert not call("cad",CAD+"/delivery",cad,"POST",{})[1]["filecloudPending"]
    check_file(5)
    assert not call("editor",SCENE,reader["editor"])[1]["filecloudPending"]
    print("OK  v4 + v5 queued without credentials and delivered in order",flush=True)
    config=dict(project=APP,core=CORE,id=SOURCE,prefix=urls["cad"]+"/api/v1/cad",
                scene=urls["editor"]+SCENE,editor=edit,grant=dict(cad_access=cad["X-CAD-Access"],
                cad_publication=cad["X-Vectoplan-Filecloud-Access"]))
    subprocess.run(["node","tests/project_offline.cjs"],input=json.dumps(config).encode(),timeout=30,
                   cwd=Path(__file__).resolve().parents[1],check=True)
    check_file(7)
    assert call("cad",CAD,owner["cad"])[1]["model"]["bodies"][0]["body"]["preview_color"]=="#223388"


def main():
    if not __debug__:
        raise RuntimeError("Tests require Python assertions")
    keys={k:secrets.token_hex(24) for k in ("owner","reader","core","chunk","editor","filecloud")}
    urls={}
    with tempfile.TemporaryDirectory() as tmp, ExitStack() as stack:
        folder=Path(tmp)
        for service in ("app","chunk","filecloud","core","cad","editor"):
            stack.enter_context(serve(service,folder,urls,keys))
        exercise(urls,keys,folder)


if __name__=="__main__":
    if len(sys.argv)==3:
        run_service(sys.argv[1],Path(sys.argv[2]))
    else:
        main()
