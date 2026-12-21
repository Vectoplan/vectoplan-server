import json
import struct
import time
from concurrent.futures import ThreadPoolExecutor

import pytest

from app import create_app
from extensions import db
from models import Job
from src.contracts import normalize

CAD={"X-Core-Project":"core-one","X-Render-Key":"c"*32}
WORKER={"X-Render-Key":"w"*32}
CAMERA=dict(type="orthographic",position=[1,3,7],quaternion=[0,0,0,1],height=6,fov=48,aspect=1.6)
SPEC=dict(schema=1,mode="photo",shot="shot-01",quality="draft",cameras=[CAMERA])
PREFIX="/api/v1/"


def glb(external=False):
    doc={"asset":{"version":"2.0"},"buffers":[{"byteLength":36}],
         "bufferViews":[{"buffer":0,"byteLength":36}],
         "accessors":[{"bufferView":0,"count":3,"componentType":5126,"type":"VEC3"}],
         "meshes":[{"primitives":[{"attributes":{"POSITION":0}}]}],"nodes":[{"mesh":0}],
         "scenes":[{"nodes":[0]}]}
    if external:
        doc["images"]=[{"uri":"external.png"}]
    meta=json.dumps(doc).encode()
    meta+=b" "*(-len(meta)%4)
    return (struct.pack("<4sIIII",b"glTF",2,64+len(meta),len(meta),0x4e4f534a)+meta+
            struct.pack("<II9f",36,0x004e4942,0,0,0,1,0,0,0,1,0))


@pytest.fixture
def app(tmp_path):
    yield_app=create_app(dict(TESTING=True,STORAGE=tmp_path,SQLALCHEMY_DATABASE_URI="sqlite:///"+(tmp_path/"test.sqlite").as_posix(),
                              CAD_SECRET="c"*32,WORKER_SECRET="w"*32))
    yield yield_app
    with yield_app.app_context():
        db.session.remove()
        db.engine.dispose()


def submit(client):
    scene=client.post(PREFIX+"scenes",headers=CAD,data=glb()).json["id"]
    response=client.post(PREFIX+"renders",headers=CAD,json=dict(SPEC,scene=scene))
    assert response.status_code==202,response.json
    return response.json["id"]


def claim(client,name="local"):
    return client.post(PREFIX+"worker/claim",headers=WORKER,json=dict(worker=name))


def test_auth_validation_and_isolation(app):
    c=app.test_client()
    assert c.get(PREFIX+"renders").status_code==403
    assert c.get(PREFIX+"renders",headers=WORKER).status_code==403
    assert c.post(PREFIX+"worker/claim",headers=CAD).status_code==403
    for data in [b"invalid",glb(True),glb()[:-1]]:
        assert c.post(PREFIX+"scenes",headers=CAD,data=data).status_code==400
    a=submit(c)
    assert c.get(PREFIX+"renders/"+a,headers={**CAD,"X-Core-Project":"other"}).status_code==404
    assert c.get(PREFIX+"renders/"+a+"/result",headers=CAD).status_code==409
    assert c.post(PREFIX+"renders",headers=CAD,json={**SPEC,"cameras":[]}).status_code==400
    assert c.post(PREFIX+"renders",headers=CAD,json={**SPEC,"exposure":999}).status_code==400
    assert c.post(PREFIX+"renders",headers=CAD,json={**SPEC,"mode":"film"}).status_code==400
    assert normalize(dict(SPEC,mode="pano"))["size"]==[1280,640]
    assert normalize(dict(SPEC,ratio="9:16"))["size"]==[720,1280]


def test_render_styles_and_room_lighting():
    for style in ("custom","natural","realistic","interior","day","overcast","dawn","twilight",
                  "night","mono","pencil","color","watercolor","hybrid"):
        spec=normalize(dict(SPEC,style=style,rooms=[[1,2,3]],roomLight=127,reflection=85,split=26))
        assert spec["style"]==style and spec["rooms"]==[[1,2,3]]
        assert (spec["roomLight"],spec["reflection"],spec["split"])==(127,85,26)
    for k,v in (("style","invalid"),("rooms",[[1,2]]),("rooms",[[1,2,3]]*129),("reflection",101),
                ("stroke",-1),("roomLight",201),("split",101),("shadowStrength",101)):
        with pytest.raises(ValueError):
            normalize(dict(SPEC,**{k:v}))


