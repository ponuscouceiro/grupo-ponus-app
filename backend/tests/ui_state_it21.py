# it21 UI helper: snapshot/restore DB state; seed driver shift with 2 refuels (image + pdf ticket). Usage: python ui_state_it21.py snap|seed|restore
import io
import json
import os
import sys
import requests
from pymongo import MongoClient
from dotenv import load_dotenv
from drive_cleanup_helper import purge_files, upload_ticket, PNG

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
COLS = ["shifts", "day_entries", "files", "notifications"]
SNAP = "/tmp/it21_snap.json"


def img_bytes():
    try:
        from PIL import Image, ImageDraw
        im = Image.new("RGB", (300, 400), (255, 240, 200))
        ImageDraw.Draw(im).text((40, 180), "TEST TICKET 42,30 EUR", fill=(0, 0, 0))
        b = io.BytesIO()
        im.save(b, "JPEG")
        return b.getvalue(), "image/jpeg", "TEST_ticket_ui.jpg"
    except Exception:
        return PNG, "image/png", "TEST_ticket_ui.png"


cmd = sys.argv[1]
if cmd == "snap":
    s = {c: [d["id"] for d in db[c].find({}, {"id": 1})] for c in COLS}
    s["trucks"] = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    json.dump(s, open(SNAP, "w"))
    print("snap ok")
elif cmd == "seed":
    h = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": "alejandro", "pin": "1234"}).json()["token"]}
    t = db.trucks.find_one({"active": True}, sort=[("plate", 1)])
    c = db.clients.find_one({"active": True})
    r = requests.post(f"{API}/shifts/start", json={"truck_id": t["id"], "start_km": t["km_current"], "client_id": c["id"] if c else None}, headers=h)
    print("start", r.status_code, r.json().get("id"), r.json().get("plate"))
    data, mime, name = img_bytes()
    f1 = upload_ticket(API, h, name=name, mime=mime, data=data)
    f2 = upload_ticket(API, h, name="TEST_ticket_ui.pdf", mime="application/pdf", data=b"%PDF-1.4\n%%EOF")
    print("fuel1", requests.post(f"{API}/shifts/fuel", json={"euros": 42.3, "photo_ids": [f1["id"]]}, headers=h).status_code)
    print("fuel2", requests.post(f"{API}/shifts/fuel", json={"euros": 15, "photo_ids": [f2["id"]]}, headers=h).status_code)
    print("files", f1["id"], f2["id"])
elif cmd == "restore":
    s = json.load(open(SNAP))
    purge_files(db, [d["id"] for d in db.files.find({"id": {"$nin": s["files"]}}, {"id": 1})])
    for c in COLS:
        print(c, db[c].delete_many({"id": {"$nin": s[c]}}).deleted_count)
    for tid, km in s["trucks"].items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})
    print("restored")
