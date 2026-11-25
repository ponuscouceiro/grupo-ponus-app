# Iteration 28: /shifts/today, /shifts/last-trailer, half_day (end + edit), month_avg_km, pallet jacks CRUD + incidents, daily report (2 PDFs)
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
CREATED = {"users": [], "trucks": [], "jacks": []}


def mk_user():
    uname = f"test_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{API}/users", headers=ADMIN_H, json={"username": uname, "name": "TEST", "surname": uname, "role": "driver", "can_clock": True, "pin": "4321"})
    assert r.status_code == 200, r.text
    CREATED["users"].append(r.json()["id"])
    h, u = login(uname, "4321")
    db.checklists.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "week": MONDAY.isoformat(), "items": {}, "TEST": True})
    db.checklists.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "week": (MONDAY - datetime.timedelta(days=7)).isoformat(), "items": {}, "TEST": True})
    return h, u


def mk_truck():
    r = requests.post(f"{API}/trucks", headers=ADMIN_H, json={"plate": f"TST{uuid.uuid4().hex[:5].upper()}", "km_current": 1000, "itv_expiry": "2027-03-15", "insurance_expiry": "2027-12-31"})
    assert r.status_code == 200, r.text
    CREATED["trucks"].append(r.json()["id"])
    return r.json()


def client_id():
    c = db.clients.find_one({"active": True}, {"_id": 0, "id": 1})
    return c["id"] if c else None


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for uid in CREATED["users"]:
        for c in ("shifts", "day_entries", "checklists", "incidents", "requests"):
            db[c].delete_many({"user_id": uid})
        db.notifications.delete_many({"target": uid})
        requests.delete(f"{API}/users/{uid}", headers=ADMIN_H)
        db.users.delete_one({"id": uid})
    for tid in CREATED["trucks"]:
        db.notifications.delete_many({"ref": tid})
        requests.delete(f"{API}/trucks/{tid}", headers=ADMIN_H)
        db.trucks.delete_one({"id": tid})
    for jid in CREATED["jacks"]:
        db.jack_incidents.delete_many({"jack_id": jid})
        db.jacks.delete_one({"id": jid})
        db.notifications.delete_many({"ref": jid})


# --- Shifts: last trailer, today list, half day, month avg km ---
class TestShifts:
    def test_flow(self):
        h, u = mk_user()
        t = mk_truck()
        # no shifts -> last trailer null
        r = requests.get(f"{API}/shifts/last-trailer", headers=h)
        assert r.status_code == 200 and r.json() == {"trailer_plate": None}
        # yesterday's closed shift with trailer (direct insert)
        y = (TODAY_ES - datetime.timedelta(days=1)).isoformat()
        if y[:7] == TODAY_ES.isoformat()[:7]:
            pass
        db.shifts.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "user_name": "TEST", "truck_id": t["id"], "plate": t["plate"], "trailer_plate": "R9999TST",
                              "date": y, "start_km": 500, "end_km": 800, "status": "closed", "started_at": y + "T06:00:00Z", "ended_at": y + "T15:00:00Z", "refuels": [], "fuel_euros": 0})
        r = requests.get(f"{API}/shifts/last-trailer", headers=h)
        assert r.json()["trailer_plate"] == "R9999TST"
        # start today
        r = requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": 1000, "client_id": client_id(), "trailer_plate": "R9999TST"})
        assert r.status_code == 200, r.text
        sid = r.json()["id"]
        # today list (admin only)
        assert requests.get(f"{API}/shifts/today", headers=h).status_code == 403
        r = requests.get(f"{API}/shifts/today", headers=ADMIN_H)
        assert r.status_code == 200
        today = r.json()
        assert all(s["date"] == TODAY_ES.isoformat() for s in today)
        assert any(s["id"] == sid for s in today)
        assert all("_id" not in s for s in today)
        # dashboard count == distinct users in list
        dash = requests.get(f"{API}/admin/summary", headers=ADMIN_H)
        if dash.status_code == 200:
            assert dash.json()["working_today"] == len({s["user_id"] for s in today})
        # month_avg_km in /shifts/current
        cur = requests.get(f"{API}/shifts/current", headers=h).json()
        assert "month_avg_km" in cur
        if y[:7] == TODAY_ES.isoformat()[:7]:
            assert cur["month_avg_km"] == 300
        else:
            assert cur["month_avg_km"] is None
        # end with half day
        r = requests.post(f"{API}/shifts/end", headers=h, json={"end_km": 1100, "highway": False, "route": "TEST Vigo", "pallets": 1, "half_day": True})
        assert r.status_code == 200, r.text
        assert r.json()["half_day"] is True
        assert db.shifts.find_one({"id": sid})["half_day"] is True
        # edit -> half_day False persisted
        r = requests.put(f"{API}/shifts/{sid}", headers=h, json={"start_km": 1000, "end_km": 1150, "highway": False, "route": "TEST Vigo", "pallets": 1, "half_day": False, "trailer_plate": "R9999TST"})
        assert r.status_code == 200, r.text
        assert db.shifts.find_one({"id": sid})["half_day"] is False
        r = requests.put(f"{API}/shifts/{sid}", headers=h, json={"start_km": 1000, "end_km": 1150, "highway": False, "route": "TEST Vigo", "pallets": 1, "half_day": True, "trailer_plate": "R9999TST"})
        assert db.shifts.find_one({"id": sid})["half_day"] is True
        # shows in month listing
        lst = requests.get(f"{API}/shifts", headers=h, params={"month": TODAY_ES.isoformat()[:7]}).json()["shifts"]
        assert any(s["id"] == sid and s["half_day"] is True for s in lst)
        # last trailer now = today's
        assert requests.get(f"{API}/shifts/last-trailer", headers=h).json()["trailer_plate"] == "R9999TST"


