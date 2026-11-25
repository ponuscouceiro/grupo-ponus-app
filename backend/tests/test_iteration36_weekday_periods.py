# Iteration 36: calendar periods only mark Mon–Fri (PUT /calendar + approved requests); summary ignores weekend non-asistencia
import os
import uuid
from datetime import date, timedelta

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
# A fixed past Mon–Sun week without national holidays: 2026-10-05 (Mon) .. 2026-10-11 (Sun)  (Oct 12 is a holiday)
MON = date(2026, 10, 5)
SUN = MON + timedelta(days=6)
# second week for requests: 2026-10-19 (Mon) .. 2026-10-25 (Sun)
MON2 = date(2026, 10, 19)
SUN2 = MON2 + timedelta(days=6)
SAT3 = date(2026, 10, 31)


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def ctx():
    adm = login("grupoponus", "0000")
    c = {"adm": adm, "users": [], "reqs": []}
    try:
        r = requests.post(f"{API}/users", headers=adm, json={"username": f"test_wd_{SUF}", "name": "TEST_wd", "surname": SUF,
                                                             "pin": "9876", "role": "driver", "dni": "00000000T"}, timeout=30)
        assert r.status_code == 200, r.text
        c["users"].append(r.json())
        db.users.update_one({"id": r.json()["id"]}, {"$set": {"discipline_signed_version": "2026"}})
        c["uid"] = r.json()["id"]
        c["drv"] = login(f"test_wd_{SUF}", "9876")
        yield c
    finally:
        uids = [u["id"] for u in c["users"]]
        db.day_entries.delete_many({"user_id": {"$in": uids}})
        db.requests.delete_many({"id": {"$in": c["reqs"]}})
        db.notifications.delete_many({"$or": [{"user_id": {"$in": uids}}, {"ref": {"$in": c["reqs"]}}]})
        for uid in uids:
            requests.delete(f"{API}/users/{uid}", headers=adm, timeout=60)
        db.users.delete_many({"id": {"$in": uids}})


def entries(c, start, end):
    return sorted(e["date"] for e in db.day_entries.find({"user_id": c["uid"], "date": {"$gte": start.isoformat(), "$lte": end.isoformat()}}))


# PUT /calendar period of vacaciones Mon→Sun creates only weekdays
def test_put_period_weekdays_only(ctx):
    r = requests.put(f"{API}/calendar", headers=ctx["adm"], json={"user_id": ctx["uid"], "date": MON.isoformat(), "end_date": SUN.isoformat(),
                                                                  "type": "vacaciones", "reason": "TEST"}, timeout=30)
    assert r.status_code == 200, r.text
    assert r.json()["days"] == 5
    got = entries(ctx, MON, SUN)
    assert got == [(MON + timedelta(days=i)).isoformat() for i in range(5)]


# asistencia period still covers weekends
def test_put_period_asistencia_includes_weekend(ctx):
    m, s = date(2026, 9, 7), date(2026, 9, 13)
    r = requests.put(f"{API}/calendar", headers=ctx["adm"], json={"user_id": ctx["uid"], "date": m.isoformat(), "end_date": s.isoformat(),
                                                                  "type": "asistencia"}, timeout=30)
    assert r.status_code == 200, r.text
    assert r.json()["days"] == 7
    assert len(entries(ctx, m, s)) == 7


