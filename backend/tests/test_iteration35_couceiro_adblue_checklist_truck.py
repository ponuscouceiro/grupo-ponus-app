# Iteration 35: truck expiry red 30 days before, Couceiro-only hours/pause, AdBlue, per-truck weekly checklist, calendar shift deletion
import os
import uuid
from datetime import timedelta, datetime
from zoneinfo import ZoneInfo

import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
SUF = uuid.uuid4().hex[:6]
TODAY = datetime.now(ZoneInfo("Europe/Madrid")).date()
MONDAY = TODAY - timedelta(days=TODAY.weekday())
MONTH = TODAY.strftime("%Y-%m")


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


def all_items():
    tpl = requests.get(f"{API}/checklists/template", headers=login("grupoponus", "0000"), timeout=30).json()
    out = {}
    for sec in tpl:
        for it in sec["items"]:
            out[it["key"]] = {"date": TODAY.isoformat()} if it.get("type") == "date" else {"ok": True, "note": ""}
    return out


def mk_user(adm, tag):
    r = requests.post(f"{API}/users", headers=adm, json={"username": f"test_{tag}_{SUF}", "name": f"TEST_{tag}", "surname": SUF,
                                                         "pin": "9876", "role": "driver", "dni": "00000000T"}, timeout=30)
    assert r.status_code == 200, r.text
    db.users.update_one({"id": r.json()["id"]}, {"$set": {"discipline_signed_version": "2026"}})
    return r.json()


@pytest.fixture(scope="module")
def ctx():
    adm = login("grupoponus", "0000")
    c = {"adm": adm, "users": [], "trucks": [], "clients": []}
    try:
        for tag in ("a", "b", "c"):
            c["users"].append(mk_user(adm, tag))
        for i in range(2):
            t = requests.post(f"{API}/trucks", headers=adm, json={"plate": f"{i}{SUF[:3]}TST".upper(), "km_current": 100000}, timeout=30)
            assert t.status_code == 200, t.text
            c["trucks"].append(t.json())
        for name in (f"Couceiro TEST {SUF}", f"TEST_Other {SUF}"):
            r = requests.post(f"{API}/clients", headers=adm, json={"name": name}, timeout=30)
            assert r.status_code == 200, r.text
            c["clients"].append(r.json())
        c["drv"] = [login(u["username"], "9876") for u in c["users"]]
        yield c
    finally:
        uids = [u["id"] for u in c["users"]]
        tids = [t["id"] for t in c["trucks"]]
        db.shifts.update_many({"user_id": {"$in": uids}, "status": "open"}, {"$set": {"status": "closed", "end_km": 100500}})
        for uid in uids:
            requests.delete(f"{API}/users/{uid}", headers=adm, timeout=60)
        for tid in tids:
            requests.delete(f"{API}/trucks/{tid}", headers=adm, timeout=60)
        db.shifts.delete_many({"truck_id": {"$in": tids}})
        db.checklists.delete_many({"truck_id": {"$in": tids}})
        db.day_entries.delete_many({"user_id": {"$in": uids}})
        db.notifications.delete_many({"$or": [{"ref": {"$in": tids}}, {"body": {"$regex": SUF}}, {"title": {"$regex": SUF[:3].upper()}}]})
        db.clients.delete_many({"id": {"$in": [x["id"] for x in c["clients"]]}})


def couceiro(c):
    return c["clients"][0]["id"]


def other(c):
    return c["clients"][1]["id"]


def truck_check(t, key):
    return next(x for x in t["checks"] if x["key"] == key)


# Expiry turns red 30 days before
class TestTruckExpiry:
    def test_itv_red_within_30_days(self, ctx):
        t = ctx["trucks"][0]
        r = requests.put(f"{API}/trucks/{t['id']}", headers=ctx["adm"], json={"plate": t["plate"], "km_current": 100000,
                                                                               "itv_expiry": (TODAY + timedelta(days=20)).isoformat(),
                                                                               "insurance_expiry": (TODAY + timedelta(days=40)).isoformat(),
                                                                               "tachograph_expiry": (TODAY + timedelta(days=30)).isoformat(),
                                                                               "extinguisher_expiry": (TODAY + timedelta(days=31)).isoformat()}, timeout=30)
        assert r.status_code == 200, r.text
        ts = requests.get(f"{API}/trucks", headers=ctx["adm"], timeout=30).json()
        tt = next(x for x in ts if x["id"] == t["id"])
        assert truck_check(tt, "itv_expiry")["ok"] is False
        assert truck_check(tt, "insurance_expiry")["ok"] is True
        assert truck_check(tt, "tachograph_expiry")["ok"] is False  # exactly 30 days -> red
        assert truck_check(tt, "extinguisher_expiry")["ok"] is True
        assert tt["all_ok"] is False


