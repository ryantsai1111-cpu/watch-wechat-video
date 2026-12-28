// Paste into javascript_tool on the channels.weixin.qq.com/finder-preview/pages/feed player page.
// Everything stays in page memory: nothing is written to disk or sent anywhere.
window.VR = {
  st: { state: 'idle' }, caps: [], frames: [],
  run(fn) { this.st = { state: 'run', step: '' }; fn().then(() => { this.st.state = 'done' }, e => { this.st.state = 'error'; this.st.error = String(e && e.message || e) }); },
  async wait(sec = 35) { for (let i = 0; i < sec * 2 && this.st.state === 'run'; i++) await new Promise(r => setTimeout(r, 500)); return { ...this.st, duration: this.dur, size: [this.w, this.h], captions: this.caps.length, frames: this.frames.length }; },
  open() { return new Promise((ok, no) => { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.onloadeddata = () => ok(v); v.onerror = () => no(new Error('video failed to load')); v.src = this.url; }); },
  seek(v, t) { return new Promise(r => { v.onseeked = r; v.currentTime = t; }); },
  grab(v, sx, sy, sw, sh, w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, w, h); return c; },
  // 1. Fetch the whole video, then take evenly spaced full frames.
  load(n = 40) {
    this.run(async () => {
      const p = document.querySelector('video'); if (!p) throw new Error('no <video> on this page');
      p.muted = true; p.pause();
      const r = await fetch(p.currentSrc || p.src); if (!r.ok) throw new Error('HTTP ' + r.status);
      const total = +r.headers.get('content-length'), rd = r.body.getReader(), parts = []; let got = 0;
      for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; this.st.step = `download ${got}/${total}`; }
      this.url = URL.createObjectURL(new Blob(parts, { type: 'video/mp4' }));
      const v = await this.open(); this.dur = v.duration; this.w = v.videoWidth; this.h = v.videoHeight; this.frames = [];
      for (let i = 0; i < n; i++) { const t = this.dur * (i + 0.5) / n; await this.seek(v, t); this.frames.push({ t, c: this.grab(v, 0, 0, this.w, this.h, Math.round(this.w * 480 / this.h), 480) }); }
    });
  },
  // 2. Scan the subtitle band (y0..y1 as fractions of the height); keep one crop per distinct caption.
  // r>min && g>min matches white and yellow text but not skin tones.
  scan({ y0, y1, step = 0.4, min = 200, workers = 4 }) {
    this.run(async () => {
      const sy = Math.round(y0 * this.h), sh = Math.round((y1 - y0) * this.h), w = this.w; this.band = [sy, sh]; this.caps = [];
      const work = async k => {
        const v = await this.open(), out = [], c = document.createElement('canvas'); c.width = w; c.height = sh;
        const g = c.getContext('2d', { willReadFrequently: true }); let prev = null, pn = 0;
        for (let t = this.dur * k / workers + 0.05; t < this.dur * (k + 1) / workers; t += step) {
          await this.seek(v, t); g.drawImage(v, 0, sy, w, sh, 0, 0, w, sh);
          const d = g.getImageData(0, 0, w, sh).data, m = new Uint8Array(w * sh); let n = 0, diff = 0;
          for (let i = 0; i < m.length; i++) if (d[i * 4] > min && d[i * 4 + 1] > min) { m[i] = 1; n++; }
          if (prev) for (let i = 0; i < m.length; i++) diff += m[i] ^ prev[i];
          if (n > 60 && (!prev || diff > 0.4 * Math.max(n, pn))) out.push({ t, c: this.grab(c, 0, 0, w, sh, w, sh) });
          prev = m; pn = n; if (!k) this.st.step = `scan ${Math.round(100 * t * workers / this.dur)}%`;
        }
        return out;
      };
      this.caps = (await Promise.all([...Array(workers).keys()].map(work))).flat();
    });
  },
  // 3. Paint page p of 'frames' or 'caps' over the player, ready for a screenshot.
  show(kind, p = 0) {
    let o = document.getElementById('vr-sheet');
    if (!o) { o = document.createElement('canvas'); o.id = 'vr-sheet'; o.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;background:#000'; document.body.appendChild(o); }
    const W = o.width = innerWidth, H = o.height = innerHeight, g = o.getContext('2d'), L = this[kind];
    const a = L[0].c.width / L[0].c.height, cols = kind === 'caps' ? Math.max(1, Math.floor(W / 350)) : Math.max(1, Math.floor(W / (a < 1 ? 170 : 340)));
    const cw = Math.floor(W / cols), ch = Math.ceil(cw / a), rows = Math.max(1, Math.floor(H / ch)), per = rows * cols;
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.font = 'bold 12px Arial';
    L.slice(p * per, (p + 1) * per).forEach((x, i) => {
      const X = kind === 'caps' ? Math.floor(i / rows) * cw : (i % cols) * cw, Y = kind === 'caps' ? (i % rows) * ch : Math.floor(i / cols) * ch; // captions read down, frames read across
      const s = Math.floor(x.t), lab = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
      g.drawImage(x.c, X, Y, cw - 2, ch - 1); g.fillStyle = '#000'; g.fillRect(X, Y, 34, 14); g.fillStyle = '#ff0'; g.fillText(lab, X + 2, Y + 11);
    });
    return { page: p, pages: Math.ceil(L.length / per), items: L.length };
  },
};
'reader ready';
