"""Build the Filecloud catalog and client for independent, service-local Docker contexts."""
import argparse
import ast
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
FC = ROOT / "services/vectoplan-filecloud/src/filecloud"


def constant(path, name):
    tree = ast.parse(path.read_text(encoding="utf-8-sig"))
    for item in tree.body:
        if isinstance(item, (ast.Assign, ast.AnnAssign)):
            target = item.targets[0] if isinstance(item, ast.Assign) else item.target
            if getattr(target, "id", None) == name:
                return ast.literal_eval(item.value)
    raise ValueError(f"{name} fehlt in {path}")


def generate():
    client = (ROOT / "project_files/client.py").read_text(encoding="utf-8")
    keys = set(constant(FC / "systems.py", "SYSTEMS"))
    paths = set(constant(FC / "structure.py", "STANDARD_PROJECT_PATHS"))
    catalog = {}
    for path in sorted((ROOT / "services").glob("vectoplan-*/project_files.json")):
        service = path.parent.name
        config = json.loads(path.read_text(encoding="utf-8"))
        catalog[service] = config
        for key, target in config.get("targets", {}).items():
            if key in keys or not re.fullmatch("[a-z][a-z0-9_-]{0,62}", key) or target["path"] not in paths or not target["label"]:
                raise ValueError(f"{path}: ungültiges oder doppeltes Ziel {key}")
            keys.add(key)
    # A checkout of the coordinator can omit private service submodules.
    # Never erase another service's registrations when building from such a checkout.
    registry = FC / "producers.json"
    if registry.is_file():
        existing = json.loads(registry.read_text(encoding="utf-8"))
        missing = [s for s in existing if s not in catalog and not (ROOT / "services" / s / "app.py").is_file()]
        if missing:
            raise ValueError(f"Fehlende Dienste zuerst auschecken: {', '.join(missing)}")
    outputs = {}
    for service, config in catalog.items():
        for key, doc in config["documents"].items():
            if (not re.fullmatch("[a-z][a-z0-9_-]{0,62}", key) or doc["system"] not in keys
                    or any(target not in keys for target in doc.get("categories", {}).values())
                    or not doc["label"] or not doc["extensions"]
                    or not all(re.fullmatch(r"\.[a-z0-9]+", ext) for ext in doc["extensions"])):
                raise ValueError(f"{service}: ungültige Zuordnung {key}")
        outputs[ROOT / "services" / service / "project_files.py"] = client.rstrip() + f'\n\n\nPRODUCER = "{service}"\n'
    outputs[registry] = json.dumps(catalog, indent=2, ensure_ascii=False, sort_keys=True) + "\n"
    return outputs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()
    for path, body in generate().items():
        if path.exists() and path.read_text(encoding="utf-8") == body:
            continue
        if args.check:
            raise SystemExit(f"{path} ist veraltet. python scripts/sync_project_files.py ausführen.")
        path.write_text(body, encoding="utf-8", newline="\n")
        print(path.relative_to(ROOT))
