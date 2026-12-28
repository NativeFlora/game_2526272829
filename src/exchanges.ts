// A fight retold as one exchange per foe: what each death cost and healed, cut from the real battle's events.
// Used by the clip generator's staging (cinematic() in src/main.ts); never touches the sim.
import type { Ev, Foe } from './sim';

export interface Exchange {
  kills: number[];     // who dies at the end of it: usually one; several if a single blow took them; none while a boss hangs on or the hero dies
  foe: number;         // the foe that strikes the hero, or -1 if none did
  parry: '' | 'Dodged' | 'Blocked'; // its blow did nothing
  down: number; up: number; // health the hero lost and got back
  low: number;         // the hero's lowest health in it
  revived: boolean;    // the hero fell and got up again
  by: 'weapon' | 'spell' | 'ally' | 'pet' | 'thorns' | 'status' | ''; // the blow that decides it ('' if the hero's side did nothing)
  sp: string; ally: number; pet: string; el: string; crit: boolean;
  spells: string[];    // every spell the hero cast, the deciding one first
  shots: [string, boolean][]; // the ones aimed at foes, and whether each struck them all
  dealt: number;       // damage done to all foes
  adds: Foe[];         // foes that joined
  end: Ev;             // how things stand after it
  lost: boolean;       // the hero dies here
}

const BLOWS = ['hit', 'crit', 'cast', 'spell', 'dot', 'react'];
const BOSS_CUTS = [2 / 3, 1 / 3]; // a boss falls in three exchanges, not one

export function exchanges(events: Ev[], foes: Foe[]): Exchange[] {
  const cuts: Ev[][] = [], boss = foes[0].boss ? foes[0].maxHp : 0;
  let seg: Ev[] = [], stage = 0;
  const hurts = (es: Ev[]) => es.some(e => BLOWS.includes(e.kind) && (e.target >= 0 || e.target === -2));
  for (const e of events) {
    if (e.kind === 'room' || e.kind === 'clear') continue;
    seg.push(e);
    if (e.kind === 'kill') {
      // foes that drop to the same blow drop together
      if (cuts.length && !hurts(seg) && !seg.some(x => x.add)) cuts[cuts.length - 1].push(...seg); else cuts.push(seg);
      seg = [];
    } else if (boss && stage < BOSS_CUTS.length && e.foes[0] > 0 && e.foes[0] <= boss * BOSS_CUTS[stage]) {
      while (stage < BOSS_CUTS.length && e.foes[0] <= boss * BOSS_CUTS[stage]) stage++;
      cuts.push(seg); seg = [];
    }
  }
  if (seg.length && (seg.some(e => e.kind === 'death') || !cuts.length)) cuts.push(seg);
  else if (seg.length) cuts[cuts.length - 1].push(...seg); // healing after the last kill

  let hp = events[0].hp, was = foes.map((_, i) => events[0].foes[i]);
  return cuts.map(es => {
    const end = es[es.length - 1], kills = es.filter(e => e.kind === 'kill').map(e => e.target);
    let down = 0, up = 0, low = hp;
    for (const e of es) { const d = e.hp - hp; if (d < 0) down -= d; else up += d; hp = e.hp; low = Math.min(low, hp); }
    // the foe that dies is the one that fights back, if it did; else whoever hurt most
    const theirs = es.filter(e => e.actor >= 0 && e.target === -1 && e.ally === undefined && ['hit', 'crit', 'cast', 'spell', 'miss', 'block'].includes(e.kind));
    const hurt = new Map<number, number>();
    theirs.forEach(e => hurt.set(e.actor, (hurt.get(e.actor) ?? 0) + (e.kind === 'miss' || e.kind === 'block' ? 0 : e.amt)));
    const foe = [...hurt].sort((a, b) => +kills.includes(b[0]) - +kills.includes(a[0]) || b[1] - a[1])[0]?.[0] ?? -1;
    const parry = down || foe < 0 ? '' : theirs.some(e => e.kind === 'miss') ? 'Dodged' : 'Blocked';
    // the deciding blow: what killed, or whatever landed last
    const ours = es.filter(e => BLOWS.includes(e.kind) && (e.target === -2 || (e.target >= 0 && e.actor !== e.target) || (e.target >= 0 && ['dot', 'react'].includes(e.kind))));
    const at = es.findIndex(e => e.kind === 'kill'), before = at < 0 ? es : es.slice(0, at);
    const mine = ours.filter(e => e.actor === -1 && e.ally === undefined && !e.pet && !e.refl && e.kind !== 'dot' && e.kind !== 'react');
    const last = [...before].reverse().find(e => ours.includes(e) && (at < 0 || e.target === -2 || e.target === es[at].target)) ?? ours[ours.length - 1];
    // a burn or a reaction finishes what the hero started, so the hero's own blow stands in for it
    const own = last && (last.kind === 'dot' || last.kind === 'react') ? mine[mine.length - 1] ?? last : last;
    const by = !own ? '' : own.ally !== undefined ? 'ally' : own.pet ? 'pet' : own.refl ? 'thorns' : own.kind === 'dot' || own.kind === 'react' ? 'status' : own.sp ? 'spell' : 'weapon';
    const cast = es.filter(e => e.actor === -1 && e.sp && !e.pet && e.ally === undefined).map(e => e.sp!), sp = by === 'spell' ? own!.sp! : '';
    const shots = new Map<string, boolean>();
    for (const e of es) if (e.actor === -1 && e.sp && !e.pet && e.target !== -1 && e.ally === undefined) shots.set(e.sp, !!shots.get(e.sp) || e.target === -2);
    const now = end.foes.map((x, i) => Math.max(0, x)), adds = es.flatMap(e => (e.add ? [e.add] : []));
    adds.forEach(f => was.push(f.maxHp));
    const dealt = Math.max(last?.amt ?? 0, now.reduce((n, x, i) => n + Math.max(0, (was[i] ?? x) - x), 0));
    was = now;
    return { kills, foe, parry, down, up, low: Math.max(0, low), revived: es.some(e => e.kind === 'revive'), by, sp, ally: own?.ally ?? -1, pet: own?.pet ?? '', el: own?.el ?? '',
      crit: own?.kind === 'crit', spells: [...new Set(sp ? [sp, ...cast] : cast)], shots: [...shots].slice(0, 2), dealt, adds, end, lost: end.kind === 'death' } as Exchange;
  });
}
