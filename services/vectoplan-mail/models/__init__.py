from datetime import datetime, timezone
from uuid import uuid4

from flask import current_app

from extensions import db


def utcnow():
    return datetime.now(timezone.utc)


class Organization(db.Model):
    __tablename__ = "mail_organizations"
    id = db.Column(db.String(64), primary_key=True)
    provider = db.Column(db.String(12), nullable=False, default="pending")
    domain = db.Column(db.String(253), nullable=False, unique=True)
    connection = db.Column(db.LargeBinary)  # Authenticated encryption, never returned by the API.


class Mailbox(db.Model):
    __tablename__ = "mailboxes"
    __table_args__ = (db.UniqueConstraint("organization_id", "alias"),)
    project = db.Column(db.String(160), primary_key=True)
    organization_id = db.Column(db.ForeignKey("mail_organizations.id"), nullable=False)
    alias = db.Column(db.String(64), nullable=False)
    organization = db.relationship(Organization)
    imap_cursor = db.Column(db.String(100))

    short = db.relationship("ShortAddress", uselist=False, lazy="selectin")

    @property
    def hosted_address(self):
        return f"{self.short.alias}@{current_app.config['MAIL_DOMAIN']}"

    @property
    def address(self):
        if self.organization.provider == "external":
            alias = self.alias if self.short.original_external else self.short.alias
            return f"{alias}@{self.organization.domain}"
        return self.hosted_address


class ShortAddress(db.Model):
    """Keep the original organization-scoped alias for delivery to older addresses."""
    __tablename__ = "mail_short_addresses"
    project = db.Column(db.ForeignKey("mailboxes.project"), primary_key=True)
    alias = db.Column(db.String(32), nullable=False, unique=True)
    # Existing customer-managed domains retain their original per-organization namespace.
    original_external = db.Column(db.Boolean, nullable=False, default=False)


class SenderCategory(db.Model):
    __tablename__ = "mail_sender_categories"
    project = db.Column(db.ForeignKey("mailboxes.project"), primary_key=True)
    address = db.Column(db.String(320), primary_key=True)
    category = db.Column(db.String(24), nullable=False)


class Message(db.Model):
    __tablename__ = "mail_messages"
    __table_args__ = (
        db.UniqueConstraint("project", "reference"),
        db.Index("mail_chronology", "project", "created"),
        db.Index("mail_archive", "project", "archived"),
    )
    id = db.Column(db.String(32), primary_key=True, default=lambda: uuid4().hex)
    project = db.Column(db.ForeignKey("mailboxes.project"), nullable=False)
    reference = db.Column(db.String(96), nullable=False)
    direction = db.Column(db.String(12), nullable=False)
    category = db.Column(db.String(24), nullable=False)
    sender = db.Column(db.String(320), nullable=False)
    recipient = db.Column(db.String(320), nullable=False)
    subject = db.Column(db.String(250), nullable=False)
    body = db.deferred(db.Column(db.Text, nullable=False))
    raw = db.deferred(db.Column(db.LargeBinary, nullable=False))
    created = db.Column(db.DateTime(timezone=True), nullable=False, default=utcnow)
    state = db.Column(db.String(16), nullable=False)
    actor = db.Column(db.String(160))
    archived = db.Column(db.Boolean, nullable=False, default=False)
    revision = db.Column(db.Integer, default=1, nullable=False)
    archive_error = db.Column(db.String(80))
