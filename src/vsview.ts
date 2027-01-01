// Vs mode: what each player sees of a fight. Each hero's battle (src/sim.ts) records only its own side, so both are
// written to one shared tape, in the order things happened, and each player gets that tape from their own chair: the other
// hero's spells, heals, buffs, pets and skeletons as well as their own. Presentation only: it never changes a fight.
import type { Ev } from './sim';

/** Stand-in for the other hero's name inside a battle's messages, swapped for a name or "you" here. */
export const THEM = '\u0001';
const HERO = '\u0002';

/** One hero at a moment in the fight. fs: conditions they have put on the other hero; hs: their own badges. */
export interface Snap { hp: number; maxHp: number; mp: number; maxMp: number; fs: string; hs: string; al?: string }
export interface TapeRow {
  x: 0 | 1;      // whose battle recorded it
  e: Ev;
  o?: Snap;      // the other hero at that moment
  blow: number;  // > 0: a blow landing on x (or blocked, or evaded)
  by?: Ev;       // ...and the other hero's own record of that blow: what they hit with
}
export interface Tape { rows: TapeRow[]; blows: number }

/** he/she/it form of a verb: cast > casts, catch > catches. */
const third = (v: string) => (/(s|sh|ch|x|z)$/.test(v) ? v + 'es' : /[^aeiou]y$/.test(v) ? v.slice(0, -1) + 'ies' : v + 's');
const base = (v: string) => (v === 'is' ? 'are' : v === 'has' ? 'have' : /(sh|ch|x|ss)es$/.test(v) ? v.slice(0, -2) : v.replace(/s$/, ''));
/** A hero's own message ("You cast Hex.") as the other player reads it ("Ada casts Hex."). */
function retell(e: Ev, me: string): string {
  if (!e.msg) return '';
  let t = e.msg
    .replace(/\bYou (critically )?(\w+)/g, (_, adv, v) => `${HERO} ${adv ?? ''}${third(v)}`)
    .replace(/\byou (rise|pay|act)\b/g, (_, v) => `${HERO} ${third(v)}`).replace('you lose your turn', 'they lose their turn')
    .replace(/\b[Yy]our\b/g, `${HERO}'s`).replace(/\byou\b/g, HERO)
    .replace(new RegExp(`${THEM}'s`, 'g'), 'your')
    .replace(new RegExp(`${THEM} (can't|\\w+s)\\b`, 'g'), (_, v) => `you ${v === "can't" ? v : base(v)}`)
    .replace('and hits itself', 'and hit yourself').replace(`the oiled ${THEM}`, 'your oil').replace(new RegExp(THEM, 'g'), 'you');
  // "Thorn Ring: +3 DEF." says nothing of whose it is
  if (!t.includes(HERO) && !['react', 'dot', 'hit', 'miss'].includes(e.kind)) t = `${HERO}: ${t}`;
  const first = t.indexOf(HERO) + 1; // named once, then "them"
  t = t.slice(0, first) + t.slice(first).replace(new RegExp(`${HERO}'s`, 'g'), 'their').replace(new RegExp(HERO, 'g'), 'them');
  return t.replace(/(^|[.!] )([a-z])/g, (_, a, c) => a + c.toUpperCase()).replace(new RegExp(HERO, 'g'), () => me);
}

/** The fight as player v sees it. */
export function seenBy(v: 0 | 1, tape: Tape, names: string[]): Ev[] {
  const them = names[1 - v], out: Ev[] = [];
  const own = (e: Ev) => e.msg.replace('hits itself', 'hits themselves').replace(new RegExp(THEM, 'g'), () => them);
  const flip = (i: number) => (i === -1 ? 0 : -1); // "every foe" (-2) is just you
  for (const { x, e, o, by } of tape.rows) {
    if (x !== v && (e.kind === 'room' || e.kind === 'kill' || e.kind === 'clear' || e.kind === 'death')) continue;
    const here: Snap = { hp: e.hp, maxHp: e.maxHp, mp: e.mp, maxMp: e.maxMp, fs: e.fs?.[0] ?? '', hs: e.hs ?? '', al: e.al };
    const mine = x === v ? here : o, its = x === v ? o : here;
    // A blow both battles recorded: one that landed is told by whoever struck it (spell, crit, pet...), one that was
    // stopped by whoever stopped it.
    const told = by && e.kind === 'hit' ? by : e, teller = told === e ? x : 1 - x;
    const how = by ?? e, doer = by ? 1 - x : x; // what it was done with, and by whom
    let msg = teller === v ? own(told) : retell(told, them);
    if (told !== e) {
      if (told.amt !== e.amt) msg = msg.replace(new RegExp(`\\b${told.amt}\\b(?=[^0-9]*$)`), String(e.amt));
      if (e.msg.includes('You refuse to fall!')) msg += x === v ? ' You refuse to fall!' : ` ${them} refuses to fall!`;
    }
    const ev: Ev = {
      kind: told.kind, msg, room: e.room,
      hp: mine?.hp ?? e.hp, maxHp: mine?.maxHp ?? e.maxHp, mp: mine?.mp ?? e.mp, maxMp: mine?.maxMp ?? e.maxMp,
      foes: [its?.hp ?? e.foes[0]],
      actor: teller === v ? told.actor : flip(told.actor), target: teller === v ? told.target : flip(told.target),
      amt: e.amt, magic: how.magic, el: told.el, sp: how.sp, refl: how.refl,
      fs: [mine?.fs ?? ''], hs: mine?.hs ?? '', al: mine?.al,
      foe: { hs: its?.hs ?? '', on: its?.fs ?? '', al: its?.al, how: by && told === e ? by.kind : undefined },
    };
    if (doer === v) { ev.ally = how.ally; ev.pet = how.pet; } else { ev.foe!.ally = how.ally; ev.foe!.pet = how.pet; }
    out.push(ev);
  }
  return out;
}
