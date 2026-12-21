import os
from pathlib import Path


class Config:
    STORAGE = Path(os.getenv("VISUALIZATION_STORAGE", Path(__file__).parent / "instance"))
    SQLALCHEMY_DATABASE_URI = os.getenv("VISUALIZATION_DATABASE_URL") or "sqlite:///renders.sqlite"
    SQLALCHEMY_ENGINE_OPTIONS = {"pool_pre_ping": True}
    MAX_CONTENT_LENGTH = 256 * 1024 * 1024
    CAD_SECRET = os.getenv("VISUALIZATION_CAD_SECRET", "")
    WORKER_SECRET = os.getenv("VISUALIZATION_WORKER_SECRET", "")
    LEASE_SECONDS = 120
    RETENTION = 7 * 86400
    QUEUE_LIMIT = 16
