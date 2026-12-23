/**
 * A horizontal scale with labelled stops, used for both zoom and time.
 * Positions run 0..1. `ticks` sets how many divisions sit between neighbouring stops.
 */
export class Ruler {
  constructor(host, { label, stops, ticks = 6, onInput, onStop, describe }) {
    this.onInput = onInput; this.describe = describe; this.position = -1; this.ticks = ticks;
    this.el = document.createElement('div');
    this.el.className = 'ruler';
    this.el.tabIndex = 0;
    this.el.setAttribute('role', 'slider'); this.el.setAttribute('aria-label', label);
    this.el.setAttribute('aria-valuemin', '0'); this.el.setAttribute('aria-valuemax', '100');
    this.canvas = document.createElement('canvas');
    this.thumb = document.createElement('div'); this.thumb.className = 'thumb';
    this.el.append(this.canvas, this.thumb);
    this.stops = stops.map((s, i) => {
      const b = document.createElement('button');
      b.className = 'stop' + (s.minor ? ' minor' : ''); b.type = 'button'; b.tabIndex = -1; b.textContent = s.label; b.style.left = `${s.at * 100}%`;
      b.addEventListener('pointerdown', (e) => e.stopPropagation());
      b.addEventListener('click', () => onStop(i));
      this.el.append(b);
      return { ...s, el: b };
    });
    host.append(this.el);

    const seek = (e) => {
      const r = this.el.getBoundingClientRect();
      this.onInput(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)));
    };
    this.el.addEventListener('pointerdown', (e) => { if (e.button) return; this.el.setPointerCapture(e.pointerId); this.dragging = true; this.el.classList.add('dragging'); seek(e); });
    this.el.addEventListener('pointermove', (e) => this.dragging && seek(e));
    for (const t of ['pointerup', 'pointercancel']) this.el.addEventListener(t, () => { this.dragging = false; this.el.classList.remove('dragging'); });
    this.el.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 0.02, ArrowUp: 0.02, ArrowLeft: -0.02, ArrowDown: -0.02, PageUp: 0.1, PageDown: -0.1 }[e.key];
      if (!d) return;
      e.preventDefault(); e.stopPropagation(); this.onInput(Math.min(1, Math.max(0, this.position + d)));
    });
    new ResizeObserver(() => { this.width = this.el.clientWidth; this.place(); this.draw(); }).observe(this.el);
  }

  setStop(i, { at, label }) {
    const s = this.stops[i];
    if (label && s.label !== label) { s.label = label; s.el.textContent = label; }
    if (at !== undefined && Math.abs(at - s.at) > 1e-4) { s.at = at; s.el.style.left = `${at * 100}%`; this.draw(); }
  }

  set(position) {
    if (Math.abs(position - this.position) < 2e-4) return;
    this.position = position;
    this.place();
    this.el.setAttribute('aria-valuenow', String(Math.round(position * 100)));
    this.el.setAttribute('aria-valuetext', this.describe());
    let near = null, best = 0.05;
    for (const s of this.stops) { const d = Math.abs(s.at - position); if (d < best) { best = d; near = s; } }
    if (near !== this.near) { this.near?.el.classList.remove('on'); near?.el.classList.add('on'); this.near = near; }
    this.draw();
  }

  /** Uses `translate`, not `transform`: the hover `scale` would multiply a transform's offset too. */
  place() { this.thumb.style.translate = `${this.position * (this.width ?? 0)}px`; }

  draw() {
    const w = this.width; if (!w) return;
    const ratio = devicePixelRatio || 1, pad = 10, H = 24, c = this.canvas;
    if (c.width !== Math.round((w + 2 * pad) * ratio)) { c.width = Math.round((w + 2 * pad) * ratio); c.height = H * ratio; }
    const g = c.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, w + 2 * pad, H);
    const at = this.position;
    const tick = (x, major) => {
      // Ticks swell under the thumb, like a lens passing over the scale.
      const lens = Math.exp(-(((x - at) * w) ** 2) / 900), passed = x <= at;
      const h = (major ? 11 : 6) + lens * 5;
      g.fillStyle = `rgba(255,255,255,${(major ? 0.62 : 0.26) * (passed ? 1 : 0.62) + lens * 0.3})`;
      g.fillRect(Math.round((pad + x * w) * ratio) / ratio - 0.5, 11 - h / 2, major ? 1.5 : 1, h);
    };
    for (let i = 0; i < this.stops.length; i++) {
      const a = this.stops[i].at, b = this.stops[i + 1]?.at;
      if (b !== undefined) { const n = Math.max(3, Math.min(this.ticks, Math.round(((b - a) * w) / 7))); for (let k = 1; k < n; k++) tick(a + ((b - a) * k) / n, false); }
      tick(a, true);
    }
  }
}
