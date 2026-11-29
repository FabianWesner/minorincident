"""v3 contact sheet: python3 tools/qa/v3-sheet.py out.jpg cols tile_w img1 img2 ... (labels = file stem)."""
import sys
from PIL import Image, ImageDraw
out, cols, tw = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
files = sys.argv[4:]
ims = []
for f in files:
    im = Image.open(f).convert('RGB'); th = int(im.height * tw / im.width)
    ims.append((f.rsplit('/', 1)[-1].rsplit('.', 1)[0], im.resize((tw, th))))
th = max(i.height for _, i in ims); rows = (len(ims) + cols - 1) // cols
sheet = Image.new('RGB', (cols * tw, rows * th), (20, 20, 20))
d = ImageDraw.Draw(sheet)
for k, (name, im) in enumerate(ims):
    x, y = (k % cols) * tw, (k // cols) * th
    sheet.paste(im, (x, y)); d.rectangle([x, y, x + 8 * len(name) + 6, y + 14], fill=(0, 0, 0)); d.text((x + 3, y + 1), name, fill=(255, 255, 0))
sheet.save(out, quality=82)
