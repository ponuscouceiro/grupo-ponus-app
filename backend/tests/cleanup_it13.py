# Cleanup for iteration 13: remove UI test shifts (keep e2859ef6), restore truck km
import os
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv('/app/backend/.env')
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
u = db.users.find_one({"username": "alejandro"})
r = db.shifts.delete_many({"user_id": u["id"], "id": {"$not": {"$regex": "^e2859ef6"}}})
print("deleted shifts", r.deleted_count)
db.trucks.update_one({"plate": "1234 ABC"}, {"$set": {"km_current": 245260}})
db.trucks.update_one({"plate": "5678 DEF"}, {"$set": {"km_current": 512001}})
