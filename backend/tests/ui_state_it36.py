# Iteration 36 UI setup/cleanup: temp driver + 2 trucks + closed shifts this week (pending checklist, trailer suggestion)
import os, sys, json, uuid
from datetime import date, timedelta, datetime
from zoneinfo import ZoneInfo
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env'); load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + '/api'
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = '/tmp/ui_state_it36.json'


def adm():
    r = requests.post(f"{API}/auth/login", json={"username": "grupoponus", "pin": "0000"}, timeout=30)
    return {"Authorization": f"Bearer {r.json()['token']}"}


def setup():
    h = adm(); suf = uuid.uuid4().hex[:4]
    u = requests.post(f"{API}/users", headers=h, json={"username": f"test_ui36_{suf}", "name": "TEST_UI36", "surname": suf, "pin": "9876",
                                                        "role": "driver", "dni": "00000000T"}, timeout=30).json()
    db.users.update_one({"id": u["id"]}, {"$set": {"discipline_signed_version": "2026"}})
    trucks = [requests.post(f"{API}/trucks", headers=h, json={"plate": p, "km_current": 100000}, timeout=30).json() for p in ("9971 TQX", "9972 TQX")]
    today = datetime.now(ZoneInfo("Europe/Madrid")).date()
    mon = today - timedelta(days=today.weekday())
    sids = []
    for i in range(5):
        d = mon + timedelta(days=i)
        if d >= today:
            break
        sid = str(uuid.uuid4()); sids.append(sid)
        db.shifts.insert_one({"id": sid, "user_id": u["id"], "user_name": f"TEST_UI36 {suf}", "truck_id": trucks[0]["id"], "plate": trucks[0]["plate"],
                              "date": d.isoformat(), "start_km": 100000 + i * 100, "end_km": 100000 + i * 100 + 50, "status": "closed",
                              "started_at": f"{d.isoformat()}T07:00:00+00:00", "ended_at": f"{d.isoformat()}T15:00:00+00:00",
                              "start_time": "08:00", "end_time": "16:00", "trailer_plate": "R-9979-TQX" if i == 0 else None,
                              "fuel_euros": 0, "highway": False, "route": "TEST", "pallets": 0, "half_day": False, "pauses": []})
    st = {"user": u, "trucks": trucks, "sids": sids}
    json.dump(st, open(STATE, 'w')); print(json.dumps({"username": u["username"], "trucks": [t["plate"] for t in trucks], "shifts": len(sids)}))


def cleanup():
    st = json.load(open(STATE)); h = adm()
    uid = st["user"]["id"]; tids = [t["id"] for t in st["trucks"]]
    db.shifts.update_many({"user_id": uid, "status": "open"}, {"$set": {"status": "closed", "end_km": 100500}})
    requests.delete(f"{API}/users/{uid}", headers=h, timeout=60)
    for tid in tids:
        requests.delete(f"{API}/trucks/{tid}", headers=h, timeout=60)
    db.shifts.delete_many({"$or": [{"truck_id": {"$in": tids}}, {"user_id": uid}]})
    db.checklists.delete_many({"$or": [{"truck_id": {"$in": tids}}, {"user_id": uid}]})
    db.day_entries.delete_many({"user_id": uid})
    db.notifications.delete_many({"$or": [{"user_id": uid}, {"ref": {"$in": tids}}, {"body": {"$regex": "TQX|TEST_UI36"}}, {"title": {"$regex": "TQX|TEST_UI36"}}]})
    db.users.delete_many({"id": uid}); db.trucks.delete_many({"id": {"$in": tids}})
    print("cleaned", db.users.count_documents({"id": uid}), db.trucks.count_documents({"id": {"$in": tids}}), db.shifts.count_documents({"user_id": uid}))


if __name__ == '__main__':
    setup() if sys.argv[1] == 'setup' else cleanup()
