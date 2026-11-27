# GateKeep

Four rate limiters, a circuit breaker and two load balancers, all driven by a time value you pass in. That makes them easy to test and easy to watch: the page runs the same code against a made-up minute of traffic.

![Simulator](docs/screenshots/simulator.png)

## Limiters (`src/limiters.js`)
Every limiter has `allow(key, now)` and returns `{ ok, remaining, retryAfterMs }`.

| Kind | Behaviour |
| --- | --- |
| Token bucket | Allows a burst, refills at a steady rate |
| Sliding window | Never more than N in any window |
| Fixed window | Cheap, but lets through 2N around a boundary |
| Leaky bucket | Smooths output to the leak rate |

The tests include the fixed window edge case: 5 requests just before a boundary and 5 just after all pass, while the sliding window stops at 5.

## Circuit breaker (`src/breaker.js`)
Closed, open after N failures in a row, half-open after the cooldown to let a probe through, closed again on success. A failed probe reopens it.

## Balancers (`src/balancer.js`)
- `WeightedBalancer` uses smooth weighted round robin, so weights 5, 1, 1 give `a a b a c a a` rather than five a's in a row. Backends can be marked down.
- `LeastConnections` picks the backend with the fewest open requests.

## Run
```
npm test
npm start   # http://localhost:8793
```
