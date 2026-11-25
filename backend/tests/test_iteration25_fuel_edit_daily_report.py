# Iteration 25: refuel km/liters/euros, consumption, toll, shift edit, office-only admin, checklist transpaleta, truck date proposals, daily report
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
TODAY = datetime.datetime.now(ZoneInfo("Europe/Madrid")).date()
MONDAY = TODAY - datetime.timedelta(days=TODAY.weekday())


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


ADMIN_H, ADMIN_U = login("grupoponus", "0000")
CREATED = {"users": [], "trucks": []}


def mk_user(role="driver", can_clock=True):
    uname = f"test_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{API}/users", headers=ADMIN_H, json={"username": uname, "name": "TEST", "surname": uname, "role": role,
                                                              "can_clock": can_clock, "pin": "4321"})
    assert r.status_code == 200, r.text
    CREATED["users"].append(r.json()["id"])
    h, u = login(uname, "4321")
    return h, u


def mk_truck(km=1000):
    plate = f"TST{uuid.uuid4().hex[:5].upper()}"
    r = requests.post(f"{API}/trucks", headers=ADMIN_H, json={"plate": plate, "km_current": km})
    assert r.status_code == 200, r.text
    CREATED["trucks"].append(r.json()["id"])
    return r.json()


def client_id():
    cs = requests.get(f"{API}/clients", headers=ADMIN_H).json()
    return cs[0]["id"] if cs else None


def start(h, truck, km):
    r = requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": truck["id"], "start_km": km, "client_id": client_id()})
    assert r.status_code == 200, r.text
    return r.json()


def end(h, body):
    r = requests.post(f"{API}/shifts/end", headers=h, json=body)
    if r.status_code == 409 and "CHECKLIST" in r.text:  # Friday/weekend: submit week's checklist then retry
        tpl = requests.get(f"{API}/checklists/template", headers=h).json()
        items = {i["key"]: ({"date": TODAY.isoformat()} if i.get("type") == "date" else {"ok": True, "note": ""}) for s in tpl for i in s["items"]}
        c = requests.post(f"{API}/checklists", headers=h, json={"week": MONDAY.isoformat(), "items": items})
        assert c.status_code == 200, c.text
        r = requests.post(f"{API}/shifts/end", headers=h, json=body)
    return r


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for uid in CREATED["users"]:
        db.shifts.delete_many({"user_id": uid})
        db.day_entries.delete_many({"user_id": uid})
        db.checklists.delete_many({"user_id": uid})
        db.notifications.delete_many({"target": uid})
        requests.delete(f"{API}/users/{uid}", headers=ADMIN_H)
        db.users.delete_one({"id": uid})
    for tid in CREATED["trucks"]:
        db.truck_date_requests.delete_many({"truck_id": tid})
        db.notifications.delete_many({"ref": tid})
        requests.delete(f"{API}/trucks/{tid}", headers=ADMIN_H)
        db.trucks.delete_one({"id": tid})


# --- Refuel validation + accumulation + consumption + toll ---
class TestFuelConsumptionToll:
    def test_refuel_flow(self):
        h, _ = mk_user()
        t = mk_truck(1000)
        start(h, t, 1000)
        cur = requests.get(f"{API}/shifts/current", headers=h).json()
        assert cur["consumption"] is None
        # validation
        assert requests.post(f"{API}/shifts/fuel", headers=h, json={"km": 999, "liters": 10, "euros": 10}).status_code == 400
        assert requests.post(f"{API}/shifts/fuel", headers=h, json={"km": 1000, "liters": 0, "euros": 10}).status_code == 422
        assert requests.post(f"{API}/shifts/fuel", headers=h, json={"km": 1000, "liters": 10, "euros": 0}).status_code == 422
        assert requests.post(f"{API}/shifts/fuel", headers=h, json={"km": 1000, "liters": 10}).status_code == 422
        assert requests.post(f"{API}/shifts/fuel", headers=h, json={"liters": 10, "euros": 10}).status_code == 422
        r = requests.post(f"{API}/shifts/fuel", headers=h, json={"km": 1000, "liters": 50.5, "euros": 80.25})
        assert r.status_code == 200, r.text
        cur = requests.get(f"{API}/shifts/current", headers=h).json()
        assert cur["consumption"] is None  # only 1 refuel
        r = requests.post(f"{API}/shifts/fuel", headers=h, json={"km": 1500, "liters": 100, "euros": 150})
        d = r.json()
        assert abs(d["fuel_euros"] - 230.25) < 0.01 and abs(d["fuel_liters"] - 150.5) < 0.01
        assert len(d["refuels"]) == 2 and d["refuels"][1]["km"] == 1500
        cur = requests.get(f"{API}/shifts/current", headers=h).json()
        assert cur["consumption"] == 20.0  # 100 L / 500 km
        tr = requests.get(f"{API}/trucks/{t['id']}", headers=ADMIN_H).json()
        assert tr["km_current"] == 1500
        # end with toll but highway False -> toll not stored
        r = end(h, {"end_km": 1600, "highway": False, "route": "Vigo - Ourense", "pallets": 3, "toll_euros": 12.5})
        assert r.status_code == 200, r.text
        assert r.json()["toll_euros"] is None
        s = db.shifts.find_one({"id": cur["id"]})
        assert s["toll_euros"] is None and s["status"] == "closed" and abs(s["fuel_liters"] - 150.5) < 0.01

    def test_toll_stored_with_highway(self):
        h, _ = mk_user()
        t = mk_truck(2000)
        sh = start(h, t, 2000)
        r = end(h, {"end_km": 2100, "highway": True, "route": "Vigo - Santiago", "pallets": 0, "toll_euros": 9.85})
        assert r.status_code == 200, r.text
        assert db.shifts.find_one({"id": sh["id"]})["toll_euros"] == 9.85


