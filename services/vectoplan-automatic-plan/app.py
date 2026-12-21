from flask import Flask, jsonify
from werkzeug.exceptions import HTTPException
from routes.generation import plans
from src.schema import PlanError

def create_app():
    app=Flask(__name__)
    app.config.from_object("config.Config")
    app.register_blueprint(plans,url_prefix="/api/v1")
    @app.get("/health/live")
    @app.get("/health/ready")
    def health():
        return jsonify(ok=True,service="vectoplan-automatic-plan",version="vp-plan/1")
    @app.errorhandler(PlanError)
    def invalid(e):
        return jsonify(ok=False,message=str(e)),422
    @app.errorhandler(HTTPException)
    def http(e):
        return jsonify(ok=False,message=e.name),e.code
    return app
