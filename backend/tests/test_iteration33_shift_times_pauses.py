# Iteration 33: clock-in/out times, pause/resume (split shift), manual shift times, calendar times, insurance not in "Camiones a revisar"
import os
import time
import uuid
from datetime import date, timedelta, datetime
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
MONTH = TODAY.strftime("%Y-%m")


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def ctx():
    adm = login("grupoponus", "0000")
    u = requests.post(f"{API}/users", headers=adm, json={"username": f"test_drv_{SUF}", "name": "TEST_Drv", "surname": SUF,
                                                         "pin": "9876", "role": "driver", "dni": "00000000T"}, timeout=30)
    assert u.status_code == 200, u.text
    t = requests.post(f"{API}/trucks", headers=adm, json={"plate": f"TST{SUF}".upper(), "km_current": 100000}, timeout=30)
    assert t.status_code == 200, t.text
    clients = requests.get(f"{API}/clients", headers=adm, timeout=30).json()
    c = {"adm": adm, "user": u.json(), "truck": t.json(), "drv": login(f"test_drv_{SUF}", "9876"), "clients": clients, "trucks": [t.json()["id"]]}
    yield c
    requests.delete(f"{API}/users/{c['user']['id']}", headers=adm, timeout=60)
    db.discipline_signatures.delete_many({"user_id": c["user"]["id"]})
    for tid in c["trucks"]:
        requests.delete(f"{API}/trucks/{tid}", headers=adm, timeout=60)
        db.notifications.delete_many({"ref": tid})
        db.expiry_alerts.delete_many({"key": {"$regex": f"^{tid}:"}})


def cid(c):
    return c["clients"][0]["id"] if c["clients"] else None


def manual(c, days_ago, **kw):
    d = {"user_id": c["user"]["id"], "date": (TODAY - timedelta(days=days_ago)).isoformat(), "truck_id": c["truck"]["id"],
         "start_km": 100000, "end_km": 100100, "route": "TEST A - B", "highway": False, "client_id": cid(c)}
    d.update(kw)
    return requests.post(f"{API}/shifts/manual", headers=c["adm"], json=d, timeout=30)


# Driver live shift: start -> pause -> resume -> pause -> end while paused
class TestPauseResume:
    def test_pause_without_shift_400(self, ctx):
        assert requests.post(f"{API}/shifts/pause", headers=ctx["drv"], timeout=30).status_code == 400
        assert requests.post(f"{API}/shifts/resume", headers=ctx["drv"], timeout=30).status_code == 400

    def test_start_has_start_time(self, ctx):
        r = requests.post(f"{API}/shifts/start", headers=ctx["drv"], json={"truck_id": ctx["truck"]["id"], "start_km": 100000, "client_id": cid(ctx)}, timeout=30)
        assert r.status_code == 200, r.text
        s = r.json()
        assert len(s["start_time"]) == 5 and s["pauses"] == [] and s["paused"] is False
        ctx["live"] = s

    def test_pause_resume_cycle(self, ctx):
        assert requests.post(f"{API}/shifts/resume", headers=ctx["drv"], timeout=30).status_code == 400  # not paused
        r = requests.post(f"{API}/shifts/pause", headers=ctx["drv"], timeout=30)
        assert r.status_code == 200, r.text
        assert requests.post(f"{API}/shifts/pause", headers=ctx["drv"], timeout=30).status_code == 400  # already paused
        cur = requests.get(f"{API}/shifts/current", headers=ctx["drv"], timeout=30).json()
        assert cur["paused"] is True and cur["start_time"] == ctx["live"]["start_time"]
        assert len(cur["pauses"]) == 1 and cur["pauses"][0]["end"] is None
        r = requests.post(f"{API}/shifts/resume", headers=ctx["drv"], timeout=30)
        assert r.status_code == 200
        cur = requests.get(f"{API}/shifts/current", headers=ctx["drv"], timeout=30).json()
        assert cur["paused"] is False and cur["pauses"][0]["end"] is not None
        assert requests.post(f"{API}/shifts/pause", headers=ctx["drv"], timeout=30).status_code == 200

    def test_end_while_paused_closes_pause(self, ctx):
        r = requests.post(f"{API}/shifts/end", headers=ctx["drv"], json={"end_km": 100050, "highway": False, "route": "TEST live"}, timeout=30)
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["status"] == "closed" and s["paused"] is False and len(s["end_time"]) == 5
        assert len(s["pauses"]) == 2 and all(p["end"] for p in s["pauses"])
        assert s["worked_minutes"] is not None and s["worked_minutes"] >= 0

    def test_list_returns_times(self, ctx):
        r = requests.get(f"{API}/shifts", headers=ctx["adm"], params={"month": MONTH, "user_id": ctx["user"]["id"]}, timeout=30)
        assert r.status_code == 200
        s = [x for x in r.json()["shifts"] if x["id"] == ctx["live"]["id"]][0]
        for k in ("start_time", "end_time", "pauses", "pause_minutes", "worked_minutes"):
            assert k in s
        assert s["start_time"] == ctx["live"]["start_time"] and len(s["pauses"]) == 2


