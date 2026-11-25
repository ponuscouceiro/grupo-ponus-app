# Iteration 32 UI seed/cleanup: temp driver (signature flag set directly, no Drive upload) + temp truck. Usage: seed | clean
import os, sys, json, requests
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv("/app/backend/.env")
API = os.environ["EXPO_PUBLIC_BACKEND_URL"].rstrip("/") + "/api"
adm = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": "grupoponus", "pin": "0000"}).json()["token"]}
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
F = "/tmp/it32_seed.json"
if sys.argv[1] == "seed":
    u = requests.post(f"{API}/users", headers=adm, json={"username": "test_ui32", "name": "TEST_UI32", "surname": "Driver", "pin": "9876"}).json()
    db.users.update_one({"id": u["id"]}, {"$set": {"discipline_signed_version": "2026"}})
    t = requests.post(f"{API}/trucks", headers=adm, json={"plate": "TSTUI32", "km_current": 200000}).json()
    json.dump({"uid": u["id"], "tid": t["id"]}, open(F, "w"))
    print(u["id"], t["id"])
else:
    d = json.load(open(F))
    print(requests.delete(f"{API}/users/{d['uid']}", headers=adm).status_code, requests.delete(f"{API}/trucks/{d['tid']}", headers=adm).status_code)
