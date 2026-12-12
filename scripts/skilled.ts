// A "competent" player for class comparisons. It can't see the future, but it knows the game: every shop, stranger and
// reward decision tries candidate builds against practice dungeons with the same boss theme (plus the next room's foes,
// which the game shows) and takes the one that goes furthest. That rewards builds whose pieces work together.
// After a Lich rises it also knows today's rooms up to where it died, and plans against them.
// STYLE picks a build style: any (default), magic (spells, MAG, MP, RES), steel (weapons, armour, ATK, DEF, HP, SPD),
// or affliction (gear and skills that put conditions on foes). A style buys its own kind of thing first, then (half the
// time) fills up on anything else it can afford, since a day's shop rarely has a whole build of one kind. Levels, boons
// and healing are open to all.
// Usage: npm run skilled [class ...]   env: SAMPLES (runs per day), DAYS, K (shop candidates), STYLE, LICH='{"maxHp":-10}'
import { day, newRun, costOf, buy, npcBuy, offerOpen, canLevel, levelUp, nextLevelCost, fight, choose, rise, cloneRun, finalScore, modById, Run, Day, Choice } from '../src/sim';
import type { Mod } from '../src/data';
import { CLASSES, DAILY_ROOMS, SCORE } from '../src/data';
import { mulberry32, hashStr } from '../src/rng';

if (process.env.LICH) CLASSES.find(c => c.id === 'lich')!.stats = JSON.parse(process.env.LICH);
const STYLE = process.env.STYLE ?? 'any';
const COND = /\b(Burn|Poison|Bleed|Chill|Shock|Mark|Wet|Oil|Confus)/;
/** Does this item or skill fit the build style? */
export function fits(m: Mod, style = STYLE): boolean {
  const st = m.stats ?? {}, spell = !!m.flags?.some(f => f.startsWith('sp:'));
  if (style === 'magic') return spell || (st.mag ?? 0) > 0 || (st.maxMp ?? 0) > 0 || (st.mpRegen ?? 0) > 0;
  if (style === 'steel') return !spell && ((st.atk ?? 0) > 0 || (st.def ?? 0) > 0 || (st.maxHp ?? 0) > 0 || (st.spd ?? 0) > 0 || (st.crit ?? 0) > 0 || (st.evade ?? 0) > 0);
  if (style === 'affliction') return COND.test(m.desc);
  return true;
}
/** Random affordable purchases, the style's own kind first; then, half the time, anything else until the purse is empty. */
function styleShopper(run: Run, r: () => number) {
  const all = [...run.day.shop.items, ...run.day.shop.skills], fill = r() < 0.5;
  for (;;) {
    const can = all.filter(m => !run.owned.items.includes(m.id) && !run.owned.skills.includes(m.id) && (run.day.shop.items.includes(m) ? run.gold : run.xp) >= costOf(run, m.id)!);
    const own = can.filter(m => fits(m)), ok = own.length ? own : fill ? can : [];
    if (!ok.length) return;
    buy(run, ok[Math.floor(r() * ok.length)].id);
  }
}
/** Random stranger offers that fit the style (levels, boons and healing always fit). */
function styleNpc(run: Run, r: () => number) {
  const fitsOffer = (key: string) => { const [k, id] = key.split(':'); return k !== 'item' && k !== 'skill' || fits(modById(id)); };
  for (;;) {
    const can = run.offers.filter(o => o.spend && offerOpen(run, o) && run.gold >= o.gold && run.xp >= o.xp);
    const own = can.filter(o => fitsOffer(o.key)), ok = own.length || r() < 0.5 ? own : can;
    const lv = canLevel(run) && run.xp >= nextLevelCost(run) ? 1 : 0;
    if (!ok.length && !lv) return;
    const k = Math.floor(r() * (ok.length + lv));
    if (k === ok.length) levelUp(run); else if (!npcBuy(run, ok[k].key)) return;
  }
}
const N = +(process.env.SAMPLES ?? 12), K = +(process.env.K ?? 40), AHEAD = 2;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const dates = Array.from({ length: +(process.env.DAYS ?? 10) }, (_, k) => iso(Date.UTC(2026, 10, 20 + k)));

