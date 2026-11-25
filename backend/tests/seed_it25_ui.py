# Seed/cleanup for it25 UI tests: temp driver (open shift + closed shift yesterday with refuels), temp truck, office-only admin
import os, sys, json, uuid, datetime, requests
from zoneinfo import ZoneInfo
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv('/app/backend/.env'); load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = "/tmp/it25_state.json"


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}); r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['token']}"}


A = login("grupoponus", "0000")
if sys.argv[1] == "seed":
    sfx = uuid.uuid4().hex[:5]
    d = requests.post(f"{API}/users", headers=A, json={"username": f"tdrv{sfx}", "name": "TEST", "surname": "Driver", "role": "driver", "pin": "4321"}).json()
    o = requests.post(f"{API}/users", headers=A, json={"username": f"toff{sfx}", "name": "TEST", "surname": "Office", "role": "admin", "can_clock": False, "pin": "4321"}).json()
    t = requests.post(f"{API}/trucks", headers=A, json={"plate": f"TST{sfx.upper()}", "km_current": 10000}).json()
    today = datetime.datetime.now(ZoneInfo("Europe/Madrid")).date()
    y = (today - datetime.timedelta(days=1)).isoformat()
    sid = str(uuid.uuid4())
    db.shifts.insert_one({"id": sid, "user_id": d["id"], "user_name": "TEST Driver", "truck_id": t["id"], "client_id": None, "client_name": "",
                          "plate": t["plate"], "date": y, "start_km": 9400, "end_km": 10000, "status": "closed", "started_at": y + "T06:00:00Z",
                          "ended_at": y + "T15:00:00Z", "fuel_euros": 210.0, "fuel_liters": 140.0, "highway": False, "route": "Vigo - Lugo", "pallets": 2,
                          "toll_euros": None, "refuels": [{"km": 9500, "liters": 40, "euros": 60, "at": y}, {"km": 10000, "liters": 100, "euros": 150, "at": y}]})
    db.day_entries.insert_one({"id": str(uuid.uuid4()), "user_id": d["id"], "date": y, "type": "asistencia", "reason": "Jornada fichada", "attachment_ids": []})
    dh = login(d["username"], "4321")
    cs = requests.get(f"{API}/clients", headers=A).json()
    r = requests.post(f"{API}/shifts/start", headers=dh, json={"truck_id": t["id"], "start_km": 10000, "client_id": cs[0]["id"] if cs else None})
    print("start", r.status_code)
    st = {"driver": d, "office": o, "truck": t, "closed_shift": sid, "yesterday": y}
    json.dump(st, open(STATE, "w")); print(json.dumps(st, default=str))
else:
    st = json.load(open(STATE))
    for u in (st["driver"], st["office"]):
        for c in ("shifts", "day_entries", "checklists"):
            db[c].delete_many({"user_id": u["id"]})
        db.notifications.delete_many({"target": u["id"]})
        requests.delete(f"{API}/users/{u['id']}", headers=A); db.users.delete_one({"id": u["id"]})
    db.truck_date_requests.delete_many({"truck_id": st["truck"]["id"]}); db.notifications.delete_many({"ref": st["truck"]["id"]})
    requests.delete(f"{API}/trucks/{st['truck']['id']}", headers=A); db.trucks.delete_one({"id": st["truck"]["id"]})
    print("cleaned")
