"""Internal API. The App reads the committed design from Core and owns the book."""
import hmac
import os
import subprocess
from flask import Flask, request, jsonify, Response
from shapely.errors import GEOSException
from project_files import credentials, deliver, document, project_id
from src.geometry import geometry, EXTRACT
from src.acoustics import study
from src.report import pdf
from src.rules import ENGINE

app=Flask(__name__)
app.config.update(MAX_CONTENT_LENGTH=16*1024*1024, REQUIRE_INTERNAL_AUTH=True)
KEY=os.getenv("VECTOPLAN_SCHALL_KEY","")


@app.get("/health/ready")
def ready():
    ok=bool(KEY) and subprocess.run(["node",str(EXTRACT),"--check"],timeout=4).returncode==0
    return jsonify(ok=ok),200 if ok else 503


@app.post("/api/v1/schall/planning/<operation>")
def planning(operation):
    if not KEY or not hmac.compare_digest(request.headers.get("X-Service-API-Key","").encode(),KEY.encode()):
        return jsonify(message="Dienstzugriff fehlt."),403
    if operation not in {"acoustics","booksave","bookpdf"}:
        return jsonify(message="Unbekannte Aktion."),404
    body=request.get_json(silent=True)
    if not isinstance(body,dict) or not project_id() or body.get("project")!=project_id():
        return jsonify(message="Projektzuordnung prüfen."),403
    try:
        g=geometry(body["design"])
        if operation=="bookpdf":
            if not credentials() or not request.headers.get("X-Vectoplan-Filecloud-Access") or body["version"]<1:
                return jsonify(message="Berechtigung fehlt."),403
            analysis=body.get("frozen",{})
            if (g["hash"]!=body["hash"] or analysis.get("engine")!=ENGINE
                    or any(analysis.get(k)!=body[k] for k in ("hash","model","version"))
                    or (analysis.get("geometry") or {}).get("hash")!=g["hash"]):
                return jsonify(message="Geometrie geändert. Neu speichern."),409
            data=pdf(body,g,analysis)
            response=Response(data,mimetype="application/pdf")
            try:
                entry=document("report","planning:acoustics","Schall-Berechnungsheft.pdf",data,
                               sequence=body["version"])
                ack=deliver(project_id(),[entry])[0]
                status=ack.get("status") or ack.get("error","unconfirmed")
            except Exception:
                status="unconfirmed"
            response.headers["X-Vectoplan-Filecloud"]=status
            return response
        analysis=study(g,body["changes"],body["model"],body.get("catalog"),body.get("structure"))
        return jsonify(**analysis,version=body["version"],model=body["model"],hash=g["hash"],
                       geometry=g if body.get("known")!=g["hash"] else None)
    except ValueError as exc:
        return jsonify(message=str(exc)[:240]),422
    except (GEOSException,TypeError,KeyError,AttributeError,IndexError,ArithmeticError):
        return jsonify(message="Modellgeometrie oder Schalleingaben prüfen."),422