/** Two other days with the same boss: the dungeon as a player who has seen this theme before imagines it. */
const practiceCache = new Map<string, Day[]>();
function practice(d: Day): Day[] {
  const key = d.boss.name + ':' + d.date;
  if (!practiceCache.has(key)) {
    const out: Day[] = []; let t = Date.parse(d.date) + 864e5 * 400;
    while (out.length < 2) { const p = day(iso(t)); if (p.boss.name === d.boss.name) out.push(p); t += 864e5; }
    practiceCache.set(key, out);
  }
  return practiceCache.get(key)!;
}
/** How far this hero gets through the next AHEAD rooms, averaged over today's (next room only) and the practice days. */
function value(run: Run): number {
  const known = run.choices.includes('rise') ? AHEAD + 1 : 1; // a risen Lich remembers today's rooms
  const ctx: [Day, number][] = [[run.day, known], ...practice(run.day).map(p => [{ ...run.day, date: p.date, boss: p.boss, diff: p.diff }, AHEAD] as [Day, number])];
  let v = 0;
  for (const [d, rooms] of ctx) {
    const c = cloneRun(run); c.day = d as Day;
    for (let k = 0; k < rooms && c.room < DAILY_ROOMS; k++) {
      fight(c, false);
      if (c.dead) break;
      const max = c.lost; // fraction of HP left after each cleared room
      v += 1 + 0.5 * Math.max(0, 1 - max / 60);
      choose(c, 'skip');
    }
  }
  return v / ctx.length + run.gold * SCORE.gold / 20000; // unspent gold is score too
}
function best(cands: Run[]): Run {
  let top = cands[0], tv = -1;
  for (const c of cands) { const v = value(c); if (v > tv) { tv = v; top = c; } }
  return top;
}
function shop(run: Run, r: () => number): Run {
  const cands = [cloneRun(run)];
  for (let k = 0; k < K; k++) {
    const c = cloneRun(run);
    // a random bundle, sometimes holding some money back
    styleShopper(c, r);
    cands.push(c);
  }
  return best(cands);
}
function stop(run: Run, r: () => number): Run {
  const cands = [cloneRun(run)];
  for (let k = 0; k < 10; k++) { const c = cloneRun(run); styleNpc(c, r); cands.push(c); }
  return best(cands);
}
function reward(run: Run): Run {
  const cands = (['loot', 'purse', 'heal'] as Choice[]).map(ch => { const c = cloneRun(run); choose(c, ch); return c; });
  return best(cands);
}
export function skilledPlay(date: string, cls: string, seed: number): { run: Run; rose: boolean; first: number } {
  const r = mulberry32(seed);
  let run = shop(newRun(date, cls), r), rose = false, first = -1;
  while (!run.dead && run.room < DAILY_ROOMS) {
    fight(run, false);
    if (first < 0 && (run.dead || run.room >= DAILY_ROOMS)) first = run.dead ? run.room : DAILY_ROOMS; // rooms the first life cleared
    if (run.dead && !process.env.NORISE && rise(run)) { rose = true; run = shop(run, r); }
    else if (!run.dead) { run = reward(run); if (run.room < DAILY_ROOMS) run = stop(run, r); }
  }
  return { run, rose, first };
}

const only = process.argv.slice(2);
const rows: { id: string; boss: number; clear: number; score: number; rose: number; boss1: number }[] = [];
for (const c of CLASSES) {
  if (only.length && !only.includes(c.id)) continue;
  let boss = 0, clear = 0, score = 0, rose = 0, n = 0, boss1 = 0;
  for (const date of dates) for (let k = 0; k < N; k++) {
    const p = skilledPlay(date, c.id, hashStr(`${date}:${c.id}:${k}`));
    n++; if (p.rose) rose++; if (p.first >= DAILY_ROOMS - 1) boss1++; if (p.run.room >= DAILY_ROOMS - 1) boss++; if (!p.run.dead) clear++; score += finalScore(p.run).total;
  }
  rows.push({ id: c.id, boss: boss / n * 100, clear: clear / n * 100, score: score / n, rose: rose / n * 100, boss1: boss1 / n * 100 });
  if (only.length) process.stderr.write('.');
}
rows.sort((a, b) => b.score - a.score);
console.log(`style: ${STYLE}`);
for (const x of rows) console.log(`${x.id.padEnd(11)} boss ${x.boss.toFixed(1).padStart(5)}%  clear ${x.clear.toFixed(1).padStart(5)}%  score ${x.score.toFixed(0).padStart(6)}${x.rose ? `  rose ${x.rose.toFixed(0)}%  first life reached boss ${x.boss1.toFixed(0)}%` : ''}`);
