from contextlib import contextmanager
import base64
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from hashlib import sha256
import json
from uuid import uuid4

import pytest
from itsdangerous import URLSafeTimedSerializer

from app import create_app
from extensions import db
from models import Mailbox, Message, Organization, ShortAddress
from services import mailbox, transport


@pytest.fixture
def app():
    app = create_app(dict(TESTING=True, SQLALCHEMY_DATABASE_URI="sqlite://", MAIL_DOMAIN="vectoplan.test",
                          MAIL_SECRET="m"*32, MAIL_ENCRYPTION_KEY="k"*32, MAIL_RELAY_HOST=""))
    with app.app_context():
        db.create_all()
        yield app
        db.session.remove()
        db.drop_all()


@pytest.fixture
def api(app):
    client = app.test_client()

    def call(data=None, *, op="action", pid="p1", name="Schillerbrücke", org="a"*64, manage=True,
             edit=True, mid=None, mutate=False):
        raw = json.dumps(data or {}).encode()
        claims = dict(project=pid, name=name, org=org, actor="u1", manage=manage, edit=edit,
                      id=mid, operation=op, digest=sha256(raw).hexdigest())
        ticket = URLSafeTimedSerializer(app.config["MAIL_SECRET"], salt="vectoplan-mail-v1").dumps(claims)
        return client.post("/workspace", headers={"X-Project-Mail":ticket},
                           data=b"{}" if mutate else raw, content_type="application/json")
    return call


def test_permissions_and_reservations(app, api):
    assert app.test_client().post("/workspace").status_code == 403
    assert api({"action":"list"},mutate=True).status_code == 403
    assert api(op="provision").json["ok"]
    first = api({"action":"list"}).json
    assert first["address"].startswith("schillerbruecke@")
    assert api({"action":"list"},name="Anderer Name").json["address"] == first["address"]
    assert api({"action":"list"},pid="p2").json["address"] != first["address"]
    assert api({"action":"list"},org="b"*64).status_code == 403
    assert api({"action":"settings","provider":"hosted"},manage=False).status_code == 403
    assert api({"action":"import"},edit=False).status_code == 403
    assert "Mailserver einrichten" in api(op="page").text
    assert 'id="openSettings"' not in api(op="page",manage=False).text
    assert 'id="compose"' not in api(op="page",edit=False,manage=False).text


def test_hosted_delivery_retries_and_archive(api, monkeypatch):
    docs = []
    def deliver(project, files):
        docs.extend(files)
        return [{"status":"created"} for d in files]
    monkeypatch.setattr(mailbox,"deliver",deliver)
    assert api({"action":"settings","provider":"hosted"}).status_code == 200
    second = api({"action":"list"},pid="p2",name="Rathaus").json
    assert second["provider"] == "hosted"
    data = dict(action="send", requestId=str(uuid4()), category="bauherr",subject="Termin",
                body="Text <img src=x>", to=second["address"],filename="Notiz.txt",
                attachment=base64.b64encode(b"Plan").decode())
    sent = api(data)
    assert sent.status_code==200, sent.json
    assert api(data).json == sent.json
    assert len(docs) == 1 and docs[0]["category"] == "bauherr"
    assert b"Notiz.txt" in docs[0]["content"]
    assert api({"action":"read","id":sent.json["id"]}, pid="p2").status_code == 422
    incoming, = api({"action":"list"},pid="p2").json["items"]
    assert not incoming["archived"]
    assert api({"action":"archive"},pid="p2").status_code == 200
    assert docs[1]["content"] == docs[0]["content"]
    assert api(op="download",mid=incoming["id"],pid="p2").data == docs[0]["content"]
    assert api({"action":"category","id":incoming["id"],"category":"planer"},pid="p2").status_code == 200
    assert docs[2]["object"]==docs[1]["object"] and docs[2]["sequence"]==2
    assert docs[2]["category"]=="planer"
    assert api({"action":"list","search":"TERMin","category":"planer"},pid="p2").json["items"][0]["archived"]
    assert api(dict(data,requestId=str(uuid4()),to="no@example.org")).status_code == 422
    assert api(dict(data,requestId=str(uuid4()),subject="bad\nheader")).status_code == 422


