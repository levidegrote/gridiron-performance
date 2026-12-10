"""Validate a complete Series 4 pack, then publish independent WebP guides."""
from pathlib import Path
from PIL import Image
import base64, hashlib, io, json

ids = ["squat","bench","rdl","row","split","face","deadlift","dbbench","front","incline","shrug","curl","calf","pallof","jump","broad","sprint","cod","med","hip","deadbug","neck","pausebench","ohp","dbrow","goblet","dbrdl","triceps","bwSquat","pushup","bridge","reverseLunge","birdDog","proneY","plank"]
src = Path("src")
out = src / "forms" / "series4"
out.mkdir(parents=True, exist_ok=True)
# The built-in library is now the source of truth. Verify it on every build.
expected = {"squat":"ae4bd5a1552f2dcdb9499186e3a3b258185ed823","bench":"8f8d9d0a0235f14362c57a4e1945af19c0c230cb","rdl":"6a99eec1498eb7b5afade8448a584c20f9f120f8","row":"056c1ecf1da777b2f31000b37d6ba5495d3359be","split":"6ce3c80fc8be9c395dd7351fd6871063e46e50af","face":"f85ea6d50a7b390a16618d1e5cc0fa403fdfc8f9","deadlift":"e47e370bf139b52eb266e3aa1123e3a6ca881276","dbbench":"69fea6bcf521caf746f711369aa0678cc22dee3f","front":"069789bdcc21f730f451213e0f4dcb3c8b0ca5fa","incline":"cef32a4786df090bc1e42ac4d8105aa5321f63b4","shrug":"09dcd4db148d80ed95d686b10b5d5dde4ea298f1","curl":"2343360211ec715fcfcefbcc1b1613436644328e","calf":"cc46b3da4f3594f05cc3a39c19f1d3f696739d84","pallof":"082a131e5a47d0b6d9621e794023381940e59883","jump":"abf48fe555f61e467af66877ea368f1ff9900197","broad":"1c4d7d4f0cce16bf0cc022a13864f9c3adb09705","sprint":"169eb1984ed0f14001132813cce5a07edcc8e60b","cod":"2cbd0582cf314cef7177deafebb2ae0f3aef81ac","med":"461c1138112c3bed52229d3a92de9bec12dfb91a","hip":"f4626de8530b9b2e430e535da38fdc8746be7d32","deadbug":"9e7868c006051f85d0884ab4c57f07d7571849b5","neck":"85a51ec6f34e93e57bd3d4fb583af185914aefe6","pausebench":"692c12708f185f48506dab1b33ed8758747c470e","ohp":"d9a02f3f23401375872694d39932f44de2d45a08","dbrow":"ba105d48f8117a88f7da07d6b4ed7399409da6d7","goblet":"ba2fa98c96e0f3ddb63a8a84f71f52aa734a3ac1","dbrdl":"d0b44d94521179e7f4327b44535ab328b4dd3831","triceps":"9356161b0870a778507fb894bbeaba129321ddb7","bwSquat":"06df2f809705d0d662d65ff3024297473c05707f","pushup":"15d9b81a22e40bee2a5e6c95d2d6f2762b968193","bridge":"f3ab6292aef4de1389c3c0a2bf26f0ab019045f0","reverseLunge":"d098f70162987fe9b74c102947532df309949b53","birdDog":"a3fcb4f0d572c3a2d6e709b3a908a96f44a0fda8","proneY":"166b6290c611f3b0c3f32a4284056560af602c55","plank":"f5c0aab948f4467bf0d4af25b72d5bb932c3aeff"}
for id in ids:
    path = out / (id + ".webp")
    data = path.read_bytes()
    git_sha = hashlib.sha1(b"blob " + str(len(data)).encode() + b"\0" + data).hexdigest()
    assert git_sha == expected[id], f"Unexpected guide content: {id}"
    with Image.open(io.BytesIO(data)) as im:
        assert im.format == "WEBP" and im.size == (2560,1440), id
        im.load()
assert len(set(expected.values())) == len(ids)
(out / "index.js").write_text("window.GRIDIRON_SERIES4=" + json.dumps(ids) + ";\n")
print("Validated", len(ids), "built-in exercise guides")
