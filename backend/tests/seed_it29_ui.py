# Seed/cleanup for iteration 29 UI: TEST driver + truck + closed shift, TEST jack + open incident. Usage: python seed_it29_ui.py seed|cleanup
import os, sys, json, uuid, datetime
import requests
from zoneinfo import ZoneInfo
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv('/app/backend/.env'); load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = "/tmp/it29_state.json"
T = datetime.datetime.now(ZoneInfo("Europe/Madrid")).date()
MON = T - datetime.timedelta(days=T.weekday())
A = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": "grupoponus", "pin": "0000"}).json()["token"]}

if sys.argv[1] == "seed":
    uname = f"test_{uuid.uuid4().hex[:6]}"
    u = requests.post(f"{API}/users", headers=A, json={"username": uname, "name": "TEST", "surname": uname, "role": "driver", "can_clock": True, "pin": "4321"}).json()
    for wk in (MON, MON - datetime.timedelta(days=7)):
        db.checklists.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "week": wk.isoformat(), "items": {}, "TEST": True})
    H = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": uname, "pin": "4321"}).json()["token"]}
    t = requests.post(f"{API}/trucks", headers=A, json={"plate": f"TST{uuid.uuid4().hex[:4].upper()}", "km_current": 1000, "itv_expiry": "2027-03-15", "insurance_expiry": "2027-12-31"}).json()
    cid = (db.clients.find_one({"active": True}) or {}).get("id")
    print(requests.post(f"{API}/shifts/start", headers=H, json={"truck_id": t["id"], "start_km": 1000, "client_id": cid}).status_code)
    print(requests.post(f"{API}/shifts/end", headers=H, json={"end_km": 2250, "highway": False, "route": "TEST Vigo", "pallets": 1}).status_code)
    j = requests.post(f"{API}/jacks", headers=A, json={"number": "TEST99"}).json()
    inc = requests.post(f"{API}/jacks/{j['id']}/incidents", headers=H, json={"description": "TEST horquilla doblada"}).json()
    st = {"user": u["id"], "uname": uname, "truck": t["id"], "jack": j["id"], "inc": inc["id"]}
    json.dump(st, open(STATE, "w")); print(st)
    print(requests.get(f"{API}/admin/summary", headers=A).json())
else:
    st = json.load(open(STATE))
    requests.delete(f"{API}/jacks/{st['jack']}", headers=A)
    for c in ("shifts", "day_entries", "checklists", "incidents", "requests"):
        db[c].delete_many({"user_id": st["user"]})
    db.notifications.delete_many({"target": st["user"]})
    requests.delete(f"{API}/users/{st['user']}", headers=A); db.users.delete_one({"id": st["user"]})
    print(requests.delete(f"{API}/trucks/{st['truck']}", headers=A).status_code)
    print(requests.get(f"{API}/admin/summary", headers=A).json())
