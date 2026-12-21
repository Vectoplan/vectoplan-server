"""Project gateway and GPU worker protocol. No user credentials in the queue."""
from hashlib import sha256
from hmac import compare_digest
import re
from time import time
from uuid import uuid4

from flask import Blueprint, abort, current_app, g, jsonify, request, send_file
from sqlalchemy.exc import IntegrityError

from extensions import db
from models import Job, Scene
from project_files import deliver, document, project_id
from src.contracts import PROFILES, expand_jobs, validate_glb

api = Blueprint("visualization", __name__)


def path(name):
    return current_app.config["STORAGE"] / name


def store(name, data):
    tmp = path(uuid4().hex + ".tmp")
    try:
        tmp.write_bytes(data)
        tmp.replace(path(name))
    finally:
        tmp.unlink(missing_ok=True)


@api.before_request
def authorize():
    worker = request.path.startswith("/api/v1/worker/")
    key = current_app.config["WORKER_SECRET" if worker else "CAD_SECRET"]
    if len(key) < 24 or not compare_digest(request.headers.get("X-Render-Key", "").encode(), key.encode()):
        abort(403)
    if not worker:
        g.project = request.headers.get("X-Core-Project", "")
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,160}", g.project):
            abort(403)


def job_for_project(jid, lock=False):
    query = Job.query.filter_by(id=jid, project=g.project)
    return (query.with_for_update() if lock else query).first_or_404()


@api.get("/presets")
def presets():
    return jsonify(quality=PROFILES)


@api.post("/scenes")
def upload():
    data = request.get_data()
    try:
        validate_glb(data)
    except (ValueError, KeyError, TypeError, AttributeError, IndexError, RecursionError):
        abort(400, "Ungültige GLB-Szene. Nur statische Modelle ohne externe Verweise sind zulässig.")
    sid = sha256(g.project.encode() + b"\0" + data).hexdigest()
    scene = db.session.get(Scene, sid)
    if not scene:
        if Scene.query.filter_by(project=g.project).count() >= 128:
            abort(429, "Zu viele temporäre Szenen.")
        store(sid + ".glb", data)
        db.session.add(Scene(id=sid, project=g.project))
    else:
        scene.touched = time()
    try:
        db.session.commit()
    except IntegrityError:
        db.session.rollback()
        if db.session.get(Scene, sid) is None:
            raise
    return jsonify(id=sid)


@api.post("/renders")
def create():
    if request.content_length is None or request.content_length > 65536:
        abort(413)
    body = request.get_json()
    try:
        specs = expand_jobs(body)
        sid = body["scene"]
        if not isinstance(sid, str):
            raise ValueError()
    except (KeyError, TypeError, IndexError, ValueError, OverflowError) as exc:
        abort(400, str(exc)[:200] or "Ungültiger Auftrag.")
    scene = Scene.query.filter_by(id=sid, project=g.project).with_for_update().first_or_404()
    active = Job.query.filter(Job.project == g.project, Job.status.in_(("running", "queued"))).count()
    if active + len(specs) > current_app.config["QUEUE_LIMIT"]:
        abort(429, "Die Projektwarteschlange ist voll.")
    scene.touched = time()
    jobs = [Job(project=g.project, scene=scene.id, spec=spec) for spec in specs]
    db.session.add_all(jobs)
    db.session.commit()
    if "series" in body:
        return jsonify(items=[job.public() for job in jobs]), 202
    return jsonify(jobs[0].public()), 202


@api.get("/renders")
def recent():
    return jsonify(items=[j.public() for j in Job.query.filter_by(project=g.project)
                          .order_by(Job.created.desc()).limit(30)])


@api.get("/renders/<jid>")
def detail(jid):
    return jsonify(job_for_project(jid).public())


@api.post("/renders/<jid>/cancel")
def cancel(jid):
    job = job_for_project(jid, lock=True)
    if job.status in ("queued", "running"):
        job.status, job.lease = "cancelled", None
        db.session.commit()
    return jsonify(job.public())


def result_file(job):
    if job.status != "done":
        abort(409, "Renderauftrag ist noch nicht fertig.")
    return path(job.id + "." + job.extension)


@api.get("/renders/<jid>/result")
def result(jid):
    job = job_for_project(jid)
    return send_file(result_file(job), as_attachment=True, download_name=f"Vectoplan-{job.spec['shot']}.{job.extension}")


