// Descriptions written from what a mod actually does (its stats, triggers, spells and keystones), so the text can't drift
// from the sim. One effect per line; each trigger leads with its keyword ("Battle start:", "On attack:", "On defence:"...).
import type { Act, Fx, Mod, SpellDef, Spec, Stats, Status, Trig, Who } from './data';

const STATUS_NAME: Record<Status, string> = { burn: 'Burn', chill: 'Chill', shock: 'Shock', poison: 'Poison', bleed: 'Bleed', wet: 'Wet', oil: 'Oil', mark: 'Mark', confuse: 'Confusion', tracked: 'Tracked' };
const ADJ: Record<Status, string> = { burn: 'burning', chill: 'chilled', shock: 'shocked', poison: 'poisoned', bleed: 'bleeding', wet: 'wet', oil: 'oiled', mark: 'marked', confuse: 'confused', tracked: 'Tracked' };
const STAT_NAME: Record<string, string> = { atk: 'ATK', def: 'DEF', mag: 'MAG', spd: 'SPD', maxHp: 'HP', maxMp: 'MP', rest: 'Rest' };

/** Keystone rules, in the fewest words. */
export const SPEC_TEXT: Record<Spec, string> = {
  piggy: '+1 ATK per 6 unspent gold', tome: '+1 MAG per 3 unspent XP', glass: '1.6x damage dealt\n-40% max HP',
  bloodmagic: 'Out of MP: spells cost 2 HP per MP', overflow: 'Overheal becomes barrier', bash: 'Barrier hits back for what it soaks',
  echo: 'Every 3rd spell casts twice', pyro: 'Burn never fades', hydra: 'Heal half of all Poison damage', domino: '+1% damage per 1% HP missing',
  snowball: 'Hits deal +3 per Chill on the target', luckycat: 'Crits find gold', ouro: 'Rotation loop: regain half your MP',
  prism: 'On cast: Burn 2, Chill 2 or Shock 2 (one per room, in turn)', hourglass: 'Battle start: take a free turn',
  contagion: "On kill: the foe's conditions spread to all", alchemy: '2x reaction damage', mirror: 'Reflect all spell damage taken',
  frostbite: 'Frozen foes take +1x more (3x at base)', chain: 'Shock used by a hit: half jumps to the next foe', venomblood: '2x Poison damage',
  stormheart: 'Conduct hits every foe, wet or not', leech: 'Heal all Bleed damage foes take', tidal: 'Wet foes take +20% damage',
  hoard: '', martyr: '', pack: 'Pets act twice', kiln: '2x Burn applied', grudge: '', focus: '', spite: '', sage: '+1 stack on every condition you apply',
  exsang: 'On attack: a bleeding foe takes all its Bleed at once, 3 per stack', deadeye: 'Always attack the strongest foe\n1.3x damage to it',
  exploit: '+8% damage per different condition on the foe', combo: 'Each hit in a row on one foe: +25% more', headsman: 'Execute below 30% HP\n0.7x damage to foes above 50% HP',
  backwash: 'On defence: your conditions jump to the attacker', overcharge: '2x spell damage\n2x spell MP cost', wild: '2x spell damage\nYour weapon hits heal foes',
  bloodmoon: 'Bleed never fades', twin: 'First spell each battle casts twice', opener: 'First hit each battle: 3x damage', fallen: '',
};

const num = (x: number) => +x.toFixed(2);
const ord = (n: number) => `${n}${n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : n % 10 === 1 && n % 100 !== 11 ? 'st' : 'th'}`;
const sign = (n: number) => (n >= 0 ? `+${num(n)}` : `${num(n)}`);

