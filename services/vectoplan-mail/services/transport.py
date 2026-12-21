"""Hosted project delivery or a dedicated catch-all mailbox per organization."""
import base64
import hashlib
import imaplib
import ipaddress
import json
import re
import smtplib
import socket
import ssl
from contextlib import contextmanager
from email import policy
from email.message import EmailMessage
from email.parser import BytesParser
from email.utils import formatdate, make_msgid, parseaddr
from uuid import UUID

from cryptography.fernet import Fernet, InvalidToken
from flask import current_app
from sqlalchemy.exc import IntegrityError

from extensions import db
from models import Mailbox, Message, Organization, ShortAddress
from services.content import formatted
from services.mailbox import MAX_BYTES, category, hosted_domain, incoming

HOST = re.compile(r"(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}")


def vault():
    key = hashlib.sha256(current_app.config["MAIL_ENCRYPTION_KEY"].encode()).digest()
    return Fernet(base64.urlsafe_b64encode(key))


def connection(org):
    try:
        return json.loads(vault().decrypt(org.connection))
    except InvalidToken:
        raise ValueError("Mailzugang gesperrt. Bitte den Serverschlüssel prüfen.") from None


def external_host(host):
    if not HOST.fullmatch(host):
        raise ValueError("Servernamen prüfen.")
    addresses = socket.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    if not addresses or any(not ipaddress.ip_address(a[4][0]).is_global for a in addresses):
        raise ValueError("Für externe Anbieter ist ein öffentlicher Servername erforderlich.")


@contextmanager
def outgoing(cfg, *, external):
    host, port = cfg["smtpHost"], cfg["smtpPort"]
    if external:
        external_host(host)
    context = ssl.create_default_context()
    if port == 465:
        server = smtplib.SMTP_SSL(host, port, timeout=9, context=context)
    else:
        server = smtplib.SMTP(host, port, timeout=9)
    try:
        if port != 465:
            server.starttls(context=context)
        if cfg["smtpUser"]:
            server.login(cfg["smtpUser"], cfg["smtpPassword"])
        yield server
    finally:
        server.close()


@contextmanager
def inbox(cfg):
    external_host(cfg["imapHost"])
    with imaplib.IMAP4_SSL(cfg["imapHost"], 993, ssl_context=ssl.create_default_context(), timeout=10) as server:
        server.login(cfg["imapUser"], cfg["imapPassword"])
        if server.select("INBOX", readonly=True)[0] != "OK":
            raise ValueError("Das Sammelpostfach ist nicht erreichbar.")
        yield server


def configure(box, data):
    provider = data.get("provider")
    org = box.organization
    if provider == "hosted":
        domain, encrypted = hosted_domain(org.id), None
    elif provider == "external":
        cfg = {}
        for field in ("domain", "smtpHost", "smtpUser", "smtpPassword", "imapHost", "imapUser", "imapPassword"):
            value = data.get(field)
            if not isinstance(value, str) or not value.strip() or len(value) > 512 or "\n" in value or "\r" in value:
                raise ValueError("Bitte Domain und beide Serverzugänge vollständig ausfüllen.")
            cfg[field] = value if field.endswith("Password") else value.strip()
        domain = cfg["domain"].lower().encode("idna").decode()
        if not HOST.fullmatch(domain) or hosted_namespace(domain):
            raise ValueError("Bitte eine gültige eigene Domain angeben.")
        if data.get("smtpPort") not in (465,587):
            raise ValueError("SMTP-Port 465 oder 587 auswählen.")
        cfg.update(domain=domain, smtpPort=data["smtpPort"])
        with inbox(cfg):
            pass
        with outgoing(cfg, external=True):
            pass
        encrypted = vault().encrypt(json.dumps(cfg).encode())
    else:
        raise ValueError("Mailanbieter auswählen.")
    org.domain, org.provider, org.connection = domain, provider, encrypted
    Mailbox.query.filter_by(organization_id=org.id).update({Mailbox.imap_cursor:None})
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        raise ValueError("Diese Maildomain ist bereits einer Organisation zugeordnet.") from None


def hosted_namespace(domain):
    base = current_app.config["MAIL_DOMAIN"]
    return domain == base or domain.endswith("." + base)


def lookup(address):
    alias, _, domain = address.lower().partition("@")
    query = Mailbox.query.join(Organization).filter(Organization.provider == "hosted")
    if domain == current_app.config["MAIL_DOMAIN"]:
        return query.join(ShortAddress, Mailbox.project == ShortAddress.project).filter(
            ShortAddress.alias == alias).first()
    return query.filter(Mailbox.alias == alias, Organization.domain == domain).first()


def decode(value):
    try:
        if not isinstance(value, str) or not value:
            raise ValueError()
        return base64.b64decode(value, validate=True)
    except ValueError:
        raise ValueError("Ungültige Datei.") from None


def addresses(value):
    if not isinstance(value, str) or "\n" in value or "\r" in value or len(value) > 16000:
        raise ValueError("Bitte die Empfänger prüfen.")
    result = []
    for address in re.split("[,;]", value):
        address = address.strip().lower()
        if not address:
            continue
        local, _, domain = address.partition("@")
        if (not re.fullmatch(r"[a-z0-9_+%.-]{1,64}", local) or not HOST.fullmatch(domain)
                or ".." in local or local.startswith(".") or local.endswith(".")):
            raise ValueError("Bitte gültige E-Mail-Adressen mit Semikolon oder Komma trennen.")
        if address not in result:
            result.append(address)
    return result


