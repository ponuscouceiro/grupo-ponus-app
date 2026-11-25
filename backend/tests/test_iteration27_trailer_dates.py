# Iteration 27: trailer plate on shifts (start/edit/calendar), ISO date persistence (truck, incident), request notification dates dd/mm/aaaa
import os
import uuid
import datetime
import pytest
import requests
from zoneinfo import ZoneInfo
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
TODAY_ES = datetime.datetime.now(ZoneInfo("Europe/Madrid")).date()
MONDAY = TODAY_ES - datetime.timedelta(days=TODAY_ES.weekday())


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


ADMIN_H, _ = login("grupoponus", "0000")
CREATED = {"users": [], "trucks": []}


def mk_user():
    uname = f"test_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{API}/users", headers=ADMIN_H, json={"username": uname, "name": "TEST", "surname": uname, "role": "driver",
                                                              "can_clock": True, "pin": "4321"})
    assert r.status_code == 200, r.text
    CREATED["users"].append(r.json()["id"])
    h, u = login(uname, "4321")
    # this week's checklist so Friday end-shift is not blocked
    db.checklists.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "week": MONDAY.isoformat(), "items": {}, "TEST": True})
    return h, u


def mk_truck(km=1000):
    r = requests.post(f"{API}/trucks", headers=ADMIN_H, json={"plate": f"TST{uuid.uuid4().hex[:5].upper()}", "km_current": km})
    assert r.status_code == 200, r.text
    CREATED["trucks"].append(r.json()["id"])
    return r.json()


def client_id():
    cs = requests.get(f"{API}/clients", headers=ADMIN_H).json()
    return cs[0]["id"] if cs else None


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for uid in CREATED["users"]:
        for c in ("shifts", "day_entries", "checklists", "requests", "incidents"):
            db[c].delete_many({"user_id": uid})
        db.notifications.delete_many({"target": uid})
        requests.delete(f"{API}/users/{uid}", headers=ADMIN_H)
        db.users.delete_one({"id": uid})
    for tid in CREATED["trucks"]:
        db.incidents.delete_many({"truck_id": tid})
        requests.delete(f"{API}/trucks/{tid}", headers=ADMIN_H)
        db.trucks.delete_one({"id": tid})


def start(h, t, trailer):
    return requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": t["km_current"], "client_id": client_id(), "trailer_plate": trailer})


def end(h, km):
    return requests.post(f"{API}/shifts/end", headers=h, json={"end_km": km, "highway": False, "route": "TEST Vigo - Ourense", "pallets": 3})


# start with trailer -> uppercase/trim, shows in current, end, calendar, edit
def test_trailer_full_flow():
    h, u = mk_user()
    t = mk_truck(5000)
    r = start(h, t, "  r-1234-bcd ")
    assert r.status_code == 200, r.text
    assert r.json()["trailer_plate"] == "R-1234-BCD"
    cur = requests.get(f"{API}/shifts/current", headers=h).json()
    assert cur["trailer_plate"] == "R-1234-BCD" and "consumption" in cur
    r = end(h, 5200)
    assert r.status_code == 200, r.text
    assert r.json().get("trailer_plate", "R-1234-BCD") == "R-1234-BCD"
    cal = requests.get(f"{API}/calendar", headers=h, params={"month": TODAY_ES.strftime("%Y-%m")}).json()
    entry = next(e for e in cal["entries"] if e["date"] == TODAY_ES.isoformat())
    assert entry["shifts"][0]["trailer_plate"] == "R-1234-BCD"
    sid = entry["shifts"][0]["id"]
    # edit trailer -> uppercase
    body = {"start_km": 5000, "end_km": 5250, "highway": False, "route": "TEST edit", "pallets": 1, "toll_euros": None, "trailer_plate": " r-9999-zz "}
    r = requests.put(f"{API}/shifts/{sid}", headers=h, json=body)
    assert r.status_code == 200, r.text
    assert r.json()["trailer_plate"] == "R-9999-ZZ"
    assert db.shifts.find_one({"id": sid})["trailer_plate"] == "R-9999-ZZ"
    # edit with empty -> null
    body["trailer_plate"] = "  "
    assert requests.put(f"{API}/shifts/{sid}", headers=h, json=body).json()["trailer_plate"] is None
    assert db.shifts.find_one({"id": sid})["trailer_plate"] is None
    # admin view via user_id
    cal = requests.get(f"{API}/calendar", headers=ADMIN_H, params={"month": TODAY_ES.strftime("%Y-%m"), "user_id": u["id"]}).json()
    e2 = next(e for e in cal["entries"] if e["date"] == TODAY_ES.isoformat())
    assert e2["shifts"][0].get("trailer_plate") is None


# empty / null trailer -> null
@pytest.mark.parametrize("val", ["", None, "   "])
def test_trailer_empty_is_null(val):
    h, u = mk_user()
    t = mk_truck(100)
    r = start(h, t, val)
    assert r.status_code == 200, r.text
    assert r.json()["trailer_plate"] is None
    assert end(h, 150).status_code == 200


# trailer max length validation
def test_trailer_too_long_422():
    h, u = mk_user()
    t = mk_truck(100)
    r = start(h, t, "X" * 21)
    assert r.status_code == 422


# truck dates persisted as ISO via PUT
def test_truck_dates_iso_persist():
    t = mk_truck(100)
    body = {"plate": t["plate"], "km_current": 100, "itv_expiry": "2026-12-31", "insurance_expiry": "2027-01-15",
            "tachograph_expiry": None, "extinguisher_expiry": None, "maintenance_next_date": "2027-03-01"}
    r = requests.put(f"{API}/trucks/{t['id']}", headers=ADMIN_H, json=body)
    assert r.status_code == 200, r.text
    g = requests.get(f"{API}/trucks/{t['id']}", headers=ADMIN_H).json()
    assert g["itv_expiry"] == "2026-12-31" and g["insurance_expiry"] == "2027-01-15" and g["maintenance_next_date"] == "2027-03-01"
    assert g["tachograph_expiry"] is None


# incident with ISO date
def test_incident_iso_date():
    h, u = mk_user()
    t = mk_truck(100)
    r = requests.post(f"{API}/incidents", headers=h, json={"truck_id": t["id"], "description": "TEST incidencia", "date": TODAY_ES.isoformat()})
    assert r.status_code == 200, r.text
    assert db.incidents.find_one({"id": r.json()["id"]})["date"] == TODAY_ES.isoformat()


# request notifications (create + decide) show dd/mm/aaaa
def test_request_notifications_dmy():
    h, u = mk_user()
    sd = (TODAY_ES + datetime.timedelta(days=40)).isoformat()
    r = requests.post(f"{API}/requests", headers=h, json={"type": "vacaciones", "start_date": sd, "end_date": sd, "reason": "TEST"})
    assert r.status_code == 200, r.text
    rid = r.json()["id"]
    dmy = f"{sd[8:]}/{sd[5:7]}/{sd[:4]}"
    n = db.notifications.find_one({"target": u["id"], "ref_id": rid}) or db.notifications.find_one({"target": u["id"]})
    assert dmy in n["body"], n
    d = requests.post(f"{API}/requests/{rid}/decide", headers=ADMIN_H, json={"approve": True})
    assert d.status_code == 200, d.text
    ns = list(db.notifications.find({"target": u["id"]}, {"_id": 0}))
    decided = [x for x in ns if "aprobada" in x["title"]]
    assert decided, ns
    assert dmy in decided[0]["body"], f"Decide notification not dd/mm/aaaa: {decided[0]['body']}"
    db.notifications.delete_many({"target": "admin", "body": {"$regex": u["surname"]}})
