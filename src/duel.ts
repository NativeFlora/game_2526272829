// Vs mode: two heroes play the same seeded day through rooms 1-4, then duel instead of meeting the boss.
// Pure and deterministic: both players' browsers compute the same duel from the same two builds.
//
// The duel is two bouts run by the normal battle sim. In each bout one hero, with its whole kit (spells, statuses,
// pets, triggers, class ability), fights the other hero's "champion": that hero as a single foe whose numbers come
// from probing its build:
//   - offence: its damage per turn against a training dummy (spells, DoTs and reactions included), as one blow that
//     your DEF reduces (or, for a mostly-magic build, your MP absorbs);
//   - toughness: how much less HP it loses than its DEF alone explains (evade, barrier, healing, lifesteal...),
//     folded into its HP;
//   - its HP as it enters the duel (plus its MP's worth against a magic attacker), its DEF and SPD.
// Verdict: the hero who wins their bout while the other loses theirs wins. Both win: the faster kill wins, then more HP
// left. Both lose: whoever lasted longer, then whoever did more of the champion's HP.
import { Run, Foe, Build, Choice, fight, heroStats, cloneRun, resume, replay, levelOf, finalScore, Ev } from './sim';
import { CLASSES, DAILY_ROOMS, MP_PER_DMG } from './data';

/** The duel's room: rooms 1-4 are the day's, then the two heroes meet. */
export const DUEL_ROOM = DAILY_ROOMS;
/** A bout that runs this many rounds ends; the hero standing has not won it. */
export const DUEL_ROUNDS = 60;
const PROBE_ROUNDS = 12, TOUGH_ROUNDS = 8;
/** Heroes kill rooms of monsters in a few turns, so a straight duel would be over in two rounds and go to whoever
 *  moves first. Champions get this much more HP and deal this much less per blow: same balance, longer fights. */
export let DUEL_PACE = +(globalThis as any).process?.env?.PACE || 5;

/** What each player sends: enough to rebuild their run with the sim. */
export interface VsSide { name: string; cls: string; stages: Build[]; choices: Choice[] }

/** A side's run as it stands: at the last stop before the duel, or dead in rooms 1-4. */
export function sideRun(date: string, s: VsSide): Run | string {
  const r = resume({ v: 1, date, cls: s.cls, name: s.name, stages: s.stages, choices: s.choices, pending: false });
  if (r !== 'dead') return r;
  return replay(date, s.cls, s.stages, s.choices, false); // died: replay up to the death
}
/** Ready for the duel: alive and standing at the stop after room 4. */
export const atDuel = (r: Run) => !r.dead && r.room === DUEL_ROOM - 1 && !r.pending;

const dummy = (hp: number, atk: number, spd: number): Foe => ({
  ch: 'd', name: 'training dummy', kind: 'dummy', hp, maxHp: hp, atk, def: 0, mag: 0, res: 0, spd, abil: [], boss: true, art: [],
});

export interface Probe { dpt: number; magic: boolean; tough: number }
/** Measure a build: damage per turn, and toughness beyond DEF. */
export function probe(run: Run): Probe {
  const { stats: s } = heroStats(run.day, run.owned);
  const a = cloneRun(run);
  const off = fight(a, false, { foes: [dummy(1e7, 0, s.spd)], maxRounds: PROBE_ROUNDS });
  const dpt = off.dealt / Math.max(1, off.rounds);
  const magic = magicLean(run);
  const b = cloneRun(run);
  b.lost = 0; b.mpLost = 0; b.restBar = undefined;
  const hit = Math.max(1, Math.round(s.maxHp * 0.12));
  const def = fight(b, false, { foes: [dummy(1e7, s.def + hit, s.spd)], maxRounds: TOUGH_ROUNDS });
  const lost = Math.max(1, s.maxHp - def.hpEnd); // the dummy never falls: the probe always runs out of rounds or kills you
  const tough = Math.min(2.5, Math.max(0.8, (def.rounds * hit) / lost));
  return { dpt, magic, tough };
}

/** Magic-leaning builds deal magic blows: the bigger of MAG and ATK decides. */
export const magicLean = (run: Run) => { const { stats: s } = heroStats(run.day, run.owned); return s.mag > s.atk; };
/** A hero as a single foe for the other hero to fight. vsMagic: the attacker is magic-leaning, so the champion's MP
 *  soaks its blows as a hero's would (MP_PER_DMG MP per point). */
export function champion(run: Run, name: string, vsMagic: boolean, p = probe(run)): Foe {
  const { stats: s } = heroStats(run.day, run.owned);
  const cur = Math.max(1, s.maxHp - run.lost + (run.restBar ?? 0) + (vsMagic ? s.maxMp / MP_PER_DMG / 2 : 0));
  const hp = Math.round(cur * p.tough * DUEL_PACE), maxHp = Math.max(hp, Math.round(s.maxHp * p.tough * DUEL_PACE));
  const blow = Math.max(1, Math.round(p.dpt / DUEL_PACE));
  return {
    ch: '@', name, kind: `hero:${run.cls}`, hp, maxHp,
    // the blow lands through your DEF (or MP): add the defence a dummy never had, so DEF still matters but not twice
    atk: p.magic ? 0 : blow, mag: p.magic ? blow : 0, def: s.def, res: 0, spd: s.spd,
    abil: p.magic ? ['ethereal'] : [], boss: true, art: [],
  };
}

