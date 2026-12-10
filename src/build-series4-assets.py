"""Validate a complete Series 4 pack, then publish independent WebP guides."""
from pathlib import Path
from PIL import Image
import base64, hashlib, io, json

ids = ["squat","bench","rdl","row","split","face","deadlift","dbbench","front","incline","shrug","curl","calf","pallof","jump","broad","sprint","cod","med","hip","deadbug","neck","pausebench","ohp","dbrow","goblet","dbrdl","triceps","bwSquat","pushup","bridge","reverseLunge","birdDog","proneY","plank"]
src = Path("src")
out = src / "forms" / "series4"
out.mkdir(parents=True, exist_ok=True)
pack = src / "exercise-guides.json"
if not pack.exists():
    print("No Series 4 image pack yet. Existing guides and device import remain available.")
    raise SystemExit(0)
assert pack.stat().st_size <= 25_000_000, "Image pack exceeds 25 MB"
obj = json.loads(pack.read_text())
assert obj["format"] == "gridiron-exercise-guides" and obj["version"] == 4
assert set(obj["images"]) == set(ids), "Expected all 35 exercise IDs"
validated = {}
for id in ids:
    item = obj["images"][id]
    data = base64.b64decode(item["webp"], validate=True)
    assert hashlib.sha256(data).hexdigest() == item["sha256"], id
    with Image.open(io.BytesIO(data)) as im:
        assert im.format == "WEBP" and im.size == (2560,1440), id
        im.load()
    validated[id] = data
for id, data in validated.items():
    (out / (id + ".webp")).write_bytes(data)
(out / "index.js").write_text("window.GRIDIRON_SERIES4=" + json.dumps(ids) + ";\n")
print("Published", len(validated), "verified exercise guides")
