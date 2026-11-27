import { arrivals, simulate, breakerRun } from './src/sim.js';

const $ = (id) => document.getElementById(id);
const KINDS = [['token', 'Token bucket'], ['sliding', 'Sliding window'], ['fixed', 'Fixed window'], ['leaky', 'Leaky bucket']];
let kind = 'sliding';
$('kind').innerHTML = KINDS.map(([k, n]) => `<button data-k="${k}">${n}</button>`).join('');
const COL = { closed: 'var(--ok)', open: 'var(--bad)', 'half-open': 'var(--warn)' };

function render() {
  const rps = +$('rps').value, lim = +$('lim').value, burst = +$('burst').value, fails = +$('fails').value, cool = +$('cool').value;
  for (const [o, v] of [['ro', rps], ['lo', lim], ['bo', burst], ['fo', fails], ['co', cool]]) $(o).textContent = v;
  document.querySelectorAll('#kind button').forEach((b) => b.classList.toggle('on', b.dataset.k === kind));
  const opts = { token: { rate: lim, burst }, leaky: { rate: lim, capacity: burst }, sliding: { limit: lim, windowMs: 1000 }, fixed: { limit: lim, windowMs: 1000 } }[kind];
  const times = arrivals($('pat').value, 60, rps), r = simulate(kind, opts, times);
  const peak = Math.max(1, ...r.perSec.map((s) => s.allowed + s.blocked));
  $('stats').innerHTML = [[r.total, 'requests'], [r.allowed, 'allowed'], [r.blocked, 'blocked'], [((r.blocked / r.total) * 100).toFixed(1) + '%', 'rejected'], [Math.max(...r.perSec.map((s) => s.allowed)), 'peak allowed/s']].map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join('');
  $('chart').innerHTML = r.perSec.map((s, i) => `<div title="${i}s: ${s.allowed} allowed, ${s.blocked} blocked"><i style="height:${(s.allowed / peak) * 100}%;--c:var(--ok)"></i><i style="height:${(s.blocked / peak) * 100}%;--c:var(--bad)"></i></div>`).join('');
  const tl = breakerRun({ failures: fails, cooldownMs: cool * 1000 });
  $('br').innerHTML = Array.from({ length: 60 }, (_, s) => `<div>${tl.slice(s * 4, s * 4 + 4).map((x) => `<i class="${x.result === 'failed' ? 'f' : ''}" style="--c:${COL[x.state]};opacity:${x.result === 'rejected' ? 0.3 : 1}" title="${s}s ${x.state} ${x.result}"></i>`).join('')}</div>`).join('');
}
document.addEventListener('input', render);
$('kind').onclick = (e) => { if (e.target.dataset.k) { kind = e.target.dataset.k; render(); } };
$('theme').onclick = () => { const d = document.documentElement; d.dataset.theme = d.dataset.theme === 'dark' ? '' : 'dark'; };
render(); window.__ready = true;
