"""Mailbox identities and categorized, replayable Filecloud publications."""
import re
import unicodedata
from datetime import timezone
from email import policy
from email.parser import BytesParser
from email.utils import parseaddr
from hashlib import sha256
from html.parser import HTMLParser

from flask import current_app
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from werkzeug.utils import secure_filename

from extensions import db
from models import Mailbox, Message, Organization, SenderCategory, ShortAddress
from project_files import deliver, document

# Filecloud's existing root for correspondence also holds unassigned messages.
UNSORTED = "allgemein"
CATEGORIES = {UNSORTED:"Unsortiert", "bauherr":"Bauherr", "planer":"Planer",
              "nachunternehmer":"Nachunternehmer", "behoerden":"Behörden", "protokolle":"Protokolle"}
MAX_BYTES = 7 * 1024 * 1024


def slug(name):
    name = name.lower().translate(str.maketrans({"ä":"ae", "ö":"oe", "ü":"ue", "ß":"ss"}))
    ascii_name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub("[^a-z0-9]+", "-", ascii_name)[:48].strip("-") or "projekt"


def short_name(name):
    value = slug(name)
    if len(value) <= 16:
        return value
    skip = {"planung", "projekt", "von", "und", "der", "die", "das", "fuer",
            "dienstleistungen", "deutschland", "am", "im", "in"}
    words = [w for w in value.split("-") if w not in skip]
    stem = (words or [value])[0][:16].rstrip("-")
    if len(stem) <= 5 and len(words) > 1 and len(stem) + len(words[1]) < 16:
        stem += "-" + words[1]
    return stem


def reserve_short(box, *, existing=False):
    if box.short:
        return box
    # The unique constraint also covers two organizations reserving the same name.
    stem = short_name(box.alias)
    original_external = (existing and box.organization.provider == "external") or (
        db.session.scalar(select(ShortAddress.project).join(Mailbox).filter(
            Mailbox.organization_id == box.organization_id, ShortAddress.original_external).limit(1))
        is not None
    )
    digest = sha256(box.project.encode()).hexdigest()
    for attempt in range(5):
        suffix = digest[:attempt * 3 + 1]
        box.short = ShortAddress(alias=f"{stem}-{suffix}" if attempt else stem,
                                 original_external=original_external)
        try:
            db.session.commit()
            return box
        except IntegrityError:
            db.session.rollback()
            if box.short:
                return box
    raise ValueError("Keine eindeutige Kurzadresse verfügbar.")


def hosted_domain(scope):
    return scope[:12] + "." + current_app.config["MAIL_DOMAIN"]


def provision(ctx):
    """Reservations survive renames. Concurrent creates serialize per organization."""
    pid, scope = ctx["project"], ctx["org"]
    box = db.session.get(Mailbox, pid)
    if box:
        if box.organization_id != scope:
            raise PermissionError("Organisationswechsel des Projekts muss geprüft werden.")
        return reserve_short(box, existing=True)
    for attempt in range(3):
        try:
            org = db.session.scalar(select(Organization).filter_by(id=scope).with_for_update())
            if not org:
                db.session.add(Organization(id=scope, domain=hosted_domain(scope)))
                db.session.flush()
            alias = short_name(ctx["name"])
            if Mailbox.query.filter_by(organization_id=scope, alias=alias).first():
                alias += "-" + sha256(pid.encode()).hexdigest()[:4]
            box = Mailbox(project=pid, organization_id=scope, alias=alias)
            db.session.add(box)
            db.session.commit()
            return reserve_short(box)
        except IntegrityError:
            db.session.rollback()
            box = db.session.get(Mailbox, pid)
            if box and box.organization_id == scope:
                return reserve_short(box)
            if attempt == 2:
                raise


def category(key):
    if not isinstance(key, str) or key not in CATEGORIES:
        raise ValueError("Bitte eine gültige Kategorie wählen.")
    return key


class PlainText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = False

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "head"):
            self.skip = True
        if tag in ("br", "p", "div", "li"):
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in ("script", "style", "head"):
            self.skip = False

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def text_body(msg):
    part = msg.get_body(preferencelist=("plain", "html"))
    if not part:
        return ""
    data = part.get_payload(decode=True) or b""
    try:
        text = data.decode(part.get_content_charset() or "utf-8", "replace")
    except (LookupError, UnicodeError):
        text = data.decode("utf-8", "replace")
    if part.get_content_type() == "text/html":
        parser = PlainText()
        parser.feed(text)
        text = "".join(parser.parts)
    return text.replace("\x00", "").strip()[:250000]


