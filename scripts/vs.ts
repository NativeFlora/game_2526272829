// Vs balance: random players of the same day play whole matches (5 rounds against each other, first to 3), every class
// against every class. Also checks that a match rebuilds from its moves, and that swapping the sides mirrors each round.
// npm run vs  (DAYS=20 PAIRS=60)
import { day, newRun, randomShopper, randomNpc, randomChoice, choose, pvpFight, cloneRun, heroStats, Run } from '../src/sim';
import { CLASSES } from '../src/data';
import { mulberry32 } from '../src/rng';
import { vsPlay, vsNeed, VS_ROUNDS, VsSide } from '../src/duel';

const DAYS = +(process.env.DAYS ?? 20), PAIRS = +(process.env.PAIRS ?? 60);
const dates = Array.from({ length: DAYS }, (_, k) => new Date(Date.UTC(2025, 2, 3 + k * 11)).toISOString().slice(0, 10));
const side = (run: Run, name: string): VsSide => ({ name, cls: run.cls, stages: run.stages, choices: run.choices });
const name = (id: string) => CLASSES.find(x => x.id === id)?.name ?? id;
const roundWin: Record<string, [number, number]> = {}, matchWin: Record<string, [number, number]> = {};
const tally = (t: Record<string, [number, number]>, w: string, l: string) => { (t[w] ??= [0, 0])[0]++; t[w][1]++; (t[l] ??= [0, 0])[1]++; };
let matches = 0, fights = 0, len = 0, together = 0, timeouts = 0, fastWon = 0, fastN = 0, tied = 0, mirror = 0, rebuildBad = 0, draws = 0, short = 0;
const t0 = Date.now();
for (const date of dates) {
  const d = day(date), r = mulberry32(99 + matches);
  for (let k = 0; k < PAIRS; k++) {
    const ca = d.classes[Math.floor(r() * 3)].id, cb = d.classes[Math.floor(r() * 3)].id;
    const a = newRun(date, ca), b = newRun(date, cb);
    randomShopper(a, r); randomShopper(b, r);
    const wins = [0, 0], need = [vsNeed(cb), vsNeed(ca)], won = (x: number) => wins[x] >= need[x];
    for (let n = 1; n <= VS_ROUNDS; n++) {
      // swapped sides on copies: the same fight from the other chair
      const y = pvpFight(cloneRun(b), cloneRun(a), 'B', 'A', false);
      const sa = heroStats(a.day, a.owned).stats.spd, sb = heroStats(b.day, b.owned).stats.spd;
      const x = pvpFight(a, b, 'A', 'B', false);
      if (x.winner !== (y.winner < 0 ? -1 : 1 - y.winner) || x.rounds !== y.rounds) mirror++;
      fights++; len += x.rounds;
      if (x.rounds <= 1) short++;
      if (x.timeout) timeouts++;
      if (x.winner < 0 && !x.timeout) together++;
      if (sa === sb) tied++;
      else if (x.winner >= 0) { fastN++; if ((sa > sb) === (x.winner === 0)) fastWon++; }
      if (x.winner >= 0) { wins[x.winner]++; if (ca !== cb) tally(roundWin, x.winner ? cb : ca, x.winner ? ca : cb); } else { wins[0]++; wins[1]++; }
      if (won(0) || won(1) || n === VS_ROUNDS) break;
      choose(a, randomChoice(r)); choose(b, randomChoice(r)); randomNpc(a, r); randomNpc(b, r);
    }
    matches++;
    const p = vsPlay(date, side(a, 'A'), side(b, 'B'), Math.min(VS_ROUNDS, a.room));
    if (typeof p === 'string' || p.wins[0] !== wins[0] || p.wins[1] !== wins[1]) { rebuildBad++; if (rebuildBad < 4) console.log('rebuild', typeof p === 'string' ? p : p.wins, wins); }
    const s0 = Math.max(0, need[0] - wins[0]), s1 = Math.max(0, need[1] - wins[1]);
    if (typeof p !== 'string' && p.winner !== (s0 === s1 ? -1 : s0 < s1 ? 0 : 1)) rebuildBad++;
    if (s0 === s1) draws++;
    else if (ca !== cb) tally(matchWin, s0 < s1 ? ca : cb, s0 < s1 ? cb : ca);
  }
}
const pc = (x: number, of: number) => `${(x / Math.max(1, of) * 100).toFixed(0)}%`;
console.log(`${matches} matches, ${fights} fights on ${DAYS} days, ${((Date.now() - t0) / matches).toFixed(0)}ms per match`);
console.log(`rebuilt differently: ${rebuildBad} · not mirrored with sides swapped: ${mirror} · drawn matches: ${draws}`);
console.log(`fight length ${(len / fights).toFixed(1)} rounds (${pc(short, fights)} over in 1) · fell together ${pc(together, fights)} · timeouts ${pc(timeouts, fights)} · same SPD ${pc(tied, fights)} · faster hero won ${pc(fastWon, fastN)}`);
console.log('class win rate vs other classes (rounds · matches):');
for (const [c, [w, t]] of Object.entries(roundWin).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1])) {
  const m = matchWin[c] ?? [0, 0];
  console.log(`  ${name(c).padEnd(16)} ${pc(w, t).padStart(4)} (${t})  ${pc(m[0], m[1]).padStart(4)} (${m[1]})`);
}
