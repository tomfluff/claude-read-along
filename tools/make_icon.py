"""read-along's icon (plugin/.claude-plugin/icon.png): lines of a message, the one being read on the highlight, and sound from it. Run with any Python that has Pillow: python tools/make_icon.py plugin/.claude-plugin/icon.png"""
import sys
from PIL import Image, ImageDraw

S = 4  # drawn at 4x, scaled down for smooth edges
N = 1024 * S
img = Image.new("RGBA", (N, N), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
k = lambda *v: [x * S for x in v]

d.rounded_rectangle(k(0, 0, 1024, 1024), radius=230 * S, fill="#1F1E1D")
dim = "#6F6C66"
d.rounded_rectangle(k(150, 268, 600, 318), radius=25 * S, fill=dim)            # a line before
d.rounded_rectangle(k(120, 420, 700, 560), radius=44 * S, fill="#FFAE84")      # the highlight
d.rounded_rectangle(k(175, 466, 540, 514), radius=24 * S, fill="#141413")      # the line being read
d.rounded_rectangle(k(150, 662, 520, 712), radius=25 * S, fill=dim)            # a line after
# Sound from the line being read: two arcs.
cx, cy = 700, 490
for r in (130, 230):
    d.arc(k(cx - r, cy - r, cx + r, cy + r), start=-42, end=42, fill="#F0EEE6", width=44 * S)
out = img.resize((1024, 1024), Image.LANCZOS)
out.save(sys.argv[1])

