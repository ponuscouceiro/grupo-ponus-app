# Helper: upload a tiny ticket image via POST /api/files and hard-delete test files (Mongo + Google Drive) afterwards
import os
import requests
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')

# 1x1 PNG
PNG = bytes.fromhex("89504e470d0a1a0a0000000d4948445200000001000000010806000000"
                    "1f15c4890000000d49444154789c6360000002000154a24f5f0000000049454e44ae426082")


def upload_ticket(api, headers, name="TEST_ticket.png", mime="image/png", data=PNG):
    r = requests.post(f"{api}/files", headers=headers, files={"file": (name, data, mime)}, data={"scope": "private"}, timeout=60)
    assert r.status_code == 200, r.text
    return r.json()


def purge_files(db, ids):
    """Delete files docs and their Drive copies (best effort)."""
    ids = list(ids)
    if not ids:
        return
    docs = list(db.files.find({"id": {"$in": ids}}, {"drive_id": 1}))
    s = db.settings.find_one({"key": "drive"}) or {}
    try:
        tok = requests.post("https://oauth2.googleapis.com/token", data={
            "client_id": os.environ.get("GOOGLE_CLIENT_ID"), "client_secret": os.environ.get("GOOGLE_CLIENT_SECRET"),
            "refresh_token": s.get("refresh_token"), "grant_type": "refresh_token"}, timeout=30).json().get("access_token")
        for d in docs:
            if tok and d.get("drive_id"):
                requests.delete(f"https://www.googleapis.com/drive/v3/files/{d['drive_id']}?supportsAllDrives=true",
                                headers={"Authorization": f"Bearer {tok}"}, timeout=30)
    except Exception as e:  # noqa
        print("drive purge failed", e)
    db.files.delete_many({"id": {"$in": ids}})
