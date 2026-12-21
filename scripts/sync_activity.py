"""Keep the tiny input adapter local to each service's static origin and CSP."""
import argparse
from pathlib import Path

SERVICES = Path(__file__).resolve().parents[1] / "services"
SOURCE = SERVICES / "vectoplan-app/static/js/chat/activity.js"


def sync(check):
    source = SOURCE.read_text(encoding="utf-8")
    for service in ("cad", "editor", "openLayer", "filecloud", "lv"):
        path = SERVICES / f"vectoplan-{service}/static/workspace_activity.js"
        if path.exists() and path.read_text(encoding="utf-8") == source:
            continue
        if check:
            raise SystemExit(f"{path} differs from {SOURCE}")
        path.write_text(source, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true")
    sync(parser.parse_args().check)