# Pause only for Couceiro; hours hidden for other clients; AdBlue on refuel
class TestCouceiroAndAdblue:
    def test_pause_non_couceiro_400(self, ctx):
        d = ctx["drv"][2]
        r = requests.post(f"{API}/shifts/start", headers=d, json={"truck_id": ctx["trucks"][1]["id"], "start_km": 100000, "client_id": other(ctx)}, timeout=30)
        assert r.status_code == 200, r.text
        r = requests.post(f"{API}/shifts/pause", headers=d, timeout=30)
        assert r.status_code == 400 and "Couceiro" in r.json()["detail"]
        cur = requests.get(f"{API}/shifts/current", headers=d, timeout=30).json()
        assert cur["start_time"] is None and cur["worked_minutes"] is None

    def test_refuel_adblue(self, ctx):
        d = ctx["drv"][2]
        r = requests.post(f"{API}/shifts/fuel", headers=d, json={"km": 100050, "liters": 100, "euros": 150, "adblue_liters": 20, "adblue_euros": 18}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["adblue_liters"] == 20 and r.json()["adblue_euros"] == 18
        r = requests.post(f"{API}/shifts/fuel", headers=d, json={"km": 100060, "liters": 10, "euros": 15, "adblue_liters": 5}, timeout=30)
        assert r.status_code == 400
        r = requests.post(f"{API}/shifts/fuel", headers=d, json={"km": 100070, "liters": 10, "euros": 15}, timeout=30)
        assert r.status_code == 200, r.text
        j = r.json()
        assert j["adblue_liters"] == 20 and j["adblue_euros"] == 18 and j["fuel_liters"] == 110
        r = requests.post(f"{API}/shifts/fuel", headers=d, json={"km": 100080, "liters": 10, "euros": 15, "adblue_liters": 5.5, "adblue_euros": 4}, timeout=30)
        assert r.status_code == 200 and r.json()["adblue_liters"] == 25.5 and r.json()["adblue_euros"] == 22

    def test_admin_delete_open_shift(self, ctx):
        d = ctx["drv"][2]
        cur = requests.get(f"{API}/shifts/current", headers=d, timeout=30).json()
        r = requests.delete(f"{API}/shifts/{cur['id']}", headers=ctx["adm"], timeout=30)
        assert r.status_code == 200, r.text
        assert requests.get(f"{API}/shifts/current", headers=d, timeout=30).json() is None
        assert db.shifts.find_one({"id": cur["id"]}) is None

    def test_pause_couceiro_ok(self, ctx):
        d = ctx["drv"][2]
        r = requests.post(f"{API}/shifts/start", headers=d, json={"truck_id": ctx["trucks"][1]["id"], "start_km": 100100, "client_id": couceiro(ctx)}, timeout=30)
        assert r.status_code == 200, r.text
        ctx["couceiro_open"] = r.json()["id"]
        r = requests.post(f"{API}/shifts/pause", headers=d, timeout=30)
        assert r.status_code == 200, r.text
        cur = requests.get(f"{API}/shifts/current", headers=d, timeout=30).json()
        assert cur["paused"] is True and cur["start_time"]
        assert requests.post(f"{API}/shifts/resume", headers=d, timeout=30).status_code == 200
        r = requests.post(f"{API}/shifts/end", headers=d, json={"end_km": 100200, "highway": False, "route": "TEST ruta"}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["end_time"] and r.json()["worked_minutes"] is not None


# Manual / edit shifts with AdBlue + list hours only for Couceiro
class TestManualEditShift:
    def test_manual_shifts_and_listing(self, ctx):
        uid = ctx["users"][2]["id"]
        day = (TODAY - timedelta(days=1)).isoformat() if TODAY.day > 1 else TODAY.isoformat()
        base = {"user_id": uid, "date": day, "truck_id": ctx["trucks"][0]["id"], "start_km": 100000, "end_km": 100100, "highway": False, "route": "TEST manual"}
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json={**base, "client_id": other(ctx), "start_time": "08:00", "end_time": "16:00",
                                                                            "adblue_liters": 10, "adblue_euros": 9}, timeout=30)
        assert r.status_code == 200, r.text
        ctx["manual_other"] = r.json()["id"]
        assert r.json()["adblue_liters"] == 10 and r.json()["adblue_euros"] == 9
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json={**base, "client_id": couceiro(ctx), "start_time": "08:00", "end_time": "16:00",
                                                                            "pause_start": "12:00", "pause_end": "13:00"}, timeout=30)
        assert r.status_code == 200, r.text
        ctx["manual_cou"] = r.json()["id"]
        r = requests.post(f"{API}/shifts/manual", headers=ctx["adm"], json={**base, "client_id": None, "adblue_liters": 3}, timeout=30)
        assert r.status_code == 400
        lst = requests.get(f"{API}/shifts", headers=ctx["adm"], params={"month": day[:7], "user_id": uid}, timeout=30).json()["shifts"]
        o = next(s for s in lst if s["id"] == ctx["manual_other"])
        cc = next(s for s in lst if s["id"] == ctx["manual_cou"])
        assert o["start_time"] is None and o["end_time"] is None and o["worked_minutes"] is None
        assert cc["start_time"] == "08:00" and cc["end_time"] == "16:00" and cc["worked_minutes"] == 420 and cc["pause_minutes"] == 60

    def test_edit_shift_adblue(self, ctx):
        body = {"start_km": 100000, "end_km": 100150, "highway": False, "route": "TEST edit", "client_id": other(ctx), "adblue_liters": 30, "adblue_euros": 27}
        r = requests.put(f"{API}/shifts/{ctx['manual_other']}", headers=ctx["adm"], json=body, timeout=30)
        assert r.status_code == 200, r.text
        s = db.shifts.find_one({"id": ctx["manual_other"]})
        assert s["adblue_liters"] == 30 and s["adblue_euros"] == 27
        r = requests.put(f"{API}/shifts/{ctx['manual_other']}", headers=ctx["adm"], json={**body, "adblue_euros": 0}, timeout=30)
        assert r.status_code == 400

    def test_calendar_vacaciones_deletes_closed_shifts(self, ctx):
        uid = ctx["users"][2]["id"]
        day = db.shifts.find_one({"id": ctx["manual_other"]})["date"]
        n = db.shifts.count_documents({"user_id": uid, "date": day, "status": "closed"})
        r = requests.put(f"{API}/calendar", headers=ctx["adm"], json={"user_id": uid, "date": day, "type": "vacaciones", "reason": "TEST"}, timeout=30)
        assert r.status_code == 200, r.text
        assert r.json()["shifts_deleted"] == n and n >= 2
        assert db.shifts.count_documents({"user_id": uid, "date": day}) == 0


