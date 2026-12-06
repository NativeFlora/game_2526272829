// Win rate of a sensible-but-simple player: buys only "universal" items and skills (balance/valuation/categories.csv),
// at random until the money runs out. Skills: half the runs spend all xp, half keep enough xp back for the next level
// and level up as soon as they can. Stops: universal offers, boons and heals at random; rewards at random.
// Usage: npm run winrate [N=3000]   (UNIVERSAL=path to a JSON array of ids)
import { day, newRun, costOf, buy, npcBuy, offerOpen, canLevel, levelUp, nextLevelCost, fight, choose, rise, finalScore, randomShopper, randomNpc, randomChoice, Run } from '../src/sim';
import { CLASSES, DAILY_ROOMS, ITEMS } from '../src/data';
import { mulberry32 } from '../src/rng';
import * as fs from 'fs';

const UNI = new Set<string>(JSON.parse(fs.readFileSync(process.env.UNIVERSAL ?? 'scripts/universal.json', 'utf8')));
const N = +(process.argv[2] ?? 3000);
type Style = 'spend' | 'save' | 'random';
function shop(run: Run, r: () => number, style: Style) {
  if (style === 'random') return randomShopper(run, r);
  const mods = [...run.day.shop.items, ...run.day.shop.skills].filter(m => UNI.has(m.id));
  const reserve = style === 'save' ? nextLevelCost(run) : 0;
  for (;;) {
    const ok = mods.filter(m => { const item = ITEMS.includes(m), c = costOf(run, m.id)!;
      return !run.owned.items.includes(m.id) && !run.owned.skills.includes(m.id) && (item ? run.gold >= c : run.xp - c >= reserve); });
    if (!ok.length) return;
    buy(run, ok[Math.floor(r() * ok.length)].id);
  }
}
function stop(run: Run, r: () => number, style: Style) {
  if (style === 'random') return randomNpc(run, r);
  for (;;) {
    if (style === 'save') while (canLevel(run) && run.xp >= nextLevelCost(run)) levelUp(run, false);
    const ok = run.offers.filter(o => { const [k, id] = o.key.split(':');
      return o.spend && offerOpen(run, o) && run.gold >= o.gold && run.xp >= o.xp && (k !== 'item' && k !== 'skill' || UNI.has(id)) && !['sac', 'unlearn', 'pawn'].includes(k); });
    const lv = style === 'spend' && canLevel(run) && run.xp >= nextLevelCost(run) ? 1 : 0;
    if (!ok.length && !lv) return;
    const k = Math.floor(r() * (ok.length + lv));
    if (k === ok.length) levelUp(run, false); else if (!npcBuy(run, ok[k].key)) return;
  }
}
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const res: Record<string, { n: number; win: number; boss: number; rooms: number; score: number; byCls: Record<string, [number, number]> }> = {};
for (const style of ['spend', 'save', 'random'] as Style[]) {
  const o = res[style] = { n: 0, win: 0, boss: 0, rooms: 0, score: 0, byCls: {} as Record<string, [number, number]> };
  for (let k = 0; k < N; k++) {
    const r = mulberry32(1000 + k), date = iso(Date.UTC(2026, 6, 1) + (k % 150) * 864e5), d = day(date); if (process.env.K) { const [a, b, c] = process.env.K.split(',').map(Number); d.diff = d.diff.map((x, i) => x * (i < 4 ? a : i === 4 ? b : c)); }
    const run = newRun(date, d.classes[k % 3].id, d);
    shop(run, r, style);
    while (!run.dead && run.room < DAILY_ROOMS) {
      fight(run, false);
      if (run.dead && rise(run)) shop(run, r, style);
      else if (!run.dead) { choose(run, randomChoice(r)); if (run.room < DAILY_ROOMS) stop(run, r, style); }
    }
    const win = !run.dead;
    o.n++; o.win += +win; o.boss += +(run.room >= DAILY_ROOMS - 1); o.rooms += run.room; (o as any).death ??= [0,0,0,0,0]; if (run.dead) (o as any).death[run.room]++; o.score += finalScore(run).total;
    const c = (o.byCls[run.cls] ??= [0, 0]); c[0]++; c[1] += +win;
  }
}
for (const [s, o] of Object.entries(res)) {
  console.log(`${s.padEnd(7)} win ${(o.win / o.n * 100).toFixed(1)}%  reach boss ${(o.boss / o.n * 100).toFixed(1)}%  avg rooms ${(o.rooms / o.n).toFixed(2)}  avg score ${Math.round(o.score / o.n)}  died in r1-5: ${(o as any).death.map((x: number) => (x / o.n * 100).toFixed(0) + '%').join(' ')}`);
}
const cls = Object.keys(res.spend.byCls).sort((a, b) => { const w = (x: string) => (res.spend.byCls[x][1] + res.save.byCls[x][1]) / (res.spend.byCls[x][0] + res.save.byCls[x][0]); return w(b) - w(a); });
console.log('\nclass win% (universal shopper, spend+save):');
console.log(cls.map(c => `${c} ${((res.spend.byCls[c][1] + res.save.byCls[c][1]) / (res.spend.byCls[c][0] + res.save.byCls[c][0]) * 100).toFixed(0)}%`).join('  '));
