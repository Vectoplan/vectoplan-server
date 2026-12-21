from hashlib import sha256
import json
import pytest
from itsdangerous import URLSafeTimedSerializer

import app as qa


@pytest.fixture
def run(monkeypatch):
    secret = "x"*32
    monkeypatch.setenv("VECTOPLAN_QS_GATEWAY",secret)
    app = qa.app
    client = app.test_client()
    def relay(payload, *, edit=True, manage=True):
        body = json.dumps(payload).encode()
        token = URLSafeTimedSerializer(secret,salt="vp-qs-v1").dumps(dict(
            page=False,actor="test",edit=edit,manage=manage,project="prj_1",digest=sha256(body).hexdigest()))
        return client.post("/workspace",data=body,headers={"Content-Type":"application/json",
            "X-Project-QS":token,"X-Vectoplan-Filecloud-Access":"test"})
    return relay


def test_import_pins_source_and_requires_project_write(run,monkeypatch):
    page=dict(id=42, title="Beton",path="bau/beton",updatedAt="t1",content="Quelle")
    events=[]
    def call(ctx,service,*,payload=None,**params):
        if service=="wiki":
            return {"page":page}
        assert service=="filecloud"
        if payload and "published_node" not in payload:
            events.append(payload)
        return {"ok":True}
    monkeypatch.setattr(qa,"call",call)
    monkeypatch.setattr(qa,"deliver",lambda *a:[{"node_id":1}])
    data=dict(action="create",category="concept",wiki=page["path"],scope="BA 1",text="Ergänzung")
    assert run(data,edit=False).status_code==403
    assert run(dict(data,updated="old")).status_code==409
    assert run(dict(data,updated="t1",positions=["item_other"])).status_code==422
    assert not events
    assert run(dict(data,updated="t1")).json["archived"]
    assert events[0]["status"]=="Entwurf"
    assert events[0]["source"]["wiki"]==page and events[0]["text"]=="Ergänzung"
    extra=dict(data, wiki="", title="PCC", references=[{"path":page["path"],"updated":"t1"}])
    assert run(extra).status_code==200
    assert events[1]["source"]["references"]==[page]
    assert run(dict(extra, references=extra["references"]*2)).status_code==422
    assert run(dict(extra, references=[{"path":page["path"],"updated":"old"}])).status_code==409
    assert len(events)==2


def test_reject_untrusted_and_missing_measurements(run,monkeypatch):
    assert qa.app.test_client().post("/workspace",json={"action":"records"}).status_code==403
    assert run(dict(action="create",category="concept",wiki="../secret",scope="BA 1")).status_code==422
    assert run(dict(action="create",category="material",scope="",title="Material")).status_code==422
    old=dict(status="Eingereicht",sequence=2,key="a"*64,archived=True,group="material",lv="lv",fingerprint="old")
    def call(ctx,service,**kw):
        assert not kw.get("payload")
        return {"events":[old]} if service=="filecloud" else {"groups":[]}
    monkeypatch.setattr(qa,"call",call)
    assert run(dict(action="status",key=old["key"],sequence=2,status="Freigegeben",note="Beleg")).status_code==409
