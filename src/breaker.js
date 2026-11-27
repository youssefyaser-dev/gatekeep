export class CircuitBreaker {
  constructor({ failures = 5, cooldownMs = 10000, probes = 1 } = {}) { Object.assign(this, { failures, cooldownMs, probes }); this.state = 'closed'; this.fails = 0; this.openedAt = 0; this.inflight = 0; }
  current(now) { if (this.state === 'open' && now - this.openedAt >= this.cooldownMs) { this.state = 'half-open'; this.inflight = 0; } return this.state; }
  // Returns false when the call must be rejected without trying the backend.
  canCall(now) { const s = this.current(now); if (s === 'open') return false; if (s === 'half-open') { if (this.inflight >= this.probes) return false; this.inflight++; } return true; }
  record(ok, now) {
    if (this.state === 'half-open') { if (ok) { this.state = 'closed'; this.fails = 0; } else { this.state = 'open'; this.openedAt = now; } return; }
    if (ok) { this.fails = 0; return; }
    if (++this.fails >= this.failures) { this.state = 'open'; this.openedAt = now; }
  }
}
