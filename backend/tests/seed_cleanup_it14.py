# Iteration 14: seed 2 extra closed shifts for alejandro (route-sheet day selection) / cleanup. Usage: python seed_cleanup_it14.py seed|cleanup
import os
import sys
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv('/app/backend/.env')
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
KEEP = ['a74b1b69', 'b1006d63', '060b6e48', '6e5db10d', 'e2859ef6', '938bed40']
u = db.users.find_one({"username": "alejandro"})
t = db.trucks.find_one({"plate": "1234 ABC"})
if sys.argv[1] == "seed":
    for i, d in enumerate(["2026-10-05", "2026-10-12"]):
        db.shifts.insert_one({"id": f"it14test-{i}", "user_id": u["id"], "user_name": "Alejandro García López", "truck_id": t["id"],
                              "client_id": None, "client_name": "", "plate": t["plate"], "date": d, "start_km": 1000 + i * 100,
                              "end_km": 1050 + i * 100, "status": "closed", "fuel_liters": 10 + i, "highway": bool(i),
                              "started_at": f"{d}T07:00:00+00:00", "ended_at": f"{d}T15:00:00+00:00"})
    print("seeded")
else:
    r = db.shifts.delete_many({"id": {"$not": {"$regex": "^(" + "|".join(KEEP) + ")"}}})
    print("deleted shifts", r.deleted_count)
    db.trucks.update_one({"plate": "1234 ABC"}, {"$set": {"km_current": 245260}})
    db.trucks.update_one({"plate": "5678 DEF"}, {"$set": {"km_current": 512001}})
    print("day entries", [(d["date"], d["type"], d["user_id"][:8]) for d in db.day_entries.find()])
