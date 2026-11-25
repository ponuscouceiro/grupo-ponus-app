# Helper for iteration 31 UI test: setup/teardown a temp admin + a TEST admin notification
import json
import sys
import uuid
import os
import requests
from pymongo import MongoClient
from dotenv import load_dotenv

load_dotenv('/app/backend/.env')
load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
STATE = "/tmp/ui_state_it31.json"


def login(u, p):
    r = requests.post(f"{API}/auth/login", json={"username": u, "pin": p}, timeout=30)
    r.raise_for_status()
    return {"Authorization": f"Bearer {r.json()['token']}"}


if sys.argv[1] == "setup":
    ah = login("grupoponus", "0000")
    uname = f"test_{uuid.uuid4().hex[:8]}"
    uid = requests.post(f"{API}/users", headers=ah, json={"username": uname, "name": "TEST_Admin2", "pin": "4321", "role": "admin"}, timeout=30).json()["id"]
    nid = f"TEST_{uuid.uuid4().hex}"
    db.notifications.insert_one({"id": nid, "target": "admin", "title": "TEST_aviso compartido", "body": "borrar en UI", "kind": "info",
                                 "ref": None, "read": False, "created_at": "2099-01-01T00:00:00+00:00"})
    json.dump({"uid": uid, "uname": uname, "nid": nid}, open(STATE, "w"))
    print(json.dumps({"uid": uid, "uname": uname, "nid": nid}))
elif sys.argv[1] == "check":
    st = json.load(open(STATE))
    h2 = login(st["uname"], "4321")
    ah = login("grupoponus", "0000")
    a2 = [n["id"] for n in requests.get(f"{API}/notifications", headers=h2, timeout=30).json()["items"]]
    a1 = [n["id"] for n in requests.get(f"{API}/notifications", headers=ah, timeout=30).json()["items"]]
    print("main admin sees:", st["nid"] in a1, "| temp admin sees:", st["nid"] in a2)
    print("doc:", db.notifications.find_one({"id": st["nid"]}, {"_id": 0, "deleted_by": 1, "read_by": 1}))
elif sys.argv[1] == "teardown":
    st = json.load(open(STATE))
    ah = login("grupoponus", "0000")
    print(requests.delete(f"{API}/users/{st['uid']}", headers=ah, timeout=60).status_code)
    db.notifications.delete_many({"id": st["nid"]})
