"""Project QA. Browser access is exclusively through the authenticated App gateway."""
from datetime import datetime, timezone
from hashlib import sha256
import json
import os
import re

import requests
from flask import Flask, abort, jsonify, render_template, request
from itsdangerous import BadData, URLSafeTimedSerializer
from werkzeug.exceptions import HTTPException

from project_files import deliver, document

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 1024 * 1024
FINAL = {"Freigegeben", "Mit Auflagen", "Abgelehnt"}
PATH = re.compile(r"[a-z0-9][a-z0-9-]*(?:/[a-z0-9][a-z0-9-]*)*")
ENDPOINTS = {
    "lv": ("http://vectoplan-lv:5000", "/v1/qs/materials"),
    "filecloud": ("http://vectoplan-filecloud:5000", "/api/v1/quality/workflow"),
    "library": ("http://vectoplan-library:5000", "/api/v1/material-products"),
    "wiki": ("http://vectoplan-wiki-orchestrator:8090", "/api/v1/qs/pages"),
}


@app.errorhandler(HTTPException)
def error(exc):
    return jsonify(message=exc.description), exc.code


@app.get("/health")
def health():
    return jsonify(ok=True)


def call(ctx, service, *, payload=None, **params):
    default, path = ENDPOINTS[service]
    base = os.getenv("VECTOPLAN_" + service.upper() + "_INTERNAL_URL") or default
    key = os.getenv("VECTOPLAN_QS_WIKI_KEY" if service == "wiki" else "VECTOPLAN_QS_SECRET", "")
    if len(key) < 32:
        abort(503, "QS-Verbindung nicht eingerichtet.")
    headers = {"X-QS-Key": key}
    if service in ("lv", "filecloud"):
        headers["X-Vectoplan-Project-Id"] = ctx["project"]
    if service == "filecloud":
        headers["X-Vectoplan-Filecloud-Access"] = request.headers["X-Vectoplan-Filecloud-Access"]
    try:
        result = requests.request("POST" if payload else "GET", base.rstrip("/") + path,
                                  params=params, headers=headers, json=payload,
                                  timeout=(3, 18), allow_redirects=False)
        if result.status_code == 409:
            abort(409, "Stand geändert. Bitte aktualisieren.")
        if result.status_code in (403, 404):
            abort(result.status_code, service + " · Zugriff verweigert oder Quelle nicht verfügbar.")
        if result.status_code != 200:
            abort(502, service + " konnte die Anfrage nicht verarbeiten.")
        return result.json()
    except (ValueError, requests.RequestException):
        abort(503, service + " ist derzeit nicht erreichbar.")


def text(data, field, limit=255, required=False):
    value = data.get(field, "")
    if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
        abort(422, "Angabe prüfen · " + field)
    return value.strip()


