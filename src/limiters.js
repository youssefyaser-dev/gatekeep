// Every limiter has allow(key, now) -> { ok, remaining, retryAfterMs }. Time is passed in, so tests need no clock.
export class TokenBucket {
  constructor({ rate, burst }) { this.rate = rate; this.burst = burst; this.b = new Map(); }
  allow(key, now) {
    const s = this.b.get(key) || { tokens: this.burst, t: now };
    s.tokens = Math.min(this.burst, s.tokens + ((now - s.t) / 1000) * this.rate); s.t = now;
    const ok = s.tokens >= 1; if (ok) s.tokens -= 1; this.b.set(key, s);
    return { ok, remaining: Math.floor(s.tokens), retryAfterMs: ok ? 0 : Math.ceil(((1 - s.tokens) / this.rate) * 1000) };
  }
}

export class FixedWindow {
  constructor({ limit, windowMs }) { this.limit = limit; this.windowMs = windowMs; this.b = new Map(); }
  allow(key, now) {
    const w = Math.floor(now / this.windowMs); let s = this.b.get(key);
    if (!s || s.w !== w) s = { w, n: 0 }; this.b.set(key, s);
    const ok = s.n < this.limit; if (ok) s.n++;
    return { ok, remaining: this.limit - s.n, retryAfterMs: ok ? 0 : (w + 1) * this.windowMs - now };
  }
}

export class SlidingWindow {
  constructor({ limit, windowMs }) { this.limit = limit; this.windowMs = windowMs; this.b = new Map(); }
  allow(key, now) {
    const q = (this.b.get(key) || []).filter((t) => t > now - this.windowMs); this.b.set(key, q);
    const ok = q.length < this.limit; if (ok) q.push(now);
    return { ok, remaining: Math.max(0, this.limit - q.length), retryAfterMs: ok ? 0 : q[0] + this.windowMs - now };
  }
}

export class LeakyBucket {
  constructor({ rate, capacity }) { this.rate = rate; this.capacity = capacity; this.b = new Map(); }
  allow(key, now) {
    const s = this.b.get(key) || { level: 0, t: now };
    s.level = Math.max(0, s.level - ((now - s.t) / 1000) * this.rate); s.t = now;
    const ok = s.level + 1 <= this.capacity; if (ok) s.level += 1; this.b.set(key, s);
    return { ok, remaining: Math.floor(this.capacity - s.level), retryAfterMs: ok ? 0 : Math.ceil(((s.level + 1 - this.capacity) / this.rate) * 1000) };
  }
}

export const makeLimiter = (kind, o) => new ({ token: TokenBucket, fixed: FixedWindow, sliding: SlidingWindow, leaky: LeakyBucket }[kind])(o);