# single weekend day (no end_date) can still be set; summary excludes it unless asistencia
def test_summary_excludes_weekend_non_asistencia(ctx):
    sat, sun = date(2026, 10, 10), date(2026, 10, 11)
    r = requests.put(f"{API}/calendar", headers=ctx["adm"], json={"user_id": ctx["uid"], "date": sat.isoformat(), "type": "baja"}, timeout=30)
    assert r.status_code == 200 and r.json()["days"] == 1, r.text
    r = requests.put(f"{API}/calendar", headers=ctx["adm"], json={"user_id": ctx["uid"], "date": sun.isoformat(), "type": "asistencia"}, timeout=30)
    assert r.status_code == 200, r.text
    cal = requests.get(f"{API}/calendar", headers=ctx["adm"], params={"month": "2026-10", "user_id": ctx["uid"]}, timeout=30).json()
    dates = {e["date"]: e["type"] for e in cal["entries"]}
    assert dates.get(sat.isoformat()) == "baja"  # entry exists in calendar
    sm = cal["summary"]
    assert sm["counts"]["vacaciones"] == 5
    assert sm["counts"]["baja"] == 0, sm  # weekend baja not counted
    assert sm["counts"]["asistencia"] == 1 and sm["worked"] == 1
    assert sm["absences"] == 0
    # year summary consistent
    ys = requests.get(f"{API}/calendar/year-summary", headers=ctx["adm"], params={"year": 2026, "user_id": ctx["uid"]}, timeout=30).json()
    assert ys["counts"]["baja"] == 0 and ys["counts"]["vacaciones"] == 5
    assert ys["counts"]["asistencia"] == 8  # 7 (Sept week) + 1 (Sunday)
    # driver sees same summary
    mine = requests.get(f"{API}/calendar", headers=ctx["drv"], params={"month": "2026-10"}, timeout=30).json()
    assert mine["summary"]["counts"] == sm["counts"]


# PUT with end_date == date on a Saturday (edge case)
def test_put_single_saturday_with_end_date_same(ctx):
    r = requests.put(f"{API}/calendar", headers=ctx["adm"], json={"user_id": ctx["uid"], "date": "2026-10-03", "end_date": "2026-10-03",
                                                                  "type": "otros", "reason": "TEST"}, timeout=30)
    assert r.status_code == 200, r.text
    print("single Saturday with end_date==date -> days:", r.json()["days"])
    assert r.json()["days"] == 1, "Saturday with end_date==date should still be saved as a single day"


def _req(ctx, s, e, typ="vacaciones"):
    r = requests.post(f"{API}/requests", headers=ctx["drv"], json={"type": typ, "start_date": s.isoformat(), "end_date": e.isoformat(), "reason": "TEST_"}, timeout=30)
    assert r.status_code == 200, r.text
    ctx["reqs"].append(r.json()["id"])
    d = requests.post(f"{API}/requests/{r.json()['id']}/decide", headers=ctx["adm"], json={"approve": True}, timeout=30)
    assert d.status_code == 200 and d.json()["status"] == "approved", d.text
    return r.json()["id"]


# approving a Mon→Sun vacation request only marks weekdays
def test_approve_multi_day_request_skips_weekend(ctx):
    rid = _req(ctx, MON2, SUN2)
    got = entries(ctx, MON2, SUN2)
    assert got == [(MON2 + timedelta(days=i)).isoformat() for i in range(5)], got
    assert all(e["request_id"] == rid and e["type"] == "vacaciones" for e in db.day_entries.find({"user_id": ctx["uid"], "date": {"$in": got}}))


# approving a single-day weekend request still marks that day (start == end)
def test_approve_single_weekend_request(ctx):
    _req(ctx, SAT3, SAT3, "asuntos_propios")
    got = list(db.day_entries.find({"user_id": ctx["uid"], "date": SAT3.isoformat()}))
    assert len(got) == 1 and got[0]["type"] == "asuntos_propios"
    cal = requests.get(f"{API}/calendar", headers=ctx["adm"], params={"month": "2026-10", "user_id": ctx["uid"]}, timeout=30).json()
    assert cal["summary"]["counts"]["vacaciones"] == 10
    # Saturday 'otros' entries (Oct 3 if saved, Oct 31) not counted
    assert cal["summary"]["counts"]["otros"] == 0 and cal["summary"]["counts"]["asuntos_propios"] == 0


# invalid period still validated
def test_put_period_invalid(ctx):
    r = requests.put(f"{API}/calendar", headers=ctx["adm"], json={"user_id": ctx["uid"], "date": SUN.isoformat(), "end_date": MON.isoformat(), "type": "vacaciones"}, timeout=30)
    assert r.status_code == 400