# --- Pallet jacks CRUD + incidents ---
class TestJacks:
    def test_jacks(self):
        h, u = mk_user()
        num = f"TEST_{uuid.uuid4().hex[:4]}"
        # driver can't create
        assert requests.post(f"{API}/jacks", headers=h, json={"number": num}).status_code == 403
        r = requests.post(f"{API}/jacks", headers=ADMIN_H, json={"number": num, "notes": "Marca X"})
        assert r.status_code == 200, r.text
        j = r.json()
        CREATED["jacks"].append(j["id"])
        assert j["number"] == num and j["open_incidents"] == 0 and "_id" not in j
        # duplicate
        assert requests.post(f"{API}/jacks", headers=ADMIN_H, json={"number": num}).status_code == 400
        # empty number
        assert requests.post(f"{API}/jacks", headers=ADMIN_H, json={"number": ""}).status_code == 422
        # driver lists
        r = requests.get(f"{API}/jacks", headers=h)
        assert r.status_code == 200 and any(x["id"] == j["id"] for x in r.json())
        # driver reports incident
        r = requests.post(f"{API}/jacks/{j['id']}/incidents", headers=h, json={"description": "TEST rueda rota"})
        assert r.status_code == 200, r.text
        inc = r.json()
        assert inc["resolved"] is False and inc["resolved_at"] is None and inc["user_id"] == u["id"]
        assert requests.post(f"{API}/jacks/{j['id']}/incidents", headers=h, json={"description": "ab"}).status_code == 422
        assert requests.post(f"{API}/jacks/nonexistent/incidents", headers=h, json={"description": "TEST xxx"}).status_code == 404
        # admin notification
        assert db.notifications.find_one({"ref": j["id"]}) is not None
        d = requests.get(f"{API}/jacks/{j['id']}", headers=h).json()
        assert d["open_incidents"] == 1 and len(d["incidents"]) == 1
        # driver cannot resolve
        assert requests.post(f"{API}/jack-incidents/{inc['id']}/resolve", headers=h).status_code == 403
        r = requests.post(f"{API}/jack-incidents/{inc['id']}/resolve", headers=ADMIN_H)
        assert r.status_code == 200
        assert requests.post(f"{API}/jack-incidents/{inc['id']}/resolve", headers=ADMIN_H).status_code == 404
        d = requests.get(f"{API}/jacks/{j['id']}", headers=ADMIN_H).json()
        assert d["open_incidents"] == 0
        assert d["incidents"][0]["resolved"] is True and d["incidents"][0]["resolved_at"]
        # delete: driver forbidden, admin ok, then 404
        assert requests.delete(f"{API}/jacks/{j['id']}", headers=h).status_code == 403
        assert requests.delete(f"{API}/jacks/{j['id']}", headers=ADMIN_H).status_code == 200
        assert requests.get(f"{API}/jacks/{j['id']}", headers=ADMIN_H).status_code == 404
        assert db.jack_incidents.count_documents({"jack_id": j["id"]}) == 0


# --- Daily report: two PDFs, previous replaced (run twice max) ---
class TestDailyReport:
    def test_daily_report(self):
        h, _ = mk_user()
        assert requests.post(f"{API}/reports/daily/run", headers=h).status_code == 403
        r1 = requests.post(f"{API}/reports/daily/run", headers=ADMIN_H, timeout=240)
        if r1.status_code == 400:
            pytest.skip("Drive not connected")
        assert r1.status_code == 200, r1.text
        f1 = r1.json()["file_ids"]
        assert isinstance(f1, list) and len(f1) == 2
        r2 = requests.post(f"{API}/reports/daily/run", headers=ADMIN_H, timeout=240)
        assert r2.status_code == 200, r2.text
        f2 = r2.json()["file_ids"]
        assert len(f2) == 2 and not set(f1) & set(f2)
        st = db.settings.find_one({"key": "daily_report"})
        assert st["file_ids"] == f2 and st["last_run"] == TODAY_ES.isoformat()
