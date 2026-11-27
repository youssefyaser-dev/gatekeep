import { makeLimiter } from './limiters.js';
import { CircuitBreaker } from './breaker.js';

// Arrival times in ms for a traffic pattern over `seconds` seconds. Deterministic.
export function arrivals(pattern, seconds = 60, rps = 10) {
  const out = [];
  for (let s = 0; s < seconds; s++) {
    let n = rps;
    if (pattern === 'spike') n = s >= 20 && s < 26 ? rps * 6 : rps;
    if (pattern === 'ramp') n = Math.round(rps * (0.3 + (s / seconds) * 2.2));
    if (pattern === 'bursty') n = s % 10 < 2 ? rps * 4 : Math.round(rps / 3);
    for (let i = 0; i < n; i++) out.push(s * 1000 + Math.floor(((i + 0.5) / n) * 1000));
  }
  return out;
}

export function simulate(kind, opts, times) {
  const lim = makeLimiter(kind, opts); const seconds = times.length ? Math.floor(times[times.length - 1] / 1000) + 1 : 0;
  const perSec = Array.from({ length: seconds }, () => ({ allowed: 0, blocked: 0 }));
  for (const t of times) { const r = lim.allow('client', t); perSec[Math.floor(t / 1000)][r.ok ? 'allowed' : 'blocked']++; }
  const allowed = perSec.reduce((a, s) => a + s.allowed, 0);
  return { perSec, allowed, blocked: times.length - allowed, total: times.length };
}

// Backend is down between failFrom and failTo seconds. One call per 250 ms.
export function breakerRun(opts, { seconds = 60, failFrom = 15, failTo = 35 } = {}) {
  const br = new CircuitBreaker(opts); const timeline = [];
  for (let t = 0; t < seconds * 1000; t += 250) {
    const sec = t / 1000, down = sec >= failFrom && sec < failTo;
    const st = br.current(t); let result = 'rejected';
    if (br.canCall(t)) { const ok = !down; br.record(ok, t); result = ok ? 'ok' : 'failed'; }
    timeline.push({ t, state: st, result });
  }
  return timeline;
}