export interface Bout {
  events: Ev[]; foes: Foe[]; rounds: number;
  won: boolean; timeout: boolean;
  /** Share of your HP left at the end (0 if you fell). */
  hpLeft: number;
  /** Share of the champion's HP you took. */
  dmg: number;
}
/** One hero against the other's champion, recorded for the arena. */
export function bout(me: Run, opp: Run, oppName: string, myName: string): Bout {
  const champ = champion(opp, oppName, magicLean(me));
  const r = cloneRun(me);
  const clsName = CLASSES.find(c => c.id === opp.cls)?.name ?? 'hero';
  const res = fight(r, true, { foes: [champ], maxRounds: DUEL_ROUNDS, intro: `The duel. ${oppName} the ${clsName} steps up to face ${myName}!` });
  const timeout = res.timedOut;
  const maxHp = heroStats(r.day, r.owned).stats.maxHp;
  for (const e of res.events) {
    if (e.kind === 'death') e.msg = timeout ? `Time! Neither of you falls in ${DUEL_ROUNDS} rounds.` : `${oppName} defeats you.`;
    if (e.kind === 'clear') e.msg = `${oppName} is beaten!`;
  }
  return {
    events: res.events, foes: res.foes, rounds: res.rounds, won: !r.dead, timeout,
    hpLeft: Math.max(0, res.hpEnd / maxHp),
    dmg: Math.min(1, res.dealt / Math.max(1, champ.hp)),
  };
}

export interface Duel {
  /** a = host's bout (host vs the guest's champion), b = the guest's. null: that side fell before the duel. */
  a: Bout | null; b: Bout | null;
  ra: Run; rb: Run;
  /** 0 host wins, 1 guest wins, -1 draw. */
  winner: 0 | 1 | -1;
  why: string;
}

/** The whole duel. Every input is shared, so both players get the same verdict. */
export function duel(date: string, A: VsSide, B: VsSide): Duel | string {
  const ra = sideRun(date, A), rb = sideRun(date, B);
  if (typeof ra === 'string') return `${A.name}: ${ra}`;
  if (typeof rb === 'string') return `${B.name}: ${rb}`;
  const okA = atDuel(ra), okB = atDuel(rb);
  const fell = (r: Run) => `fell in room ${r.room + 1}`;
  if (!okA || !okB) {
    if (okA) return { a: null, b: null, ra, rb, winner: 0, why: `${B.name} ${fell(rb)}.` };
    if (okB) return { a: null, b: null, ra, rb, winner: 1, why: `${A.name} ${fell(ra)}.` };
    // both fell: further wins, then the higher score
    const w = ra.room !== rb.room ? (ra.room > rb.room ? 0 : 1) : finalScore(ra).total !== finalScore(rb).total ? (finalScore(ra).total > finalScore(rb).total ? 0 : 1) : -1;
    return { a: null, b: null, ra, rb, winner: w, why: `Both fell: ${A.name} ${fell(ra)}, ${B.name} ${fell(rb)}.` };
  }
  const a = bout(ra, rb, B.name, A.name), b = bout(rb, ra, A.name, B.name);
  const N = [A.name, B.name];
  let winner: 0 | 1 | -1 = -1, why = '';
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  if (a.won !== b.won) { winner = a.won ? 0 : 1; why = `${N[winner]} won their bout and ${N[1 - winner]} lost theirs.`; }
  else if (a.won) {
    if (a.rounds !== b.rounds) { winner = a.rounds < b.rounds ? 0 : 1; why = `Both won their bouts. ${N[winner]} won faster: ${Math.min(a.rounds, b.rounds)} rounds to ${Math.max(a.rounds, b.rounds)}.`; }
    else if (Math.round(a.hpLeft * 1000) !== Math.round(b.hpLeft * 1000)) { winner = a.hpLeft > b.hpLeft ? 0 : 1; why = `Both won in ${a.rounds} rounds. ${N[winner]} kept more HP: ${pct(Math.max(a.hpLeft, b.hpLeft))} to ${pct(Math.min(a.hpLeft, b.hpLeft))}.`; }
    else why = 'Both won in the same rounds with the same HP left. A draw.';
  } else {
    if (a.rounds !== b.rounds) { winner = a.rounds > b.rounds ? 0 : 1; why = `Both lost their bouts. ${N[winner]} lasted longer: ${Math.max(a.rounds, b.rounds)} rounds to ${Math.min(a.rounds, b.rounds)}.`; }
    else if (Math.round(a.dmg * 1000) !== Math.round(b.dmg * 1000)) { winner = a.dmg > b.dmg ? 0 : 1; why = `Both lost in ${a.rounds} rounds. ${N[winner]} did more damage: ${pct(Math.max(a.dmg, b.dmg))} to ${pct(Math.min(a.dmg, b.dmg))}.`; }
    else why = 'Both lost in the same rounds after the same damage. A draw.';
  }
  return { a, b, ra, rb, winner, why };
}

/** One-line summary of a build for the lobby: class, level, HP. */
export function sideLine(r: Run) {
  const s = heroStats(r.day, r.owned).stats;
  return `${r.day.cls.name}, level ${levelOf(r)}, ${Math.max(0, s.maxHp - r.lost)}/${s.maxHp} HP`;
}