def test_sky_and_lawn_controls():
    for sky in ("clear","cloudy","overcast","dusk","dawn","twilight","night"):
        settings = normalize(dict(SPEC,sky=sky,skyLight=250,skyTurn=-180,grassHeight=0,grassDensity=100,grassBend=85,grassWidth=8,grassVariation=75))
        assert settings["sky"]==sky
        assert settings["skyLight"]==250 and settings["skyTurn"]==-180
        assert (settings["grassBend"], settings["grassWidth"], settings["grassVariation"])==(85,8,75)
        assert settings["grassHeight"]==0 and settings["grassDensity"]==100
    for key,value in (("sky","unknown"),("skyLight",251),("skyTurn",-181),
                      ("grassHeight",41),("grassDensity",-1),("grassBend",101),("grassWidth",0),("grassVariation",-1)):
        with pytest.raises(ValueError):
            normalize({**SPEC,key:value})


def test_photo_series_validates_before_queueing(app):
    c=app.test_client()
    sid=c.post(PREFIX+"scenes",headers=CAD,data=glb()).json["id"]
    def queue(*rows,mode="photo"):
        return c.post(PREFIX+"renders",headers=CAD,json=dict(SPEC,scene=sid,mode=mode,series=rows))
    a=dict(shot="shot-1",camera=CAMERA,altitude=22)
    b=dict(shot="shot-2",camera=dict(CAMERA,position=[3,8,2]),altitude=43)
    assert queue(a,dict(b,camera={})).status_code==400
    assert queue(a,a).status_code==400
    assert queue(a,b,mode="film").status_code==400
    assert not c.get(PREFIX+"renders",headers=CAD).json["items"]
    response=queue(a,b)
    assert response.status_code==202
    one,two=response.json["items"]
    assert one["series"]==two["series"] and one["number"]==1 and two["number"]==2
    assert one["shot"]=="shot-1" and two["shot"]=="shot-2"
    assert claim(c).json["spec"]["altitude"]==22
    assert claim(c).json["spec"]["cameras"][0]["position"]==[3,8,2]
    app.config["QUEUE_LIMIT"]=3
    assert queue(a,b).status_code==429
    assert len(c.get(PREFIX+"renders",headers=CAD).json["items"])==2


def test_atomic_claim_cancel_and_retry(app):
    c=app.test_client()
    jid=submit(c)
    with ThreadPoolExecutor(2) as pool:
        results=list(pool.map(lambda name:claim(app.test_client(),name),["one","two"]))
    assert sorted(x.status_code for x in results)==[200,204]
    old=next(r.json for r in results if r.status_code==200)
    with app.app_context():
        db.session.get(Job,jid).expires=time.time()-1
        db.session.commit()
    new=claim(c).json
    assert new["id"]==old["id"]==jid and old["lease"]!=new["lease"]
    path=PREFIX+"worker/"+jid+"/heartbeat"
    headers=lambda task:{**WORKER,"X-Render-Lease":task["lease"]}
    assert c.post(path,headers=headers(old),json={"progress":20}).status_code==409
    assert c.post(path,headers=headers(new),json={"progress":40}).status_code==204
    assert c.get(PREFIX+"renders/"+jid,headers=CAD).json["progress"]==40
    assert c.post(PREFIX+"renders/"+jid+"/cancel",headers=CAD).json["status"]=="cancelled"
    assert c.post(path,headers=headers(new),json={"progress":80}).status_code==409
    assert claim(c).status_code==204


def test_results_cache_and_publication(app,monkeypatch):
    c=app.test_client()
    a,b=submit(c),submit(c)
    assert len(list(app.config["STORAGE"].glob("*.glb")))==1
    task=claim(c).json
    assert task["id"]==a
    w=PREFIX+"worker/"+a+"/"
    h={**WORKER,"X-Render-Lease":task["lease"]}
    with c.get(w+"scene",headers=h) as res:
        assert res.data==glb()
    image=b"\x89PNG\r\n\x1a\nexample"
    assert c.post(w+"result",headers=h,data=b"bad").status_code==400
    for kind in ("preview","result"):
        assert c.post(w+kind,headers=h,data=image).status_code==204
        with c.get(PREFIX+"renders/"+a+"/"+kind,headers=CAD) as res:
            assert res.data==image
    assert c.post(w+"failure",headers=h,data=b"stale").status_code==409
    deliveries=[]
    def publish(project,items):
        deliveries.append((project,items))
        return [{"version":1,"status":"created"}]
    monkeypatch.setattr("routes.api.deliver",publish)
    uri=PREFIX+"renders/"+a+"/publish"
    assert c.post(uri,headers=CAD).status_code==403 and not deliveries
    assert c.post(uri,headers={**CAD,"X-Vectoplan-Project-Id":"prj_one"}).json["version"]==1
    project,docs=deliveries[0]
    assert project=="prj_one" and docs[0]["object"]=="shot-01" and docs[0]["content"]==image
    app.config["RETENTION"]=0
    assert c.post(PREFIX+"worker/cleanup",headers=WORKER).status_code==204
    assert c.get(PREFIX+"renders/"+a,headers=CAD).status_code==404
    assert claim(c).json["id"]==b
    assert len(list(app.config["STORAGE"].glob("*.glb")))==1
