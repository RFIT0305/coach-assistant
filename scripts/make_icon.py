import os
from PIL import Image, ImageDraw, ImageFont

cfg = {}
if os.path.exists("public/icon-spec.txt"):
    with open("public/icon-spec.txt", "r", encoding="utf-8") as f:
        for line in f:
            if "=" in line:
                k, v = line.strip().split("=", 1)
                cfg[k.strip()] = v.strip()

bg = cfg.get("bg", "#09090b")
border = cfg.get("border", "#f59e0b")
letter = cfg.get("letter", "A")[:1]
accent = cfg.get("accent", "#f97316")

size = 512
img = Image.new("RGBA", (size, size), bg)
draw = ImageDraw.Draw(img)
draw.rounded_rectangle([28, 28, size - 28, size - 28], radius=92, outline=border, width=10)

font = None
for p in [
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
]:
    if os.path.exists(p):
        font = ImageFont.truetype(p, 260)
        break
if font is None:
    font = ImageFont.load_default()

bbox = draw.textbbox((0, 0), letter, font=font)
tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
tx = (size - tw) // 2 - bbox[0]
ty = (size - th) // 2 - bbox[1] + 20
draw.text((tx, ty), letter, fill="#fbbf24", font=font)
draw.ellipse([size // 2 - 16, 86, size // 2 + 16, 118], fill=accent)

res = "android/app/src/main/res"
sizes = {
    "mipmap-mdpi": 48,
    "mipmap-hdpi": 72,
    "mipmap-xhdpi": 96,
    "mipmap-xxhdpi": 144,
    "mipmap-xxxhdpi": 192,
}
for folder, px in sizes.items():
    out_dir = os.path.join(res, folder)
    os.makedirs(out_dir, exist_ok=True)
    resized = img.resize((px, px), Image.Resampling.LANCZOS)
    resized.save(os.path.join(out_dir, "ic_launcher.png"))
    resized.save(os.path.join(out_dir, "ic_launcher_round.png"))
    resized.save(os.path.join(out_dir, "ic_launcher_foreground.png"))
