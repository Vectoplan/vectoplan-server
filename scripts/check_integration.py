"""00.01: reproducibility checks from a server checkout with populated services."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
SERVICES = ROOT / "services"
CAD = SERVICES / "vectoplan-cad"
EDITOR = SERVICES / "vectoplan-editor"
PLAN = SERVICES / "vectoplan-automatic-plan"
CONVERTER = SERVICES / "vectoplan-converter"
PYTHON = [sys.executable, "-B"]
GENERATORS = {
    ROOT: ("scripts/sync_planning.py", "scripts/sync_activity.py", "scripts/sync_project_files.py"),
    CAD: ("tools/sync_project_scene.py", "tools/sync_editor_stairs.py",
          "tools/sync_editor_viewport.py", "tools/sync_editor_solar.mjs"),
    PLAN: ("tools/sync_clients.py", "tools/sync_facade.py", "tools/build_floor_catalog.py",
           "tools/build_furnishing_matrix.py"),
}


def run(cwd, args):
    print(f"\n[{cwd.name}] {' '.join(map(str, args[1:]))}", flush=True)
    subprocess.run(args, cwd=cwd, check=True)


def check_corpus():
    folder = CONVERTER / "tests/testfile"
    rows = json.loads((folder / "manifest.json").read_text(encoding="utf-8"))["fixtures"]
    files = {folder / r["relativePath"]: r["sha256"] for r in rows if r["tier"] == "vendored"}
    if not files:
        raise ValueError("No vendored converter fixtures")
    print("Converter fixtures:", len(files), "vendored,", len(rows) - len(files), "external")
    model = CONVERTER / "workers/plan2d"
    lock = json.loads((model / "raster2seq-source-lock.json").read_text(encoding="utf-8"))
    files.update({model / "patches" / name: digest for name, digest in lock["patches"].items()})
    for path, digest in files.items():
        if hashlib.sha256(path.read_bytes()).hexdigest() != digest:
            raise ValueError(f"{path.name}: byte verification failed")


def compose():
    # Ignore the developer's .env. Never print the rendered environment.
    for filename, clients in (("docker-compose.yml", ("cad", "editor")),
                              ("docker-compose.editor.yml", ("editor",))):
        values = {f"VECTOPLAN_{s.upper()}_AUTOMATIC_PLAN_INTERNAL_URL": f"http://probe-{s}:5120"
                  for s in clients}
        env = dict(os.environ, VECTOPLAN_PRODUCTION_PUBLICATION_SERVICE_TOKEN="local-config-probe", **values)
        command = ["docker", "compose", "--env-file", ".env.example", "-f", filename, "config", "--format", "json"]
        output = subprocess.run(command, cwd=ROOT, env=env, capture_output=True, check=True)
        services = json.loads(output.stdout)["services"]
        for name in clients:
            key = f"VECTOPLAN_{name.upper()}_AUTOMATIC_PLAN_INTERNAL_URL"
            if services["vectoplan-" + name]["environment"].get(key) != values[key]:
                raise ValueError(f"{filename}: {key} not passed through")
        if filename == "docker-compose.yml":
            for name in ("vectoplan-cad", "vectoplan-editor", "vectoplan-automatic-plan"):
                service = services[name]
                if Path(service["build"]["context"]).resolve() != (SERVICES / name).resolve():
                    raise ValueError(f"{name}: wrong build context")
                if "vectoplan-net" not in service["networks"]:
                    raise ValueError(f"{name}: missing planning network")
        print(filename, len(services), "services, proxy configuration OK")


def fingerprint():
    # Git checkouts on Windows may use CRLF. Normalize only text assets.
    result = {}
    for service, page, script in (
        (CAD, "templates/cad/index.html", "static/cad/automatic_plan.js"),
        (EDITOR, "templates/editor/index.html", "static/automatic_plan.js"),
    ):
        text = (service / page).read_text(encoding="utf-8")
        version = re.search(r"automatic_plan\.js[^?\n]*\?v=([\w.-]+)", text)
        if not version:
            raise ValueError(f"{page}: no version for automatic_plan.js")
        if "automaticPlan" in result and version[1] != result["automaticPlan"]:
            raise ValueError("CAD and editor use different Automatic Plan versions")
        result["automaticPlan"] = version[1]
        result[script] = digest(service / script)
        for name in ("preview.js", "dialog.js", "dialog.css"):
            asset = Path(script).parent / "district" / name
            if "district/" + name not in text:
                raise ValueError(f"{page}: missing {asset}")
            result[asset.as_posix()] = digest(service / asset)
        for name in ("drafting.js", "facade/project.js", "facade/housing.js", "facade/edits.js"):
            asset = Path(script).parent / name
            if not re.search(re.escape(name) + r"[^?\n]*\?v=" + re.escape(version[1]) + r'["\']', text):
                raise ValueError(f"{page}: no matching version for {name}")
            result[asset.as_posix()] = digest(service / asset)
    catalog = PLAN / "src/floorplans/catalog.json"
    result["catalog"] = json.loads(catalog.read_text(encoding="utf-8"))["version"]
    for path in (catalog, PLAN / "docs/floorplans/AUSSTATTUNG.md", CAD / "templates/cad/planning_assets.html",
                 EDITOR / "src/frontend/scene/cad_profiles.ts", EDITOR / "static/editor/manifest.json"):
        result[path.relative_to(ROOT).as_posix()] = digest(path)
    assets = EDITOR / "static/editor"
    manifest = json.loads((assets / "manifest.json").read_text(encoding="utf-8"))
    if "main.ts" not in manifest:
        raise ValueError("Missing editor entry point")
    for entry in manifest.values():
        for name in (entry["file"], *entry.get("css", [])):
            path = assets / name
            raw = path.read_bytes()
            result["editor/" + name] = hashlib.sha256(raw).hexdigest()
            compressed = path.with_name(path.name + ".gz")
            if compressed.exists():
                packed = compressed.read_bytes()
                if gzip.decompress(packed) != raw:
                    raise ValueError(f"{name}: mismatched gzip version")
                result["editor/" + name + ".gz"] = hashlib.sha256(packed).hexdigest()
    return result


def digest(path):
    return hashlib.sha256(path.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--compose", action="store_true", help="Validate both Compose files with dummy URLs")
    parser.add_argument("--browser", action="store_true", help="Also run the local CAD hall test")
    parser.add_argument("--scene", action="store_true", help="Run the 00.02 CAD, Editor and Core HTTP round trip")
    parser.add_argument("--project", action="store_true", help="Include 00.02 and the 00.03 six-service project test")
    parser.add_argument("--quantities", action="store_true", help="Include 00.01 through 00.04 and LV quantity reconciliation")
    parser.add_argument("--district", action="store_true", help="Include 00.01 through 00.05 and the District study round trip")
    parser.add_argument("--buildings", action="store_true", help="Include 00.01 through 00.06 with mixed-use and facade round trips")
    parser.add_argument("--report", type=Path, help="Write versions and digests only")
    parser.add_argument("--compare", type=Path, help="Compare against a second checkout's report")
    args = parser.parse_args()
    args.district = args.district or args.buildings
    args.quantities = args.quantities or args.district
    os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
    if args.compose:
        compose()
    for path in SERVICES.glob("vectoplan-*/entrypoint.sh"):
        if b"\r" in path.read_bytes():
            raise ValueError(f"{path}: Linux entrypoint must use LF")
    for cwd, paths in GENERATORS.items():
        for path in paths:
            engine = ["node"] if path.endswith(".mjs") else PYTHON
            run(cwd, [*engine, path, "--check"])
    check_corpus()
    run(EDITOR, ["node", "node_modules/typescript/bin/tsc", "--noEmit", "--project", "tsconfig.json"])
    run(ROOT, ["node", "--test", "tests/project_scene.test.cjs"])
    if args.scene or args.project or args.quantities:
        run(ROOT, [*PYTHON, "scripts/test_scene_roundtrip.py"])
    if args.project or args.quantities:
        run(ROOT, [*PYTHON, "scripts/test_project_roundtrip.py"])
    if args.quantities:
        lv = SERVICES / "vectoplan-lv"
        run(SERVICES / "vectoplan-core", [*PYTHON, "-m", "pytest", "-q", "-p", "no:cacheprovider",
            "tests/test_quantities.py", "tests/test_free_quantities.py", "tests/test_feature_quantities.py",
            "tests/test_floor_measurement.py", "tests/test_facade_quantities.py"])
        run(lv, [*PYTHON, "-m", "pytest", "-q", "-p", "no:cacheprovider", "tests/test_model_quantities.py"])
        run(lv, ["node", "--check", "static/lv/js/model.js"])
        run(lv, ["node", "--test", "tests/model_rows.test.cjs"])
        run(ROOT, [*PYTHON, "scripts/test_quantity_roundtrip.py", *(["--browser"] if args.browser else [])])
        run(ROOT, [*PYTHON, "scripts/test_model_quantities.py"])
    if args.district:
        run(EDITOR, [*PYTHON, "-m", "pytest", "-q", "-p", "no:cacheprovider",
                     "tests/test_cad_project_scene.py", "tests/test_cad_automation_proxy.py", "tests/test_render_artifacts.py"])
        run(PLAN, [*PYTHON, "-m", "pytest", "-q", "-p", "no:cacheprovider",
                   "tests/district/test_http.py", "tests/district/test_contract.py",
                   "tests/district/test_clients.py", "tests/facade/test_analysis.py"])
        run(ROOT, [*PYTHON, "scripts/test_district_roundtrip.py", *(["--browser"] if args.browser else [])])
    if args.buildings:
        run(PLAN, ["node", "--test", *sorted(str(path.relative_to(PLAN))
            for path in (PLAN/"tests/facade").glob("*.test.cjs"))])
        run(ROOT, [*PYTHON, "scripts/test_building_roundtrip.py", *(["--browser"] if args.browser else [])])
    run(PLAN, [*PYTHON, "-m", "pytest", "-p", "no:cacheprovider", "--collect-only", "-qq", "tests"])
    run(ROOT, [*PYTHON, "-m", "unittest", "discover", "-s", "tests"])
    run(ROOT, [*PYTHON, "scripts/test_automatic_plan.py"])
    if args.browser:
        run(PLAN, [*PYTHON, "tools/smoke_form.py"])
    report = fingerprint()
    if args.compare:
        baseline = json.loads(args.compare.read_text(encoding="utf-8"))
        differences = sorted(k for k in baseline.keys() | report.keys() if baseline.get(k) != report.get(k))
        if differences:
            raise SystemExit("Checkout mismatch: " + ", ".join(differences))
    if args.report:
        args.report.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print("00.06 OK" if args.buildings else "00.05 OK" if args.district else "00.04 OK" if args.quantities else "00.03 OK" if args.project else "00.02 OK" if args.scene else "00.01 OK",
          report["automaticPlan"], report["catalog"], len(report) - 2, "digests")


if __name__ == "__main__":
    main()
