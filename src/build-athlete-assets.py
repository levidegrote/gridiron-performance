"""Create independent image files from the original, matching-athlete illustrations.
No images of other athletes are imported. This does not invent additional poses."""
from pathlib import Path
from PIL import Image, ImageOps
import re, base64, io, json

root = Path("src")
out = root / "forms" / "athletes"
out.mkdir(parents=True, exist_ok=True)
html = (root / "index.html").read_text()
def embedded(name):
    match = re.search(r'const '+name+r'="data:image/webp;base64,([^"]+)"', html)
    if not match:
        raise ValueError("Missing image: " + name)
    return Image.open(io.BytesIO(base64.b64decode(match.group(1)))).convert("RGB")
def save(im, name):
    im = im.convert("RGB")
    target = out / (name+".webp")
    if target.exists():
        return  # Never overwrite an independently supplied high-resolution original.
    im.thumbnail((2560, 1440), Image.Resampling.LANCZOS)
    im.save(target, "WEBP", quality=92, method=6)
def cells(im, cols, rows):
    w,h=im.size
    return [im.crop((round(x*w/cols),round(y*h/rows),round((x+1)*w/cols),round((y+1)*h/rows))) for y in range(rows) for x in range(cols)]
def exercise(im, name, cols, rows):
    save(im,name)
    for i, pose in enumerate(cells(im,cols,rows),1):
        save(pose,name+"-"+str(i))
# The newly imported Face Pull file belongs to one exercise only.
face = Image.open(out / "face.webp")
for i, pose in enumerate(cells(face,2,2),1):
    save(pose,"face-"+str(i))
bench = embedded("benchReferenceSheet")
exercise(bench,"bench",2,2)
exercise(bench,"pausebench",2,2)
legacy=Image.open(root/"forms"/"athlete-six-lifts.png").convert("RGB")
for i,name in enumerate(["squat",None,"rdl","row","split","front"]):
    if name:
        exercise(cells(legacy,2,3)[i],name,2,1)
visual=embedded("visualAthleteSheet")
for i,name in [(0,"birdDog"),(2,"reverseLunge"),(3,"dbrdl")]:
    exercise(cells(visual,1,4)[i],name,2,1)
hip=embedded("athleteHipIllustration")
hip_pair=Image.new("RGB",(hip.width*2,hip.height))
hip_pair.paste(hip,(0,0))
hip_pair.paste(ImageOps.mirror(hip),(hip.width,0))
exercise(hip_pair,"hip",2,1)
print("Generated",len(list(out.glob("*.webp"))),"standalone athlete assets")

# Discover exercise-specific pose files without needing new JavaScript code for every asset.
manifest = {}
for file in sorted(out.glob("*.webp")):
    match = re.fullmatch(r"([A-Za-z][A-Za-z0-9]*)-([1-4])\.webp", file.name)
    if not match:
        continue
    name, pose = match.group(1), int(match.group(2))
    with Image.open(file) as im:
        im.verify()
    with Image.open(file) as im:
        manifest.setdefault(name, []).append({"pose": pose, "file": file.name, "width": im.width, "height": im.height})
manifest = {k: sorted(v, key=lambda x: x["pose"]) for k,v in manifest.items()}
(out / "index.js").write_text("window.GRIDIRON_ATHLETE_ASSETS=" + json.dumps(manifest, separators=(",",":")) + ";\n")
