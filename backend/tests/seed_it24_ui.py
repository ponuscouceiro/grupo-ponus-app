# Iteration 24 UI seed: temp driver + temp truck with a previous-week checklist (2 fails + obs) and an open shift. Usage: python seed_it24_ui.py [seed|cleanup]
import os, sys, json, uuid, datetime
import requests
from zoneinfo import ZoneInfo
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env'); load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = "/tmp/it24_ui.json"
TODAY = datetime.datetime.now(ZoneInfo("Europe/Madrid")).date()
MONDAY = TODAY - datetime.timedelta(days=TODAY.weekday())
PREV = (MONDAY - datetime.timedelta(days=7)).isoformat()


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}); r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


AH, _ = login("grupoponus", "0000")
if sys.argv[1] == "seed":
    uname = f"test_ui{uuid.uuid4().hex[:4]}"
    u = requests.post(f"{API}/users", json={"username": uname, "name": "TEST_UI", "pin": "4321", "phone": ""}, headers=AH).json()
    t = requests.post(f"{API}/trucks", json={"plate": f"TEST {uuid.uuid4().hex[:4].upper()}", "km_current": 1000}, headers=AH).json()
    tpl = requests.get(f"{API}/checklists/template", headers=AH).json()
    items = {i["key"]: ({"date": "2026-10-20"} if i.get("type") == "date" else {"ok": True, "note": ""}) for s in tpl for i in s["items"] if i["key"] != "baliza_v16"}
    items["frenos"] = {"ok": False, "note": "Pastillas gastadas"}
    items["luces"] = {"ok": False, "note": "Faro izq fundido"}
    db.checklists.insert_one({"id": str(uuid.uuid4()), "user_id": "other", "user_name": "TEST_Other", "week": PREV, "truck_id": t["id"], "plate": t["plate"],
                              "items": items, "observations": "TEST obs previa", "fails": 2, "created_at": "2026-10-20T10:00:00"})
    h, uu = login(uname, "4321")
    c = db.clients.find_one({"active": True})
    r = requests.post(f"{API}/shifts/start", json={"truck_id": t["id"], "start_km": 1000, "client_id": c["id"] if c else None}, headers=h)
    print("start", r.status_code, r.text[:200])
    json.dump({"username": uname, "user_id": uu["id"], "truck_id": t["id"], "plate": t["plate"]}, open(STATE, "w"))
    print(json.load(open(STATE)))
else:
    st = json.load(open(STATE))
    h, _ = login(st["username"], "4321")
    print("end", requests.post(f"{API}/shifts/end", json={"end_km": 1001, "highway": False, "route": "TEST ruta"}, headers=h).status_code)
    db.checklists.delete_many({"truck_id": st["truck_id"]})
    print("del user", requests.delete(f"{API}/users/{st['user_id']}", headers=AH).status_code)
    print("del truck", requests.delete(f"{API}/trucks/{st['truck_id']}", headers=AH).status_code)
