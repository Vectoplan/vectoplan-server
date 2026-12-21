import hashlib
import json
from threading import BoundedSemaphore
from time import perf_counter
from flask import Blueprint,jsonify,request
from src.planner import plan
from src.sites import sites
from src.solids import union
from src.site_rules import catalogue
from src.schema import PlanError

plans=Blueprint("plans",__name__)
slots=BoundedSemaphore(2)

@plans.post("/variants")
def variants():
    payload=request.get_json(silent=True)
    if not isinstance(payload,dict):
        raise PlanError("Gebäudeumriss und Parameter fehlen.")
    if payload.get("schema")=="vp-site-rules/1":
        return jsonify(ok=True,**catalogue())
    try:
        raw=json.dumps(payload,allow_nan=False,sort_keys=True,separators=(",",":"))
    except (ValueError,TypeError,RecursionError) as exc:
        raise PlanError('Ungültige Parameter.') from exc
    if not slots.acquire(False):
        return jsonify(ok=False,message="Berechnung ausgelastet. Bitte erneut versuchen."),429
    start=perf_counter()
    try:
        if payload.get("schema") == "vp-union/1":
            results = [union(payload)]
        else:
            results=sites(payload) if payload.get("schema")=="vp-site/1" else plan(payload)
        response=jsonify(ok=True,variants=results,requestId=hashlib.sha256(raw.encode()).hexdigest(),
                         elapsedMs=round((perf_counter()-start)*1000),examples=len(payload.get("examples",[])) if isinstance(payload.get("examples",[]),list) else 0)
        response.cache_control.no_store=True
        return response
    finally:
        slots.release()
