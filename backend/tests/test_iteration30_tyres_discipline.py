# Iteration 30: Neumáticos (tyre notes, admin-only) + Régimen disciplinario (signature gate, PDF, idempotency)
import os
import uuid
import pytest
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
BASE_URL = os.environ.get('EXPO_PUBLIC_BACKEND_URL').rstrip('/')
API = f"{BASE_URL}/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]

STROKE = [[[0.1, 0.5], [0.2, 0.4], [0.3, 0.6], [0.4, 0.4], [0.5, 0.6], [0.6, 0.5]]]


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['token']}"}, r.json()["user"]


ADMIN_H, ADMIN_U = login("grupoponus", "0000")
DRIVER_H, DRIVER_U = login("alejandro", "1234")
CREATED = {"users": [], "notes": []}


def make_user(dni=""):
    uname = f"test_{uuid.uuid4().hex[:8]}"
    r = requests.post(f"{API}/users", headers=ADMIN_H, json={"username": uname, "name": "TEST_Firma", "surname": "Apellido",
                                                             "pin": "4321", "dni": dni, "role": "driver"}, timeout=30)
    assert r.status_code in (200, 201), r.text
    uid = r.json()["id"]
    CREATED["users"].append(uid)
    h, u = login(uname, "4321")
    return h, u


@pytest.fixture(scope="module", autouse=True)
def cleanup():
    yield
    for uid in CREATED["users"]:
        requests.delete(f"{API}/users/{uid}", headers=ADMIN_H, timeout=60)
        db.discipline_signatures.delete_many({"user_id": uid})
    if CREATED["notes"]:
        db.tyre_notes.delete_many({"id": {"$in": CREATED["notes"]}})


def trucks():
    r = requests.get(f"{API}/trucks", headers=ADMIN_H, timeout=30)
    assert r.status_code == 200
    return r.json()


# ---- discipline ----
class TestDiscipline:
    def test_login_and_me_include_flag(self):
        assert "discipline_signed" in ADMIN_U and "discipline_signed" in DRIVER_U
        r = requests.get(f"{API}/auth/me", headers=DRIVER_H, timeout=30)
        assert r.status_code == 200 and isinstance(r.json()["discipline_signed"], bool)

    def test_get_discipline_requires_auth(self):
        assert requests.get(f"{API}/discipline", timeout=30).status_code == 401

    def test_get_discipline_blocks(self):
        r = requests.get(f"{API}/discipline", headers=DRIVER_H, timeout=30)
        assert r.status_code == 200
        d = r.json()
        assert d["title"] and d["version"] and isinstance(d["signed"], bool)
        assert len(d["blocks"]) > 3 and all(b["kind"] in ("h", "p") and b["text"] for b in d["blocks"])

    def test_too_few_points_400(self):
        h, _ = make_user(dni="12345678Z")
        r = requests.post(f"{API}/discipline/sign", headers=h, json={"strokes": [[[0.1, 0.1], [0.2, 0.2]]], "ratio": 3, "dni": ""}, timeout=30)
        assert r.status_code == 400 and "firma" in r.json()["detail"].lower()

    def test_missing_dni_400(self):
        h, u = make_user(dni="")
        assert u["discipline_signed"] is False
        r = requests.post(f"{API}/discipline/sign", headers=h, json={"strokes": STROKE, "ratio": 3, "dni": "  "}, timeout=30)
        assert r.status_code == 400 and "dni" in r.json()["detail"].lower()

    def test_sign_success_and_idempotent(self):
        h, u = make_user(dni="")
        r = requests.post(f"{API}/discipline/sign", headers=h, json={"strokes": STROKE, "ratio": 3, "dni": "x1234567l"}, timeout=90)
        assert r.status_code == 200, r.text
        d = r.json()
        assert d["discipline_signed"] is True and d["dni"] == "X1234567L"
        assert "pin_hash" not in d and "_id" not in d
        me = requests.get(f"{API}/auth/me", headers=h, timeout=30).json()
        assert me["discipline_signed"] is True
        assert requests.get(f"{API}/discipline", headers=h, timeout=30).json()["signed"] is True
        sg = list(db.discipline_signatures.find({"user_id": u["id"]}))
        assert len(sg) == 1 and sg[0]["pdf"][:4] == b"%PDF" and sg[0]["dni"] == "X1234567L"
        # second call: idempotent, no new signature doc
        r2 = requests.post(f"{API}/discipline/sign", headers=h, json={"strokes": [], "ratio": 3, "dni": ""}, timeout=30)
        assert r2.status_code == 200 and r2.json()["discipline_signed"] is True
        assert db.discipline_signatures.count_documents({"user_id": u["id"]}) == 1

    def test_existing_dni_used_over_body(self):
        h, u = make_user(dni="87654321X")
        r = requests.post(f"{API}/discipline/sign", headers=h, json={"strokes": STROKE, "ratio": 3, "dni": "OTHER"}, timeout=90)
        assert r.status_code == 200 and r.json()["dni"] == "87654321X"


# ---- tyres ----
class TestTyres:
    def test_driver_forbidden(self):
        tid = trucks()[0]["id"]
        assert requests.get(f"{API}/tyres/{tid}/notes", headers=DRIVER_H, timeout=30).status_code == 403
        assert requests.post(f"{API}/tyres/{tid}/notes", headers=DRIVER_H, json={"text": "x"}, timeout=30).status_code == 403

    def test_empty_text_400(self):
        tid = trucks()[0]["id"]
        assert requests.post(f"{API}/tyres/{tid}/notes", headers=ADMIN_H, json={"text": "   "}, timeout=30).status_code == 400

    def test_unknown_truck_404(self):
        assert requests.post(f"{API}/tyres/nope-{uuid.uuid4()}/notes", headers=ADMIN_H, json={"text": "TEST_x"}, timeout=30).status_code == 404

    def test_notes_per_truck_newest_first(self):
        ts = trucks()
        assert len(ts) >= 2
        a, b = ts[0], ts[1]
        ids = []
        for txt in ("TEST_note_1", "TEST_note_2"):
            r = requests.post(f"{API}/tyres/{a['id']}/notes", headers=ADMIN_H, json={"text": f"  {txt}  "}, timeout=30)
            assert r.status_code == 200
            n = r.json()
            CREATED["notes"].append(n["id"])
            ids.append(n["id"])
            assert n["text"] == txt and n["plate"] == a["plate"] and n["truck_id"] == a["id"] and n["user_name"] and "_id" not in n
        rb = requests.post(f"{API}/tyres/{b['id']}/notes", headers=ADMIN_H, json={"text": "TEST_note_b"}, timeout=30)
        CREATED["notes"].append(rb.json()["id"])
        la = requests.get(f"{API}/tyres/{a['id']}/notes", headers=ADMIN_H, timeout=30).json()
        la_ids = [n["id"] for n in la]
        assert ids[0] in la_ids and ids[1] in la_ids and rb.json()["id"] not in la_ids
        assert la_ids.index(ids[1]) < la_ids.index(ids[0])  # newest first
        assert all(n["truck_id"] == a["id"] for n in la)
        lb = requests.get(f"{API}/tyres/{b['id']}/notes", headers=ADMIN_H, timeout=30).json()
        assert [n["id"] for n in lb if n["id"] in ids] == []
