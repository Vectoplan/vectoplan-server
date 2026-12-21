"""Internal API invariants. No project fixtures or filesystem output."""
import pytest

import app as service


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(service, "KEY", "local-test")
    return service.app.test_client()


def test_only_the_app_can_open_the_bound_project(client):
    endpoint = "/api/v1/schall/planning/acoustics"
    assert client.post(endpoint, json={}).status_code == 403
    headers = {"X-Service-API-Key": "local-test", "X-Vectoplan-Project-Id": "p"}
    assert client.post(endpoint, json={"project": "q"}, headers=headers).status_code == 403
    assert client.post(endpoint, json={"project": "p"}, headers=headers).status_code == 422


def test_preview_is_read_only_and_export_needs_ticket_and_matching_hash(client, monkeypatch):
    sent = []
    def deliver(project, documents):
        sent.append((project, documents[0]))
        return [{"status": "created"}]

    monkeypatch.setattr(service, "deliver", deliver)
    headers = {"X-Service-API-Key": "local-test", "X-Vectoplan-Project-Id": "p"}
    body = dict(project="p", name="CAD", design={}, changes={}, version=1, model="1", actor=1, changed="")
    def post(op):
        return client.post("/api/v1/schall/planning/" + op, json=body, headers=headers)

    first = post("acoustics").json
    assert first["geometry"]["issues"] and not first["results"]
    body["known"] = first["hash"]
    assert post("acoustics").json["geometry"] is None
    assert post("bookpdf").status_code == 403
    headers["X-Vectoplan-Filecloud-Access"] = "local"
    body["hash"] = "older"
    assert post("bookpdf").status_code == 409 and not sent
    body["hash"] = first["hash"]
    assert post("bookpdf").status_code == 409 and not sent
    body["frozen"] = first
    result = post("bookpdf")
    assert result.status_code == 200 and result.mimetype == "application/pdf"
    assert result.headers["X-Vectoplan-Filecloud"] == "created"
    assert result.data.startswith(b"%PDF") and post("bookpdf").data == result.data
    project, report = sent[0]
    assert project == "p" and report["object"] == "planning:acoustics"
    assert report["sequence"] == 1 and report["content"] == result.data
