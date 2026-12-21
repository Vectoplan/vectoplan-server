from flask import Flask, jsonify
from sqlalchemy import text
from config import Config
from extensions import db
from models import Mailbox
from routes.mail import bp
from services.mailbox import reserve_short


def create_app(config=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    app.config.update(config or {})
    for key in ("MAIL_SECRET", "MAIL_ENCRYPTION_KEY"):
        if len(app.config[key]) < 32:
            raise RuntimeError(f"{key} fehlt oder ist zu kurz")
    db.init_app(app)
    app.register_blueprint(bp)

    @app.cli.command("init-db")
    def init_db():
        db.create_all()
        for box in Mailbox.query.filter(~Mailbox.short.has()).order_by(Mailbox.project):
            reserve_short(box, existing=True)

    @app.get("/health")
    def health():
        db.session.execute(text("SELECT 1 FROM mailboxes LIMIT 1"))
        return jsonify(status="ok", service="vectoplan-mail")

    return app
