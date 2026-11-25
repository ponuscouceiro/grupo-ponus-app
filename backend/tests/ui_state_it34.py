# Iteration 34 UI seed/cleanup: temp driver + 2 trucks + closed shift with trailer + prev-week checklist + incident. Usage: python ui_state_it34.py seed|clean
import json, os, sys
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env'); load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = "/tmp/ui_state_it34.json"
TODAY = datetime.now(ZoneInfo("Europe/Madrid")).date()
MONDAY = TODAY - timedelta(days=TODAY.weekday())


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30); r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['token']}"}


def seed():
    adm = login("grupoponus", "0000")
    u = requests.post(f"{API}/users", headers=adm, json={"username": "test_ui34", "name": "TEST_UI34", "surname": "Drv", "pin": "4321", "role": "driver", "dni": "00000000T"}, timeout=30)
    u.raise_for_status(); uid = u.json()["id"]
    db.users.update_one({"id": uid}, {"$set": {"discipline_signed_version": "2026"}})
    trucks = []
    for plate, km in (("9876 TST", 200000), ("9877 TSU", 300000)):
        t = requests.post(f"{API}/trucks", headers=adm, json={"plate": plate, "km_current": km}, timeout=30); t.raise_for_status(); trucks.append(t.json()["id"])
    clients = requests.get(f"{API}/clients", headers=adm, timeout=30).json()
    wd = min(TODAY, MONDAY + timedelta(days=4))
    m = requests.post(f"{API}/shifts/manual", headers=adm, json={"user_id": uid, "date": wd.isoformat(), "truck_id": trucks[0], "start_km": 200000, "end_km": 200100,
                                                                  "route": "TEST A - B", "highway": False, "client_id": clients[0]["id"] if clients else None, "trailer_plate": "R5555TST"}, timeout=30)
    m.raise_for_status()
    tpl = requests.get(f"{API}/checklists/template", headers=adm, timeout=30).json()
    items = {it["key"]: ({"date": "2026-11-03"} if it.get("type") == "date" else {"ok": True, "note": ""}) for sec in tpl for it in sec["items"]}
    db.checklists.insert_one({"id": "TEST_ui34_prev", "user_id": "TEST_ui34_other", "user_name": "TEST_other", "week": (MONDAY - timedelta(days=7)).isoformat(),
                              "truck_id": trucks[0], "plate": "9876 TST", "items": items, "observations": "", "fails": 0, "created_at": datetime.utcnow().isoformat()})
    drv = login("test_ui34", "4321")
    inc = requests.post(f"{API}/incidents", headers=drv, json={"truck_id": trucks[0], "description": "TEST_UI34 incidencia frenos"}, timeout=30); inc.raise_for_status()
    st = {"uid": uid, "trucks": trucks, "incident": inc.json()["id"], "notif": db.notifications.find_one({"ref": inc.json()["id"]})["id"]}
    json.dump(st, open(STATE, "w")); print(st)


def clean():
    st = json.load(open(STATE)); adm = login("grupoponus", "0000")
    db.shifts.update_many({"user_id": st["uid"], "status": "open"}, {"$set": {"status": "closed", "end_km": 300500}})
    print(requests.delete(f"{API}/users/{st['uid']}", headers=adm, timeout=60).status_code)
    db.checklists.delete_many({"id": "TEST_ui34_prev"})
    for t in st["trucks"]:
        print(requests.delete(f"{API}/trucks/{t}", headers=adm, timeout=60).status_code)
        db.notifications.delete_many({"ref": t}); db.expiry_alerts.delete_many({"key": {"$regex": f"^{t}:"}})


{"seed": seed, "clean": clean}[sys.argv[1]]()
