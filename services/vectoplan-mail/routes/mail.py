from hashlib import sha256
from pathlib import Path
import imaplib
import re
import secrets
import smtplib

from flask import Blueprint, Response, current_app, jsonify, render_template, request
from itsdangerous import BadData, URLSafeTimedSerializer
from sqlalchemy import or_

from extensions import db
from models import Message
from services.content import details
from services.mailbox import (CATEGORIES, archive, assign_sender, category, incoming, provision,
                              sender_category, summary)
from services.transport import compose, configure, decode, synchronize

bp = Blueprint("mail", __name__)


def context():
    signer = URLSafeTimedSerializer(current_app.config["MAIL_SECRET"], salt="vectoplan-mail-v1")
    ctx = signer.loads(request.headers.get("X-Project-Mail", ""), max_age=60)
    if ctx["digest"] != sha256(request.get_data()).hexdigest():
        raise BadData("invalid body")
    return ctx


def message(box, mid):
    if not isinstance(mid, str) or not re.fullmatch(r"[a-f0-9]{32}", mid):
        raise ValueError("Nachricht fehlt.")
    entry = Message.query.filter_by(project=box.project, id=mid).first()
    if not entry:
        raise ValueError("Nachricht nicht gefunden.")
    return entry


def listing(box, ctx, data):
    query = Message.query.filter_by(project=box.project)
    if data.get("direction") in ("in", "out"):
        query = query.filter_by(direction=data["direction"])
    if data.get("category"):
        query = query.filter_by(category=category(data["category"]))
    search = str(data.get("search", "")).strip()[:100]
    if search:
        query = query.filter(or_(*(c.icontains(search, autoescape=True)
                                   for c in (Message.subject, Message.sender, Message.recipient))))
    offset = data.get("offset", 0)
    if type(offset) is not int or not 0 <= offset < 10000000:
        raise ValueError("Ungültige Seite.")
    records = query.order_by(Message.created.desc(), Message.id.desc()).offset(offset).limit(51).all()
    org = box.organization
    return jsonify(items=[summary(item) for item in records[:50]], more=len(records)>50,
                   address=box.address, domain=org.domain, provider=org.provider,
                   hostedAddress=box.hosted_address,
                   hostedLocal=current_app.config["MAIL_DOMAIN"].endswith(".test") or
                               not current_app.config["MAIL_RELAY_HOST"],
                   local=org.provider != "external" and (org.domain.endswith(".test") or
                                                         not current_app.config["MAIL_RELAY_HOST"]),
                   pending=Message.query.filter_by(project=box.project, archived=False).filter(
                       Message.state.in_(("sent","received","partial"))).count())


@bp.post("/workspace")
def workspace():
    try:
        ctx = context()
        box = provision(ctx)
        if ctx["operation"] == "provision":
            return jsonify(ok=True)
        if ctx["operation"] == "page":
            nonce = secrets.token_hex(18)
            assets = Path(current_app.static_folder)
            html = render_template("mail.html", nonce=nonce, project=ctx["name"],
                                   css=(assets/"mail.css").read_text(encoding="utf-8"),
                                   js=(assets/"mail.js").read_text(encoding="utf-8"),
                                   can_edit=ctx["edit"], can_manage=ctx["manage"], categories_map=CATEGORIES)
            response = Response(html, mimetype="text/html")
            response.headers["Content-Security-Policy"] = (
                f"default-src 'none'; script-src 'self' 'nonce-{nonce}'; style-src 'nonce-{nonce}'; "
                "connect-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'")
            return response
        if ctx["operation"] == "download":
            return Response(message(box, ctx["id"]).raw, mimetype="message/rfc822",
                            headers={"Content-Disposition":'attachment; filename="Projektmail.eml"'})
        data = request.get_json(silent=True)
        if not isinstance(data, dict):
            raise ValueError("Ungültige Eingabe.")
        action = data.get("action")
        if action == "list":
            return listing(box, ctx, data)
        if action == "read":
            entry = message(box, data.get("id"))
            rule = sender_category(box.project, entry.sender) if entry.direction == "in" else None
            return jsonify(**summary(entry), body=entry.body, senderCategory=rule, **details(entry))
        if not ctx["edit"]:
            raise PermissionError("Schreibrecht erforderlich.")
        if action == "settings":
            if not ctx["manage"]:
                raise PermissionError("Nur die Organisationsverwaltung kann den Mailserver einrichten.")
            configure(box, data)
        elif action == "send":
            item = compose(box, ctx["actor"], data)
            if item.state not in ("sent", "partial"):
                raise ValueError("Der Versand wurde noch nicht bestätigt.")
            archive(box.project, item.id)
            if box.organization.provider == "hosted":
                archive(box.project)
            return jsonify(id=item.id, partial=item.state == "partial")
        elif action == "import":
            selected = data.get("category")
            item = incoming(box, decode(data.get("file")), category(selected) if selected else None)
            archive(box.project, item.id)
            return jsonify(id=item.id)
        elif action == "senderCategory":
            item = message(box, data.get("id"))
            assign_sender(box, item, category(data.get("category")))
            archive(box.project)
        elif action == "category":
            item = message(box, data.get("id"))
            db.session.refresh(item, with_for_update=True)
            selected = category(data.get("category"))
            if item.category != selected:
                item.category = selected
                item.revision += 1
                item.archived = False
                db.session.commit()
            archive(box.project, item.id)
        elif action in ("sync", "archive"):
            if action == "sync":
                synchronize(box)
            archive(box.project)
        else:
            raise ValueError("Unbekannte Aktion.")
        return jsonify(ok=True)
    except BadData:
        return jsonify(message="Ungültiger Projektzugriff."), 403
    except PermissionError as exc:
        return jsonify(message=str(exc)), 403
    except (OSError, imaplib.IMAP4.error, smtplib.SMTPException, UnicodeError):
        return jsonify(message="Serververbindung fehlgeschlagen. Zugangsdaten und TLS prüfen."), 502
    except ValueError as exc:
        return jsonify(message=str(exc)), 422