def test_eml_import_preserves_original_and_no_html(api):
    msg = EmailMessage()
    msg["From"] = "Bauherr <kunde@example.test>"
    msg["Subject"] = "Protokoll"
    msg.set_content("<style>bad</style><p>Hallo</p><script>bad</script>", subtype="html")
    raw = msg.as_bytes()
    data = dict(action="import", category="protokolle",file=base64.b64encode(raw).decode())
    mid = api(data).json["id"]
    assert api(data).json["id"]==mid
    assert Message.query.count()==1
    assert api(op="download", mid=mid).data==raw
    assert api({"action":"read","id":mid}).json["body"] == "Hallo"
    assert api({"action":"list"}).json["pending"]==1
    assert api(dict(data,category="../")).status_code == 422


def test_organization_smtp_and_imap(api,monkeypatch):
    cfg = dict(action="settings",provider="external",domain="projekte.example.org",smtpUser="a",
               smtpPassword="testpwd",smtpHost="smtp.example.org",smtpPort=587,
               imapHost="imap.example.org",imapUser="b",imapPassword="testpwd")
    sent = []
    address = "schillerbruecke@projekte.example.org"

    class Provider:
        def response(self,name):
            return "OK",[b"123"]
        def uid(self,cmd,*args):
            if cmd=="search":
                return "OK",[b"11 12"]
            envelope = address if args[0]=="11" else "other@projekte.example.org"
            data = f"Delivered-To: {envelope}\r\nFrom: a@example.org\r\nTo: {address}\r\nSubject: Info\r\n\r\nHallo"
            return "OK",[(b"",data.encode())]
        def sendmail(self,sender,recipients,raw):
            sent.append((sender,recipients))
            return {"cc@example.org": (550, b"Not accepted")} if len(recipients) > 1 else {}

    @contextmanager
    def connect(settings,**kw):
        assert settings["smtpPassword"] == "testpwd"
        yield Provider()
    monkeypatch.setattr(transport,"inbox",connect)
    monkeypatch.setattr(transport,"outgoing",connect)
    assert api(cfg).status_code==200
    box=db.session.get(Mailbox,"p1")
    assert b"testpwd" not in box.organization.connection
    assert api({"action":"sync"}).status_code==200
    assert api({"action":"sync"}).status_code==200
    assert Message.query.count()==1
    assert api(dict(action="send",subject="Plan",body="Hallo",to="user@example.org", category="planer",
                    requestId=str(uuid4()))).status_code==200
    assert sent == [(address,["user@example.org"])]
    assert "testpwd" not in api({"action":"list"}).text
    result = api(dict(action="send", subject="Kopie", body="Text", to="user@example.org",
                      cc="cc@example.org", category="planer", requestId=str(uuid4())))
    assert result.json["partial"]
    assert sent[-1] == (address, ["user@example.org", "cc@example.org"])


def test_upgrade_preserves_existing_addresses_and_separates_organizations(app, api):
    scope = "a"*64
    old = "bim-planung-zkb-winnenden-endersbach-und-stg-vai"
    original = old + "@" + mailbox.hosted_domain(scope)
    db.session.add(Mailbox(project="p1", alias=old, organization=Organization(
        id=scope, domain=mailbox.hosted_domain(scope), provider="hosted")))
    db.session.commit()
    for _ in range(2):
        result = app.test_cli_runner().invoke(args=["init-db"])
        assert result.exit_code == 0, result.exception
        assert ShortAddress.query.count() == 1
        assert api(dict(action="list")).json["address"] == "bim-zkb@vectoplan.test"
    assert transport.lookup(original).project == "p1"
    assert transport.lookup("BIM-ZKB@vectoplan.test").project == "p1"
    assert api(dict(action="settings", provider="hosted"), pid="p2", org="b"*64, name=old).status_code == 200
    second = api(dict(action="list"), pid="p2", org="b"*64).json["address"]
    assert second.startswith("bim-zkb-") and transport.lookup(second).project == "p2"
    assert transport.lookup(original).project == "p1"
    assert not transport.lookup("unbekannt@vectoplan.test")
    first = db.session.get(Mailbox, "p1")
    first.organization.provider = "external"
    first.organization.domain = "projekt.example.net"
    db.session.commit()
    assert first.address == "bim-zkb@projekt.example.net"
    assert not transport.lookup(original)


