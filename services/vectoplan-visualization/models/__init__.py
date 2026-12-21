from time import time
from uuid import uuid4

from extensions import db


class Scene(db.Model):
    id = db.Column(db.String(64), primary_key=True)
    project = db.Column(db.String(160), nullable=False, index=True)
    touched = db.Column(db.Float, nullable=False, default=time)


class Job(db.Model):
    id = db.Column(db.String(32), primary_key=True, default=lambda: uuid4().hex)
    project = db.Column(db.String(160), nullable=False, index=True)
    scene = db.Column(db.ForeignKey("scene.id"), nullable=False)
    spec = db.Column(db.JSON, nullable=False)
    created = db.Column(db.Float, default=time, nullable=False, index=True)
    updated = db.Column(db.Float, default=time, onupdate=time, nullable=False)
    status = db.Column(db.String(16), default="queued", nullable=False, index=True)
    worker = db.Column(db.String(80))
    lease = db.Column(db.String(32))
    expires = db.Column(db.Float)
    attempts = db.Column(db.Integer, default=0, nullable=False)
    progress = db.Column(db.Integer, default=0, nullable=False)
    error = db.Column(db.String(512))

    @property
    def extension(self):
        return "mp4" if self.spec["mode"] == "film" else "png"

    def public(self):
        return dict(id=self.id, status=self.status, progress=self.progress, error=self.error,
                    created=self.created, mode=self.spec["mode"], size=self.spec["size"],
                    shot=self.spec["shot"], revision=self.spec.get("revision"), worker=self.worker,
                    series=self.spec.get("series"), number=self.spec.get("number"), total=self.spec.get("total"),
                    extension=self.extension)