def dispatch(box, recipients, raw):
    org, cfg = box.organization, current_app.config
    external = org.provider == "external"
    local, remote = {}, []
    for address in recipients:
        domain = address.partition("@")[2]
        if not external and hosted_namespace(domain):
            target = lookup(address)
            if not target:
                raise ValueError("Unbekannte VECTOPLAN-Projektadresse. Bitte An und Cc prüfen.")
            local[target.project] = target
        else:
            remote.append(address)
    # Check the whole envelope before delivering to the first local project.
    refused = {}
    if remote:
        if not external and (not cfg["MAIL_RELAY_HOST"] or cfg["MAIL_DOMAIN"].endswith(".test")):
            raise ValueError("Lokal ist der Versand nur an eingerichtete Projektpostfächer möglich.")
        settings = connection(org) if external else dict(
            smtpHost=cfg["MAIL_RELAY_HOST"], smtpPort=cfg["MAIL_RELAY_PORT"],
            smtpUser=cfg["MAIL_RELAY_USER"], smtpPassword=cfg["MAIL_RELAY_PASSWORD"])
        with outgoing(settings, external=external) as server:
            refused = server.sendmail(box.address, remote, raw)
    for target in local.values():
        incoming(target, raw)
    return "partial" if refused else "sent"


def compose(box, actor, data):
    if box.organization.provider == "pending":
        raise ValueError("Bitte zuerst den Mailserver einrichten.")
    try:
        ref = "out:" + str(UUID(str(data.get("requestId"))))
    except ValueError:
        raise ValueError("Ungültige Versand-ID.") from None
    existing = Message.query.filter_by(project=box.project, reference=ref).first()
    if existing:
        return existing
    to = addresses(data.get("to", ""))
    cc = [address for address in addresses(data.get("cc", "")) if address not in to]
    if not to or len(to) + len(cc) > 50:
        raise ValueError("Mindestens eine Adresse im An-Feld und höchstens 50 Empfänger angeben.")
    title = str(data.get("subject") or "").strip()
    body = str(data.get("body") or "").strip()
    if (not 0 < len(title) <= 250 or "\n" in title or "\r" in title or "\x00" in title
            or not 0 < len(body) <= 100000 or "\x00" in body):
        raise ValueError("Bitte Betreff und Nachricht prüfen.")
    msg = EmailMessage(policy=policy.SMTP)
    msg["From"], msg["To"], msg["Subject"] = box.address, ", ".join(to), title
    if cc:
        msg["Cc"] = ", ".join(cc)
    if data.get("important") is True:
        msg["Importance"] = "high"
    msg["Date"], msg["Message-ID"] = formatdate(usegmt=True), make_msgid(domain=box.address.split("@")[1])
    msg.set_content(body)
    if data.get("html"):
        msg.add_alternative(formatted(data["html"]), subtype="html")
    if data.get("attachment"):
        name = str(data.get("filename") or "Anhang").split("/")[-1].split("\\")[-1][:160]
        content = decode(data["attachment"])
        if len(content) > 5 * 1024 * 1024:
            raise ValueError("Bitte einen Anhang bis 5 MiB auswählen.")
        msg.add_attachment(content, maintype="application", subtype="octet-stream",
                           filename=" ".join(name.split()))
    raw = msg.as_bytes()
    if len(raw) > MAX_BYTES:
        raise ValueError("Nachricht zu groß. Bitte einen kleineren Anhang wählen.")
    entry = Message(project=box.project, reference=ref, direction="out", actor=actor,
                    sender=box.address, recipient=to[0], body=body, subject=title,
                    category=category(data.get("category")), raw=raw, state="sending")
    db.session.add(entry)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return Message.query.filter_by(project=box.project, reference=ref).one()
    try:
        entry.state = dispatch(box, to + cc, raw)
    except (OSError, ValueError, smtplib.SMTPException) as exc:
        entry.state = "failed"
        db.session.commit()
        if isinstance(exc, ValueError) and not isinstance(exc, UnicodeError):
            raise
        raise ValueError("Versand nicht bestätigt. Bitte vor erneutem Senden prüfen.") from None
    db.session.commit()
    return entry


def synchronize(box):
    """Read only matching deliveries. Never trust a visible To/Cc for project assignment."""
    if box.organization.provider != "external":
        return 0
    count = 0
    with inbox(connection(box.organization)) as server:
        validity = server.response("UIDVALIDITY")[1][0].decode()
        prefix = validity + ":"
        first = int(box.imap_cursor.split(":")[1])+1 if (box.imap_cursor or "").startswith(prefix) else 1
        status, result = server.uid("search", None, "UID", f"{first}:*", "HEADER", "Delivered-To", box.address)
        if status != "OK":
            raise ValueError("IMAP-Suche nicht möglich.")
        for uid in sorted(n for n in map(int, result[0].split()) if n >= first)[:20]:
            status, records = server.uid("fetch", str(uid), f"(BODY.PEEK[]<0.{MAX_BYTES+1}>)")
            if status != "OK" or not records or not isinstance(records[0], tuple):
                raise ValueError("E-Mail konnte nicht abgerufen werden.")
            raw = records[0][1]
            if len(raw) > MAX_BYTES:
                raise ValueError("E-Mail über 7 MiB im Sammelpostfach bitte separat prüfen.")
            headers = BytesParser(policy=policy.default).parsebytes(raw, headersonly=True)
            if parseaddr(str(headers.get("Delivered-To", "")))[1].lower() == box.address:
                incoming(box, raw)
                count += 1
            box.imap_cursor = prefix + str(uid)
            db.session.commit()
    return count