def test_upgrade_keeps_existing_external_addresses(app):
    domain = "projekt.example.net"
    old = "langes-bestehendes-projekt"
    db.session.add(Mailbox(project="legacy", alias=old, organization=Organization(
        id="a"*64, domain=domain, provider="external")))
    db.session.commit()
    result = app.test_cli_runner().invoke(args=["init-db"])
    assert result.exit_code == 0, result.exception
    assert db.session.get(Mailbox, "legacy").address == old + "@" + domain
    assert not transport.lookup("langes@vectoplan.test")


def test_unknown_sender_assignment_scope_and_removal(api, monkeypatch):
    docs = []
    def deliver(project, files):
        docs.extend(files)
        return [{"status":"moved"} for file in files]
    monkeypatch.setattr(mailbox, "deliver", deliver)

    def receive(number, pid="p1", sender="Plan@Example.test", chosen=""):
        raw = f"From: {sender}\r\nSubject: Bauprotokoll\r\n\r\nText {number}".encode()
        response = api(dict(action="import", category=chosen, file=base64.b64encode(raw).decode()), pid=pid)
        return response.json["id"]

    def read(mid, pid="p1"):
        return api(dict(action="read", id=mid), pid=pid).json

    first, second = receive(1), receive(2, sender="plan@example.test")
    manual = receive(3, chosen="protokolle")
    assert len(api(dict(action="list", category="allgemein")).json["items"]) == 2
    assert read(first)["category"] == "allgemein"
    rule = dict(action="senderCategory", id=first, category="planer")
    assert api(rule, edit=False).status_code == 403
    assert api(rule, pid="p2").status_code == 422
    assert api(rule).status_code == 200
    assert read(first)["senderCategory"] == read(second)["category"] == "planer"
    assert read(manual)["category"] == "protokolle"
    assert [doc["sequence"] for doc in docs] == [1, 1, 1, 2, 2]
    assert docs[0]["content"] == next(d["content"] for d in docs[3:] if d["object"] == docs[0]["object"])
    assert read(receive(4, sender="PLAN@example.test"))["category"] == "planer"
    assert read(receive(5, pid="p2"), "p2")["category"] == "allgemein"
    assert read(receive(6, sender="andere@example.test"))["category"] == "allgemein"
    assert api(dict(rule, category="allgemein")).status_code == 200
    assert read(first)["category"] == "planer"
    assert read(receive(7))["category"] == "allgemein"


def test_recipients_formatting_and_legacy_alias(api):
    assert api(dict(action="settings", provider="hosted")).status_code == 200
    to = api(dict(action="list"), pid="p2", name="Rathaus").json["address"]
    cc = api(dict(action="list"), pid="p3", name="Schule").json["address"]
    old = "rathaus@" + mailbox.hosted_domain("a"*64)
    data = dict(action="send", requestId=str(uuid4()), category="bauherr", subject="Protokoll",
                body="Hallo", html='<b class="test">Hallo</b><img src="x">', important=True,
                to=to+";"+old, cc=cc+", "+to.upper())
    for bad in ["anderer@vectoplan.test", "nichts", "info@example.test", cc+"\r\nBcc: other@x.org"]:
        assert api(dict(data, requestId=str(uuid4()), cc=bad)).status_code == 422
    assert Message.query.filter_by(direction="in").count() == 0
    sent = api(data).json
    assert api(data).json == sent
    assert not sent["partial"]
    raw = api(op="download",mid=sent["id"]).data
    msg = BytesParser(policy=policy.default).parsebytes(raw)
    assert str(msg["To"]) == to + ", " + old and str(msg["Cc"]) == cc
    assert msg.get_body(("html",)).get_content().strip() == "<b>Hallo</b>"
    assert msg.get_body(("plain",)).get_content().strip() == "Hallo"
    assert str(msg["Importance"]) == "high"
    for project in ("p2", "p3"):
        item, = api(dict(action="list"),pid=project).json["items"]
        assert item["category"] == "allgemein"
        assert api(dict(action="read",id=item["id"]),pid=project).json["cc"] == cc
    assert api(dict(action="senderCategory", id=sent["id"], category="planer")).status_code == 422
