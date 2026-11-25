# it23 UI seed: temp user (with shift on a temp truck) + temp truck for UI deletion tests. Prints ids.
import os
import requests
from dotenv import load_dotenv

load_dotenv('/app/frontend/.env')
API = os.environ['EXPO_PUBLIC_BACKEND_URL'].rstrip('/') + "/api"
h = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": "grupoponus", "pin": "0000"}).json()["token"]}
u = requests.post(f"{API}/users", json={"username": "test_uidel", "name": "TEST_UIDel", "pin": "4321"}, headers=h).json()
t = requests.post(f"{API}/trucks", json={"plate": "TEST UI1", "km_current": 100}, headers=h).json()
t2 = requests.post(f"{API}/trucks", json={"plate": "TEST UI2", "km_current": 100}, headers=h).json()
uh = {"Authorization": "Bearer " + requests.post(f"{API}/auth/login", json={"username": "test_uidel", "pin": "4321"}).json()["token"]}
c = requests.get(f"{API}/clients", headers=uh).json()
r = requests.post(f"{API}/shifts/start", json={"truck_id": t["id"], "start_km": 100, "client_id": c[0]["id"] if c else None}, headers=uh)
print("user", u["id"], "truck", t["id"], "truck2", t2["id"], "shift", r.status_code)
