// Paste into javascript_tool on any page whose <video> can play. See SKILL.md for the workflow.
// Everything stays in page memory: nothing is written to disk or sent anywhere.
window.VR = {
  st: { state: 'idle' }, caps: [], frames: [], peeks: [], page: null,
  sleep(ms) { return new Promise(r => setTimeout(r, ms)); },
  run(fn) { const st = this.st = { state: 'run', step: '' }; fn().then(() => { st.state = 'done' }, e => { st.state = 'error'; st.error = String(e && e.message || e) }); },
  async wait(sec = 35) { for (let i = 0; i < sec * 2 && this.st.state === 'run'; i++) await this.sleep(500); return { ...this.st, source: this.page ? 'page' : 'memory', mode: this.mode, duration: this.dur, size: [this.w, this.h], captions: this.caps.length, frames: this.frames.length }; },
  main() { return [...document.querySelectorAll('video')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight || (b.duration || 0) - (a.duration || 0))[0]; },
  open() {
    if (this.page) return Promise.resolve(this.page);
    return new Promise((ok, no) => { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.onloadeddata = () => ok(v); v.onerror = () => no(new Error('video failed to load')); v.src = this.url; });
  },
  async seek(v, t) {
    if (this.page && Math.abs(v.duration - this.dur) > 1) throw new Error('the page switched to another video (advert or next item)');
    let done; const p = new Promise(r => { done = r; v.addEventListener('seeked', r, { once: true }); });
    v.currentTime = t; await Promise.race([p, this.sleep(15000)]); v.removeEventListener('seeked', done);
    for (let i = 0; i < 100 && (v.seeking || v.readyState < 2); i++) await this.sleep(100);
    if (v.readyState < 2) throw new Error('video stalled at ' + t.toFixed(1) + 's');
  },
  grab(v, sx, sy, sw, sh, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, w, h); return c; },
  full(v, h) { return this.grab(v, 0, 0, this.w, this.h, Math.round(this.w * h / this.h), h); },

  // 1. Copy the video into memory; if the page streams it instead, read the page's own player.
  load(n = 40, { page = false, maxMB = 400 } = {}) {
    this.run(async () => {
      const p = this.main(); if (!p) throw new Error('no <video> on this page');
      p.muted = true; p.pause(); this.page = null; this.caps = []; this.frames = [];
      if (!page) try {
        const r = await fetch(p.currentSrc || p.src), total = +r.headers.get('content-length');
        if (!r.ok || total > maxMB * 1e6) { r.body?.cancel(); throw 0; }
        const rd = r.body.getReader(), parts = []; let got = 0;
        for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; this.st.step = `download ${got}/${total}`; if (got > maxMB * 1e6) { rd.cancel(); throw 0; } }
        this.url = URL.createObjectURL(new Blob(parts, { type: 'video/mp4' })); await this.open();
      } catch { page = true; }
      if (page) this.page = p;
      const v = await this.open(); this.dur = v.duration; this.w = v.videoWidth; this.h = v.videoHeight;
      if (!isFinite(this.dur) || !this.w) throw new Error('not ready or a live stream; press play once, then load again');
      for (let i = 0; i < n; i++) { const t = this.dur * (i + 0.5) / n; await this.seek(v, t); this.frames.push({ t, c: this.full(v, 480) }); this.st.step = `frames ${i + 1}/${n}`; }
      try { this.frames[0].c.getContext('2d').getImageData(0, 0, 1, 1); } catch { throw new Error('this site blocks reading its frames; use screenshots'); }
      if (this.frames.every(f => { const d = f.c.getContext('2d').getImageData(0, 0, f.c.width, f.c.height).data; for (let i = 0; i < d.length; i += 404) if (d[i - i % 4] > 24) return false; return true; })) throw new Error('every frame is black: protected video, stop here');
    });
  },

  // 2. Suggest where captions sit: rows whose sharp edges keep changing. Confirm against show('frames').
  findBand() {
    const W = 320, H = 180, hits = [...Array(H)].map(() => []); let prev;
    for (const f of this.frames) {
      const c = this.grab(f.c, 0, 0, f.c.width, f.c.height, W, H), d = c.getContext('2d').getImageData(0, 0, W, H).data, e = new Uint8Array(W * H);
      for (let y = 0; y < H; y++) for (let x = 1; x < W; x++) { const i = (y * W + x) * 4; e[y * W + x] = Math.abs(d[i] + d[i + 1] * 2 + d[i + 2] - d[i - 4] - d[i - 3] * 2 - d[i - 2]) > 160; }
      if (prev) for (let y = 0; y < H; y++) { let n = 0; for (let x = W * .1 | 0; x < W * .9; x++) n += e[y * W + x] ^ prev[y * W + x]; hits[y].push(n); }
      prev = e;
    }
    const med = hits.map(a => a.sort((x, y) => x - y)[Math.floor(a.length * .8)] || 0), top = Math.max(...med), out = []; let s = -1, gap = 0;
    for (let y = 0; y <= H; y++) if (y < H && med[y] > top * .35 && med[y] > 3) { if (s < 0) s = y; gap = 0; } else if (s >= 0 && (++gap > 3 || y === H)) { const e = y - gap + 1; out.push({ y0: +Math.max(0, s / H - .02).toFixed(3), y1: +Math.min(1, e / H + .02).toFixed(3), score: med.slice(s, e).reduce((a, b) => a + b, 0) }); s = -1; gap = 0; }
    return out.filter(b => b.y1 - b.y0 > .05).sort((a, b) => b.score - a.score).slice(0, 4);
  },

  // 3. Scan a region; keep one crop per distinct caption. mode: light | dark | edge (any colour) | auto.
  mask(d, w, h, mode, min) {
    const m = new Uint8Array(w * h); let n = 0;
    for (let i = 0, j = 0; i < m.length; i++, j += 4) {
      const on = mode === 'light' ? d[j] > min && d[j + 1] > min : mode === 'dark' ? d[j + 1] < 255 - min + 55
        : i % w > 1 && Math.abs(d[j] - d[j - 8]) + Math.abs(d[j + 1] - d[j - 7]) + Math.abs(d[j + 2] - d[j - 6]) > 150;
      if (on) { m[i] = 1; n++; }
    }
    return { m, n };
  },
  scan({ y0, y1, x0 = .05, x1 = .95, from = 0, to = this.dur, step = .4, min = 200, mode = 'auto', rate = 4 }) {
    this.run(async () => {
      const sx = Math.round(x0 * this.w), sy = Math.round(y0 * this.h), w = Math.round((x1 - x0) * this.w), h = Math.round((y1 - y0) * this.h);
      const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c.getContext('2d', { willReadFrequently: true }); };
      this.caps = [];
      if (mode === 'auto') { // text covers a small, steady share of the region; the background covers nearly all or none of it
        const g = mk(), fr = this.frames.filter(f => f.t >= from && f.t <= to), share = k => { const a = (fr.length ? fr : this.frames).map(f => { const z = f.c.height / this.h; g.drawImage(f.c, sx * z, sy * z, w * z, h * z, 0, 0, w, h); return this.mask(g.getImageData(0, 0, w, h).data, w, h, k, min).n / (w * h); }); return a.filter(s => s > .004 && s < .3).length / a.length; };
        mode = share('light') >= .6 ? 'light' : share('dark') >= .6 ? 'dark' : 'edge';
      }
      this.mode = mode;
      const reader = () => {
        const g = mk(), out = []; let prev = null, first = null;
        return { out, ends: () => [first, prev], take: (v, t) => {
          g.drawImage(v, sx, sy, w, h, 0, 0, w, h);
          const a = this.mask(g.getImageData(0, 0, w, h).data, w, h, mode, min); first = first || a; let diff = 0, both = 0;
          if (prev) for (let i = 0; i < a.m.length; i++) { diff += a.m[i] ^ prev.m[i]; both += a.m[i] & prev.m[i]; }
          if (a.n > 60 && (!prev || diff > .4 * Math.max(a.n, prev.n))) {
            const same = prev && prev.n > 60 && both > .85 * Math.min(a.n, prev.n); // fading in or out, or words being added
            if (!same || !out.length) out.push({ t, c: this.grab(g.canvas, 0, 0, w, h, w, h) });
            else if (a.n > prev.n) out[out.length - 1].c = this.grab(g.canvas, 0, 0, w, h, w, h);
            prev = a;
          } else if (!prev || a.n <= 60) prev = a;
        } };
      };
      const pct = t => { this.st.step = `scan ${Math.round(100 * (t - from) / (to - from))}%`; };
      if (!this.page) {
        const N = 4, len = (to - from) / N;
        const parts = await Promise.all([...Array(N).keys()].map(async k => { const v = await this.open(), r = reader(); for (let t = from + len * k + .05; t < from + len * (k + 1); t += step) { await this.seek(v, t); r.take(v, t); if (!k) pct(from + (t - from) * N); } return r; }));
        parts.forEach((r, k) => { // a caption that spans two parts is caught by both
          const a = k && parts[k - 1].ends()[1], b = r.ends()[0]; if (!a || !b || b.n <= 60) return;
          let diff = 0; for (let i = 0; i < a.m.length; i++) diff += a.m[i] ^ b.m[i]; if (diff <= .4 * Math.max(a.n, b.n)) r.out.shift();
        });
        this.caps = parts.flatMap(r => r.out);
      } else if (document.hidden) { // background tabs cannot play on time, so step through instead
        const v = this.page, r = reader(); this.caps = r.out; for (let t = from + .05; t < to; t += step) { await this.seek(v, t); r.take(v, t); pct(t); }
      } else {
        const v = this.page, r = reader(), old = v.playbackRate; this.caps = r.out; await this.seek(v, from); v.muted = true; v.playbackRate = rate; await v.play();
        try {
          for (let last = -1, idle = 0; v.currentTime < to - .05 && !v.ended;) {
            await this.sleep(25); const t = v.currentTime;
            if (Math.abs(v.duration - this.dur) > 1) throw new Error('the page switched to another video (advert or next item)');
            if (t - last >= step) { if (last >= 0 && t - last > step * 3) this.st.skipped = (this.st.skipped || 0) + 1; r.take(v, t); last = t; idle = 0; pct(t); } else if (++idle > 1200) throw new Error('playback stalled at ' + t.toFixed(1) + 's');
          }
        } finally { v.pause(); v.playbackRate = old; }
      }
    });
  },
  // Stretches with no new caption, worth a denser scan({ from, to, step: .2 }) or a peek().
  gaps(min = 4) { const a = [{ t: 0 }, ...this.caps, { t: this.dur }]; return a.slice(1).map((c, i) => [+a[i].t.toFixed(1), +c.t.toFixed(1)]).filter(([s, e]) => e - s > min); },
  // Large frames at chosen seconds, for slides, charts, end cards and vertical text: peek([12, 340]), then show('peeks').
  peek(times) { this.run(async () => { const v = await this.open(); this.peeks = []; for (const t of times) { await this.seek(v, Math.min(t, this.dur - .1)); this.peeks.push({ t, c: this.full(v, Math.min(this.h, 1080)) }); } }); },
  // Caption tracks supplied by the site, when the player exposes them. Better than reading pixels.
  async cues() { const v = this.main(), out = []; for (const k of v ? v.textTracks : []) { if (!/subtitles|captions/.test(k.kind)) continue; const m = k.mode; if (m === 'disabled') { k.mode = 'hidden'; await this.sleep(1500); } out.push({ lang: k.language, label: k.label, cues: [...k.cues || []].map(c => [+c.startTime.toFixed(1), c.text]) }); k.mode = m; } return out; },

  // 4. Paint page p of 'frames', 'caps' or 'peeks' over the page, ready for a screenshot.
  show(kind, p = 0, { cols } = {}) {
    let o = document.getElementById('vr-sheet');
    if (!o) { o = document.createElement('canvas'); o.id = 'vr-sheet'; o.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;background:#000'; (document.fullscreenElement || document.body).appendChild(o); }
    const W = o.width = innerWidth, H = o.height = innerHeight, g = o.getContext('2d'), L = this[kind]; if (!L.length) return { items: 0 };
    const a = L[0].c.width / L[0].c.height, down = kind === 'caps';
    cols = cols || (down ? Math.max(1, Math.floor(W / 350)) : kind === 'peeks' ? Math.min(L.length, Math.max(1, Math.round(W / (H * a)))) : Math.max(1, Math.floor(W / (a < 1 ? 170 : 340))));
    const cw = Math.min(Math.floor(W / cols), Math.floor(H * a)), ch = Math.ceil(cw / a), rows = Math.max(1, Math.floor(H / ch)), per = rows * cols;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.font = 'bold 12px Arial';
    L.slice(p * per, (p + 1) * per).forEach((x, i) => {
      const X = (down ? Math.floor(i / rows) : i % cols) * cw, Y = (down ? i % rows : Math.floor(i / cols)) * ch; // captions read down, frames read across
      const s = Math.floor(x.t), lab = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      g.drawImage(x.c, X, Y, cw - 2, ch - 1); g.fillStyle = '#000'; g.fillRect(X, Y, 8 + lab.length * 7, 14); g.fillStyle = '#ff0'; g.fillText(lab, X + 2, Y + 11);
    });
    return { page: p, pages: Math.ceil(L.length / per), items: L.length };
  },
  hide() { document.getElementById('vr-sheet')?.remove(); },
};
'reader ready';