/** Stat lines: plain numbers on one line, rules (regen, lifesteal...) one per line. */
export function statLines(st: Partial<Stats> = {}): string[] {
  const flat: string[] = [], rules: string[] = [];
  for (const [k, v] of Object.entries(st) as [keyof Stats, number][]) {
    if (!v) continue;
    switch (k) {
      case 'atk': case 'def': case 'mag': case 'spd': case 'maxHp': case 'maxMp': case 'rest': flat.push(`${sign(v)} ${STAT_NAME[k]}`); break;
      case 'crit': flat.push(`${sign(v)} Crit`); break;
      case 'evade': flat.push(`${sign(v)} Evade`); break;
      case 'critMult': flat.push(`${sign(Math.round(v * 100))}% crit damage`); break;
      case 'lifesteal': flat.push(`${Math.round(v * 100)}% Lifesteal`); break;
      case 'thorns': flat.push(`Reflect ${Math.round(v * 100)}%`); break;
      case 'splash': flat.push(`${Math.round(v * 100)}% Splash`); break;
      case 'regen': rules.push(`Each turn: heal ${v}`); break;
      case 'mpRegen': rules.push(`Each turn: +${v} MP`); break;
      case 'potions': rules.push(v > 1 ? `${v} potions: heal 50% below 30% HP` : 'Potion: heal 50% below 30% HP'); break;
      case 'revives': rules.push(v > 1 ? `Revive ${v} times at 50% HP` : 'Revive once at 50% HP'); break;
      case 'opener': rules.push(`Battle start: ${v} dmg to all`); break;
      case 'execute': rules.push(`Execute below ${Math.round(v * 100)}% HP`); break;
      case 'rage': rules.push(`Below 50% HP: ${num(1 + v)}x ATK`); break;
    }
  }
  return [...(flat.length ? [flat.join(', ')] : []), ...rules];
}

const SRC: Record<string, (x: number) => string> = {
  flat: x => `${num(x)}`, atk: x => `${num(x)}x ATK`, mag: x => `${num(x)}x MAG`, def: x => `${num(x)}x DEF`, maxHp: x => `${Math.round(x * 100)}% max HP`,
  spd: x => `${num(x)}x SPD`, gold: x => (x === 1 ? '1 per unspent gold' : `${num(x)} per unspent gold`), xp: x => `${num(x)} per unspent XP`,
  barrier: x => `${num(x)}x barrier`, missing: x => `${Math.round(x * 100)}% of missing HP`, mp: x => (x === 1 ? '1 per MP left' : `${num(x)} per MP left`),
  amt: x => `${Math.round(x * 100)}% of the damage`, spells: () => '',
};
/** Who an act lands on, given what set it off ('target' means the trigger's own foe). */
function whom(to: Who | undefined, on: Trig | 'spell'): string {
  switch (to ?? 'target') {
    case 'all': return ' to all';
    case 'others': return ' to the rest';
    case 'lowest': return ' to weakest';
    case 'highest': return ' to strongest';
    default:
      return on === 'hurt' || on === 'block' || on === 'evade' ? ' to attacker' : on === 'start' ? ' to strongest' : on === 'turn' || on === 'kill' || on === 'low' || on === 'clear' || on === 'loop' ? ' to weakest' : '';
  }
}
/** One act, without its target. undefined: an act with no words of its own. */
function actText(a: Act, on: Trig | 'spell', start = false, boost = 1.6, turns = 5): string | undefined {
  switch (a.k) {
    case 'st': {
      const n = a.n + (a.mag ? 0 : 0);
      return a.mag ? `${STATUS_NAME[a.s]} ${num(a.mag)}x MAG` : `${STATUS_NAME[a.s]} ${n}`;
    }
    case 'dmg': {
      if (a.src === 'spells') return '0.6x MAG per spell you know';
      if (a.src === 'amt') return `${Math.round(a.x * 100)}% of damage taken${(a.to ?? 'target') === 'target' && on === 'hurt' ? ' back' : ''}`;
      let t = a.src === 'flat' ? `${num(a.x)} dmg` : a.src === 'gold' ? `${num(a.x)} dmg per unspent gold` : a.src === 'mp' ? `${num(a.x)} dmg per MP left`
        : a.src === 'missing' ? `${Math.round(a.x * 100)}% of missing HP as dmg` : SRC[a.src](a.x);
      if (a.per) t += ` +${a.pn} per ${STATUS_NAME[a.per]}`;
      return t;
    }
    case 'heal': return `heal ${SRC[a.src](a.x)}`;
    case 'bar': return a.src === 'flat' ? `${num(a.x)} barrier` : `${SRC[a.src](a.x)} barrier`;
    case 'mp': return a.n ? `+${a.n} MP` : undefined;
    case 'spendmp': return 'spend all MP';
    case 'buff': return start ? `${sign(Math.ceil(a.n * boost))} ${STAT_NAME[a.stat]} for ${turns} turns` : `${sign(a.n)} ${STAT_NAME[a.stat]}`;
    case 'gold': return `${sign(a.n)} gold`;
    case 'self': return a.s === 'tracked' ? 'you are Tracked' : `${STATUS_NAME[a.s]} ${a.n} on you`;
    case 'weaken': return `-${a.n} ${STAT_NAME[a.stat]}`;
    case 'delay': return a.n >= 100 ? 'push back a whole turn' : a.n >= 50 ? 'push back half a turn' : 'push back a third of a turn';
    case 'cure': return `cure ${a.n} of your conditions`;
    case 'spell': return `cast ${a.sp}`;
    case 'freeze': case 'blind': return undefined;
    case 'detonate': return `${num(a.x)} dmg per ${STATUS_NAME[a.s]}`;
    case 'pay': return `pay ${Math.round(a.x * 100)}% max HP`;
  }
}
const aimed = (a: Act) => a.k === 'st' || a.k === 'dmg' || a.k === 'weaken' || a.k === 'delay' || a.k === 'freeze' || a.k === 'blind' || a.k === 'detonate';