# --- Shift edit (owner/admin, closed only) + truck km sync ---
class TestShiftEdit:
    def test_edit(self):
        h, _ = mk_user()
        h2, _ = mk_user()
        t = mk_truck(5000)
        sh = start(h, t, 5000)
        body = {"start_km": 5000, "end_km": 5300, "highway": True, "route": "Ruta editada", "pallets": 4, "toll_euros": 7}
        assert requests.put(f"{API}/shifts/{sh['id']}", headers=h, json=body).status_code == 400  # still open
        assert end(h, {"end_km": 5400, "highway": False, "route": "Vigo", "pallets": 0}).status_code == 200
        assert requests.get(f"{API}/trucks/{t['id']}", headers=ADMIN_H).json()["km_current"] == 5400
        assert requests.put(f"{API}/shifts/{sh['id']}", headers=h2, json=body).status_code == 404  # other driver
        bad = {**body, "end_km": 4000}
        assert requests.put(f"{API}/shifts/{sh['id']}", headers=h, json=bad).status_code == 400
        r = requests.put(f"{API}/shifts/{sh['id']}", headers=h, json=body)
        assert r.status_code == 200, r.text
        s = db.shifts.find_one({"id": sh["id"]})
        assert s["end_km"] == 5300 and s["route"] == "Ruta editada" and s["pallets"] == 4 and s["toll_euros"] == 7 and s["highway"] is True
        assert requests.get(f"{API}/trucks/{t['id']}", headers=ADMIN_H).json()["km_current"] == 5300  # follows edit downward
        r = requests.put(f"{API}/shifts/{sh['id']}", headers=ADMIN_H, json={**body, "end_km": 5350, "highway": False})
        assert r.status_code == 200
        s = db.shifts.find_one({"id": sh["id"]})
        assert s["end_km"] == 5350 and s["toll_euros"] is None and s["edited_by"] == ADMIN_U["id"]
        assert requests.get(f"{API}/trucks/{t['id']}", headers=ADMIN_H).json()["km_current"] == 5350
        assert requests.put(f"{API}/shifts/nonexistent", headers=ADMIN_H, json=body).status_code == 404


# --- Office-only admin ---
class TestOfficeAdmin:
    def test_office_admin_cannot_clock(self):
        h, u = mk_user(role="admin", can_clock=False)
        g = requests.get(f"{API}/users/{u['id']}", headers=ADMIN_H).json()
        assert g["can_clock"] is False and g["role"] == "admin"
        t = mk_truck(100)
        r = requests.post(f"{API}/shifts/start", headers=h, json={"truck_id": t["id"], "start_km": 100, "client_id": client_id()})
        assert r.status_code == 403, r.text
        # driver can_clock always true
        _, du = mk_user(role="driver", can_clock=False)
        assert requests.get(f"{API}/users/{du['id']}", headers=ADMIN_H).json()["can_clock"] is True


# --- Checklist template ---
def test_checklist_template_transpaleta():
    tpl = requests.get(f"{API}/checklists/template", headers=ADMIN_H).json()
    keys = [i["key"] for s in tpl for i in s["items"]]
    assert len(keys) == 24
    sec = [s for s in tpl if s["title"] == "Transpaleta eléctrica"][0]
    assert [i["key"] for i in sec["items"]] == ["tp_ruedas", "tp_baterias", "tp_estado"]


