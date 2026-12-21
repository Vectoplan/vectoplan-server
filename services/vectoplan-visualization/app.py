from pathlib import Path
from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException

from config import Config
from extensions import db
from routes.api import api


def create_app(options=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    app.config.update(options or {})
    root = Path(app.config["STORAGE"])
    root.mkdir(exist_ok=True, parents=True)
    app.config["STORAGE"] = root
    db.init_app(app)
    app.register_blueprint(api, url_prefix="/api/v1")

    @app.errorhandler(HTTPException)
    def problem(exc):
        return jsonify(error=exc.name, message=exc.description), exc.code

    @app.get("/health/ready")
    def ready():
        db.session.execute(db.text("SELECT 1"))
        configured = all(len(app.config[k]) >= 24 for k in ("CAD_SECRET", "WORKER_SECRET"))
        return jsonify(ok=configured), 200 if configured else 503

    with app.app_context():
        db.create_all()
    return app
