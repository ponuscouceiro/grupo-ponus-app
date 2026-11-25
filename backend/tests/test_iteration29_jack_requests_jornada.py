# Iteration 29: jack incidents in admin pending requests / trucks_alert, /jack-incidents role checks, POST /jacks admin-only, daily report 'Jornada' column
import os
import sys
import uuid
import asyncio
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
    for wk in (MONDAY, MONDAY - datetime.timedelta(days=7)):
        db.checklists.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "week": wk.isoformat(), "items": {}, "TEST": True})
    return h, u


def summary():
    r = requests.get(f"{API}/admin/summary", headers=ADMIN_H)
    assert r.status_code == 200
    return r.json()


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for jid in CREATED["jacks"]:
        requests.delete(f"{API}/jacks/{jid}", headers=ADMIN_H)
    for uid in CREATED["users"]:
        for c in ("shifts", "day_entries", "checklists", "incidents", "requests"):
            db[c].delete_many({"user_id": uid})
        db.notifications.delete_many({"target": uid})
        requests.delete(f"{API}/users/{uid}", headers=ADMIN_H)
        db.users.delete_one({"id": uid})
    for tid in CREATED["trucks"]:
        requests.delete(f"{API}/trucks/{tid}", headers=ADMIN_H)


class TestJackRequests:
    def test_driver_cannot_create_jack_or_list_incidents(self):
        h, _ = mk_user()
        r = requests.post(f"{API}/jacks", headers=h, json={"number": f"TEST_{uuid.uuid4().hex[:4]}"})
        assert r.status_code == 403, r.text
        r = requests.get(f"{API}/jack-incidents", headers=h)
        assert r.status_code == 403, r.text
        r = requests.get(f"{API}/jack-incidents")
        assert r.status_code in (401, 403)

    def test_jack_incident_counts_in_summary_and_resolve(self):
        h, u = mk_user()
        before = summary()
        base_open = requests.get(f"{API}/jack-incidents", headers=ADMIN_H).json()
        assert isinstance(base_open, list)
        assert all(not i["resolved"] and "_id" not in i for i in base_open)
        # DB-level expectations for baseline
        assert before["pending_requests"] == db.requests.count_documents({"status": "pending"}) + db.jack_incidents.count_documents({"resolved": False})

        r = requests.post(f"{API}/jacks", headers=ADMIN_H, json={"number": f"TEST_{uuid.uuid4().hex[:4]}"})
        assert r.status_code == 200, r.text
        jack = r.json()
        CREATED["jacks"].append(jack["id"])
        assert jack["open_incidents"] == 0

        # two incidents on same jack (by driver)
        ids = []
        for d in ("TEST rueda rota", "TEST pierde aceite"):
            r = requests.post(f"{API}/jacks/{jack['id']}/incidents", headers=h, json={"description": d})
            assert r.status_code == 200, r.text
            ids.append(r.json()["id"])

        mid = summary()
        assert mid["pending_requests"] == before["pending_requests"] + 2
        assert mid["trucks_alert"] == before["trucks_alert"] + 1  # distinct jack counted once
        lst = requests.get(f"{API}/jack-incidents", headers=ADMIN_H).json()
        mine = [i for i in lst if i["id"] in ids]
        assert len(mine) == 2
        assert all(i["jack_number"] == jack["number"] and i["user_name"].startswith("TEST") for i in mine)
        jl = [j for j in requests.get(f"{API}/jacks", headers=ADMIN_H).json() if j["id"] == jack["id"]][0]
        assert jl["open_incidents"] == 2

        # driver cannot resolve
        assert requests.post(f"{API}/jack-incidents/{ids[0]}/resolve", headers=h).status_code == 403
        # resolve one
        r = requests.post(f"{API}/jack-incidents/{ids[0]}/resolve", headers=ADMIN_H)
        assert r.status_code == 200 and r.json()["ok"] is True
        s2 = summary()
        assert s2["pending_requests"] == before["pending_requests"] + 1
        assert s2["trucks_alert"] == before["trucks_alert"] + 1
        assert ids[0] not in [i["id"] for i in requests.get(f"{API}/jack-incidents", headers=ADMIN_H).json()]
        # resolving again -> 404
        assert requests.post(f"{API}/jack-incidents/{ids[0]}/resolve", headers=ADMIN_H).status_code == 404
        # resolve second -> back to baseline
        assert requests.post(f"{API}/jack-incidents/{ids[1]}/resolve", headers=ADMIN_H).status_code == 200
        s3 = summary()
        assert s3["pending_requests"] == before["pending_requests"]
        assert s3["trucks_alert"] == before["trucks_alert"]
        # unknown id -> 404
        assert requests.post(f"{API}/jack-incidents/nope-{uuid.uuid4()}/resolve", headers=ADMIN_H).status_code == 404


class TestDailyReportJornada:
    def test_build_daily_report_html_has_jornada_column(self):
        h, u = mk_user()
        r = requests.post(f"{API}/trucks", headers=ADMIN_H, json={"plate": f"TST{uuid.uuid4().hex[:5].upper()}", "km_current": 1000, "itv_expiry": "2027-03-15", "insurance_expiry": "2027-12-31"})
        assert r.status_code == 200, r.text
        t = r.json()
        CREATED["trucks"].append(t["id"])
        r = requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": 1000, "client_id": (db.clients.find_one({"active": True}) or {}).get("id")})
        assert r.status_code == 200, r.text
        r = requests.post(f"{API}/shifts/end", headers=h, json={"end_km": 1100, "highway": False, "route": "TEST Vigo", "pallets": 1, "half_day": True})
        assert r.status_code == 200, r.text
        # second shift, full day, inserted directly for yesterday
        y = (TODAY_ES - datetime.timedelta(days=1)).isoformat()
        db.shifts.insert_one({"id": str(uuid.uuid4()), "user_id": u["id"], "date": y, "plate": t["plate"], "truck_id": t["id"], "start_km": 900, "end_km": 1000,
                              "started_at": y + "T08:00:00+00:00", "ended_at": y + "T16:00:00+00:00", "half_day": False, "TEST": True})

        sys.path.insert(0, "/app/backend")
        import server  # noqa
        server.client = server.AsyncIOMotorClient(os.environ['MONGO_URL'])
        server.db = server.client[os.environ['DB_NAME']]
        html = asyncio.run(server.build_daily_report_html(TODAY_ES))["hoja_de_ruta_general"]
        assert "<th>Jornada</th>" in html
        assert "(1/2 día)" not in html
        sec = html.split(f"<h3>TEST {u['surname']}</h3>")[1].split("<h3>")[0]
        assert "<td>1/2 jornada</td></tr>" in sec
        assert "<td>Jornada completa</td></tr>" in sec
        # date cells are plain dates
        assert f"<tr><td>{TODAY_ES.strftime('%d/%m/%Y')}</td>" in sec
        # header 12 cols == row cells
        first_row = sec.split("</th></tr>")[1].split("</tr>")[0]
        assert first_row.count("<td>") == 12
        assert sec.split("</table>")[0].count("<th>") == 12
