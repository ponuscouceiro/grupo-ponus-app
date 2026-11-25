# Iteration 37 setup/cleanup: temp driver + truck, manual half-day & full-day shifts, open shift today (AdBlue-only refuel), temp incident with photo
import os, sys, json, uuid, io
from datetime import timedelta, datetime
from zoneinfo import ZoneInfo
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env'); load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + '/api'
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = '/tmp/ui_state_it37.json'


def login(user, pin):
    r = requests.post(f"{API}/auth/login", json={"username": user, "pin": pin}, timeout=30)
    return {"Authorization": f"Bearer {r.json()['token']}"}


def png_bytes():
    from PIL import Image
    b = io.BytesIO(); Image.new("RGB", (64, 48), (220, 30, 30)).save(b, "PNG"); return b.getvalue()


def setup(with_incident=True):
    h = login("grupoponus", "0000"); suf = uuid.uuid4().hex[:4]
    u = requests.post(f"{API}/users", headers=h, json={"username": f"test_ui37_{suf}", "name": "TEST_UI37", "surname": suf, "pin": "9876",
                                                        "role": "driver", "dni": "00000000T"}, timeout=30).json()
    db.users.update_one({"id": u["id"]}, {"$set": {"discipline_signed_version": "2026"}})
    t = requests.post(f"{API}/trucks", headers=h, json={"plate": f"9{suf[:3]}7 TQY".upper(), "km_current": 100000}, timeout=30).json()
    c = requests.post(f"{API}/clients", headers=h, json={"name": f"TEST_Cli37 {suf}"}, timeout=30).json()
    json.dump({"user": u, "truck": t, "client": c}, open(STATE, "w"))  # partial state for cleanup on failure
    today = datetime.now(ZoneInfo("Europe/Madrid")).date()
    half_d, full_d = (today - timedelta(days=2)).isoformat(), (today - timedelta(days=3)).isoformat()
    drv = login(u["username"], "9876")
    s = requests.post(f"{API}/shifts/start", headers=drv, json={"truck_id": t["id"], "start_km": 100000, "client_id": c["id"]}, timeout=30)
    assert s.status_code == 200, s.text
    base = {"user_id": u["id"], "truck_id": t["id"], "highway": False, "route": "TEST ruta", "start_time": "08:00", "end_time": "16:00"}
    mh = requests.post(f"{API}/shifts/manual", headers=h, json={**base, "date": half_d, "start_km": 99000, "end_km": 99100, "half_day": True}, timeout=30)
    mf = requests.post(f"{API}/shifts/manual", headers=h, json={**base, "date": full_d, "start_km": 98800, "end_km": 98900, "half_day": False}, timeout=30)
    assert mh.status_code == 200 and mf.status_code == 200, (mh.text, mf.text)
    st = {"user": u, "truck": t, "client": c, "half": half_d, "full": full_d, "manual": [mh.json()["id"], mf.json()["id"]], "open": s.json()["id"], "files": [], "incidents": []}
    if with_incident:
        f = requests.post(f"{API}/files", headers=drv, files={"file": ("TEST_photo.png", png_bytes(), "image/png")}, data={"scope": "incident"}, timeout=60)
        assert f.status_code == 200, f.text
        st["files"].append(f.json()["id"])
        i = requests.post(f"{API}/incidents", headers=drv, json={"truck_id": t["id"], "description": "TEST_ incidencia con foto", "photo_ids": [f.json()["id"]]}, timeout=30)
        assert i.status_code == 200, i.text
        st["incidents"].append(i.json()["id"])
    json.dump(st, open(STATE, "w"))
    return st


def cleanup(st=None):
    st = st or json.load(open(STATE))
    h = login("grupoponus", "0000")
    uid, tid = st["user"]["id"], st["truck"]["id"]
    for fid in st.get("files", []):
        requests.delete(f"{API}/files/{fid}", headers=h, timeout=60)
        db.files.delete_one({"id": fid})
    db.incidents.delete_many({"id": {"$in": st.get("incidents", [])}})
    db.notifications.delete_many({"ref": {"$in": st.get("incidents", []) + [tid, uid]}})
    db.shifts.delete_many({"user_id": uid}); db.day_entries.delete_many({"user_id": uid})
    requests.delete(f"{API}/users/{uid}", headers=h, timeout=30)
    requests.delete(f"{API}/trucks/{tid}", headers=h, timeout=30)
    db.shifts.delete_many({"truck_id": tid}); db.checklists.delete_many({"truck_id": tid}); db.incidents.delete_many({"truck_id": tid})
    db.users.delete_one({"id": uid}); db.trucks.delete_one({"id": tid})
    if st.get("client"):
        db.clients.delete_one({"id": st["client"]["id"]})
    print("cleaned", db.users.count_documents({"id": uid}), db.trucks.count_documents({"id": tid}), db.shifts.count_documents({"user_id": uid}))


if __name__ == "__main__":
    if sys.argv[1] == "setup":
        st = setup()
        print(json.dumps({"username": st["user"]["username"], "user_id": st["user"]["id"], "half": st["half"], "full": st["full"], "files": st["files"], "incidents": st["incidents"]}))
    elif sys.argv[1] == "show":
        st = json.load(open(STATE))
        print(db.shifts.find_one({"id": st["open"]}, {"_id": 0, "refuels": 1, "adblue_liters": 1, "adblue_euros": 1, "fuel_liters": 1, "fuel_euros": 1}))
    else:
        cleanup()
