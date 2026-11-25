# it23 UI helper: snapshot/restore DB state (object storage has no delete -> DB-only cleanup). Usage: python ui_state_it23.py snap|restore
import json
import os
import sys
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
COLS = ["shifts", "day_entries", "files", "notifications", "incidents", "requests", "checklists", "users"]
SNAP = "/tmp/it23_snap.json"

if sys.argv[1] == "snap":
    s = {c: [d["id"] for d in db[c].find({}, {"id": 1})] for c in COLS}
    s["trucks"] = {t["id"]: t.get("km_current") for t in db.trucks.find({}, {"id": 1, "km_current": 1})}
    json.dump(s, open(SNAP, "w"))
    print("snap ok", {c: len(s[c]) for c in COLS})
else:
    s = json.load(open(SNAP))
    for c in COLS:
        print(c, db[c].delete_many({"id": {"$nin": s[c]}}).deleted_count)
    for tid, km in s["trucks"].items():
        db.trucks.update_one({"id": tid}, {"$set": {"km_current": km}})
    print("restored")
