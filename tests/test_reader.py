"""Run scripts/reader.js in Chromium against videos with known captions.
Needs: pip install playwright pillow && playwright install chromium, plus ffmpeg and a CJK font.
Usage: python tests/make_videos.py DIR [FONT] && python tests/test_reader.py DIR"""
import functools, http.server, json, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

D = Path(sys.argv[1]); T = json.loads((D / 'truth.json').read_text())
JS = (Path(__file__).parent.parent / 'scripts/reader.js').read_text()
MSE = """<video></video><script>const v=document.querySelector('video'),m=new MediaSource();v.src=URL.createObjectURL(m);
m.onsourceopen=async()=>{const b=m.addSourceBuffer('video/webm; codecs="vp8"');const d=await(await fetch('/%s.webm')).arrayBuffer();b.onupdateend=()=>{if(m.readyState==='open')m.endOfStream()};b.appendBuffer(d)}</script>"""

class Site(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        kind, _, name = self.path[1:].partition('/')
        other = f'http://localhost:{self.server.server_port}'  # a different origin from 127.0.0.1, without CORS
        body = {'plain': f'<video src="/{name}.webm"></video>', 'mse': MSE % name if name else '', 'foreign': f'<video src="{other}/{name}.webm"></video>', 'none': '<p>no video</p>'}.get(kind)
        if body is None: return super().do_GET()
        self.send_response(200); self.send_header('content-type', 'text/html'); self.end_headers(); self.wfile.write(body.encode())

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Site, directory=str(D)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
bad = []
def check(label, ok, info): print('ok  ' if ok else 'FAIL', label, info); ok or bad.append(label)

with sync_playwright() as p:
    b = p.chromium.launch()
    def page(path, load='VR.load(24)'):
        g = b.new_page(); g.goto(f'http://127.0.0.1:{srv.server_port}/{path}'); g.wait_for_timeout(500)
        g.evaluate(JS); g.evaluate(load); return g, g.evaluate('VR.wait()')
    for kind in ('plain', 'mse'):
        for name, t in T.items():
            g, r = page(f'{kind}/{name}')
            if r['state'] != 'done': check(f'{kind} {name}', False, r); continue
            bands = g.evaluate('VR.findBand()'); hit = [x for x in bands if x['y0'] < t['cy'] < x['y1']]
            if name != 'outlined_on_motion': check(f'{kind} {name} band', bool(hit) and hit[0] is bands[0], bands)
            y = hit[0] if hit else {'y0': t['cy'] - .07, 'y1': t['cy'] + .07}
            g.evaluate(f"VR.scan({{y0:{y['y0']},y1:{y['y1']}}})"); r = g.evaluate('VR.wait()')
            caps = g.evaluate('VR.caps.map(c => c.t)'); got = sum(any(s - .3 <= c < s + t['each'] - .3 for c in caps)  # playback timestamps are approximate
                 for s in t['starts'])
            check(f'{kind} {name} scan', r['state'] == 'done' and got == 8 and len(caps) <= 16, f"{got}/8 found, {len(caps)} crops, mode {r['mode']}, source {r['source']}")
            if kind == 'plain' and len(sys.argv) > 2: g.evaluate("VR.show('caps')"); g.screenshot(path=f'{sys.argv[2]}/{name}.png')
            g.close()
    g, _ = page('plain/light_on_dark')
    g.evaluate('VR.peek([1, 5])'); g.evaluate('VR.wait()'); check('peek', g.evaluate("VR.show('peeks').items") == 2, '')
    g.evaluate('VR.scan({y0:.8,y1:.92,from:3,to:6})'); g.evaluate('VR.wait()'); c = g.evaluate('VR.caps.map(c => c.t)'); check('partial scan', len(c) == 2 and 3 <= c[0] and c[-1] < 6, c)
    check('gaps', g.evaluate('VR.gaps()') [-1][1] == 12, g.evaluate('VR.gaps()'))
    _, r = page('foreign/light_on_dark'); check('unreadable site is reported', r['state'] == 'error' and 'screenshots' in r['error'], r.get('error'))
    _, r = page('none/x'); check('missing video is reported', r['state'] == 'error' and 'no <video>' in r['error'], r.get('error'))
    b.close()
print('\n%d failed' % len(bad)); sys.exit(bool(bad))
