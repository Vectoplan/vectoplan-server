"""Exercise both proxy routes against a local solver, including a real outage."""
from __future__ import annotations

import json
import logging
import os
from pathlib import Path
import subprocess
import sys
import threading

ROOT = Path(__file__).resolve().parents[1]
SERVICES = ROOT / "services"
SOLVER = SERVICES / "vectoplan-automatic-plan"
ROUTES = {
    "cad": "/api/v1/cad/automation/plan/variants",
    "editor": "/editor/api/cad/automation/plan/variants",
}


def probe(name: str, online: bool) -> None:
    # Each service owns packages named app, config, routes and src.
    sys.path.insert(0, str(SERVICES / ("vectoplan-" + name)))
    from app import create_app

    app = create_app("testing")
    key = f"VECTOPLAN_{name.upper()}_AUTOMATIC_PLAN_INTERNAL_URL"
    setting = key if name == "editor" else "AUTOMATIC_PLAN_INTERNAL_URL"
    if app.config[setting] != os.environ[key].rstrip("/"):
        raise RuntimeError(f"{name}: {key} did not reach Flask")
    client = app.test_client()
    if name == "cad" and client.get("/health/ready").status_code != 200:
        raise RuntimeError("CAD is not ready")
    response = client.post(ROUTES[name], json={"schema": "vp-floor-catalog/1", "count": 1})
    data = response.get_json()
    if online:
        catalog = json.loads((SOLVER / "src/floorplans/catalog.json").read_text(encoding="utf-8"))
        if (response.status_code != 200 or data.get("ok") is not True
                or data.get("version") != catalog["version"] or data.get("profiles") != catalog["profiles"]):
            raise RuntimeError(f"{name}: catalog mismatch (HTTP {response.status_code})")
        print(name, "HTTP 200", data["version"], len(data["profiles"]), "profiles")
    else:
        if response.status_code != 503 or data.get("ok") is not False:
            raise RuntimeError(f"{name}: unavailable solver reported HTTP {response.status_code}")
        print(name, "HTTP 503", "solver offline")


def main():
    sys.path.insert(0, str(SOLVER))
    from app import create_app
    from werkzeug.serving import make_server

    logging.getLogger("werkzeug").setLevel(logging.ERROR)
    server = make_server("127.0.0.1", 0, create_app())
    url = f"http://127.0.0.1:{server.server_port}/"
    thread = threading.Thread(target=server.serve_forever, daemon=True)
    thread.start()

    def run(state):
        for name in ROUTES:
            env = dict(os.environ, NO_PROXY="127.0.0.1,localhost", VECTOPLAN_EDITOR_ENV="testing")
            env[f"VECTOPLAN_{name.upper()}_AUTOMATIC_PLAN_INTERNAL_URL"] = url
            subprocess.run([sys.executable, "-B", __file__, name, state], check=True,
                           cwd=SERVICES / ("vectoplan-" + name), env=env, timeout=60)

    try:
        run("online")
    finally:
        server.shutdown()
        thread.join()
        server.server_close()
    run("offline")


if __name__ == "__main__":
    if len(sys.argv) == 1:
        main()
    else:
        logging.disable(logging.INFO)
        probe(sys.argv[1], sys.argv[2] == "online")
