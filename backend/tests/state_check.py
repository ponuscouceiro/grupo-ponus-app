import os
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv('/app/backend/.env')
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
u = db.users.find_one({"username": "alejandro"})
print("active clients:", list(db.clients.find({"active": True}, {"_id": 0, "id": 1, "name": 1})))
print("all clients:", db.clients.count_documents({}))
print("shifts:", [(s["id"][:8], s["date"], s["status"]) for s in db.shifts.find({"user_id": u["id"]})])
print("day entries:", [(d["date"], d["type"]) for d in db.day_entries.find({"user_id": u["id"]})])
print("trucks:", [(t["plate"], t.get("km_current")) for t in db.trucks.find({"active": True})])
