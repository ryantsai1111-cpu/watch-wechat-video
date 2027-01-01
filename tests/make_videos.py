"""Generate short videos with known burned-in captions. Usage: make_videos.py OUTDIR [FONT]"""
import json, random, subprocess, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
FONT = sys.argv[2] if len(sys.argv) > 2 else '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc'
W, H, FPS, EACH = 640, 360, 10, 1.5
LINES = ['你有沒有發現一件事', '規則寫得越厚', '它反而越來越笨', '先讓它複述需求', '再刪掉多餘文字', '最後拿出證據', '這三招串起來用', '十幾秒就能上手']
CASES = {  # background, text colour, outline, caption centre (fraction of height), fade-in
    'light_on_dark': ('flat', (12, 14, 20), (255, 255, 255), 0, .86, False),
    'dark_on_light': ('flat', (250, 240, 222), (40, 36, 34), 0, .63, True),
    'red_on_light': ('flat', (250, 240, 222), (165, 60, 40), 0, .80, False),
    'green_on_dark': ('flat', (12, 14, 20), (60, 220, 90), 0, .80, False),
    'outlined_on_motion': ('motion', None, (255, 255, 255), 3, .86, False),
    'caption_on_top': ('flat', (70, 90, 120), (255, 230, 60), 0, .15, False),
}
font = ImageFont.truetype(FONT, 30)
truth = {}
for name, (bg, col, fg, outline, cy, fade) in CASES.items():
    rnd = random.Random(1)
    blobs = [(rnd.random() * W, rnd.random() * H, rnd.randint(20, 80), tuple(rnd.randint(0, 255) for _ in range(3)), rnd.uniform(-9, 9), rnd.uniform(-5, 5)) for _ in range(40)]
    p = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', str(FPS), '-i', '-',
                          '-c:v', 'libvpx', '-b:v', '1M', '-g', '10', '-pix_fmt', 'yuv420p', str(OUT / f'{name}.webm')], stdin=subprocess.PIPE)
    for f in range(int(len(LINES) * EACH * FPS)):
        t = f / FPS; i = int(t / EACH)
        im = Image.new('RGB', (W, H), col or (90, 90, 90)); d = ImageDraw.Draw(im)
        for x, y, r, c, vx, vy in (blobs if bg == 'motion' else []):
            X, Y = (x + vx * f) % W, (y + vy * f) % H; d.ellipse((X - r, Y - r, X + r, Y + r), fill=c)
        d.text((W / 2, H * (.06 if cy > .5 else .94)), '固定標題 不是字幕', font=ImageFont.truetype(FONT, 16), fill=fg, anchor='mm')
        k = min(1, (t - i * EACH) / .5 + .3) if fade else 1
        ink = tuple(round(b + (a - b) * k) for a, b in zip(fg, col)) if fade else fg
        d.text((W / 2, H * cy), LINES[i], font=font, fill=ink, anchor='mm', stroke_width=outline, stroke_fill=(0, 0, 0))
        p.stdin.write(im.tobytes())
    p.stdin.close(); assert p.wait() == 0
    truth[name] = {'cy': cy, 'starts': [n * EACH for n in range(len(LINES))], 'each': EACH}
(OUT / 'truth.json').write_text(json.dumps(truth))
