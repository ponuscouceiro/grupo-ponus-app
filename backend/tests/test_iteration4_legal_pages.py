# Iteration 4: public legal pages (Google OAuth branding) + auth/drive regression
import os
import pytest
import requests

BASE_URL = os.environ.get("EXPO_BACKEND_URL").rstrip("/")


@pytest.fixture(scope="module")
def admin_token():
    r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": "grupoponus", "pin": "0000"}, timeout=20)
    if r.status_code != 200:
        pytest.skip(f"admin login failed {r.status_code}")
    return r.json()["token"]


# Legal pages: public, HTML, Spanish content
class TestLegalPages:
    @pytest.mark.parametrize("page,needle", [
        ("home", "flota"),
        ("privacy", "Política de privacidad"),
        ("terms", "Condiciones del servicio"),
    ])
    def test_public_html(self, page, needle):
        r = requests.get(f"{BASE_URL}/api/legal/{page}", timeout=20)
        assert r.status_code == 200
        assert "text/html" in r.headers.get("content-type", "")
        r.encoding = "utf-8"
        assert "GRUPO PONUS" in r.text
        assert needle in r.text
        assert "<html" in r.text and "charset='utf-8'" in r.text

    def test_privacy_mentions_drive_file_and_rgpd(self):
        r = requests.get(f"{BASE_URL}/api/legal/privacy", timeout=20)
        r.encoding = "utf-8"
        assert "drive.file" in r.text
        assert "RGPD" in r.text
        assert "ponuscouceiro@gmail.com" in r.text

    def test_utf8_accents_render(self):
        r = requests.get(f"{BASE_URL}/api/legal/privacy", timeout=20)
        assert "Política".encode("utf-8") in r.content

    def test_unknown_404(self):
        r = requests.get(f"{BASE_URL}/api/legal/unknown", timeout=20)
        assert r.status_code == 404
        assert r.json().get("detail") == "No encontrado"


# Regression: auth + drive status
class TestRegression:
    def test_admin_login(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": "grupoponus", "pin": "0000"}, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert d["token"] and d["user"]["role"] == "admin"
        assert "pin_hash" not in d["user"] and "_id" not in d["user"]

    def test_bad_pin(self):
        r = requests.post(f"{BASE_URL}/api/auth/login", json={"username": "grupoponus", "pin": "9999"}, timeout=20)
        assert r.status_code == 401

    def test_drive_status_admin(self, admin_token):
        r = requests.get(f"{BASE_URL}/api/drive/status", headers={"Authorization": f"Bearer {admin_token}"}, timeout=20)
        assert r.status_code == 200
        d = r.json()
        assert isinstance(d["client_ready"], bool) and isinstance(d["connected"], bool)
        assert "folder_id" in d

    def test_drive_status_no_auth(self):
        r = requests.get(f"{BASE_URL}/api/drive/status", timeout=20)
        assert r.status_code in (401, 403)
