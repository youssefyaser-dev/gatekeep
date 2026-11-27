import test from 'node:test';
import assert from 'node:assert/strict';
import { TokenBucket, FixedWindow, SlidingWindow, LeakyBucket, makeLimiter } from '../src/limiters.js';
import { CircuitBreaker } from '../src/breaker.js';
import { WeightedBalancer, LeastConnections } from '../src/balancer.js';
import { arrivals, simulate, breakerRun } from '../src/sim.js';

test('token bucket allows a burst then refills over time', () => {
  const b = new TokenBucket({ rate: 2, burst: 3 });
  assert.deepEqual([0, 0, 0, 0].map(() => b.allow('a', 0).ok), [true, true, true, false]);
  assert.equal(b.allow('a', 0).retryAfterMs, 500);
  assert.equal(b.allow('a', 500).ok, true);
  assert.equal(b.allow('a', 500).ok, false);
});
test('token bucket never refills above burst and keeps keys apart', () => {
  const b = new TokenBucket({ rate: 10, burst: 2 });
  b.allow('a', 0); assert.equal(b.allow('a', 60000).remaining, 1);
  assert.equal(b.allow('b', 0).remaining, 1);
});
test('fixed window resets at the boundary', () => {
  const f = new FixedWindow({ limit: 2, windowMs: 1000 });
  assert.deepEqual([0, 100, 200].map((t) => f.allow('k', t).ok), [true, true, false]);
  assert.equal(f.allow('k', 300).retryAfterMs, 700);
  assert.equal(f.allow('k', 1000).ok, true);
});
test('fixed window lets through a double burst at the edge, sliding window does not', () => {
  const f = new FixedWindow({ limit: 5, windowMs: 1000 }), s = new SlidingWindow({ limit: 5, windowMs: 1000 });
  let fo = 0, so = 0;
  for (let i = 0; i < 5; i++) { fo += f.allow('k', 990 + i).ok; so += s.allow('k', 990 + i).ok; }
  for (let i = 0; i < 5; i++) { fo += f.allow('k', 1000 + i).ok; so += s.allow('k', 1000 + i).ok; }
  assert.equal(fo, 10); assert.equal(so, 5);
});
test('sliding window frees a slot when the oldest request expires', () => {
  const s = new SlidingWindow({ limit: 2, windowMs: 1000 });
  s.allow('k', 0); s.allow('k', 400);
  const r = s.allow('k', 500); assert.equal(r.ok, false); assert.equal(r.retryAfterMs, 500);
  assert.equal(s.allow('k', 1001).ok, true);
});
test('leaky bucket smooths to the leak rate', () => {
  const l = new LeakyBucket({ rate: 1, capacity: 2 });
  assert.deepEqual([0, 0, 0].map(() => l.allow('k', 0).ok), [true, true, false]);
  assert.equal(l.allow('k', 1000).ok, true);
});
test('makeLimiter builds each kind', () => {
  for (const [k, o] of [['token', { rate: 1, burst: 1 }], ['fixed', { limit: 1, windowMs: 1000 }], ['sliding', { limit: 1, windowMs: 1000 }], ['leaky', { rate: 1, capacity: 1 }]]) assert.equal(makeLimiter(k, o).allow('x', 0).ok, true);
});

test('breaker opens after repeated failures and rejects calls', () => {
  const b = new CircuitBreaker({ failures: 3, cooldownMs: 1000 });
  for (let i = 0; i < 3; i++) { assert.ok(b.canCall(i)); b.record(false, i); }
  assert.equal(b.state, 'open'); assert.equal(b.canCall(500), false);
});
test('success resets the failure count', () => {
  const b = new CircuitBreaker({ failures: 2 });
  b.record(false, 0); b.record(true, 1); b.record(false, 2); assert.equal(b.state, 'closed');
});
test('half-open lets one probe through, then closes or reopens', () => {
  const b = new CircuitBreaker({ failures: 1, cooldownMs: 1000, probes: 1 });
  b.record(false, 0);
  assert.equal(b.canCall(1000), true); assert.equal(b.state, 'half-open'); assert.equal(b.canCall(1001), false);
  b.record(true, 1002); assert.equal(b.state, 'closed');
  b.record(false, 2000); b.canCall(3000); b.record(false, 3000); assert.equal(b.state, 'open'); assert.equal(b.canCall(3500), false);
});

test('weighted balancer is smooth and proportional', () => {
  const w = new WeightedBalancer([{ name: 'a', weight: 5 }, { name: 'b', weight: 1 }, { name: 'c', weight: 1 }]);
  const seq = Array.from({ length: 7 }, () => w.next());
  assert.deepEqual(seq, ['a', 'a', 'b', 'a', 'c', 'a', 'a']);
});
test('balancer skips down backends and returns null when none are left', () => {
  const w = new WeightedBalancer([{ name: 'a', weight: 1 }, { name: 'b', weight: 1 }]);
  w.setUp('a', false); assert.equal(w.next(), 'b'); w.setUp('b', false); assert.equal(w.next(), null);
});
test('least connections prefers the idle backend', () => {
  const l = new LeastConnections(['x', 'y']);
  assert.equal(l.acquire(), 'x'); assert.equal(l.acquire(), 'y'); l.release('x'); assert.equal(l.acquire(), 'x');
});

test('arrival patterns', () => {
  assert.equal(arrivals('steady', 10, 5).length, 50);
  assert.ok(arrivals('spike', 60, 10).length > arrivals('steady', 60, 10).length);
  assert.ok(arrivals('ramp', 60, 10).at(-1) < 60000);
});
test('simulation: steady load under the limit is never blocked', () => {
  const r = simulate('token', { rate: 12, burst: 12 }, arrivals('steady', 30, 10));
  assert.equal(r.blocked, 0); assert.equal(r.total, 300);
});
test('simulation: a spike is cut to roughly the rate', () => {
  const r = simulate('sliding', { limit: 15, windowMs: 1000 }, arrivals('spike', 40, 10));
  assert.ok(r.blocked > 100); assert.ok(r.perSec.slice(20, 26).every((s) => s.allowed <= 15));
  assert.equal(r.allowed + r.blocked, r.total);
});
test('breaker run shows closed, open, half-open and recovery', () => {
  const tl = breakerRun({ failures: 4, cooldownMs: 5000 });
  const seen = new Set(tl.map((x) => x.state));
  assert.deepEqual([...seen].sort(), ['closed', 'half-open', 'open']);
  assert.equal(tl.at(-1).state, 'closed'); assert.ok(tl.filter((x) => x.result === 'rejected').length > 20);
});
