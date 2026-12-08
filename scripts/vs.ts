// Vs duel balance: random builds of the same day that reach the duel, paired off, every class against every class.
// npm run vs  (DAYS=20 PAIRS=60)
import { day, newRun, randomShopper, randomNpc, randomChoice, fight, choose, rise, Run } from '../src/sim';
import { CLASSES } from '../src/data';
import { mulberry32 } from '../src/rng';
import { duel, DUEL_ROOM, VsSide, probe } from '../src/duel';

const DAYS = +(process.env.DAYS ?? 20), PAIRS = +(process.env.PAIRS ?? 60);
const dates = Array.from({ length: DAYS }, (_, k) => new Date(Date.UTC(2025, 2, 3 + k * 11)).toISOString().slice(0, 10));
const toDuel = (date: string, cls: string, r: () => number): Run => {
  const run = newRun(date, cls);
  randomShopper(run, r);
  while (!run.dead && run.room < DUEL_ROOM - 1) {
    fight(run, false);
    if (run.dead && rise(run)) randomShopper(run, r);
    else if (!run.dead) { choose(run, randomChoice(r)); randomNpc(run, r); }
  }
  return run;
};
const side = (run: Run, name: string): VsSide => ({ name, cls: run.cls, stages: run.stages, choices: run.choices });
const win: Record<string, [number, number]> = {};
const kinds: Record<string, number> = {};
let n = 0, asym = 0, draws = 0, fail = 0, rounds = 0, timeouts = 0;
const t0 = Date.now();
for (const date of dates) {
  const d = day(date), r = mulberry32(99 + n);
  for (let k = 0; k < PAIRS; k++) {
    const ca = d.classes[Math.floor(r() * 3)].id, cb = d.classes[Math.floor(r() * 3)].id;
    let a = toDuel(date, ca, r), b = toDuel(date, cb, r);
    for (let t = 0; t < 30 && a.dead; t++) a = toDuel(date, ca, r);
    for (let t = 0; t < 30 && b.dead; t++) b = toDuel(date, cb, r);
    if (a.dead || b.dead) continue;
    const x = duel(date, side(a, 'A'), side(b, 'B')), y = duel(date, side(b, 'B'), side(a, 'A'));
    if (typeof x === 'string' || typeof y === 'string') { fail++; if (fail < 4) console.log('fail', x, y); continue; }
    n++;
    if ((x.winner === -1) !== (y.winner === -1) || (x.winner >= 0 && x.winner === y.winner)) asym++;
    if (x.winner < 0) { draws++; continue; }
    const kind = x.a!.won && x.b!.won ? 'both won' : !x.a!.won && !x.b!.won ? 'both lost' : 'one won';
    kinds[kind] = (kinds[kind] ?? 0) + 1;
    rounds += x.a!.rounds + x.b!.rounds; if (x.a!.timeout) timeouts++; if (x.b!.timeout) timeouts++;
    if (ca !== cb) {
      const w = x.winner === 0 ? ca : cb, l = x.winner === 0 ? cb : ca;
      (win[w] ??= [0, 0])[0]++; (win[w] ??= [0, 0])[1]++; (win[l] ??= [0, 0])[1]++;
    }
  }
}
console.log(`${n} duels on ${DAYS} days (${fail} failed to rebuild, ${asym} gave different verdicts with sides swapped, ${draws} draws), ${((Date.now() - t0) / n).toFixed(0)}ms per duel pair`);
console.log('verdicts:', Object.entries(kinds).map(([k, v]) => `${k} ${(v / n * 100).toFixed(0)}%`).join(', '), `· avg bout ${(rounds / 2 / n).toFixed(1)} rounds · timeouts ${timeouts}`);
console.log('class win rate vs other classes:');
for (const [c, [w, t]] of Object.entries(win).sort((a, b) => b[1][0] / b[1][1] - a[1][0] / a[1][1]))
  console.log(`  ${(CLASSES.find(x => x.id === c)?.name ?? c).padEnd(16)} ${(w / t * 100).toFixed(0).padStart(3)}%  (${t} duels)`);
