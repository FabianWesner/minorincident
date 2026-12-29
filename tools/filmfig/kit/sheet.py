"""python3 kit/sheet.py out.png cols a.png b.png ... : contact sheet on neutral grey"""
import sys; from PIL import Image
out, n = sys.argv[1], int(sys.argv[2]); ims = [Image.open(f).convert('RGBA') for f in sys.argv[3:]]
w, h = max(i.width for i in ims), max(i.height for i in ims); r = -(-len(ims) // n)
W = Image.new('RGB', (w * n, h * r), (105, 103, 106))
for i, im in enumerate(ims): W.paste(im, ((i % n) * w, (i // n) * h), im)
s = min(1, 2000 / max(W.size)); W.resize((int(W.width * s), int(W.height * s)), Image.LANCZOS).save(out)
