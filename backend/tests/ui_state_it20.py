# it20 UI helper: snapshot/restore DB state and start a driver shift for UI tests. Usage: python ui_state_it20.py snap|start|restore
import json
import os
import sys
import requests
from pymongo import MongoClient
from dotenv import load_dotenv
from drive_cleanup_helper import purge_files

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
COLS = ["shifts", "day_entries", "files", "notifications"]
SNAP = "/tmp/it20_snap.json"

cmd = sys.argv[1]
if cmd == "snap":
    s = {c: [d["id"] for d in db[c].find({}, {"id": 1})] for c in COLS}
    s["trucks"] = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    json.dump(s, open(SNAP, "w"))
    print("snap ok")
elif cmd == "start":
    tok = requests.post(f"{API}/auth/login", json={"username": "alejandro", "pin": "1234"}).json()["token"]
    t = db.trucks.find_one({"active": True}, sort=[("plate", 1)])
    c = db.clients.find_one({"active": True})
    r = requests.post(f"{API}/shifts/start", json={"truck_id": t["id"], "start_km": t["km_current"], "client_id": c["id"] if c else None},
                      headers={"Authorization": f"Bearer {tok}"})
    print(r.status_code, r.json().get("id"), r.json().get("plate"))
elif cmd == "restore":
    s = json.load(open(SNAP))
    purge_files(db, [d["id"] for d in db.files.find({"id": {"$nin": s["files"]}}, {"id": 1})])
    for c in COLS:
        print(c, db[c].delete_many({"id": {"$nin": s[c]}}).deleted_count)
    for tid, km in s["trucks"].items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})
    print("restored")
