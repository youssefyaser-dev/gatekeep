// Smooth weighted round robin: heavier backends are picked more often but not in a long run.
export class WeightedBalancer {
  constructor(backends) { this.nodes = backends.map((b) => ({ ...b, cur: 0, up: true })); }
  setUp(name, up) { this.nodes.find((n) => n.name === name).up = up; }
  next() {
    const live = this.nodes.filter((n) => n.up); if (!live.length) return null;
    const total = live.reduce((s, n) => s + n.weight, 0); let best = null;
    for (const n of live) { n.cur += n.weight; if (!best || n.cur > best.cur) best = n; }
    best.cur -= total; return best.name;
  }
}
export class LeastConnections {
  constructor(names) { this.n = new Map(names.map((x) => [x, 0])); }
  acquire() { let b = null; for (const [k, v] of this.n) if (b === null || v < this.n.get(b)) b = k; this.n.set(b, this.n.get(b) + 1); return b; }
  release(name) { this.n.set(name, Math.max(0, this.n.get(name) - 1)); }
}