def digest(values):
    return sha256(json.dumps(values, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def wiki(ctx, path):
    path = path.strip("/")
    if not PATH.fullmatch(path) or len(path) > 240:
        abort(422, "Bitte einen gültigen deutschen Wiki-Pfad wählen.")
    return call(ctx, "wiki", path=path)["page"]


def draft(ctx, data):
    scope = text(data, "scope", 160, True)
    category = text(data, "category", required=True)
    if category not in ("material", "concept"):
        abort(422, "Unbekannte Kategorie.")
    lv = text(data, "lv", 160)
    source = {}
    report = call(ctx, "lv", lv=lv) if lv else {}
    group_key = text(data, "group", 64)
    trade = text(data, "trade", 160)
    positions = data.get("positions", [])
    if not isinstance(positions, list) or not all(isinstance(p, str) for p in positions):
        abort(422, "Ungültige LV-Zuordnung.")
    title = text(data, "title")
    if group_key:
        group = next((g for g in report.get("groups", []) if g["key"] == group_key), None)
        if not group or digest(group) != data.get("fingerprint"):
            abort(409, "Materialbedarf geändert. Bitte aktualisieren.")
        source["material"] = group
        positions = [part["id"] for part in group["parts"]]
        trade = group["trade"]
        if category == "material":
            title = " · ".join(filter(None, (group["name"], group["manufacturer"], group["sku"])))[:255]
    if product := text(data, "product_uid"):
        if group_key or category != "material":
            abort(422, "Unklare Produktzuordnung.")
        product = call(ctx, "library", uid=product)["items"]
        if len(product) != 1:
            abort(409, "Produkt nicht mehr verfügbar.")
        source["product"] = product[0]
        title = " · ".join(filter(None, (product[0]["product"],product[0]["manufacturer"],product[0]["sku"])))[:255]
    selected_ids = set(positions)
    positions = sorted(selected_ids)
    selected = [p for p in report.get("positions", []) if p["id"] in selected_ids]
    if len(selected) != len(positions):
        abort(422, "Position gehört nicht zum gewählten LV.")
    if selected:
        source["positions"] = selected
        source["lv_version"] = report["version"]
        trade = trade or selected[0]["trade"]
    if path := text(data, "wiki", 240):
        page = wiki(ctx, path)
        if not data.get("updated") or page["updatedAt"] != data["updated"]:
            abort(409, "Wiki-Stand geändert. Bitte die Vorlage erneut laden.")
        source["wiki"] = page
        title = title or page["title"][:255]
    attachments = data.get("references", [])
    if not isinstance(attachments, list) or len(attachments) > 5:
        abort(422, "Höchstens fünf zusätzliche Unterlagen auswählen.")
    seen = {path}
    for ref in attachments:
        if not isinstance(ref, dict):
            abort(422, "Ungültige Unterlage.")
        link = text(ref, "path", 240, True).strip("/")
        if link in seen:
            abort(422, "Unterlage bereits zugeordnet.")
        document_page = wiki(ctx, link)
        if not ref.get("updated") or document_page["updatedAt"] != ref["updated"]:
            abort(409, "Unterlage geändert. Bitte neu auswählen.")
        source.setdefault("references", []).append(document_page)
        seen.add(link)
    if len(json.dumps(source, ensure_ascii=False).encode()) > 750000:
        abort(422, "Quellen zu umfangreich. Bitte weniger Unterlagen zuordnen.")
    if not title:
        abort(422, "Bezeichnung fehlt.")
    # A changed contributor list for an LV material is a new revision, not a second approval.
    origin = group_key or (source.get("product") or {}).get("product_uid") or title.casefold()
    key = digest([ctx["project"], lv, scope.casefold(), category, origin, trade.casefold(),
                  [] if group_key else positions, title.casefold() if category == "concept" else ""])
    return dict(key=key, lv=lv, scope=scope, trade=trade, title=title, category=category,
                positions=positions, source=source, text=text(data, "text", 150000),
                group=group_key, fingerprint=data.get("fingerprint") if group_key else "",
                status="Entwurf", revision=1, sequence=1, note="")


def archive(ctx, event):
    key, seq = event["key"], event["sequence"]
    snapshot = {k:v for k,v in event.items() if k != "archived"}
    label = "Material" if event["category"] == "material" else "Konzept"
    subject = re.sub(r"[^a-zA-Z0-9äöüÄÖÜß _-]+", "-", event["title"])[:55].strip()
    scope = re.sub(r"[^a-zA-Z0-9äöüÄÖÜß _-]+", "-", event["scope"])[:32].strip()
    filename = f"QS {label} - {subject} - {scope} - {key[:16]}.json"
    result = deliver(ctx["project"], [document("record", key, filename, snapshot, sequence=seq)])[0]
    if not result.get("node_id"):
        return False
    try:
        call(ctx, "filecloud", payload=dict(key=key, sequence=seq, published_node=result["node_id"]))
    except HTTPException:
        return False
    return True


def update(ctx, data, action):
    if not ctx["edit"]:
        abort(403, "Schreibrecht erforderlich.")
    if action == "create":
        event = draft(ctx, data)
    else:
        key = text(data, "key", 64, True)
        events = call(ctx, "filecloud", key=key)["events"]
        if not events or events[0]["sequence"] != data.get("sequence"):
            abort(409, "Stand geändert. Bitte aktualisieren.")
        event = dict(events[0])
        if action == "retry":
            return jsonify(archived=archive(ctx, event))
        if not event.pop("archived"):
            abort(409, "Bitte zuerst die ausstehende Ablage wiederholen.")
        if action == "revise":
            event.update(status="Entwurf", revision=event["revision"]+1,
                         text=text(data, "text", 150000), note="")
            if event["group"]:
                r = call(ctx, "lv", lv=event["lv"])
                group = next((g for g in r["groups"] if g["key"] == event["group"]), None)
                if not group:
                    abort(409, "Material entfallen. Bitte neu zuordnen.")
                event["source"]["material"] = group
                event["positions"] = sorted({p["id"] for p in group["parts"]})
                selected_ids = set(event["positions"])
                event["source"]["positions"] = [p for p in r["positions"] if p["id"] in selected_ids]
                event["source"]["lv_version"] = r["version"]
                event["fingerprint"] = digest(group)
        elif action == "status":
            target = text(data, "status", required=True)
            if target in FINAL and not ctx["manage"]:
                abort(403, "Freigabe erfordert Projektverwaltung.")
            if not ((event["status"] == "Entwurf" and target == "Eingereicht")
                    or (event["status"] == "Eingereicht" and target in FINAL)):
                abort(409, "Für diese Änderung ist ein neuer Stand nötig.")
            if event["group"]:
                r = call(ctx, "lv", lv=event["lv"])
                group = next((g for g in r["groups"] if g["key"] == event["group"]), None)
                if not group or digest(group) != event["fingerprint"]:
                    abort(409, "Der Bedarf hat sich geändert. Neuen Stand anlegen.")
            event.update(status=target, note=text(data, "note", 4000, target in FINAL))
        else:
            abort(400)
        event["sequence"] += 1
    event.update(actor=ctx["actor"], when=datetime.now(timezone.utc).isoformat())
    call(ctx, "filecloud", payload=event)
    return jsonify(key=event["key"], archived=archive(ctx,event))


@app.post("/workspace")
def workspace():
    secret = os.getenv("VECTOPLAN_QS_GATEWAY", "")
    if len(secret) < 32:
        abort(503, "Projektzugang nicht eingerichtet.")
    try:
        ctx = URLSafeTimedSerializer(secret, salt="vp-qs-v1").loads(
            request.headers.get("X-Project-QS", ""), max_age=90)
    except BadData:
        abort(403)
    if not ctx.get("project") or ctx["digest"] != sha256(request.get_data()).hexdigest():
        abort(403)
    if ctx["page"]:
        return render_template("workspace.html", project=ctx["name"], edit=ctx["edit"],
                               manage=ctx["manage"], wiki_url=os.getenv("VECTOPLAN_WIKI_PUBLIC_URL",""))
    if not request.headers.get("X-Vectoplan-Filecloud-Access"):
        abort(403)
    data = request.get_json()
    if not isinstance(data, dict):
        abort(400)
    action = data.get("action")
    if action == "records":
        return jsonify(call(ctx,"filecloud"))
    if action == "history":
        return jsonify(call(ctx,"filecloud", key=text(data,"key",64,True)))
    if action == "demand":
        report = call(ctx,"lv",lv=text(data,"lv",160))
        for group in report.get("groups", []):
            group["fingerprint"] = digest(group)
        return jsonify(report)
    if action == "products":
        return jsonify(call(ctx,"library",q=text(data,"q",100)))
    if action == "pages":
        return jsonify(call(ctx,"wiki"))
    if action == "page":
        return jsonify(wiki(ctx,text(data,"path",240,True)))
    if isinstance(action, str) and action in ("create","revise","status","retry"):
        return update(ctx,data,action)
    abort(400)