# --- Truck date proposals ---
class TestTruckDateProposals:
    def test_propose_approve_reject(self):
        h, u = mk_user()
        t = mk_truck()
        assert requests.post(f"{API}/trucks/{t['id']}/date-requests", headers=h, json={"field": "bogus", "date": "2027-01-01"}).status_code == 400
        assert requests.post(f"{API}/trucks/{t['id']}/date-requests", headers=h, json={"field": "itv_expiry", "date": "01/01/2027"}).status_code == 422
        r1 = requests.post(f"{API}/trucks/{t['id']}/date-requests", headers=h, json={"field": "itv_expiry", "date": "2027-03-15"})
        assert r1.status_code == 200 and r1.json()["status"] == "pending"
        r2 = requests.post(f"{API}/trucks/{t['id']}/date-requests", headers=h, json={"field": "insurance_expiry", "date": "2027-05-20"})
        tr = requests.get(f"{API}/trucks/{t['id']}", headers=h).json()
        assert {p["id"] for p in tr["pending_dates"]} == {r1.json()["id"], r2.json()["id"]}
        assert tr.get("itv_expiry") in (None, "")
        assert db.notifications.find_one({"target": "admin", "ref": t["id"], "kind": "truck_date"})
        # driver cannot decide
        assert requests.post(f"{API}/truck-date-requests/{r1.json()['id']}/decide", headers=h, json={"approve": True}).status_code == 403
        assert requests.post(f"{API}/truck-date-requests/{r1.json()['id']}/decide", headers=ADMIN_H, json={"approve": True}).json()["status"] == "approved"
        assert requests.post(f"{API}/truck-date-requests/{r2.json()['id']}/decide", headers=ADMIN_H, json={"approve": False}).json()["status"] == "rejected"
        assert requests.post(f"{API}/truck-date-requests/{r2.json()['id']}/decide", headers=ADMIN_H, json={"approve": True}).status_code == 404
        tr = requests.get(f"{API}/trucks/{t['id']}", headers=ADMIN_H).json()
        assert tr["itv_expiry"] == "2027-03-15" and tr.get("insurance_expiry") in (None, "") and tr["pending_dates"] == []
        assert db.notifications.count_documents({"target": u["id"], "kind": "truck_date"}) == 2


# --- Daily report (Drive) ---
def drive_token():
    s = db.settings.find_one({"key": "drive"}) or {}
    return requests.post("https://oauth2.googleapis.com/token", data={
        "client_id": os.environ.get("GOOGLE_CLIENT_ID"), "client_secret": os.environ.get("GOOGLE_CLIENT_SECRET"),
        "refresh_token": s.get("refresh_token") or os.environ.get("GOOGLE_REFRESH_TOKEN"), "grant_type": "refresh_token"}, timeout=30).json().get("access_token")


def test_daily_report_run_twice_replaces():
    _, dh = mk_user()
    dh_h = login(requests.get(f"{API}/users/{CREATED['users'][-1]}", headers=ADMIN_H).json()["username"], "4321")[0]
    assert requests.post(f"{API}/reports/daily/run", headers=dh_h).status_code == 403
    r1 = requests.post(f"{API}/reports/daily/run", headers=ADMIN_H, timeout=180)
    assert r1.status_code == 200, r1.text
    f1 = r1.json()["file_id"]
    r2 = requests.post(f"{API}/reports/daily/run", headers=ADMIN_H, timeout=180)
    assert r2.status_code == 200, r2.text
    f2 = r2.json()["file_id"]
    assert f1 != f2
    st = db.settings.find_one({"key": "daily_report"})
    assert st["file_ids"] == [f2] and st["last_run"] == TODAY.isoformat()
    tok = drive_token()
    if tok:
        hd = {"Authorization": f"Bearer {tok}"}
        m2 = requests.get(f"https://www.googleapis.com/drive/v3/files/{f2}?fields=name,parents,trashed,size,mimeType", headers=hd).json()
        print("NEW FILE", m2)
        assert m2.get("mimeType") == "application/pdf" and st["folder_id"] in m2.get("parents", [])
        m1 = requests.get(f"https://www.googleapis.com/drive/v3/files/{f1}?fields=trashed", headers=hd)
        print("OLD FILE", m1.status_code, m1.text[:200])
        assert m1.status_code == 404 or m1.json().get("trashed") is True
        fo = requests.get(f"https://www.googleapis.com/drive/v3/files/{st['folder_id']}?fields=name", headers=hd).json()
        assert fo.get("name") == "Informes diarios"
