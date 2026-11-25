# Iteration 15 UI seed/cleanup: `python seed_it15_ui.py seed` creates resolved+pending TEST_UI incidents on 1234 ABC; `cleanup` removes them
import os
import sys
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/frontend/.env')
load_dotenv('/app/backend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + '/api'
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p})
    return {"Authorization": f"Bearer {r.json()['token']}"}


if sys.argv[1] == "seed":
    a, d = login("grupoponus", "0000"), login("alejandro", "1234")
    truck = db.trucks.find_one({"plate": "1234 ABC"})
    out = []
    for desc in ["TEST_UI resolved", "TEST_UI pending"]:
        r = requests.post(f"{API}/incidents", headers=d, json={"truck_id": truck["id"], "description": desc, "date": "2026-01-12"})
        out.append(r.json()["id"])
    requests.put(f"{API}/incidents/{out[0]}", headers=a, json={"status": "resolved", "responsibility": "", "admin_notes": ""})
    print(truck["id"], out[0], out[1])
else:
    ids = [i["id"] for i in db.incidents.find({"description": {"$regex": "^TEST_UI"}})]
    print("incidents", db.incidents.delete_many({"id": {"$in": ids}}).deleted_count)
    print("notifs", db.notifications.delete_many({"ref": {"$in": ids}}).deleted_count)
