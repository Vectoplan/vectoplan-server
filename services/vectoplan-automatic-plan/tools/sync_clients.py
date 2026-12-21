"""Publish the browser client in both isolated Docker build contexts."""
import sys
from pathlib import Path

here=Path(__file__).resolve().parents[1]
for name in ("automatic_plan.js","mass_plan.js","plan_sheets.js","roof_assembly.js","automatic_plan.css","drafting.js","drafting.css"):
    source=(here/"shared"/name).read_bytes().replace(b"\r\n",b"\n")
    for d in ("vectoplan-cad/static/cad","vectoplan-editor/static"):
        mirror=here.parent/d/name
        if "--check" in sys.argv:
            if not mirror.exists() or mirror.read_bytes().replace(b"\r\n",b"\n")!=source:
                raise SystemExit(f"Run python tools/sync_clients.py for {mirror}")
        else:
            mirror.write_bytes(source)
