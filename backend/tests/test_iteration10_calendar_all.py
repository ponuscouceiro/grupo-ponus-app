# Iteration 10: GET /api/calendar/all (admin-only all-users attendance) + /api/calendar regression
import os
import pytest
import requests

BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
MONTH = "2026-01"
TEST_DATES = [("2026-01-12", "asistencia"), ("2026-01-13", "vacaciones"), ("2026-01-14", "baja")]


def login(u, p):
    return requests.post(f"{API}/auth/login", json={"username": u, "pin": p})


@pytest.fixture(scope="module")
def admin_h():
    r = login("grupoponus", "0000")
    assert r.status_code == 200
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def driver():
    r = login("alejandro", "1234")
    assert r.status_code == 200
    d = r.json()
    return {"h": {"Authorization": f"Bearer {d['token']}"}, "user": d["user"]}


@pytest.fixture(scope="module")
def seeded(admin_h, driver):
    uid = driver["user"]["id"]
    # skip dates that already have data
    existing = requests.get(f"{API}/calendar", params={"month": MONTH, "user_id": uid}, headers=admin_h).json()
    taken = {e["date"] for e in existing["entries"]}
    created = []
    for d, t in TEST_DATES:
        if d in taken:
            continue
        r = requests.put(f"{API}/calendar", json={"user_id": uid, "date": d, "type": t, "reason": "TEST_it10"}, headers=admin_h)
        assert r.status_code == 200, r.text
        created.append((d, t))
    yield {"uid": uid, "created": created, "existing": existing}
    for d, _ in created:
        requests.delete(f"{API}/calendar", params={"user_id": uid, "date": d}, headers=admin_h)


class TestCalendarAll:
    def test_admin_gets_all_active_users(self, admin_h, seeded):
        r = requests.get(f"{API}/calendar/all", params={"month": MONTH}, headers=admin_h)
        assert r.status_code == 200, r.text
        data = r.json()
        assert isinstance(data, list) and len(data) >= 2
        users = requests.get(f"{API}/users", headers=admin_h).json()
        active_ids = {u["id"] for u in users if u.get("active")}
        got = [d["user"]["id"] for d in data]
        assert set(got) == active_ids, f"got {got} vs active {active_ids}"
        assert len(got) == len(set(got))
        for d in data:
            assert set(["user", "entries", "holidays", "summary"]) <= set(d.keys())
            assert "_id" not in d["user"] and "pin_hash" not in d["user"] and "pin" not in d["user"]
            sm = d["summary"]
            for k in ("counts", "worked", "absences", "working_days", "km"):
                assert k in sm
            assert sm["working_days"] > 0

    def test_all_matches_single_calendar(self, admin_h, seeded):
        all_ = requests.get(f"{API}/calendar/all", params={"month": MONTH}, headers=admin_h).json()
        mine = next(d for d in all_ if d["user"]["id"] == seeded["uid"])
        single = requests.get(f"{API}/calendar", params={"month": MONTH, "user_id": seeded["uid"]}, headers=admin_h).json()
        assert mine["summary"] == single["summary"]
        assert sorted(e["date"] for e in mine["entries"]) == sorted(e["date"] for e in single["entries"])
        dates = {e["date"]: e["type"] for e in mine["entries"]}
        for d, t in seeded["created"]:
            assert dates.get(d) == t

    def test_driver_forbidden(self, driver):
        r = requests.get(f"{API}/calendar/all", params={"month": MONTH}, headers=driver["h"])
        assert r.status_code == 403

    def test_no_auth(self):
        r = requests.get(f"{API}/calendar/all", params={"month": MONTH})
        assert r.status_code in (401, 403)

    @pytest.mark.parametrize("bad", ["2026-13", "2026-1", "abc", "2026-00"])
    def test_bad_month(self, admin_h, bad):
        r = requests.get(f"{API}/calendar/all", params={"month": bad}, headers=admin_h)
        assert r.status_code == 400

    def test_missing_month(self, admin_h):
        r = requests.get(f"{API}/calendar/all", headers=admin_h)
        assert r.status_code == 422

    def test_holidays_present(self, admin_h):
        data = requests.get(f"{API}/calendar/all", params={"month": MONTH}, headers=admin_h).json()
        assert any(h["date"] == "2026-01-01" for h in data[0]["holidays"])


class TestCalendarRegression:
    def test_driver_own_calendar(self, driver):
        r = requests.get(f"{API}/calendar", params={"month": MONTH}, headers=driver["h"])
        assert r.status_code == 200
        assert r.json()["user"]["id"] == driver["user"]["id"]

    def test_admin_own_calendar(self, admin_h):
        r = requests.get(f"{API}/calendar", params={"month": MONTH}, headers=admin_h)
        assert r.status_code == 200
        assert r.json()["user"]["username"] == "grupoponus"

    def test_admin_with_user_id(self, admin_h, driver):
        r = requests.get(f"{API}/calendar", params={"month": MONTH, "user_id": driver["user"]["id"]}, headers=admin_h)
        assert r.status_code == 200
        assert r.json()["user"]["username"] == "alejandro"

    def test_bad_month_single(self, admin_h):
        assert requests.get(f"{API}/calendar", params={"month": "2026-99"}, headers=admin_h).status_code == 400