/** Acts in order, grouped by target: "3 dmg, Burn 2 to weakest, heal 2". */
export function actsText(acts: Act[], on: Trig | 'spell', start = false): string {
  const out: string[] = [];
  let group: string[] = [], to: string | null = null;
  const close = () => { if (group.length) out.push(group.join(', ') + (to ?? '')); group = []; to = null; };
  for (let i = 0; i < acts.length; i++) {
    const a = acts[i];
    if (a.k === 'heal' && acts[i + 1]?.k === 'heal') { // Heal: "heal 3x MAG + 10"
      const b = acts[++i] as Extract<Act, { k: 'heal' }>;
      close(); out.push(`${actText(a, on)} + ${SRC[b.src](b.x)}`); continue;
    }
    // verbs that name their own target: "Freeze strongest", "Track all"
    if (a.k === 'freeze' || a.k === 'blind' || (a.k === 'st' && a.s === 'tracked')) {
      close(); const w = whom(a.to, on).replace(/^ to /, ' ').replace(' the rest', ' the others');
      out.push(`${a.k === 'freeze' ? 'Freeze' : a.k === 'blind' ? 'Blind' : 'Track'}${w || ' it'}`); continue;
    }
    // battle-start buffs share one "for 5 turns"; conditions on you share one "on you"
    if ((a.k === 'buff' && start) || a.k === 'self') {
      const run: Act[] = [a];
      while (acts[i + 1]?.k === a.k && !(a.k === 'self' && (acts[i + 1] as { s: string }).s === 'tracked') && !(a.k === 'self' && a.s === 'tracked')) run.push(acts[++i]);
      close();
      if (a.k === 'buff') out.push(run.map(b => { const x = b as Extract<Act, { k: 'buff' }>; return `${sign(Math.ceil(x.n * 1.6))} ${STAT_NAME[x.stat]}`; }).join(', ') + ' for 5 turns');
      else out.push(run.length > 1 ? run.map(b => { const x = b as Extract<Act, { k: 'self' }>; return `${STATUS_NAME[x.s]} ${x.n}`; }).join(', ') + ' on you' : actText(a, on)!);
      continue;
    }
    const t = actText(a, on, start);
    if (!t) continue;
    if (aimed(a)) {
      const w = a.k === 'dmg' && a.src === 'amt' && (on === 'hurt') && (a.to ?? 'target') === 'target' ? '' : whom((a as { to?: Who }).to, on);
      if (to !== null && to !== w) close();
      const last = group[group.length - 1], rep = last && /^(.*) x(\d+)$/.exec(last);
      if (last === t) group[group.length - 1] = `${t} x2`; else if (rep && rep[1] === t) group[group.length - 1] = `${t} x${+rep[2] + 1}`; else group.push(t);
      to = w;
      if (a.k === 'dmg' && a.drain) { close(); out.push(a.drain === 1 ? 'heal the damage' : `heal ${Math.round(a.drain * 100)}% of it`); }
    } else { close(); out.push(t); }
  }
  close();
  // repeated identical parts read as a count ("0.65x MAG to weakest, x3")
  const merged: string[] = [];
  for (const p of out) { const last = merged[merged.length - 1]; const m = last && /^(.*) x(\d+)$/.exec(last); if (m && m[1] === p) merged[merged.length - 1] = `${p} x${+m[2] + 1}`; else if (last === p) merged[merged.length - 1] = `${p} x2`; else merged.push(p); }
  return merged.join(', ');
}