def sender_category(project, sender):
    rule = db.session.get(SenderCategory, (project, sender.lower()))
    return rule.category if rule else UNSORTED


def assign_sender(box, item, selected):
    if item.direction != "in":
        raise ValueError("Eine eingegangene Nachricht auswählen.")
    db.session.refresh(box, with_for_update=True)
    address = item.sender.lower()
    rule = db.session.get(SenderCategory, (box.project, address))
    if selected == UNSORTED:
        if rule:
            db.session.delete(rule)
    else:
        if rule:
            rule.category = selected
        else:
            db.session.add(SenderCategory(project=box.project, address=address, category=selected))
        # Keep any deliberate per-message filing, even when a rule is changed.
        Message.query.filter_by(project=box.project, direction="in", category=UNSORTED).filter(
            func.lower(Message.sender) == address).update({
                Message.category: selected, Message.revision: Message.revision + 1,
                Message.archived: False, Message.archive_error: None
            }, synchronize_session=False)
    db.session.commit()


def incoming(box, raw, selected=None):
    if not 0 < len(raw) <= MAX_BYTES:
        raise ValueError("Eine E-Mail darf höchstens 7 MiB umfassen.")
    ref = "in:" + sha256(raw).hexdigest()
    prior = Message.query.filter_by(project=box.project, reference=ref).first()
    if prior:
        return prior
    try:
        msg = BytesParser(policy=policy.default).parsebytes(raw)
        sender = parseaddr(str(msg.get("From", "")))[1].replace("\x00", "")[:320]
        subject = " ".join(str(msg.get("Subject", "")).replace("\x00", "").split())[:250]
        body = text_body(msg)
    except (ValueError, TypeError, RecursionError, IndexError, AttributeError) as exc:
        raise ValueError("E-Mail konnte nicht gelesen werden.") from exc
    if not sender or "@" not in sender:
        raise ValueError("Absender der E-Mail fehlt.")
    if not selected:
        selected = sender_category(box.project, sender)
    entry = Message(project=box.project, reference=ref, direction="in", sender=sender,
                    recipient=box.address, category=category(selected), subject=subject or "(Ohne Betreff)",
                    body=body, raw=raw, state="received")
    db.session.add(entry)
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        return Message.query.filter_by(project=box.project, reference=ref).one()
    return entry


def archive(project, only=None):
    # Queue is part of the message transaction. A project editor supplies a fresh grant.
    pending = Message.query.filter_by(project=project, archived=False).filter(
        Message.state.in_(("received", "sent", "partial")))
    if only:
        pending = pending.filter_by(id=only)
    batch = []
    size = 0
    for row in pending.order_by(Message.archive_error.is_not(None), Message.created).limit(12):
        if size + len(row.raw) > 12 * 1024 * 1024:
            break
        size += len(row.raw)
        stamp = row.created.strftime("%Y-%m-%d")
        direction = "Eingang" if row.direction == "in" else "Ausgang"
        name = f"{stamp}_{direction}_{secure_filename(row.subject)[:65]}_{row.id[:12]}.eml"
        doc = document("message", row.id, name, row.raw, sequence=row.revision)
        doc["category"] = row.category
        batch.append((row.id, row.revision, doc))
    if not batch:
        return
    db.session.commit()
    results = deliver(project, [doc for _, _, doc in batch])
    for (mid, revision, _), result in zip(batch, results):
        ok = result.get("status") in {"created","unchanged","updated","moved"}
        Message.query.filter_by(project=project, id=mid, revision=revision).update({
            Message.archived:ok, Message.archive_error:None if ok else str(result.get("error", "failed"))[:80]})
    db.session.commit()


def summary(row):
    stamp = row.created
    return dict(id=row.id, direction=row.direction, subject=row.subject, sender=row.sender,
                recipient=row.recipient, category=row.category, state=row.state,
                archived=row.archived, archiveError=row.archive_error,
                created=(stamp if stamp.tzinfo else stamp.replace(tzinfo=timezone.utc)).isoformat())
