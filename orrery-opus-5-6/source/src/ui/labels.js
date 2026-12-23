/** Screen-space labels with greedy decluttering: important names win, others fade out. */
export class Labels {
  constructor(host) { this.host = host; this.pool = new Map(); this.shown = []; /** Screen boxes to keep clear: the panels. */ this.keepOut = []; }

  /** items: [{ key, text, sub, kind, x, y, offset, priority, focus, hot }], y down. */
  update(items) {
    items.sort((a, b) => b.priority - a.priority);
    const placed = [], alive = new Set();
    this.shown.length = 0;
    for (const it of items) {
      let e = this.pool.get(it.key);
      if (!e) {
        const el = document.createElement('div');
        el.className = 'label'; el.dataset.kind = it.kind;
        el.append(it.text);
        const sub = document.createElement('small'); el.append(sub);
        this.host.append(el);
        e = { el, sub, text: '', width: 0, on: false };
        this.pool.set(it.key, e);
      }
      if (e.text !== (it.sub ?? '')) { e.text = it.sub ?? ''; e.sub.textContent = e.text; e.width = 0; }
      if (!e.width) e.width = e.el.offsetWidth;
      const x = it.centre ? it.x - e.width / 2 : it.x + it.offset, y = it.y - 8;
      const w = e.width;
      if (this.keepOut.some((p) => x < p.right && x + w > p.left && y < p.bottom && y + 16 > p.top)) continue;
      const clash = placed.some((p) => x < p.x + p.w && x + e.width > p.x && y < p.y + 17 && y + 17 > p.y);
      if (clash && !it.focus) continue;
      placed.push({ x: x - 5, y, w: e.width + 10 });
      alive.add(it.key);
      e.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      e.el.classList.toggle('focus', !!it.focus); e.el.classList.toggle('hot', !!it.hot);
      if (!e.on) { e.on = true; e.el.classList.add('on'); }
      this.shown.push({ key: it.key, id: it.id, x, y, w: e.width });
    }
    for (const [key, e] of this.pool) if (e.on && !alive.has(key)) { e.on = false; e.el.classList.remove('on', 'hot', 'focus'); }
  }

  /** Body id of the label under a point, if any. */
  hit(x, y) { return this.shown.find((l) => l.id && x > l.x - 4 && x < l.x + l.w + 4 && y > l.y - 3 && y < l.y + 20)?.id ?? null; }
}