const TRIG: Record<Trig, string> = {
  start: 'Battle start', turn: 'Each turn', hit: 'On attack', crit: 'On crit', cast: 'On cast', kill: 'On kill', hurt: 'On defence', block: 'On block',
  evade: 'On evade', react: 'On reaction', low: 'Below 50% HP (once)', clear: 'Room clear', loop: 'Rotation loop',
};
const EVERY: Partial<Record<Trig, string>> = { turn: 'turn', hit: 'attack', cast: 'cast', react: 'reaction', hurt: 'defence', kill: 'kill', block: 'block', evade: 'evade', crit: 'crit' };
/** The keyword that opens an effect line. */
export function trigText(fx: Fx): string {
  if (fx.n && EVERY[fx.on]) return `Every ${ord(fx.n)} ${EVERY[fx.on]}`;
  if (fx.if) {
    if (fx.on === 'hit') return `On ${STATUS_NAME[fx.if]}`;
    if (fx.on === 'kill') return `On kill (${ADJ[fx.if]})`;
  }
  return TRIG[fx.on];
}
export function fxLine(fx: Fx): string {
  // "1.4x ATK on burning foes": a hit's bonus damage against a condition
  if (fx.if && fx.on === 'hit' && fx.do.length === 1 && fx.do[0].k === 'dmg' && fx.do[0].src === 'atk' && (fx.do[0].to ?? 'target') === 'target')
    return `${num(1 + fx.do[0].x)}x ATK on ${ADJ[fx.if]} foes`;
  // On crit: an extra blow
  if (fx.on === 'crit' && fx.do.length === 1 && fx.do[0].k === 'dmg' && fx.do[0].src === 'atk' && (fx.do[0].to ?? 'target') === 'target')
    return `Crits attack again for ${num(fx.do[0].x)}x ATK`;
  const body = actsText(fx.do, fx.on, fx.on === 'start');
  return `${fx.say ? `${trigText(fx)} (pet)` : trigText(fx)}: ${body}`;
}

export function spellLines(sp: SpellDef, mp: number): string[] {
  const t = sp.acts ? actsText(sp.acts, 'spell') : sp.desc ?? '';
  return [`Spell (${mp} MP)`, t[0]?.toUpperCase() + t.slice(1)];
}

/** Every line of a mod's description. Extra lines for flags the sim handles directly. */
export function describe(m: Mod, spells: Record<string, SpellDef>, mpOf: (n: number) => number): string {
  const lines: string[] = [];
  const sp = m.flags?.find(f => f.startsWith('sp:'))?.slice(3);
  if (sp && spells[sp]) lines.push(...spellLines(spells[sp], mpOf(spells[sp].mp)));
  lines.push(...statLines(m.stats));
  let op = m.stats?.opener ? lines.findIndex(l => l === `Battle start: ${m.stats!.opener} dmg to all`) : -1;
  for (const f of m.flags ?? []) {
    if (f === 'firstStrike') lines.push('Always act first');
    else if (f === 'secondWind') lines.push('Below 25% HP (once): heal 50%');
    else if (f === 'lastStand') lines.push('Each battle: survive one lethal blow at 1 HP');
    else if (f === 'ward') lines.push('Each battle: Block the first 3 blows');
    else if (f === 'powerStrike') lines.push('Every 3rd attack: 3x damage');
  }
  for (let fx of m.fx ?? []) {
    if (fx.on === 'loop' && fx.do.every(a => a.k === 'mp' && !a.n)) continue;
    // an opener stat and a battle-start effect read as one line
    if (op >= 0 && fx.on === 'start' && !fx.n && !fx.say) { fx = { ...fx, do: [{ k: 'dmg', src: 'flat', x: m.stats!.opener!, to: 'all' }, ...fx.do] }; lines.splice(op, 1); op = -1; }
    lines.push(fxLine(fx));
  }
  for (const s of m.spec ?? []) if (SPEC_TEXT[s]) lines.push(...SPEC_TEXT[s].split('\n'));
  return lines.filter(Boolean).join('\n');
}
