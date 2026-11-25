# Iteration 38 UI setup/cleanup: temp driver/truck/client/open shift/incident + temp notifications (incident/checklist/expiry for admin; incident/request for driver)
import os, sys, json, uuid
from datetime import datetime, timezone, timedelta
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env'); load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + '/api'
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = '/tmp/ui_state_it38.json'


def login(user, pin):
    r = requests.post(f"{API}/auth/login", json={"username": user, "pin": pin}, timeout=30)
    return {"Authorization": f"Bearer {r.json()['token']}"}


def notif(target, title, kind, ref, link=None, mins=0):
    nid = str(uuid.uuid4())
    ts = (datetime.now(timezone.utc) + timedelta(minutes=mins)).isoformat()
    db.notifications.insert_one({"id": nid, "target": target, "title": title, "body": "TEST_ it38", "kind": kind, "ref": ref, "link": link, "read": False, "created_at": ts})
    return nid


def setup():
    h = login("grupoponus", "0000"); suf = uuid.uuid4().hex[:4]
    u = requests.post(f"{API}/users", headers=h, json={"username": f"test_ui38_{suf}", "name": "TEST_UI38", "surname": suf, "pin": "9876",
                                                        "role": "driver", "dni": "00000000T"}, timeout=30).json()
    db.users.update_one({"id": u["id"]}, {"$set": {"discipline_signed_version": "2026"}})
    t = requests.post(f"{API}/trucks", headers=h, json={"plate": f"7{suf[:3]}7 TQX".upper(), "km_current": 1000}, timeout=30).json()
    c = requests.post(f"{API}/clients", headers=h, json={"name": f"TEST_Cli38 {suf}"}, timeout=30).json()
    st = {"user": u, "truck": t, "client": c, "notifs": []}
    json.dump(st, open(STATE, "w"))
    drv = login(u["username"], "9876")
    s = requests.post(f"{API}/shifts/start", headers=drv, json={"truck_id": t["id"], "start_km": 1000, "client_id": c["id"]}, timeout=30)
    assert s.status_code == 200, s.text
    i = requests.post(f"{API}/incidents", headers=drv, json={"truck_id": t["id"], "description": "TEST_ it38 incidencia UI"}, timeout=30)
    assert i.status_code == 200, i.text
    st["incident"] = i.json()["id"]
    cl = db.checklists.find_one({}, {"_id": 0, "id": 1, "plate": 1}, sort=[("created_at", -1)])
    st["checklist"] = cl
    st["n_inc"] = db.notifications.find_one({"ref": st["incident"], "target": "admin"})["id"]
    if cl:
        st["n_chk"] = notif("admin", "TEST_ Checklist it38", "checklist", cl["id"], f"/checklist/{cl['id']}", 1)
        st["notifs"].append(st["n_chk"])
    st["n_exp"] = notif("admin", "TEST_ Caducidad it38", "expiry", t["id"], None, 2)
    st["n_drv_inc"] = notif(u["id"], "TEST_ Incidencia resuelta it38", "incident", st["incident"], f"/truck/{t['id']}", 3)
    st["n_drv_req"] = notif(u["id"], "TEST_ Solicitud it38", "request", u["id"], None, 4)
    st["notifs"] += [st["n_exp"], st["n_drv_inc"], st["n_drv_req"]]
    json.dump(st, open(STATE, "w"))
    return st


def cleanup():
    st = json.load(open(STATE)); h = login("grupoponus", "0000")
    uid, tid = st["user"]["id"], st["truck"]["id"]
    db.notifications.delete_many({"id": {"$in": st.get("notifs", [])}})
    if st.get("incident"):
        db.notifications.delete_many({"ref": st["incident"]}); db.incidents.delete_one({"id": st["incident"]})
    db.notifications.delete_many({"ref": {"$in": [tid, uid] + st.get("extra_incidents", [])}})
    db.shifts.delete_many({"user_id": uid}); db.day_entries.delete_many({"user_id": uid})
    requests.delete(f"{API}/users/{uid}", headers=h, timeout=30); requests.delete(f"{API}/trucks/{tid}", headers=h, timeout=30)
    db.users.delete_one({"id": uid}); db.trucks.delete_one({"id": tid}); db.clients.delete_one({"id": st["client"]["id"]})
    db.incidents.delete_many({"truck_id": tid})
    print("cleaned", db.users.count_documents({"id": uid}), db.trucks.count_documents({"id": tid}), db.notifications.count_documents({"id": {"$in": st.get("notifs", [])}}))


if __name__ == "__main__":
    if sys.argv[1] == "setup":
        st = setup(); print(json.dumps({k: v for k, v in st.items() if k not in ("client",)}, default=str))
    else:
        cleanup()