@api.get("/renders/<jid>/preview")
def preview(jid):
    job = job_for_project(jid)
    p = path(job.id + ".preview.png")
    if p.exists():
        return send_file(p, max_age=0)
    abort(404)


@api.post("/renders/<jid>/publish")
def publish(jid):
    job = job_for_project(jid)
    p = result_file(job)
    if not project_id():
        abort(403)
    if p.stat().st_size > 64*1024**2:
        abort(413, "Über 64 MiB – bitte direkt herunterladen.")
    mode, shot = job.spec["mode"], job.spec["shot"]
    title = {"photo":"Foto", "film":"Film", "pano":"Panorama"}[mode]
    response = deliver(project_id(), [document(mode, shot, f"{title} - {shot}.{job.extension}", p.read_bytes())])[0]
    return jsonify(response), (409 if response.get("error") else 200)


@api.post("/worker/claim")
def claim():
    name = request.get_json().get("worker")
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9._-]{1,80}", name):
        abort(400)
    now = time()
    expired = (Job.status == "running") & (Job.expires < now)
    Job.query.filter(expired, Job.attempts >= 3).update(dict(status="failed", lease=None, error="Worker-Verbindung verloren."))
    # Row locks on PostgreSQL, conditional update also handles SQLite development runs.
    available = (Job.status == "queued") | expired
    row = db.session.query(Job.id).filter(available).order_by(Job.created).with_for_update(skip_locked=True).first()
    if row:
        lease = uuid4().hex
        count = Job.query.filter(Job.id == row.id, available).update(
            dict(status="running", worker=name, progress=1, attempts=Job.attempts+1, lease=lease,
                 expires=now + current_app.config["LEASE_SECONDS"]), synchronize_session=False)
        if count:
            job = db.session.get(Job, row.id)
            payload = dict(id=job.id, spec=job.spec, lease=lease, scene=job.scene)
            db.session.commit()
            return jsonify(payload)
    db.session.commit()
    return "", 204


def leased(jid):
    job = Job.query.filter_by(id=jid, status="running").with_for_update().first()
    if not job or not job.lease or job.lease != request.headers.get("X-Render-Lease") or job.expires < time():
        abort(409, "Auftrag abgebrochen oder neu vergeben.")
    job.expires = time() + current_app.config["LEASE_SECONDS"]
    return job


@api.get("/worker/<jid>/scene")
def fetch_scene(jid):
    job = leased(jid)
    p = path(job.scene + ".glb")
    db.session.commit()
    return send_file(p)


@api.post("/worker/<jid>/<operation>")
def report(jid, operation):
    data = request.get_data()
    job = leased(jid)
    if operation == "heartbeat":
        progress = request.get_json().get("progress")
        if type(progress) is not int:
            abort(400)
        job.progress = max(job.progress, min(99, progress))
    elif operation == "failure":
        job.error = data.decode(errors="replace")[:500] or "Rendering fehlgeschlagen."
        job.status, job.lease = "failed", None
    elif operation in ("preview", "result"):
        png = operation == "preview" or job.extension == "png"
        if not (data.startswith(b"\x89PNG\r\n\x1a\n") if png else data[4:8] == b"ftyp"):
            abort(400, "Ungültiges Ausgabeformat.")
        if operation == "preview":
            if len(data) > 4*1024**2:
                abort(413)
            store(jid + ".preview.png", data)
        else:
            store(jid + "." + job.extension, data)
            job.status, job.progress, job.lease = "done", 100, None
    else:
        abort(404)
    db.session.commit()
    return "", 204


def cleanup():
    cutoff = time() - current_app.config["RETENTION"]
    files = []
    for job in Job.query.filter(Job.updated < cutoff, Job.status.in_(["failed","cancelled","done"])).with_for_update(skip_locked=True):
        files.extend([job.id + ".preview.png", job.id + "." + job.extension])
        db.session.delete(job)
    db.session.flush()
    for scene in Scene.query.filter(Scene.touched < cutoff, ~Scene.id.in_(db.select(Job.scene))).with_for_update(skip_locked=True):
        files.append(scene.id + ".glb")
        db.session.delete(scene)
    db.session.commit()
    for name in files:
        path(name).unlink(missing_ok=True)


@api.post("/worker/cleanup")
def clear():
    cleanup()
    return "", 204