# Admin manual shift with times
class TestManualTimes:
    def test_bad_time_400(self, ctx):
        assert manual(ctx, 2, start_time="25:00", end_time="16:00").status_code == 400

    def test_pause_start_only_400(self, ctx):
        assert manual(ctx, 2, start_time="08:00", end_time="16:00", pause_start="12:00").status_code == 400

    def test_worked_minutes(self, ctx):
        r = manual(ctx, 2, start_time="08:00", end_time="17:30", pause_start="13:00", pause_end="14:15")
        assert r.status_code == 200, r.text
        s = r.json()
        ctx["msid"] = s["id"]
        assert s["start_time"] == "08:00" and s["end_time"] == "17:30" and s["pauses"] == [{"start": "13:00", "end": "14:15"}]
        lst = requests.get(f"{API}/shifts", headers=ctx["adm"], params={"month": MONTH, "user_id": ctx["user"]["id"]}, timeout=30).json()["shifts"]
        m = [x for x in lst if x["id"] == s["id"]][0]
        assert m["pause_minutes"] == 75 and m["worked_minutes"] == 9 * 60 + 30 - 75

    def test_manual_no_times_has_no_fallback(self, ctx):
        r = manual(ctx, 3)
        assert r.status_code == 200, r.text
        lst = requests.get(f"{API}/shifts", headers=ctx["adm"], params={"month": MONTH, "user_id": ctx["user"]["id"]}, timeout=30).json()["shifts"]
        m = [x for x in lst if x["id"] == r.json()["id"]][0]
        assert m["start_time"] is None and m["end_time"] is None and m["worked_minutes"] is None

    def test_put_changes_worked_keeps_pauses(self, ctx):
        b = {"start_km": 100000, "end_km": 100100, "route": "TEST A - B", "highway": False, "client_id": cid(ctx), "start_time": "09:00"}
        r = requests.put(f"{API}/shifts/{ctx['msid']}", headers=ctx["adm"], json=b, timeout=30)
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["start_time"] == "09:00" and s["pauses"] == [{"start": "13:00", "end": "14:15"}]
        assert s["worked_minutes"] == 8 * 60 + 30 - 75
        # clear pause with both empty
        b.update(pause_start="", pause_end="")
        s = requests.put(f"{API}/shifts/{ctx['msid']}", headers=ctx["adm"], json=b, timeout=30).json()
        assert s["pauses"] == [] and s["worked_minutes"] == 8 * 60 + 30

    def test_put_bad_time_400(self, ctx):
        b = {"start_km": 100000, "end_km": 100100, "route": "TEST A - B", "highway": False, "client_id": cid(ctx), "end_time": "7:5"}
        assert requests.put(f"{API}/shifts/{ctx['msid']}", headers=ctx["adm"], json=b, timeout=30).status_code == 400

    def test_calendar_shift_times(self, ctx):
        r = requests.get(f"{API}/calendar", headers=ctx["adm"], params={"month": MONTH, "user_id": ctx["user"]["id"]}, timeout=30)
        assert r.status_code == 200, r.text
        data = r.json()
        shifts = [s for e in data["entries"] for s in e.get("shifts") or []] if isinstance(data, dict) else []
        m = [s for s in shifts if s["id"] == ctx["msid"]]
        assert m, f"manual shift not in calendar entries: keys={list(data.keys()) if isinstance(data, dict) else type(data)}"
        assert m[0]["start_time"] == "09:00" and m[0]["worked_minutes"] == 8 * 60 + 30


# Insurance expiry does not count for "Camiones a revisar"
class TestInsuranceAlert:
    FUT = (TODAY + timedelta(days=300)).isoformat()
    PAST = (TODAY - timedelta(days=5)).isoformat()

    def mk(self, ctx, **kw):
        b = {"plate": f"TSI{uuid.uuid4().hex[:5]}".upper(), "km_current": 1000, "maintenance_last_km": 0, "maintenance_interval_km": 30000,
             "itv_expiry": self.FUT, "insurance_expiry": self.FUT, "tachograph_expiry": self.FUT, "extinguisher_expiry": self.FUT,
             "maintenance_next_date": self.FUT}
        b.update(kw)
        r = requests.post(f"{API}/trucks", headers=ctx["adm"], json=b, timeout=30)
        assert r.status_code == 200, r.text
        ctx["trucks"].append(r.json()["id"])
        return r.json()["id"]

    def alert(self, ctx):
        return requests.get(f"{API}/admin/summary", headers=ctx["adm"], timeout=30).json()["trucks_alert"]

    def test_insurance_only_all_ok(self, ctx):
        before = self.alert(ctx)
        tid = self.mk(ctx, insurance_expiry=self.PAST)
        t = [x for x in requests.get(f"{API}/trucks", headers=ctx["adm"], timeout=30).json() if x["id"] == tid][0]
        ins = [c for c in t["checks"] if c["key"] == "insurance_expiry"][0]
        assert ins["ok"] is False  # still shown on the truck
        assert t["all_ok"] is True
        assert self.alert(ctx) == before

    def test_itv_expired_counts(self, ctx):
        before = self.alert(ctx)
        tid = self.mk(ctx, itv_expiry=self.PAST)
        t = [x for x in requests.get(f"{API}/trucks", headers=ctx["adm"], timeout=30).json() if x["id"] == tid][0]
        assert t["all_ok"] is False
        assert self.alert(ctx) == before + 1
