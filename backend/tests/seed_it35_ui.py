# Seed / cleanup for iteration 35 UI tests (temp driver, truck, Couceiro + other client, open + closed shift)
import os, sys, json, uuid
from datetime import timedelta, datetime
from zoneinfo import ZoneInfo
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env'); load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = "/tmp/it35_ui.json"
adm = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": "grupoponus", "pin": "0000"}).json()["token"]}

if sys.argv[1] == "seed":
    suf = uuid.uuid4().hex[:5]
    today = datetime.now(ZoneInfo("Europe/Madrid")).date()
    u = requests.post(f"{API}/users", headers=adm, json={"username": f"test_ui_{suf}", "name": "TEST_UI", "surname": suf, "pin": "9876", "role": "driver", "dni": "00000000T"}).json()
    db.users.update_one({"id": u["id"]}, {"$set": {"discipline_signed_version": "2026"}})
    t = requests.post(f"{API}/trucks", headers=adm, json={"plate": f"7{suf[:3]}UIT".upper(), "km_current": 200000}).json()
    cou = requests.post(f"{API}/clients", headers=adm, json={"name": f"Couceiro TEST {suf}"}).json()
    oth = requests.post(f"{API}/clients", headers=adm, json={"name": f"TEST_Other {suf}"}).json()
    y = (today - timedelta(days=1)).isoformat()
    m = requests.post(f"{API}/shifts/manual", headers=adm, json={"user_id": u["id"], "date": y, "truck_id": t["id"], "client_id": cou["id"], "start_km": 199000,
                                                               "end_km": 199100, "highway": False, "route": "TEST ruta", "start_time": "08:00", "end_time": "16:00",
                                                               "adblue_liters": 10, "adblue_euros": 9}).json()
    drv = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": u["username"], "pin": "9876"}).json()["token"]}
    s = requests.post(f"{API}/shifts/start", headers=drv, json={"truck_id": t["id"], "start_km": 200000, "client_id": oth["id"]}).json()
    st = {"user": u, "truck": t, "cou": cou, "oth": oth, "manual": m["id"], "open": s["id"], "yesterday": y}
    json.dump(st, open(STATE, "w"))
    print(json.dumps({"username": u["username"], "user_id": u["id"], "manual": m["id"], "open": s["id"], "yesterday": y, "cou": cou["id"], "oth": oth["id"]}))
elif sys.argv[1] == "couceiro":
    st = json.load(open(STATE))
    db.shifts.update_one({"id": st["open"]}, {"$set": {"client_id": st["cou"]["id"], "client_name": st["cou"]["name"]}})
    print("open shift -> Couceiro")
elif sys.argv[1] == "show":
    st = json.load(open(STATE))
    print(db.shifts.find_one({"id": st["open"]}, {"_id": 0, "refuels": 1, "adblue_liters": 1, "adblue_euros": 1, "fuel_liters": 1, "paused": 1, "pauses": 1}))
else:
    st = json.load(open(STATE))
    uid, tid = st["user"]["id"], st["truck"]["id"]
    db.shifts.delete_many({"user_id": uid})
    requests.delete(f"{API}/users/{uid}", headers=adm)
    requests.delete(f"{API}/trucks/{tid}", headers=adm)
    db.shifts.delete_many({"truck_id": tid}); db.checklists.delete_many({"truck_id": tid}); db.day_entries.delete_many({"user_id": uid})
    db.incidents.delete_many({"truck_id": tid}); db.notifications.delete_many({"ref": tid})
    db.clients.delete_many({"id": {"$in": [st["cou"]["id"], st["oth"]["id"]]}})
    print("cleaned", db.users.count_documents({"id": uid}), db.trucks.count_documents({"id": tid}), db.shifts.count_documents({"user_id": uid}))
