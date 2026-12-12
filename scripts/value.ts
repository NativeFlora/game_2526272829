// npm run value -- [class ...]   (writes JSON lines; analysis: see project files balance/valuation)
// Values every item, skill and spell: per class, N seeded random-shopper runs that start with the mod for free,
// played until death (infinite rooms past the daily 5). A no-free-mod baseline uses the same dates and seeds.
// Usage: node value.js <classId ...>   env: SAMPLES (50), MAXR (room cap, 80). Prints JSON lines.
import { costOf, buy, newRun, randomShopper, randomNpc, randomChoice, fight, choose, rise, finalScore, Run } from '../src/sim';
import { CLASSES, ITEMS, SKILLS, DAILY_ROOMS } from '../src/data';
import type { Mod } from '../src/data';
// STYLE=magic|steel|affliction: the shopper buys that kind of thing first, then anything (as in skilled.ts), so a mod
// can be measured inside a build that suits it.
const STYLE = process.env.STYLE ?? '';
const COND = /\b(Burn|Poison|Bleed|Chill|Shock|Mark|Wet|Oil|Confus)/;
function fits(m: Mod): boolean {
  const st = m.stats ?? {}, spell = !!m.flags?.some(f => f.startsWith('sp:'));
  if (STYLE === 'magic') return spell || (st.mag ?? 0) > 0 || (st.maxMp ?? 0) > 0 || (st.mpRegen ?? 0) > 0;
  if (STYLE === 'steel') return !spell && ((st.atk ?? 0) > 0 || (st.def ?? 0) > 0 || (st.maxHp ?? 0) > 0 || (st.spd ?? 0) > 0 || (st.crit ?? 0) > 0 || (st.evade ?? 0) > 0);
  return COND.test(m.desc);
}
function shopper(run: Run, r: () => number) {
  if (!STYLE) return randomShopper(run, r);
  const all = [...run.day.shop.items, ...run.day.shop.skills];
  for (;;) {
    const can = all.filter(m => !run.owned.items.includes(m.id) && !run.owned.skills.includes(m.id) && (run.day.shop.items.includes(m) ? run.gold : run.xp) >= costOf(run, m.id)!);
    const own = can.filter(fits), ok = own.length ? own : can;
    if (!ok.length) return;
    buy(run, ok[Math.floor(r() * ok.length)].id);
  }
}
import { mulberry32, hashStr } from '../src/rng';

const N = +(process.env.SAMPLES ?? 50), MAXR = +(process.env.MAXR ?? 80);
const dateOf = (k: number) => new Date(Date.UTC(2026, 9, 1) + k * 864e5 * 3).toISOString().slice(0, 10);
function play(cls: string, k: number, free?: string): { rooms: number; score: number } {
  const date = dateOf(k), r = mulberry32(hashStr(`${cls}:${k}:val`));
  const run: Run = newRun(date, cls);
  if (free) (ITEMS.some(m => m.id === free) ? run.owned.items : run.owned.skills).push(free);
  shopper(run, r);
  while (!run.dead && run.room < MAXR) {
    fight(run, false);
    if (run.dead && rise(run)) shopper(run, r);
    else if (!run.dead) { choose(run, run.room % DAILY_ROOMS === 0 ? 'all' : randomChoice(r)); randomNpc(run, r); }
  }
  return { rooms: run.room, score: finalScore(run).total };
}
const mods = [...ITEMS.map(m => [m, 'item'] as const), ...SKILLS.map(m => [m, m.flags?.some(f => f.startsWith('sp:')) ? 'spell' : 'skill'] as const)];
const only = process.argv.slice(2);
for (const c of CLASSES) {
  if (only.length && !only.includes(c.id)) continue;
  const run = (free?: string) => { const rooms: number[] = [], score: number[] = []; for (let k = 0; k < N; k++) { const p = play(c.id, k, free); rooms.push(p.rooms); score.push(p.score); } return { rooms, score }; };
  console.log(JSON.stringify({ cls: c.id, id: '', name: '(baseline)', kind: 'baseline', cost: 0, ...run() }));
  for (const [m, kind] of mods) console.log(JSON.stringify({ cls: c.id, id: m.id, name: m.name, kind, cost: m.cost, ...run(m.id) }));
}
