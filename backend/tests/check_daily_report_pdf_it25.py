# Helper: download latest daily report PDF from Drive and print its text (verifies content)
import os, io, requests
from pymongo import MongoClient
from dotenv import load_dotenv
load_dotenv('/app/backend/.env')
db = MongoClient(os.environ['MONGO_URL'])[os.environ['DB_NAME']]
st = db.settings.find_one({"key": "daily_report"})
s = db.settings.find_one({"key": "drive"}) or {}
tok = requests.post("https://oauth2.googleapis.com/token", data={
    "client_id": os.environ.get("GOOGLE_CLIENT_ID"), "client_secret": os.environ.get("GOOGLE_CLIENT_SECRET"),
    "refresh_token": s.get("refresh_token") or os.environ.get("GOOGLE_REFRESH_TOKEN"), "grant_type": "refresh_token"}).json()["access_token"]
h = {"Authorization": f"Bearer {tok}"}
fid = st["file_ids"][0]
data = requests.get(f"https://www.googleapis.com/drive/v3/files/{fid}?alt=media", headers=h).content
q = f"'{st['folder_id']}' in parents and trashed=false"
print("FILES IN FOLDER:", requests.get("https://www.googleapis.com/drive/v3/files", headers=h, params={"q": q, "fields": "files(id,name)"}).json())
from pypdf import PdfReader
r = PdfReader(io.BytesIO(data))
print("PAGES", len(r.pages))
print("\n".join(p.extract_text() for p in r.pages)[:2500])
