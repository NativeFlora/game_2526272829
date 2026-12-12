// Measures how fast strong builds grow in infinite mode: a greedy shopper plays every class, and after each room
// its power is the largest HP x damage scale of room 6 it can beat. Usage: npm run infinite -- [rooms=30] [days=6]
import { newRun, fight, choose, cloneRun, setProbe, buy, levelUp, npcBuy, offerOpen, canLevel, nextLevelCost, heroStats } from '../src/sim';
import { CLASSES, DAILY_ROOMS as DR } from '../src/data';
const MAXR = +(process.argv[2] ?? 30), DAYS = +(process.argv[3] ?? 6);
function power(run: any, it = 7): number {
  const c = cloneRun(run); c.room = DR; c.pending = false; c.dead = false; c.lost = 0; c.mpLost = 0; c.restBar = 0;
  const wins = (k: number) => { setProbe(k); const t = cloneRun(c); try { fight(t, false); } finally { setProbe(1); } return !t.dead; };
  let lo = 0.05, hi = 0.05; while (wins(hi) && hi < 1e6) { lo = hi; hi *= 2; }
  if (lo === hi) return 0.025;
  for (let i = 0; i < it; i++) { const m = Math.sqrt(lo * hi); if (wins(m)) lo = m; else hi = m; }
  return lo;
}
type Act = (r: any) => boolean;
function options(run: any): Act[] {
  const o: Act[] = [];
  if (run.room === 0) for (const m of [...run.day.shop.items, ...run.day.shop.skills]) { const id = m.id; if (!run.owned.items.includes(id) && !run.owned.skills.includes(id)) o.push(r => buy(r, id)); }
  if (canLevel(run) && run.xp >= nextLevelCost(run)) o.push(r => levelUp(r));
  if (run.room > 0) for (const of of run.offers) if (of.spend && offerOpen(run, of)) o.push(r => npcBuy(r, of.key));
  return o;
}
function greedy(run: any) {
  let p = power(run);
  for (let g = 0; g < 20; g++) {
    let best: any = null, bp = p;
    for (const a of options(run)) { const c = cloneRun(run); if (!a(c)) continue; const q = power(c); if (q > bp * 1.001) { bp = q; best = a; } }
    if (!best) return p;
    best(run); p = bp;
  }
  return p;
}
const out: { cls: string; date: string; pw: number[]; died: number }[] = [];
for (let d = 1; d <= DAYS; d++) for (const cl of CLASSES) {
  const date = `2026-11-${String(d * 3).padStart(2, '0')}`;
  const run: any = newRun(date, cl.id);
  greedy(run);
  const pw: number[] = []; let died = 0;
  while (run.room < MAXR) {
    const keep = cloneRun(run);
    fight(run, false);
    if (run.dead) { // keep measuring growth: replay the room against trivial foes
      if (!died) died = keep.room + 1;
      Object.assign(run, keep); setProbe(0.001); fight(run, false); setProbe(1);
      if (run.dead) break;
    }
    const lost = run.lost / heroStats(run.day, run.owned).stats.maxHp;
    choose(run, run.room % DR === 0 ? 'all' : lost > 0.5 ? 'heal' : (() => { const a = cloneRun(run); choose(a, 'loot'); return power(a) > power(run) * 1.01 ? 'loot' : 'purse'; })());
    pw[run.room] = greedy(run);
  }
  out.push({ cls: cl.id, date, pw, died });
  console.error(cl.id, date, 'real death room', died || '-', 'p5', pw[5]?.toFixed(2), 'p15', pw[15]?.toFixed(2), 'p' + MAXR, pw[MAXR]?.toFixed(2));
}
const g = (a: number, b: number) => { const v = out.filter(o => o.pw[a] && o.pw[b]).map(o => Math.pow(o.pw[b] / o.pw[a], 1 / (b - a))); return ((Math.exp(v.reduce((s, x) => s + Math.log(x), 0) / v.length) - 1) * 100).toFixed(1) + '% (n=' + v.length + ')'; };
console.log('per-room power growth 5->10', g(5, 10), ' 10->20', g(10, 20), ' 20->' + MAXR, g(20, MAXR), ' 5->' + MAXR, g(5, MAXR));
const lin = out.filter(o => o.pw[5] && o.pw[MAXR]).map(o => (o.pw[MAXR] - o.pw[5]) / (MAXR - 5) / o.pw[5] * 100);
console.log('linear: avg gain per room as % of room-5 power', (lin.reduce((a, b) => a + b, 0) / lin.length).toFixed(1) + '%');
console.log('real deaths:', out.map(o => o.died || 'none').join(' '));
console.log(JSON.stringify(out.map(o => [o.cls, o.pw.map(x => x && +x.toFixed(2))])));
