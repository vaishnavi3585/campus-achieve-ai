import hashlib
import json
import os
import secrets
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, Optional

import certifi
import mongomock
from pymongo import MongoClient

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("DATA_DIR", str(BASE_DIR)))
UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", str(DATA_DIR / "uploads")))
STORE_PATH = DATA_DIR / "mongo_store.json"


def ensure_dirs() -> None:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def hash_password(password: str, salt: Optional[str] = None) -> str:
    if salt is None:
        salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000
    ).hex()
    return f"{salt}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        salt, digest = stored_hash.split("$", 1)
    except ValueError:
        return False
    expected = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt.encode("utf-8"), 100_000
    ).hex()
    return secrets.compare_digest(expected, digest)


def _connect_mongo():
    mongo_uri = os.environ.get("MONGO_URI", "").strip()
    db_name = os.environ.get("MONGO_DB", "campus_achieve_ai")
    if mongo_uri:
        kwargs = {"serverSelectionTimeoutMS": 5000}
        if mongo_uri.startswith("mongodb+srv://") or "tls=true" in mongo_uri.lower():
            kwargs["tlsCAFile"] = certifi.where()
        client = MongoClient(mongo_uri, **kwargs)
        client.admin.command("ping")
        print(f"Connected to MongoDB ({db_name})")
        return client[db_name], False

    # Try local MongoDB briefly; fall back to persistent mongomock if not running
    try:
        client = MongoClient("mongodb://localhost:27017", serverSelectionTimeoutMS=800)
        client.admin.command("ping")
        return client[db_name], False
    except Exception:
        client = mongomock.MongoClient()
        return client[db_name], True


db, IS_MOCK_MONGO = _connect_mongo()
users_col = db["users"]
certs_col = db["certificates"]
notif_col = db["notifications"]
DB_LOCK = threading.Lock()


def persist_store() -> None:
    if not IS_MOCK_MONGO:
        return
    with DB_LOCK:
        ensure_dirs()
        payload = {
            "users": list(users_col.find({}, {"_id": 0})),
            "certificates": list(certs_col.find({}, {"_id": 0})),
            "notifications": list(notif_col.find({}, {"_id": 0})),
        }
        STORE_PATH.write_text(json.dumps(payload, indent=2), encoding="utf-8")


def next_id(col) -> int:
    doc = col.find_one(sort=[("id", -1)])
    return (int(doc["id"]) + 1) if doc and "id" in doc else 1


def init_mongo() -> None:
    ensure_dirs()
    if IS_MOCK_MONGO and STORE_PATH.exists() and users_col.count_documents({}) == 0:
        try:
            data = json.loads(STORE_PATH.read_text(encoding="utf-8"))
            if data.get("users"):
                users_col.insert_many(data["users"])
            if data.get("certificates"):
                certs_col.insert_many(data["certificates"])
            if data.get("notifications"):
                notif_col.insert_many(data["notifications"])
        except Exception:
            pass

    if users_col.count_documents({}) == 0:
        _seed_mongo()


def _seed_mongo() -> None:
    # Start completely empty so students and faculty register and enter real data live
    persist_store()