# Weekly checklist belongs to the truck
class TestChecklistPerTruck:
    def test_flow(self, ctx):
        a, b, cdrv = ctx["drv"]
        T, U = ctx["trucks"][0]["id"], ctx["trucks"][1]["id"]
        assert requests.post(f"{API}/shifts/start", headers=a, json={"truck_id": T, "start_km": 100000, "client_id": other(ctx)}, timeout=30).status_code == 200
        st = requests.get(f"{API}/checklists/status", headers=a, timeout=30).json()
        assert st["pending"] and st["pending"]["truck_id"] == T and st["current"] is None
        r = requests.post(f"{API}/checklists", headers=a, json={"week": MONDAY.isoformat(), "items": all_items(), "observations": "TEST A"}, timeout=30)
        assert r.status_code == 200, r.text
        cl = r.json()
        # driver B on the same truck sees A's checklist, nothing pending
        assert requests.post(f"{API}/shifts/start", headers=b, json={"truck_id": T, "start_km": 100000, "client_id": other(ctx)}, timeout=30).status_code == 200
        st = requests.get(f"{API}/checklists/status", headers=b, timeout=30).json()
        assert st["pending"] is None
        assert st["current"]["id"] == cl["id"] and st["current"]["editable"] is True
        r = requests.post(f"{API}/checklists", headers=b, json={"week": MONDAY.isoformat(), "items": all_items()}, timeout=30)
        assert r.status_code == 409
        r = requests.put(f"{API}/checklists/{cl['id']}", headers=b, json={"week": MONDAY.isoformat(), "items": all_items(), "observations": "TEST B edit"}, timeout=30)
        assert r.status_code == 200, r.text
        assert db.checklists.find_one({"id": cl["id"]})["observations"] == "TEST B edit"
        # driver C on another truck U -> pending for U (he already has closed shift on U this week)
        if not db.shifts.find_one({"user_id": ctx["users"][2]["id"], "status": "open"}):
            assert requests.post(f"{API}/shifts/start", headers=cdrv, json={"truck_id": U, "start_km": 100300, "client_id": other(ctx)}, timeout=30).status_code == 200
        st = requests.get(f"{API}/checklists/status", headers=cdrv, timeout=30).json()
        assert st["pending"] and st["pending"]["truck_id"] == U and st["current"] is None
        # C cannot edit T's checklist
        r = requests.put(f"{API}/checklists/{cl['id']}", headers=cdrv, json={"week": MONDAY.isoformat(), "items": all_items()}, timeout=30)
        assert r.status_code == 404
