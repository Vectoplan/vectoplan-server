"""Read the real project package while forbidding upstream calls in this process."""
from unittest.mock import patch
from app import create_app
from extensions import db
from models.map_cache import MapResource
from src.map_cache import ensure_package, resolve_project, package_status, tile_range
from sqlalchemy import func

app = create_app()
identity = "prj_da09805bc6e54b29816c8cd6"
with app.app_context():
    package = ensure_package(resolve_project(identity))
    status = package_status(package)
    assert status["state"] == "ready", status
    attempts = db.session.query(func.sum(MapResource.attempts)).scalar()
    urls = [f"/api/v1/map-cache/{identity}/style/{design}" for design in ("light", "dark")]
    urls += [f"/api/v1/map-cache/{identity}/sprites/light{suffix}" for suffix in (".json", ".png", "@2x.json", "@2x.png")]
    for source_name, source in package.manifest["sources"].items():
        for zoom in range(int(source.get("minzoom", 0)), source["maxzoom"] + 1):
            a,b,c,d = tile_range(package.bounds, zoom)
            urls.append(f"/api/v1/map-cache/{identity}/tiles/{source_name}/{zoom}/{(a+c)//2}/{(b+d)//2}")
    with patch("src.map_cache.download", side_effect=AssertionError("Upstream is unavailable in this audit")):
        for url in urls:
            response = app.test_client().get(url, headers={"X-Service-API-Key": app.config["INTERNAL_API_KEY"]})
            assert response.status_code == 200, (url, response.status_code)
            assert response.headers["X-Map-Storage"] == "project-database"
    db.session.expire_all()
    assert db.session.query(func.sum(MapResource.attempts)).scalar() == attempts
    print({"offlineReads": len(urls), "downloadsTriggered": 0, **status})
