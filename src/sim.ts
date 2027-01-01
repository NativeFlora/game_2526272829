import { seenBy, THEM, Snap, Tape } from './vsview';
import {
  BASE, BOSSES, ITEMS, MONSTERS, SHOP_SIZE, SKILLS, BUDGET, DAILY_ROOMS, BOSS_NAMES, BOSS_EPITHETS, PRICE_SWING, SPELLS, SCORE,
  CLASSES, THEMES, MINIONS, purse, procs, Mod, Stats, Flag, MonsterType, Ability, Spell, HeroClass, Fx, Spec, Status, Act, Who, Src,
  spellMp, FoeStat, REACTIONS, BOSS_HEX, ELITE_TRAITS, THEMES as THEME_OF, MONSTERS as MONSTER_LIST, MINIONS as MINION_LIST, HARD_FROM, HeroCond, DOT_POWER, MP_PER_DMG, START_BOOST, START_TURNS,
} from './data';
import { DIFF, DIFF_BASE } from './difficulty';
import { PETS } from './content';
import { BOONS, levelCost, levelGain, Offer, offersAt, npcAt } from './npc';
import { seedOf, mulberry32, rint, shuffle, Rng } from './rng';

export interface Build { items: string[]; skills: string[]; boons?: string[]; npc?: string[]; lv?: number }
export interface Shop { items: Mod[]; skills: Mod[] }
export interface Day {
  date: string; shop: Shop; price: Record<string, number>; base: Stats;
  boss: MonsterType; bossName: string; diff: number[]; cls: HeroClass; classes: HeroClass[];
}

/** Monster strength multipliers: rooms 1-4, boss toughness (index 4) and boss damage (index 5), used when a day has no calibrated entry. */
const BY_ID = new Map<string, Mod>();
export const modById = (id: string) => {
  if (!BY_ID.size) [...ITEMS, ...SKILLS, ...BOONS].forEach(m => BY_ID.set(m.id, m));
  return BY_ID.get(id)!;
};
/** Spells cast in this order, one per turn, looping (mage's Missile first, then in the order bought). */

export function rotationOf(d: Day, owned: Build): Spell[] {
  const sp = [...owned.skills, ...owned.items].map(id => modById(id).flags?.find(f => f.startsWith('sp:'))?.slice(3)).filter((x): x is string => !!x);
  const cls = (d.cls.flags ?? []).filter(f => f.startsWith('sp:')).map(f => f.slice(3)).filter(x => !sp.includes(x));
  return [...cls, ...sp];
}

/** Difficulty eased on top of the calibrated curves (difficulty.ts): rooms 1-4 monster strength, boss toughness and damage. */
export const EASE = { rooms: 1, boss: 0.7 };
/** No starting-shop item costs more than the starting gold, after the price swing. */
export const SHOP_CAP = 120;
export function day(date: string, diff?: number[]): Day {
  const r = mulberry32(seedOf(date + ':day'));
  // a fully random shop, with two safety nets: no weapon or no armour rolled -> a cheap one takes the first slot(s);
  // no damage spell rolled -> one takes the last non-spell skill slot
  const cheapest = (ok: (m: Mod) => boolean) => ITEMS.filter(m => ok(m) && !m.id.startsWith('w_')).sort((a, b) => a.cost - b.cost || (a.id < b.id ? -1 : 1)).slice(0, STARTER);
  const isWpn = (m: Mod) => (m.stats?.atk ?? 0) >= 5, isArm = (m: Mod) => (m.stats?.def ?? 0) >= 4;
  const wpn0 = cheapest(isWpn), arm0 = cheapest(isArm);
  const pickW = wpn0[Math.floor(r() * wpn0.length)], pickA = arm0[Math.floor(r() * arm0.length)];
  const rolled = shuffle(r, ITEMS).slice(0, SHOP_SIZE.items);
  const starters = [...(rolled.some(isWpn) ? [] : [pickW]), ...(rolled.some(isArm) ? [] : [pickA])];
  const items = rolled.slice();
  for (let k = 0; k < starters.length; k++) { const j = items.map(m => isWpn(m) || isArm(m)).lastIndexOf(false); items.splice(j < 0 ? items.length - 1 : j, 1); } // make room, keeping rolled gear
  items.sort((a, b) => a.cost - b.cost);
  const deck = shuffle(r, SKILLS);
  const skills = deck.slice(0, SHOP_SIZE.skills);
  if (!skills.some(isDmgSpell)) {
    const m = deck.slice(SHOP_SIZE.skills).find(isDmgSpell), j = skills.map(isSpell).lastIndexOf(false);
    if (m && j >= 0) skills[j] = m;
  }
  skills.sort((a, b) => a.cost - b.cost);
  const price: Record<string, number> = {};
  for (const m of [...starters, ...items, ...skills]) price[m.id] = Math.max(1, Math.round(m.cost * (1 + PRICE_SWING * (2 * r() - 1))));
  // weapons (ATK gear) are always priced in order of strength: more ATK costs strictly more
  const wpn = items.filter(m => (m.stats?.atk ?? 0) > 0);
  const byPower = [...wpn].sort((a, b) => (a.stats!.atk! - b.stats!.atk!) || (a.cost - b.cost));
  const ps = wpn.map(m => price[m.id]).sort((a, b) => a - b);
  byPower.forEach((m, i) => { const prev = i ? byPower[i - 1] : null; let p = ps[i]; if (prev) p = Math.max(p, price[prev.id] + (prev.stats!.atk! === m.stats!.atk! && prev.cost === m.cost ? 0 : 1)); price[m.id] = p; });
  for (const m of [...starters, ...items]) price[m.id] = Math.min(SHOP_CAP, price[m.id]); // the dearest gear is always affordable
  items.sort((a, b) => price[a.id] - price[b.id]);
  items.unshift(...starters);
  skills.sort((a, b) => price[a.id] - price[b.id]);
  // rolled in this order so every day's seed stays the same; the old RES roll now comes as 2 MP per point (heroes and foes have no RES)
  const maxHp = rint(r, 36, 46), maxMp = rint(r, 10, 20), atk = rint(r, 5, 7), def = rint(r, 2, 4), mag = rint(r, 3, 7), res = rint(r, 0, 2);
  const base: Stats = { ...BASE, maxHp, maxMp: maxMp + 2 * res, atk, def, mag, spd: rint(r, 8, 12), crit: rint(r, 0, 1), evade: rint(r, 0, 1) };
  const boss = BOSSES[rint(r, 0, BOSSES.length - 1)];
  const bossName = `${BOSS_NAMES[rint(r, 0, BOSS_NAMES.length - 1)]} ${BOSS_EPITHETS[rint(r, 0, BOSS_EPITHETS.length - 1)]}`;
  base.rest = rint(r, 2, 6);
  const classes = shuffle(r, CLASSES).slice(0, 3);
  return { date, shop: { items, skills }, price, base, boss, bossName, cls: classes[0], classes, diff: diff ? [...diff] : (DIFF[boss.name] ?? DIFF_BASE).map((x, i) => x * (i < 4 ? EASE.rooms : EASE.boss)) };
}
/** The day as played by one class: the class's stat lean is added to the base spread. */
export function withClass(d: Day, id?: string): Day {
  const cls = CLASSES.find(c => c.id === id) ?? d.classes[0];
  const base = { ...d.base };
  for (const [k, v] of Object.entries(cls.stats)) (base as any)[k] += v as number;
  return { ...d, cls, base };
}

export interface HeroFx { fx: Fx; src: string; pet: boolean; count: number; id: string }
export function heroStats(d: Day, owned: Build): { stats: Stats; flags: Set<Flag>; fx: HeroFx[]; spec: Set<Spec> } {
  const stats = { ...d.base };
  const flags = new Set<Flag>();
  const fx: HeroFx[] = [];
  const spec = new Set<Spec>();
  d.cls.flags?.forEach(f => flags.add(f));
  d.cls.fx?.forEach(f => fx.push({ fx: f, src: d.cls.ability, pet: !!f.say, count: 0, id: `cls:${d.cls.id}` }));
  d.cls.spec?.forEach(x => spec.add(x));
  for (const m of [...owned.items, ...owned.skills, ...(owned.boons ?? [])].map(modById)) {
    const lv = /^lv\d+$/.test(m.id) ? levelGain(+m.id.slice(2), d.cls) : m.stats; // levels grow by class
    for (const [k, v] of Object.entries(lv ?? {})) (stats as any)[k] += v as number;
    m.flags?.forEach(f => flags.add(f));
    m.fx?.forEach(f => fx.push({ fx: f, src: m.name, pet: !!f.say, count: 0, id: m.id }));
    m.spec?.forEach(x => spec.add(x));
  }
  if (spec.has('glass')) stats.maxHp = Math.round(stats.maxHp * 0.6);
  stats.maxHp = Math.max(5, stats.maxHp);
  stats.spd = Math.max(1, stats.spd);
  return { stats, flags, fx, spec };
}

export interface Foe {
  ch: string; name: string; hp: number; maxHp: number; atk: number; def: number; mag: number; spd: number;
  abil: Ability[]; boss: boolean; art: string[]; kind: string;
  /** Elite: tougher, and its hits leave this condition on you. */
  elite?: [HeroCond, number];
  /** Its edge (see EDGE). */
  edge?: Edge;
  /** Speedy: hits batter your armour. */
  fast?: boolean;
  /** The spell it casts every 3rd turn (foes that cast), rolled from the day's seed. */
  spell?: FoeSpell;
}

const BOSS_THREAT = 1250;
/** Infinite-mode foe growth per room past room 5: the measured hero power growth per room plus 10 points (scripts/infinite.ts). */
export const INF_GROWTH = 1.24;
/** Test hook: scales every foe's HP and damage (balance scripts measure hero power with it). Always 1 in the game. */
let probe = 1;
export const setProbe = (k: number) => { probe = k; };

/** Foe spells: what a caster throws every 3rd turn. [name, x MAG, what it leaves on you, verb] */
export type FoeSpell = 'bolt' | 'fireball' | 'frostbolt' | 'venom' | 'thunder' | 'hex' | 'leech' | 'grease';
export const FOE_SPELLS: Record<FoeSpell, { name: string; x: number; leaves?: [HeroCond | 'oil', number]; heal?: number; verb: string }> = {
  bolt: { name: 'Magic Bolt', x: 1.6, verb: 'blasts' },
  fireball: { name: 'Fireball', x: 1.1, leaves: ['burn', 3], verb: 'hurls a fireball at' },
  frostbolt: { name: 'Frostbolt', x: 1.2, leaves: ['chill', 3], verb: 'hurls a frostbolt at' },
  venom: { name: 'Venom Spit', x: 1, leaves: ['poison', 3], verb: 'spits venom at' },
  thunder: { name: 'Thunder', x: 1.2, leaves: ['shock', 2], verb: 'calls thunder on' },
  hex: { name: 'Hex', x: 1.2, leaves: ['mark', 1], verb: 'hexes' },
  leech: { name: 'Life Leech', x: 1.3, heal: 0.6, verb: 'leeches' },
  grease: { name: 'Grease', x: 1, leaves: ['oil', 3], verb: 'greases' },
};
/** A caster's spell: fixed by the day, room and slot, so every player meets the same one. */
export const foeSpellFor = (date: string, n: number, i: number): FoeSpell => {
  const k = Object.keys(FOE_SPELLS) as FoeSpell[];
  return k[Math.floor(mulberry32(seedOf(`${date}:room:${n}:spell:${i}`))() * k.length)];
};
export function roomFoes(d: Day, n: number): Foe[] {
  const r = mulberry32(seedOf(`${d.date}:room:${n}`));
  // rooms 1-5 use the calibrated multipliers. Infinite rooms start from rooms 4 and 5 and then compound (see INF_GROWTH below)
  const past = Math.max(0, n - DAILY_ROOMS);
  const mult = n <= DAILY_ROOMS ? d.diff[n - 1] : n % DAILY_ROOMS === 0 ? d.diff[4] : d.diff[3] * 1.15;
  const mk = (t: MonsterType, boss: boolean, m: number, name = t.name, dm = m): Foe => {
    const norm = boss ? Math.sqrt(BOSS_THREAT / (t.hp * t.atk)) : 1;
    const hp = Math.round(t.hp * m * norm);
    const grow = Math.max(0.05, 1 + (dm - 1) * 0.6);
    const f: Foe = {
      ch: t.ch, name, hp, maxHp: hp, atk: Math.round(t.atk * norm * grow), def: Math.round(t.def * (1 + (m - 1) * 0.5)),
      mag: Math.round(t.mag * norm * grow), spd: t.spd, abil: t.abil, boss, art: t.art, kind: t.name,
    };
    // every foe is FOE_SCALE stronger across the board (speed by FOE_SPD), then tougher still in one way (see EDGE)
    const sc = boss ? BOSS_SCALE : FOE_SCALE;
    f.hp = f.maxHp = Math.round(f.hp * sc); f.atk = Math.round(f.atk * sc); f.mag = Math.round(f.mag * sc);
    f.def = Math.round(f.def * sc); f.spd = Math.round(f.spd * FOE_SPD);
    const deep = n > DAILY_ROOMS, e = (deep ? INF_EDGE[t.name] : undefined) ?? EDGE[t.name], k = boss ? EDGE_BOSS : EDGE_ROOM;
    f.edge = e; if (deep && INF_ABIL[t.name]) f.abil = [...f.abil, ...INF_ABIL[t.name]];
    if (e === 'atk') { f.atk = Math.round(f.atk * (1 + k)); f.mag = Math.round(f.mag * (1 + k)); }
    else if (e === 'def') f.def = Math.round(f.def * (1 + 3 * k)) + Math.round(3 * k);
    else if (e === 'spd') f.spd = Math.round(f.spd * (1 + 1.5 * k));
    // speedy room foes (a speed edge, or SPD 18+) trade punch for pace
    if (!boss && (e === 'spd' || t.spd >= 18)) { f.fast = true; f.atk = Math.max(1, Math.round(f.atk * SPEEDY_HIT)); f.mag = Math.round(f.mag * SPEEDY_HIT); f.hp = f.maxHp = Math.max(1, Math.round(f.hp * SPEEDY_HP)); }
    return f;
  };
  const tier = n <= DAILY_ROOMS ? n * 2 + 1 : DAILY_ROOMS * 2 + 1 + Math.floor((n - DAILY_ROOMS) / 2);
  const pool = MONSTERS.slice(0, Math.min(MONSTERS.length, tier));
  const top = pool.slice(-4);
  const foes: Foe[] = [];
  if (n % DAILY_ROOMS === 0) {
    const boss = n === DAILY_ROOMS ? d.boss : BOSSES[rint(r, 0, BOSSES.length - 1)];
    const dmult = d.diff[5] ?? d.diff[4];
    foes.push(mk(boss, true, mult * 0.62, n === DAILY_ROOMS ? d.bossName : `${boss.name} lord`, dmult * 0.62));
    if (n > DAILY_ROOMS) foes.push(mk(top[rint(r, 0, top.length - 1)], false, mult * 0.5));
  } else {
    const base = Math.min(4, 2 + Math.floor(n / 2)); // 2, 3, 3, 4 foes in rooms 1-4: a fixed count, so no room is a lucky or unlucky draw
    const th = THEMES[d.boss.name];
    const k = th ? Math.min(th.foes.length, n + 1) : 0;
    const roster = th ? th.foes.slice(Math.max(0, k - 3), k).map(nm => [...MONSTERS, ...MINIONS].find(m => m.name === nm)!) : top;
    const m = mult * 0.72 * (th?.str ?? 1), extra = th?.count ?? 0;
    const count = Math.max(1, Math.min(6, base + extra)); // th: the boss's minions, room n draws from the first n+1 of its roster
    for (let i = 0; i < count; i++) foes.push(mk(roster[rint(r, 0, roster.length - 1)], false, m));
    // every room is equally dangerous: a lucky draw of rats or an unlucky pack of trolls is scaled so the room's
    // total HP and total damage match the roster's average room. The kinds keep their identities relative to each other.
    const avg = (f: (x: Foe) => number) => roster.reduce((a, t) => a + f(mk(t, false, m)), 0) / roster.length;
    const sum = (f: (x: Foe) => number) => foes.reduce((a, x) => a + f(x), 0);
    const dmg = (x: Foe) => Math.max(x.atk, x.mag);
    const hs = count * avg(x => x.hp) / Math.max(1, sum(x => x.hp)), ds = count * avg(dmg) / Math.max(1, sum(dmg));
    foes.forEach(f => { f.hp = f.maxHp = Math.max(1, Math.round(f.hp * hs)); f.atk = Math.round(f.atk * ds); f.mag = Math.round(f.mag * ds); });
  }
  // elites: from room 2, some foes are tougher and their hits leave a condition on you
  const eliteP = n < 2 ? 0 : n <= DAILY_ROOMS ? 0.2 : Math.min(0.75, 0.3 + 0.03 * (n - DAILY_ROOMS));
  foes.forEach(f => {
    if (f.boss || r() >= eliteP) return;
    const caster = f.mag > f.atk, pick = r() < 0.5;
    f.elite = caster ? (pick ? ['burn', 2] : ['poison', 2]) : (pick ? ['bleed', 2] : ['mark', 1]);
    f.hp = f.maxHp = Math.round(f.maxHp * 1.25); f.atk = Math.round(f.atk * 1.1); f.mag = Math.round(f.mag * 1.1);
    f.name = `elite ${f.name}`;
    const k = n >= 4 ? 2 : 1, pool = ELITE_TRAITS.filter(a => !f.abil.includes(a));
    for (let j = 0; j < k; j++) f.abil = [...f.abil, pool.splice(rint(r, 0, pool.length - 1), 1)[0]];
  });
  // speed tiers: no foe is a full tier (10 SPD) faster than a hero at baseline, so fast foes strike first but only once, unless you slow yourself down
  foes.forEach(f => { f.spd = Math.min(f.spd, FOE_SPD_CAP); });
  // infinite mode: past room 5 the dungeon outgrows any build. Foe HP and damage compound by INF_GROWTH a room
  // (measured hero growth + 10 points), armour climbs, speed climbs quadratically, and more foes are elite, with more traits, and hunt you.
  if (past > 0) {
    const g = Math.pow(INF_GROWTH, past), gd = Math.sqrt(g), sp = Math.round(0.3 * past * past + past / 3); // speed tracks the fastest builds (about 0.3 x rooms past 5, squared)
    foes.forEach(f => {
      f.hp = f.maxHp = Math.round(f.hp * g); f.atk = Math.round(f.atk * g); f.mag = Math.round(f.mag * g);
      f.def = Math.round(f.def * gd); f.spd += sp;
      if (f.elite) { const pool = ELITE_TRAITS.filter(a => !f.abil.includes(a)); for (let j = 0; j < Math.floor(past / 8) && pool.length; j++) f.abil = [...f.abil, pool.splice(rint(r, 0, pool.length - 1), 1)[0]]; }
      if (n >= HARD_FROM && r() < Math.min(0.8, 0.25 + 0.03 * (n - HARD_FROM))) f.abil = [...f.abil, 'track'];
    });
  }
  foes.forEach((f, i) => { if (f.abil.includes('bolt')) f.spell = foeSpellFor(d.date, n, i); });
  if (probe !== 1) foes.forEach(f => { f.hp = f.maxHp = Math.max(1, Math.round(f.hp * probe)); f.atk = Math.round(f.atk * probe); f.mag = Math.round(f.mag * probe); });
  return foes;
}

export type EvKind = 'room' | 'hit' | 'crit' | 'miss' | 'heal' | 'kill' | 'clear' | 'death' | 'revive' | 'spell' | 'block' | 'cast' | 'fheal' | 'shield'
  | 'status' | 'dot' | 'react' | 'gold';

export interface Ev {
  kind: EvKind; msg: string; room: number;
  hp: number; maxHp: number; mp: number; maxMp: number; foes: number[];
  actor: number;   // -1 hero, else foe index
  target: number;  // -1 hero, -2 all foes, else foe index
  amt: number;
  magic?: boolean;
  el?: string;      // colour hint: a status name, 'react', 'gold', 'buff', 'cast'
  sp?: string;      // the spell being cast when this happened (animation only)
  refl?: boolean;   // reflected damage: thorns, mirror, spikes, martyr (animation only)
  fs?: string[];    // per-foe status badges, e.g. 'burn3 wet2'
  hs?: string;      // hero badges, e.g. 'barrier12 poison2 atk+4'
  add?: Foe;        // a foe that joins the fight (summoned)
  al?: string;      // your allies (skeletons) as 'hp/max hp/max', once any has been raised (animation only)
  ally?: number;    // the ally acting, or being hit, in this event (animation only)
  pet?: string;     // the pet acting in this event: its item or skill id, or cls:<class> (animation only)
  /** vs only: the other hero's side of the same moment. hs: their badges; on: conditions they put on you; al, ally, pet: as above, theirs; how: what a blocked or evaded blow was. */
  foe?: { hs: string; on: string; al?: string; ally?: number; pet?: string; how?: EvKind };
}

export type Choice = 'loot' | 'purse' | 'heal' | 'all' | 'skip' | 'rise'; // 'all' after a boss; 'skip' kept for old replays; 'rise': the Lich died here and rose again

export interface Points { rooms: number; boss: number; kills: number; hurt: number }

export interface Run {
  day: Day;
  owned: Build;
  stages: Build[];       // purchases made before each room (index = room - 1)
  choices: Choice[];     // reward picked after each cleared room
  pending: boolean;      // a cleared room's reward has not been picked yet
  pts: Points;
  gold: number; xp: number;
  lost: number; mpLost: number;
  potionsUsed: number; revivesUsed: number;
  room: number; kills: number;
  dead: boolean; killer: string;
  attacks: number;
  cls: string;
  offers: Offer[];       // what the NPC after the last cleared room sells (fixed on arrival)
  used: string[];        // offers already taken at this stop
  lvPending?: number;    // levels bought on the reward screen, recorded with the next stage
  freeId?: string;       // the class's free starting-shop pick (Merchant: an item, Scholar: a skill)
  restBar?: number;      // barrier from the Heal reward, spent at the start of the next fight
}

export function newRun(date: string, cls?: string, d0 = day(date)): Run {
  const d = withClass(d0, cls);
  return {
    day: d, cls: d.cls.id, offers: [], used: [],
    owned: { items: [], skills: [], boons: [] }, stages: [{ items: [], skills: [] }], choices: [], pending: false,
    pts: { rooms: 0, boss: 0, kills: 0, hurt: 0 },
    gold: BUDGET.gold + (d.cls.gold ?? 0), xp: BUDGET.xp + (d.cls.xp ?? 0), lost: 0, mpLost: 0, potionsUsed: 0, revivesUsed: 0,
    room: 0, kills: 0, dead: false, killer: '', attacks: 0,
  };
}

/** The stop the hero stands at: its purchases are recorded here (a risen Lich's stages run on past its room count). */
export const stageOf = (run: Run) => run.stages[run.stages.length - 1];
/** Where the current life's choices start: after the Lich's rise, if any. */
export const lifeStart = (choices: Choice[]) => choices.lastIndexOf('rise') + 1;
/** Stages/choices up to the end of the final life's daily rooms (for the daily board). */
export const dailyCut = (choices: Choice[]) => lifeStart(choices) + DAILY_ROOMS;
/** Lich's Phylactery: once per run, death in the daily rooms can be undone by starting over. */
export const canRise = (run: Run) => run.cls === 'lich' && run.dead && run.room < DAILY_ROOMS && !run.choices.includes('rise');
/** Rise again at the starting shop: gear, levels and unspent gold and xp are kept, no new gold or xp.
 *  Only the new life scores. */
export function rise(run: Run): boolean {
  if (!canRise(run)) return false;
  run.choices.push('rise');
  run.stages.push({ items: [], skills: [] });
  Object.assign(run, { room: 0, dead: false, killer: '', lost: 0, mpLost: 0, pending: false, offers: [], used: [], lvPending: 0, restBar: undefined,
    potionsUsed: 0, revivesUsed: 0, kills: 0, attacks: 0, pts: { rooms: 0, boss: 0, kills: 0, hurt: 0 } });
  return true;
}

const kindOf = (id: string): 'items' | 'skills' => (ITEMS.some(m => m.id === id) ? 'items' : 'skills');

/** What buying this costs right now: the class's free pick makes the first item (Merchant) or skill (Scholar) free. */
export function costOf(run: Run, id: string): number | undefined {
  const k = kindOf(id), p = run.day.price[id];
  if (p === undefined) return p;
  return run.day.cls.free === k && !run.freeId && !run.owned[k].includes(id) ? 0 : p;
}
/** Starting shop only: it can't be revisited once you enter the dungeon. */
export function buy(run: Run, id: string): boolean {
  const k = kindOf(id), cost = costOf(run, id);
  const wallet = k === 'items' ? 'gold' : 'xp';
  if (run.room > 0 || cost === undefined || run.owned[k].includes(id) || run[wallet] < cost || run.dead || run.pending) return false;
  run[wallet] -= cost;
  if (cost === 0 && run.day.price[id] > 0) run.freeId = id;
  run.owned[k].push(id);
  stageOf(run)[k].push(id);
  return true;
}

export function sell(run: Run, id: string): boolean {
  const k = kindOf(id), m = modById(id);
  const stage = stageOf(run)[k];
  if (run.room > 0 || !stage.includes(id) || run.pending) return false;
  const { stats } = heroStats(run.day, run.owned);
  if ((m.stats?.potions ?? 0) > stats.potions - run.potionsUsed || (m.stats?.revives ?? 0) > stats.revives - run.revivesUsed) return false;
  stage.splice(stage.indexOf(id), 1);
  run.owned[k].splice(run.owned[k].indexOf(id), 1);
  if (run.freeId === id) run.freeId = undefined; // a free pick refunds nothing, and frees the slot again
  else run[k === 'items' ? 'gold' : 'xp'] += run.day.price[id];
  const s = heroStats(run.day, run.owned).stats;
  run.lost = Math.min(run.lost, s.maxHp - 1);
  run.mpLost = Math.min(run.mpLost, s.maxMp);
  return true;
}

export const hpOf = (run: Run) => Math.max(0, heroStats(run.day, run.owned).stats.maxHp - run.lost);
export const mpOf = (run: Run) => Math.max(0, heroStats(run.day, run.owned).stats.maxMp - run.mpLost);

const MAX_TICKS = 4000;
const isSpell = (m: Mod) => !!m.flags?.some(f => f.startsWith('sp:'));
/** A spell that deals damage (the shop guarantees one). */
export const isDmgSpell = (m: Mod) => !!m.flags?.some(f => { const x = f.startsWith('sp:') ? (f.slice(3) as Spell) : undefined;
  return !!x && (['missile', 'bolt', 'fireball', 'frost', 'drain'].includes(x) || !!SPELLS[x]?.acts?.some(a => a.k === 'dmg')); });
/** A shop with no weapon or no armour gets one of this many of the cheapest weapons (5+ ATK) / armours (4+ DEF) up front. */
export const STARTER = 5;
/** Each kind of foe's one edge: harder hits (ATK and MAG), thicker hide (DEF), more speed, or a condition its blows
 *  leave on you, even ones your barrier or a ward blocks (an evade dodges it). Sized by EDGE_ROOM / EDGE_BOSS. */
/** Infinite mode (past room 5): more foes leave conditions. Edge swaps and extra abilities. */
export const INF_EDGE: Record<string, Edge> = { bat: 'bleed', 'goblin shaman': 'burn', vampire: 'bleed', drake: 'burn' };
export const INF_ABIL: Record<string, Ability[]> = { zombie: ['poison'] };
export type Edge = 'atk' | 'def' | 'spd' | HeroCond;
export const EDGE: Record<string, Edge> = {
  rat: 'spd', kobold: 'def', bat: 'spd', jackal: 'atk', hobgoblin: 'def', 'goblin shaman': 'atk', snake: 'spd', orc: 'atk',
  zombie: 'def', centaur: 'spd', troll: 'atk', wraith: 'chill', vampire: 'atk',
  skeleton: 'def', goblin: 'spd', drake: 'def', spider: 'spd', snowman: 'def', sporeling: 'def', yeti: 'atk',
  'goblin king': 'atk', ogre: 'atk', xorn: 'spd', minotaur: 'spd', lich: 'atk', dragon: 'burn',
  deathknight: 'def', 'spider broodmother': 'spd', 'ice king': 'def', 'fungus hive': 'def',
};
/** Speedy room foes: this much of the usual hit and HP (fast but fragile). Their blows batter your armour (BATTER per hit, until your next turn). */
export const SPEEDY_HIT = 0.6, SPEEDY_HP = 0.7, BATTER = 0.1;
/** Daily-room foes never top this SPD (a baseline hero has 8-12). */
export const FOE_SPD_CAP = 17;
export const EDGE_ROOM = 0.4, EDGE_BOSS = 0.3, FOE_SCALE = 1.25, BOSS_SCALE = 1.03, FOE_SPD = 1;
/** Edge sizes for the same edge k: ATK x(1+k), DEF x(1+3k)+3k, SPD x(1+1.5k), a condition of 1 stack per 10% of k. */
export const edgeStacks = (k: number) => Math.max(1, Math.round(k / 0.1));
/** Skeletons (Necromancer): HP skelHp x MAG, strike for skelHit x MAG, at most skelMax. */
export const ALLY = { skelHp: 4, skelHit: 1, skelMax: 3 };
/** Actions a combatant with speed a gets per round of a combatant with speed b: +1 for every full 10 faster, and one
 *  round longer between actions for every full 10 slower. Within 10, one for one. */
export const paceOf = (a: number, b: number) => (a >= b ? 1 + Math.floor((a - b) / 10) : 1 / (1 + Math.floor((b - a) / 10)));
const has = (f: Foe, a: Ability) => f.abil.includes(a);
/** Paladin's Smite: MP per weapon hit (per level) for +1x MAG magic damage. */
export const SMITE_MP = 3;

const STATUSES: Status[] = ['burn', 'chill', 'shock', 'poison', 'bleed', 'wet', 'oil', 'mark', 'confuse', 'tracked'];
const CAP: Record<Status, number> = { burn: 40, chill: 9, shock: 10, poison: 30, bleed: 30, wet: 9, oil: 40, mark: 10, confuse: 5, tracked: 1 };
type FoeSt = Record<Status, number> & { frozen: number; blind: number; guard: number };

/** opts (vs duels and their probes only): fight these foes instead of the room's, for at most maxRounds rounds. */
export interface FightOpts { foes?: Foe[]; maxRounds?: number; intro?: string; pvp?: PvpOpp }
export interface FightResult { events: Ev[]; foes: Foe[]; rounds: number; dealt: number; timedOut: boolean; hpEnd: number }
export function fight(run: Run, record = true, opts: FightOpts = {}): FightResult {
  const b = battle(run, record, opts);
  b.begin(); b.loop(); return b.end();
}

// ---------- vs: two heroes fight each other ----------
// Each hero runs their own battle, in which the other hero is their one foe: a live view onto that hero's HP and stats.
// Damage a hero deals to that foe is taken by the other hero through their own defences (evade, ward, barrier, MP,
// Bulwark...), and statuses a hero lands stay in their own battle, ticking at the start of the other hero's turns.
export type DmgMode = 'phys' | 'magic' | 'true' | 'dot';
/** One hero's side of a vs fight, as the other hero's battle sees it. */
export interface PvpSide {
  hp(): number; stat(k: 'atk' | 'def' | 'mag' | 'spd'): number;
  /** Take a blow the other hero dealt (their side already took off your DEF). raw: no defence at all. blow: its number on the tape. Returns HP lost. */
  receive(d: number, mode: DmgMode, raw?: boolean, blow?: number): number;
  heal(h: number): void;
  /** How this hero stands now, for the other player's screen. */
  snap(): Snap;
}
/** The other hero, as a foe in your battle. side is filled in once both battles exist. */
export interface PvpOpp { name: string; cls: string; hp0: number; maxHp: number; stats: Stats; link: { side: PvpSide | null }; seat: 0 | 1; tape: Tape }
function pvpFoe(p: PvpOpp): Foe {
  const o = () => p.link.side;
  const off = { atk: 0, def: 0, mag: 0, spd: 0 }; // what pets and gear took off this foe
  const f = { ch: '@', name: p.name, kind: `hero:${p.cls}`, maxHp: p.maxHp, abil: [], boss: true, art: [] } as unknown as Foe;
  Object.defineProperty(f, 'hp', {
    enumerable: true,
    get: () => o()?.hp() ?? p.hp0,
    set: (v: number) => { const x = o(); if (!x) return; const c = x.hp(); if (v < c) x.receive(c - v, 'true', true); else if (v > c) x.heal(v - c); },
  });
  for (const k of ['atk', 'def', 'mag', 'spd'] as const)
    Object.defineProperty(f, k, { enumerable: true, get: () => (o()?.stat(k) ?? p.stats[k]) + off[k], set: (v: number) => { off[k] = v - (o()?.stat(k) ?? p.stats[k]); } });
  return f;
}

/** A vs fight that runs this many rounds ends on HP left. */
export const PVP_ROUNDS = 60;
export interface PvpResult {
  /** Each hero's own view of the fight, for the arena. */
  a: { events: Ev[]; foes: Foe[] }; b: { events: Ev[]; foes: Foe[] };
  /** 0: A won, 1: B won, -1: a draw (both fell together, or time ran out with even HP). */
  winner: 0 | 1 | -1; rounds: number; timeout: boolean;
  /** Share of max HP each hero had left. */
  left: [number, number];
}
/** Two heroes fight each other with everything they carry. Turns go by SPD as in any battle: the slower hero acts once
 *  a round, the faster one once more for every full 10 SPD ahead. Heroes on the same SPD act at the same moment, so both
 *  blows land even if either is lethal. Afterwards both stand at the reward screen; a fallen hero is back at full HP. */
export function pvpFight(ra: Run, rb: Run, na: string, nb: string, record = true): PvpResult {
  const sa = heroStats(ra.day, ra.owned).stats, sb = heroStats(rb.day, rb.owned).stats;
  const la: { side: PvpSide | null } = { side: null }, lb: { side: PvpSide | null } = { side: null };
  const n = ra.room + 1;
  const tape: Tape = { rows: [], blows: 0 };
  const who = (r: Run) => CLASSES.find(c => c.id === r.cls)?.name ?? 'hero';
  const A = battle(ra, record, { intro: `Round ${n}. ${nb} the ${who(rb)} squares up to you!`, pvp: { seat: 0, tape, name: THEM, cls: rb.cls, hp0: sb.maxHp - rb.lost, maxHp: sb.maxHp, stats: sb, link: lb } });
  const B = battle(rb, record, { intro: `Round ${n}. ${na} the ${who(ra)} squares up to you!`, pvp: { seat: 1, tape, name: THEM, cls: ra.cls, hp0: sa.maxHp - ra.lost, maxHp: sa.maxHp, stats: sa, link: la } });
  la.side = A.vs.side; lb.side = B.vs.side;
  const T = [A, B];
  const up = (x: number) => T[x].vs.hpNow() > 0;
  // Who resolves first when both move at the same moment goes by the heroes themselves, not by host or guest seat.
  const key = (r: Run, nm: string, k: number) => seedOf(`${r.day.date}:${n}:${k}:${r.cls}:${nm}`);
  const order = (k: number) => (key(ra, na, k) >= key(rb, nb, k) ? [0, 1] : [1, 0]);
  order(0).forEach(x => T[x].begin());
  const g = [A.vs.first ? 100 : 0, B.vs.first ? 100 : 0];
  let rounds = 0;
  while (up(0) && up(1) && rounds++ < PVP_ROUNDS) {
    const spd = [A.vs.side.stat('spd') - B.vs.chillOnFoe(), B.vs.side.stat('spd') - A.vs.chillOnFoe()];
    const q: { x: number; t: number; spd: number }[] = [];
    for (const x of [0, 1]) {
      g[x] += 100 * Math.max(1, paceOf(spd[x], spd[1 - x])); // the slower hero acts once a round
      const k = Math.floor(g[x] / 100 + 1e-6);
      for (let j = 0; j < k; j++) q.push({ x, t: j / k, spd: T[x].vs.first ? Infinity : spd[x] });
    }
    q.sort((a, b) => a.t - b.t || b.spd - a.spd || a.x - b.x);
    for (let i = 0; i < q.length;) {
      let j = i + 1;
      while (j < q.length && q[j].t === q[i].t && q[j].spd === q[i].spd) j++; // same moment, same speed: simultaneous
      if (!up(0) || !up(1)) break;
      const grp = q.slice(i, j).filter(e => g[e.x] >= 100 - 1e-6);
      grp.forEach(e => { g[e.x] -= 100; });
      if (grp.length > 1) grp.sort((a, b) => order(rounds * 8 + i).indexOf(a.x) - order(rounds * 8 + i).indexOf(b.x));
      const go = grp.map(e => T[1 - e.x].vs.tick()); // conditions tick for everyone moving now, then they all act
      grp.forEach((e, k) => { if (go[k]) T[e.x].vs.turn(); }); // a hero felled this very moment still swings
      i = j;
    }
  }
  const lf = (x: number) => Math.max(0, T[x].vs.hpNow()) / T[x].vs.maxHp;
  const fa = !up(0), fb = !up(1), timeout = !fa && !fb;
  const winner: 0 | 1 | -1 = fa && fb ? -1 : fb ? 0 : fa ? 1 : Math.abs(lf(0) - lf(1)) < 1e-9 ? -1 : lf(0) > lf(1) ? 0 : 1;
  const names = [na, nb];
  for (const x of [0, 1]) {
    const v = T[x].vs, o = names[1 - x];
    if (winner === x) v.say('clear', timeout ? `Time! You win on HP left.` : `${o} is beaten!`);
    else if (winner === -1) v.say(timeout ? 'clear' : 'death', timeout ? 'Time! A draw.' : `You and ${o} fall together.`);
    else v.say('death', timeout ? `Time! ${o} wins on HP left.` : `${o} defeats you.`);
  }
  // both go on to the reward screen; a fallen hero gets back up at full HP
  [ra, rb].forEach((r, x) => {
    const st = x ? sb : sa, hp = T[x].vs.hpNow();
    r.room = n; r.pending = true; r.dead = false; r.killer = '';
    r.lost = hp <= 0 ? 0 : Math.round(st.maxHp - Math.min(hp, st.maxHp));
    if (hp > 0 && winner === x && st.rest > 0) r.lost = Math.max(0, r.lost - st.rest); // the winner rests as after a room
    r.mpLost = 0; // MP refills between rounds
  });
  const view = (v: 0 | 1) => ({ events: record ? seenBy(v, tape, names) : [], foes: T[v].start.map(f => ({ ...f, name: names[1 - v] })) });
  return { a: view(0), b: view(1), winner, rounds: Math.min(rounds, PVP_ROUNDS), timeout, left: [lf(0), lf(1)] };
}

function battle(run: Run, record: boolean, opts: FightOpts) {
  const n = run.room + 1;
  const { stats: s, flags, fx, spec } = heroStats(run.day, run.owned);
  const smiteCost = SMITE_MP * levelOf(run);
  // Allies with HP: the Necromancer's skeletons. Foes strike the weakest standing one before they reach you; they don't come back.
  type Ally = { name: string; hp: number; maxHp: number; skel?: boolean };
  const allies: Ally[] = [];
  if (run.pending || run.dead) throw new Error('fight: pick a reward first');
  const events: Ev[] = [];
  const pvp = opts.pvp;
  const foes = pvp ? [pvpFoe(pvp)] : opts.foes ? opts.foes.map(f => ({ ...f, abil: [...f.abil] })) : roomFoes(run.day, n);
  const start = record ? foes.map(f => ({ ...f })) : foes;
  const S: FoeSt[] = foes.map(() => ({ burn: 0, chill: 0, shock: 0, poison: 0, bleed: 0, wet: 0, oil: 0, mark: 0, confuse: 0, tracked: 0, frozen: 0, blind: 0, guard: 0 }));
  let hp = s.maxHp - run.lost, mp = Math.max(0, s.maxMp - run.mpLost), barrier = 0, poison = 0;
  /** HP lost to foes and conditions (not overkill, not your own blood magic): costs score. */
  let taken = 0;
  let justSaved = false;
  const lose = (d: number) => {
    taken += Math.max(0, Math.min(d, hp)); hp -= d;
    if (hp <= 0 && stand) { // Last Stand: refuse to fall, from blows and conditions alike
      stand = false; hp = 1; justSaved = true;
      if (cls === 'valkyrie') { // Chooser of the Slain: rise cleansed
        poison = 0; H.bleed = H.burn = H.chill = H.mark = H.shock = H.tracked = 0; hp = Math.round(s.maxHp * 0.3);
        ev('heal', `Chooser of the Slain: you rise cleansed at ${hp} HP.`, -1, -1, hp);
      }
    }
  };
  /** Conditions foes put on you (poison is tracked above for history). */
  const H = { bleed: 0, mark: 0, burn: 0, chill: 0, tracked: 0, shock: 0, oil: 0 };
  /** Oil is reciprocal: whoever applies it, you get slicked too (+1 Evade per stack, max 5, halves each turn). */
  const oilYou = (n: number) => { if (n > 0) H.oil = Math.min(CAP.oil, H.oil + n); };
  let haloN = 0;
  const hex = (k: HeroCond, n: number, f: Foe | string) => {
    if (k === 'burn' && spec.has('fallen')) { const b = addBarrier(`halo${haloN++}`, n); ev('shield', `Your broken halo turns Burn ${n} into ${b} barrier.`, -1, -1, b, true); return; }
    if (k === 'poison') poison = Math.min(12, poison + n); else H[k] = Math.min(k === 'tracked' ? 1 : 12, H[k] + n);
    const by = typeof f === 'string' ? f : cap(the(f));
    ev('status', `${by} leaves you ${k === 'tracked' ? 'Tracked' : `${HERO_COND[k]} ${n}`}.`, -1, -1, n, false, k);
  };
  const foeHex = (f: Foe) => {
    if (f.boss) (BOSS_HEX[f.kind] ?? []).forEach(([k, n]) => hex(k, n, f));
    if (f.elite) hex(f.elite[0], f.elite[1], f);
    if (has(f, 'track') && !H.tracked) hex('tracked', 1, f);
  };
  // Barrier: each source tops its own share up to its value (never stacks with itself, never lowers it).
  const bars = new Map<string, number>();
  const addBarrier = (src: string, v: number) => { v = Math.round(v); const cur = bars.get(src) ?? 0; if (v <= cur) return 0; bars.set(src, v); barrier += v - cur; return v - cur; };
  const soak = (x: number) => { barrier -= x; for (const [k, v] of bars) { if (x <= 0) break; const t = Math.min(v, x); bars.set(k, v - t); x -= t; } };
  /** Stats pets and gear have taken off each foe this battle (shown as badges like 'def-3'). */
  const FSTATS: FoeStat[] = ['atk', 'def', 'mag', 'spd'];
  const weak: Record<FoeStat, number>[] = foes.map(() => ({ atk: 0, def: 0, mag: 0, spd: 0 }));
  const orig = foes.map(f => ({ atk: f.atk, def: f.def, mag: f.mag, spd: f.spd }));
  const badges = () => S.map((r, i) => (foes[i].hp > 0 ? [r.frozen ? 'frozen' : '', r.blind ? 'blind' : '', ...STATUSES.map(k => (r[k] > 0 ? k + r[k] : '')), ...FSTATS.map(k => (weak[i][k] > 0 ? `${k}-${weak[i][k]}` : ''))].filter(Boolean).join(' ') : ''));
  let heroBadges = () => '';
  let spellNow = '', reflNow = false, allyNow = -1, petNow = ''; // animation tags for the next events
  const ev = record
    ? (kind: EvKind, msg: string, actor = -1, target = -1, amt = 0, magic = false, el?: string) => {
      const e: Ev = { kind, msg, room: n, hp: Math.max(0, Math.round(hp)), maxHp: s.maxHp, mp: Math.round(mp), maxMp: s.maxMp, foes: foes.map(f => Math.max(0, f.hp)), actor, target, amt, magic, el, fs: badges(), hs: heroBadges() };
      if (spellNow) e.sp = spellNow;
      if (reflNow) e.refl = true;
      if (allies.length) e.al = allies.map(a => `${Math.max(0, Math.round(a.hp))}/${a.maxHp}`).join(' ');
      if (allyNow >= 0) e.ally = allyNow;
      if (petNow) e.pet = petNow;
      events.push(e);
      if (pvp) onTape(pvp, e);
    }
    : () => {};
  // vs: a blow is recorded twice, by the hero who takes it and by the one who struck it. The two are paired by number.
  let taking = 0, struck = 0; // the blow landing on you now; your last blow, until you say what it was
  const onTape = ({ tape, seat, link }: PvpOpp, e: Ev) => {
    let blow = 0;
    if (taking && e.target === -1 && (e.kind === 'hit' || e.kind === 'miss' || e.kind === 'block')) { blow = taking; taking = 0; }
    else if (struck && e.target !== -1 && ['hit', 'crit', 'cast', 'spell', 'dot', 'react'].includes(e.kind)) {
      const row = tape.rows.find(q => q.blow === struck); struck = 0;
      if (row) { row.by = e; return; }
    }
    tape.rows.push({ x: seat, e, o: link.side?.snap(), blow });
  };
  if (record) ev('room', opts.intro ? opts.intro : foes[0].boss ? `Room ${n}. ${foes[0].name} the ${bossType(foes[0])} blocks your path!` : `Room ${n}. ${cap(list(foes.map(f => f.name)))} attack${foes.length > 1 ? '' : 's'}!`);

  const cls = run.day.cls.id;
  const sp = (x: Spec) => spec.has(x);
  let wind = flags.has('secondWind'), stand = flags.has('lastStand'), ward = flags.has('ward') ? 3 : 0, low = false;
  let depth = 0;
  const alive = () => { let c = 0; for (const f of foes) if (f.hp > 0) c++; return c; };
  const dead = new Set<number>();
  const lowest = () => { let ti = -1; foes.forEach((f, i) => { if (f.hp > 0 && (ti < 0 || f.hp < foes[ti].hp)) ti = i; }); return ti; };
  const highest = () => { let ti = -1; foes.forEach((f, i) => { if (f.hp > 0 && (ti < 0 || f.hp > foes[ti].hp)) ti = i; }); return ti; };
  const next = (i: number) => { for (let k = 1; k < foes.length; k++) { const j = (i + k) % foes.length; if (foes[j].hp > 0) return j; } return -1; };

  const heroHeal = (amt: number, why: string) => {
    const before = hp;
    hp += amt;
    if (hp > s.maxHp) { if (sp('overflow') && before > 0) addBarrier('overflow', hp - s.maxHp); hp = s.maxHp; }
    const got = Math.round(hp - before);
    if (got > 0) ev('heal', why, -1, -1, got);
  };

  // ---------- damage to foes ----------
  let siphon = 0;
  let casting = 0; // > 0 while a spell resolves (Overcharge, Wild Magic)
  const dmgMul = sp('glass') ? 1.6 : 1;
  let dmgOut = 0; // all damage the hero side did (vs probes measure a build's offence with it)
  const dealt = (f: Foe, d: number, mode: DmgMode = 'true') => {
    if (pvp) { const blow = ++pvp.tape.blows; d = pvp.link.side!.receive(d, mode, false, blow); struck = blow; } // the other hero takes it through their own defences
    else { dmgOut += Math.max(0, Math.min(d, f.hp)); f.hp -= d; }
    if (pvp) dmgOut += d;
    if (cls === 'warlock' && d > 0) siphon += d * 0.15;
    return d;
  };
  const flushSiphon = () => { if (siphon >= 1) { const amt = Math.floor(siphon); siphon -= amt; heroHeal(amt, 'Siphon restores you.'); } };
  /** All hero-side damage to foe i. mode: phys (minus DEF), magic (ignores armour), true, dot (no shock/shatter). */
  const harm = (i: number, raw: number, mode: DmgMode, dotMul = DOT_POWER): number => {
    const f = foes[i], R = S[i];
    if (f.hp <= 0) return 0;
    if (mode === 'dot') raw *= dotMul; // status damage on foes (burn, bleed; poison deals its stacks)
    let base = mode === 'phys' ? raw - f.def : raw;
    base = Math.max(1, base);
    let mult = dmgMul * (1 + 0.1 * R.mark) * (R.tracked ? 1.2 : 1);
    if (sp('domino')) mult *= 1 + Math.max(0, 1 - hp / s.maxHp); // Desperation: +1% damage per 1% HP missing
    if (sp('tidal') && R.wet > 0) mult *= 1.2;
    if (mode !== 'dot') {
      if (R.shock > 0) {
        mult *= 1 + (cls === 'shaman' ? 0.3 : 0.15) * R.shock;
        if (sp('chain')) { const j = next(i); if (j >= 0) S[j].shock = Math.min(CAP.shock, S[j].shock + Math.floor(R.shock / 2)); }
        R.shock = 0;
      }
      if (R.frozen) { mult *= s.critMult + (sp('frostbite') ? 1 : 0); R.frozen = 0; } // Shatter: crit damage, on top of any crit
      if (sp('exploit')) mult *= 1 + 0.08 * STATUSES.filter(k => R[k] > 0).length; // Exploit Weakness: +8% per different status
      if (casting) { if (sp('overcharge')) mult *= 2; if (sp('wild')) mult *= 2; }
    }
    const d = dealt(f, Math.max(1, Math.round(base * mult)), mode);
    const ex = Math.max(s.execute, sp('headsman') ? 0.3 : 0);
    if (ex > 0 && f.hp > 0 && f.hp < f.maxHp * ex) f.hp = 0;
    // leftover damage from a killing weapon hit or spell carries on to the next foe
    if ((mode === 'phys' || mode === 'magic') && f.hp < 0 && depth < 4) { const over = -f.hp, j = next(i); if (j >= 0) { depth++; harm(j, over, 'true'); depth--; } }
    return d;
  };

  /** Reflected damage (thorns, mirror, spikes, martyr) is capped at 6% of the foe's max HP per blow, so huge foes can't kill themselves. */
  const refl = (i: number, x: number) => Math.max(1, Math.min(Math.round(x), Math.round(foes[i].maxHp * 0.06)));
  const reap = () => foes.forEach((f, i) => {
    if (f.hp <= 0 && !dead.has(i)) {
      dead.add(i); run.kills++; run.pts.kills += SCORE.kill * (f.boss ? 4 : 1);
      ev('kill', `${cap(the(f))} is defeated!`, -1, i);
      if (cls === 'cleric') heroHeal(Math.round(s.maxHp * 0.15), 'Devotion mends you.');
      if (cls === 'rogue') stab = true;
      if (sp('contagion')) {
        const R = S[i];
        const got = STATUSES.filter(k => R[k] > 0 && k !== 'confuse' && k !== 'tracked'); // Confusion only ever comes from Seizure
        if (got.length && alive()) { batched(() => foes.forEach((o, j) => { if (o.hp > 0) got.forEach(k => apply(j, k, R[k], true)); })); ev('status', `The contagion spreads ${got.join(', ')}!`, -1, -2, 0, false, got[0]); }
      }
      trig('kill', i);
    }
  });

  // ---------- statuses & reactions ----------
  const react = (i: number, name: string, d: number, splash = false) => {
    if (sp('alchemy')) d *= 2;
    const t = foes[i];
    if (d > 0) {
      const got = harm(i, d, 'true');
      if (splash) foes.forEach((o, j) => { if (j !== i && o.hp > 0) harm(j, Math.round(d / 2), 'true'); });
      ev(splash ? 'spell' : 'react', `${name}! ${cap(the(t))} takes ${got}${splash ? `, others ${Math.round(d / 2)}` : ''}.`, -1, splash ? -2 : i, got, true, 'react');
    } else ev('react', `${name} on ${the(t)}!`, -1, i, 0, true, 'react');
    trig('react', i);
  };
  const freeze = (i: number) => { if (held(i, 'frozen')) { ev('react', `${cap(the(foes[i]))} shakes off the ice!`, -1, i, 0, true, 'chill'); return; } S[i].frozen = 1; };
  const blind = (i: number) => { if (held(i, 'blind')) return; S[i].blind = 1; };
  /** Guarded (or already held): a Freeze, Blind or Confusion wouldn't stick, so what would set it off is kept, not spent. */
  const held = (i: number, k: 'frozen' | 'blind' | 'confuse') => S[i].guard > 0 || S[i][k] > 0;
  // Statuses land all at once (one trigger's worth), then reactions resolve, earliest-owned gear first.
  const prio: Partial<Record<Status, number>> = {};
  {
    const note = (x: Status) => { if (prio[x] === undefined) prio[x] = Object.keys(prio).length; };
    const fromMod = (m: { fx?: Fx[]; flags?: Flag[]; spec?: Spec[] }) => {
      m.fx?.forEach(f => f.do.forEach(a => { if (a.k === 'st') note(a.s); }));
      const spl = m.flags?.find(f => f.startsWith('sp:'))?.slice(3);
      if (spl) { SPELLS[spl]?.acts?.forEach(a => { if (a.k === 'st') note(a.s); }); ({ fireball: 'burn', frost: 'chill', bolt: 'shock' } as Record<string, Status>)[spl] && note(({ fireball: 'burn', frost: 'chill', bolt: 'shock' } as Record<string, Status>)[spl]); }
      if (m.spec?.includes('prism')) (['burn', 'chill', 'shock'] as Status[]).forEach(note);
    };
    fromMod(run.day.cls);
    [...run.owned.items, ...run.owned.skills, ...(run.owned.boons ?? [])].forEach(id => fromMod(modById(id)));
  }
  const pr = (x: string) => prio[x as Status] ?? 50;
  const ORDER = [REACTIONS[0], ['Slick', '', '', 'oil', 'wet'] as const, ...REACTIONS.slice(1)].filter(r => r[3]) /* Slick (oil vs wet) is a rule, not a reaction */.map((r, k) => ({ r, k, p: Math.min(pr(r[3]), pr(r[4])) })).sort((a, b) => a.p - b.p || a.k - b.k).map(x => x.r[0]);
  const pend = new Map<number, Record<string, number>>(); // foe -> its statuses before this batch
  let batch = 0;
  const batched = (fn: () => void) => { batch++; try { fn(); } finally { batch--; } if (!batch) flush(); };
  /** Add n stacks of a status to foe i. Reactions wait until the whole batch has landed. */
  const apply = (i: number, k: Status, n: number, quiet = false) => {
    const R = S[i];
    if (foes[i].hp <= 0 || n <= 0) return;
    if (k === 'confuse' && held(i, 'confuse')) return; // shaken off, like Freeze and Steam
    if (!quiet && sp('sage')) n += 1;
    if (cls === 'warlock') n += 1;
    if (k === 'burn' && sp('kiln')) n *= 2;
    if (!pend.has(i)) pend.set(i, { ...R });
    R[k] = Math.min(CAP[k], R[k] + n);
    if (!batch) flush();
  };
  const flush = () => {
    for (let guard = 0; pend.size && guard < 8; guard++) {
      const todo = [...pend]; pend.clear();
      batch++;
      for (const [i, before] of todo) resolve(i, before);
      batch--;
    }
  };
  const resolve = (i: number, before: Record<string, number>) => {
    const R = S[i], t = foes[i];
    const done = new Set<string>();
    for (let pass = 0; pass < 4; pass++) {
      let fired = false;
      for (const name of ORDER) {
        if (done.has(name) || t.hp <= 0) continue;
        let ok = true;
        switch (name) {
          case 'Explosion': if (!(R.burn && R.oil)) { ok = false; break; } { const d = 5 * R.oil; R.oil = 0; R.burn--; react(i, 'Explosion', d, true); } break;
          case 'Slick': {
            if (!(R.oil && R.wet)) { ok = false; break; }
            const oilFirst = before.oil && !before.wet ? true : before.wet && !before.oil ? false : pr('oil') <= pr('wet');
            if (oilFirst) { R.oil--; R.wet = 0; } else { R.wet--; R.oil = 0; }
            ev('status', `${oilFirst ? 'The oil sheds the water' : 'The water washes off the oil'} on ${the(t)}.`, -1, i, 0, true, oilFirst ? 'oil' : 'wet');
            break;
          }
          case 'Conduct': {
            if (!(R.wet && R.shock)) { ok = false; break; }
            const d = 4 * R.shock * (sp('alchemy') ? 2 : 1); R.shock = 0; R.wet--;
            let any = 0;
            foes.forEach((o, j) => { if (o.hp > 0 && (j === i || S[j].wet > 0 || sp('stormheart'))) { harm(j, d, 'true'); any++; } });
            ev('spell', `Conduct! Lightning arcs through ${any} foe${any > 1 ? 's' : ''} for ${d}.`, -1, -2, d, true, 'shock');
            trig('react', i); reap();
            break;
          }
          case 'Steam': if (!(R.wet && R.burn) || held(i, 'blind')) { ok = false; break; } { const d = 2 * R.burn; R.burn = 0; R.wet--; blind(i); react(i, 'Steam', d); } break;
          case 'Thaw': if (!(R.burn && R.chill)) { ok = false; break; } { const d = 3 * R.chill; R.chill = 0; R.burn--; react(i, 'Thaw', d); } break;
          case 'Freeze': if (!(R.chill && R.wet) || held(i, 'frozen')) { ok = false; break; } R.wet = 0; R.chill--; freeze(i); react(i, 'Freeze', 0); break;
          case 'Toxic smoke': {
            if (!(R.burn && R.poison)) { ok = false; break; }
            const share = Math.floor(R.poison / 2); R.burn--;
            foes.forEach((o, j) => { if (j !== i && o.hp > 0 && share > 0) S[j].poison = Math.min(CAP.poison, S[j].poison + share); });
            react(i, 'Toxic smoke', 0);
            break;
          }
          case 'Seizure': if (!(R.shock && R.poison) || held(i, 'confuse')) { ok = false; break; } R.shock = 0; R.poison--; R.confuse = Math.min(CAP.confuse, R.confuse + 1); react(i, 'Seizure', 0); break;
          case 'Hunt': if (!(R.mark && R.bleed) || R.tracked) { ok = false; break; } R.mark--; R.tracked = 1; react(i, 'Hunt', 0); break;
          case 'Hemorrhage': if (!(R.poison && R.bleed)) { ok = false; break; } { const d = 2 * R.bleed; R.bleed = 0; R.poison--; react(i, 'Hemorrhage', d); } break;
          case 'Superconduct': {
            if (!(R.shock && R.chill)) { ok = false; break; }
            const d = 2 * R.chill * (sp('alchemy') ? 2 : 1); R.chill = 0; R.shock--;
            foes.forEach(o => { if (o.hp > 0) dealt(o, d); });
            ev('spell', `Superconduct! The frost shatters into every foe for ${d}.`, -1, -2, d, true, 'chill');
            trig('react', i); reap();
            break;
          }
          default: ok = false;
        }
        if (ok) { done.add(name); fired = true; }
      }
      if (!fired) break;
    }
    if (R.chill >= 5 && t.hp > 0 && !held(i, 'frozen')) { R.chill -= 5; R.frozen = 1; ev('react', `${cap(the(t))} is frozen solid!`, -1, i, 0, true, 'chill'); } // only the 5 stacks go; while Guarded, Chill waits
    reap();
  };

  // ---------- triggers ----------
  const srcVal = (src: Src, amt: number): number => {
    switch (src) {
      case 'flat': return 1; case 'atk': return s.atk; case 'mag': return s.mag; case 'def': return s.def;
      case 'maxHp': return s.maxHp; case 'spd': return s.spd; case 'amt': return amt; case 'gold': return run.gold; case 'xp': return run.xp;
      case 'barrier': return barrier; case 'missing': return s.maxHp - hp; case 'mp': return mp; case 'spells': return s.mag * 0.6 * rotation.length;
    }
  };
  const targets = (who: Who | undefined, ti: number): number[] => {
    const ok = (i: number) => i >= 0 && foes[i].hp > 0;
    switch (who ?? 'target') {
      case 'target': return ok(ti) ? [ti] : ok(lowest()) ? [lowest()] : [];
      case 'all': return foes.map((_, i) => i).filter(ok);
      case 'others': return foes.map((_, i) => i).filter(i => i !== ti && ok(i));
      case 'lowest': return ok(lowest()) ? [lowest()] : [];
      case 'highest': return ok(highest()) ? [highest()] : [];
    }
  };
  const doActs = (acts: Act[], ti: number, amt: number, who: string, isPet = false) => {
    for (const a of acts) {
      if (!alive() && (a.k === 'st' || a.k === 'dmg')) continue;
      switch (a.k) {
        case 'spell': if (alive()) castNow(a.sp, true); break;
        case 'st': {
          const ts = targets(a.to, ti);
          const n = a.n + Math.round((a.mag ?? 0) * s.mag);
          if (n <= 0) break;
          ts.forEach(i => apply(i, a.s, n));
          if (a.s === 'oil' && ts.length) oilYou(n);
          if (ts.length) ev('status', isPet ? '' : `${who}: ${STATUS_LABEL[a.s]} ${n}${ts.length > 1 ? ' to all' : ` on ${the(foes[ts[0]])}`}.`, -1, ts.length > 1 ? -2 : ts[0], n, false, a.s);
          break;
        }
        case 'dmg': {
          const ts = targets(a.to, ti);
          const raw = Math.round(srcVal(a.src, amt) * a.x);
          if ((raw <= 0 && !a.per) || !ts.length) break;
          const mode = a.magic ? 'magic' : a.src === 'atk' ? 'phys' : 'true';
          const got = ts.map(i => harm(i, a.src === 'amt' ? refl(i, raw) : raw + (a.per ? (a.pn ?? 0) * S[i][a.per] : 0), mode));
          if (a.drain) heroHeal(Math.round(got.reduce((x, y) => x + y, 0) * a.drain), `${who} heals you.`);
          const wasRefl = reflNow; if (a.src === 'amt') reflNow = true;
          if (ts.length > 1) ev('spell', `${who}: ${Math.max(...got)} to all.`, -1, -2, Math.max(...got), !!a.magic);
          else ev('cast', isPet ? `${who} ${the(foes[ts[0]])} for ${got[0]}.` : `${who} hits ${the(foes[ts[0]])} for ${got[0]}.`, -1, ts[0], got[0], !!a.magic);
          reflNow = wasRefl;
          break;
        }
        case 'heal': heroHeal(Math.round(srcVal(a.src, amt) * a.x), `${who} heals you.`); break;
        case 'bar': { const b = addBarrier(who, srcVal(a.src, amt) * a.x); if (b > 0) ev('shield', `${who}: barrier ${barrier}.`, -1, -1, b, true); break; }
        case 'mp': mp = Math.min(s.maxMp, mp + a.n); break;
        case 'spendmp': if (mp > 0) { ev('status', `${who}: all ${Math.round(mp)} MP spent.`, -1, -1, 0, true, 'buff'); mp = 0; } break;
        case 'buff': {
          // Battle-start buffs are stronger but only last START_TURNS of your turns.
          const n = curTrig === 'start' ? Math.ceil(a.n * START_BOOST) : a.n;
          s[a.stat] += n; if (curTrig === 'start') timed.push({ stat: a.stat, n, left: START_TURNS });
          ev('status', `${who}: ${n >= 0 ? '+' : ''}${n} ${a.stat.toUpperCase()}${curTrig === 'start' ? ` for ${START_TURNS} turns` : ''}.`, -1, -1, n, false, 'buff'); break;
        }
        case 'self': hex(a.s, a.n, who); break;
        case 'gold': run.gold = Math.max(0, run.gold + a.n); ev('gold', `${who}: ${a.n >= 0 ? '+' : ''}${a.n} gold.`, -1, -1, a.n, false, 'gold'); break;
        case 'weaken': {
          let got = 0, at = -1;
          for (const i of targets(a.to, ti)) {
            const f = foes[i], cap0 = Math.floor(orig[i][a.stat] * (f.boss ? 0.25 : 0.4));
            const d = Math.max(0, Math.min(a.n, cap0 - weak[i][a.stat]));
            if (!d) continue;
            weak[i][a.stat] += d; f[a.stat] -= d; got = Math.max(got, d); at = at < 0 ? i : -2;
          }
          if (got) ev('status', `${who}: -${got} ${a.stat.toUpperCase()} on ${at === -2 ? 'every foe' : the(foes[at])}.`, -1, at, got, false, 'debuff');
          break;
        }
        case 'delay': {
          const ts = targets(a.to, ti);
          ts.forEach(i => { fg[i] = Math.max(-100, fg[i] - a.n); }); // never more than one whole action behind
          if (ts.length) ev('status', `${who}: ${ts.length > 1 ? 'every foe loses' : `${the(foes[ts[0]])} loses`} ground.`, -1, ts.length > 1 ? -2 : ts[0], 0, false, 'chill');
          break;
        }
        case 'freeze': case 'blind': {
          for (const i of targets(a.to, ti)) {
            if (a.k === 'freeze') { if (held(i, 'frozen')) { freeze(i); continue; } S[i].frozen = 1; ev('react', `${who}: ${the(foes[i])} is frozen solid!`, -1, i, 0, true, 'chill'); }
            else { if (held(i, 'blind')) continue; S[i].blind = 1; ev('status', `${who}: ${the(foes[i])} is blinded.`, -1, i, 0, true, 'wet'); }
          }
          break;
        }
        case 'detonate': {
          for (const i of targets(a.to, ti)) {
            const n = S[i][a.s]; if (!n) continue;
            const d = harm(i, n * a.x, 'true'); ev('cast', `${who}: ${STATUS_LABEL[a.s]} ${n} erupts on ${the(foes[i])} for ${d}.`, -1, i, d, true, a.s);
          }
          break;
        }
        case 'pay': { const d = Math.min(Math.max(0, Math.round(hp) - 1), Math.round(s.maxHp * a.x)); if (d > 0) { hp -= d; ev('hit', `${who}: you pay ${d} HP.`, -1, -1, d, true, 'bleed'); } break; }
        case 'cure': {
          let left = a.n, any = 0;
          while (left-- > 0) {
            const worst = (['bleed', 'burn', 'shock', 'chill', 'mark'] as const).reduce<'bleed' | 'burn' | 'shock' | 'chill' | 'mark' | 'poison'>((b, k) => (H[k] > (b === 'poison' ? poison : H[b]) ? k : b), 'poison');
            if (worst === 'poison') { if (poison <= 0) break; poison--; } else H[worst]--;
            any++;
          }
          if (any) ev('heal', `${who}: cures ${any} stack${any > 1 ? 's' : ''} of your conditions.`, -1, -1, 0);
          break;
        }
      }
    }
    reap();
  };
  let curTrig: Fx['on'] | '' = '';
  const timed: { stat: 'atk' | 'mag' | 'def' | 'spd'; n: number; left: number }[] = [];
  const trig = (t: Fx['on'], ti = -1, amt = 0) => {
    if (depth > 3) return;
    batch++; depth++;
    const prevTrig = curTrig; curTrig = t;
    for (const h of fx) {
      if (h.fx.on !== t) continue;
      if (h.fx.if && !(ti >= 0 && S[ti][h.fx.if] > 0)) continue;
      if (h.fx.n && ++h.count % h.fx.n !== 0) continue;
      const reps = h.pet && sp('pack') ? 2 : 1;
      const prevPet = petNow; if (h.pet) petNow = h.id;
      for (let r = 0; r < reps; r++) doActs(h.fx.do, ti, amt, h.fx.say ?? h.src, h.pet);
      petNow = prevPet;
    }
    curTrig = prevTrig;
    depth--; batch--;
    if (!batch) flush();
  };

  // ---------- spells ----------
  const rotation = rotationOf(run.day, run.owned);
  let spellIx = 0, casts = 0;
  const cost = (x: Spell) => spellMp(SPELLS[x].mp, cls === 'mage');
  const fg = foes.map(() => 0);
  const turns = foes.map(() => 0);
  const swiftCount = foes.map(() => 0);
  const oilCount = foes.map(() => 0);
  let hits = 0, blows = 0, actions = 0, frenzy = 0, stab = cls === 'rogue';
  const base0 = { atk: s.atk, def: s.def, mag: s.mag, spd: s.spd };
  heroBadges = () => [
    barrier > 0 && `barrier${Math.round(barrier)}`, poison > 0 && `poison${poison}`,
    H.bleed > 0 && `hbleed${H.bleed}`, H.mark > 0 && `hmark${H.mark}`, H.burn > 0 && `hburn${H.burn}`, H.chill > 0 && `hchill${H.chill}`, H.shock > 0 && `hshock${H.shock}`, H.oil > 0 && `hoil${H.oil}`, H.tracked > 0 && 'htracked',
    ...(['atk', 'def', 'mag', 'spd'] as const).map(k => { const d = s[k] - base0[k] + (k === 'atk' ? frenzy : 0); return d > 0 ? `${k}+${d}` : d < 0 ? `${k}${d}` : ''; }),
    stand && 'stand', wind && 'wind',
  ].filter(Boolean).join(' ');

  const cast = (x: Spell) => batched(() => castNow(x));
  /** free: a class's signature spell fired by its ability; it doesn't count as casting (no 'cast' triggers, Prism or echoes). */
  const castNow = (x: Spell, free = false) => {
    const def = SPELLS[x];
    casting++;
    const prevSpell = spellNow; spellNow = x;
    let ti = lowest();
    if (def.acts) {
      const first = def.acts.find(a => 'to' in a) as { to?: Who } | undefined;
      if (first?.to === 'highest') ti = highest();
      ev('cast', `You cast ${def.name}.`, -1, -1, 0, true, 'cast');
      doActs(def.acts, ti, 0, def.name);
    } else {
      switch (x) {
        case 'raise': {
          const up = allies.filter(a => a.skel && a.hp > 0), hp = Math.round(s.mag * ALLY.skelHp);
          if (up.length < ALLY.skelMax) { allies.push({ name: 'skeleton', hp, maxHp: hp, skel: true }); ev('shield', `You raise a skeleton (${hp} HP) to fight beside you.`, -1, -1, hp, true); }
          else { up.forEach(a => { a.hp = a.maxHp; }); ev('shield', 'Your skeletons knit back together.', -1, -1, 0, true); }
          break;
        }
      }
    }
    casting--;
    spellNow = prevSpell;
    reap();
    if (free) return;
    casts++;
    if (sp('prism') && alive()) { const k = (['burn', 'chill', 'shock'] as Status[])[(n - 1) % 3]; /* one element per room, so Prism alone never reacts */ const j = ti >= 0 && foes[ti].hp > 0 ? ti : lowest(); if (j >= 0) { apply(j, k, 2); ev('status', `Prism: ${STATUS_LABEL[k]} 2 on ${the(foes[j])}.`, -1, j, 2, false, k); } }
    trig('cast', ti >= 0 && foes[ti].hp > 0 ? ti : lowest());
    flushSiphon();
  };
  const castSpell = (): boolean => {
    if (!rotation.length) return false;
    const x = rotation[spellIx % rotation.length];
    const c = (spellIx < rotation.length ? Math.ceil(cost(x) / 2) : cost(x)) * (sp('overcharge') ? 2 : 1); // first cycle through the spellbook: half MP
    if (mp >= c) mp -= c;
    else if (sp('bloodmagic') && hp > c * 2 + 1) { hp -= c * 2; ev('hit', `You pay ${c * 2} HP in blood.`, -1, -1, c * 2, true, 'bleed'); }
    else return false; // not enough mana for the next spell: plain attack
    spellIx++;
    cast(x);
    if (sp('twin') && casts === 1 && alive()) { ev('cast', 'Spellweave: your first spell echoes!', -1, -1, 0, true, 'cast'); cast(x); }
    if (sp('echo') && casts % 3 === 0 && alive()) { ev('cast', 'Spellweave: the spell echoes!', -1, -1, 0, true, 'cast'); cast(x); }
    if (spellIx % rotation.length === 0) { if (sp('ouro')) { mp = Math.min(s.maxMp, mp + Math.round(s.maxMp / 2)); ev('status', 'Ouroboros: the rotation loops, MP flows back.', -1, -1, 0, true, 'buff'); } trig('loop'); }
    return true;
  };

  let comboT = -1, comboN = 0;
  const strike = () => {
    const ti = sp('deadeye') ? highest() : lowest();
    if (ti < 0) return;
    const f = foes[ti];
    run.attacks++;
    if (has(f, 'swift') && !S[ti].tracked && ++swiftCount[ti] % 6 === 0) { ev('miss', `${cap(the(f))} evades your blow.`, -1, ti); return; }
    if (S[ti].oil > 0 && !S[ti].tracked && procs(Math.min(5, S[ti].oil), ++oilCount[ti])) { ev('miss', `Your blow slips off the oiled ${f.name}.`, -1, ti, 0, false, 'oil'); return; } // Oil: +1 Evade per stack for the foe, max +5
    hits++;
    if (sp('wild')) { // Wild Magic: weapon blows mend the foe instead
      const h = Math.min(f.maxHp - f.hp, Math.max(1, Math.round(s.atk + frenzy - f.def)));
      f.hp += h; ev('fheal', `Wild magic: your blow heals ${the(f)} (+${h}).`, -1, ti, h, true);
      trig('hit', ti, 0); reap(); return;
    }
    let dmg = s.atk + frenzy;
    if (s.rage > 0 && hp < s.maxHp * 0.5) dmg *= 1 + s.rage;
    const crit = procs(s.crit, hits);
    if (crit) dmg *= s.critMult;
    const power = (flags.has('powerStrike') && run.attacks % 3 === 0) || (sp('opener') && hits === 1);
    if (power) dmg *= 3;
    const backstab = stab || (cls === 'rogue' && S[ti].tracked > 0); stab = false; // Backstab: also every hit on a Tracked foe
    if (backstab) dmg *= 4;
    if (sp('snowball')) dmg += 3 * S[ti].chill;
    if (cls === 'berserker') frenzy += 1;
    if (sp('deadeye')) dmg *= 1.3;
    if (sp('combo')) { if (ti === comboT) comboN++; else { comboT = ti; comboN = 0; } dmg *= 1 + 0.25 * comboN; }
    if (sp('headsman') && f.hp > f.maxHp * 0.5) dmg *= 0.7;
    const shatter = S[ti].frozen > 0;
    dmg = harm(ti, dmg, 'phys');
    ev(crit || power || backstab || shatter ? 'crit' : 'hit', `${shatter ? 'Shatter! ' : ''}${backstab ? 'Backstab! ' : ''}${power ? 'Power strike! ' : ''}You ${crit ? 'critically ' : ''}hit ${the(f)} for ${dmg}.`, -1, ti, dmg);
    if (sp('exsang') && f.hp > 0 && S[ti].bleed > 0) { const b = S[ti].bleed; S[ti].bleed = 0; const d = harm(ti, b * 3, 'true'); ev('dot', `Exsanguinate! ${cap(the(f))} loses ${b} Bleed at once: ${d}.`, -1, ti, d, false, 'bleed'); }
    if (shatter) trig('react', ti);
    if (has(f, 'spikes') && dmg > 0) { const d = Math.max(1, Math.round(dmg * 0.2)); lose(d); ev('hit', `${cap(the(f))}'s spikes cut you for ${d}.`, ti, -1, d); afterHit(); }
    if (s.splash > 0) {
      const spl = Math.max(1, Math.round(dmg * s.splash));
      let any = false;
      foes.forEach((o, i) => { if (i !== ti && o.hp > 0) { dealt(o, spl); any = true; } });
      if (any) ev('spell', `Splash! (${spl} to others)`, -1, -2, spl);
    }
    if (s.lifesteal > 0) heroHeal(dmg * s.lifesteal, 'Lifesteal heals you.');
    if (cls === 'paladin' && foes[ti].hp > 0 && mp >= smiteCost) { mp -= smiteCost; const d = harm(ti, s.mag, 'magic'); ev('cast', `Smite hits ${the(foes[ti])} for ${d}.`, -1, ti, d, true); } // Smite: MP for MAG on every hit
    if (cls === 'jester' && foes[ti].hp > 0) { const k = (['wet', 'oil', 'shock'] as Status[])[(n - 1) % 3]; apply(ti, k, 2); if (k === 'oil') oilYou(2); } // Mayhem: one trick per room
    trig('hit', ti, dmg);
    if (crit) trig('crit', ti, dmg);
    reap(); flushSiphon();
  };
  function volley() {
    foes.forEach((f, i) => harm(i, s.atk + frenzy, 'phys'));
    ev('spell', `Volley! Arrows strike every foe.`, -1, -2, s.atk);
    reap();
  }
  const act = () => {
    actions++;
    for (const b of timed) if (b.left > 0 && --b.left === 0) { s[b.stat] -= b.n; ev('status', `Your battle-start +${b.n} ${b.stat.toUpperCase()} wears off.`, -1, -1, 0, false, 'buff'); }
    trig('turn', lowest());
    allies.forEach((a, k) => { if (a.skel && a.hp > 0 && alive()) { const j = lowest(); const d = harm(j, s.mag * ALLY.skelHit, 'magic'); allyNow = k; ev('cast', `Your skeleton slashes ${the(foes[j])} for ${d}.`, -1, j, d, true); allyNow = -1; reap(); } });
    if (!alive()) return;
    castSpell(); // the next spell in the rotation, if there's MP for it...
    if (cls === 'mage' && alive() && actions % 2 === 0) castSpell(); // Arcane Flow: a second spell every other turn
    if (cls === 'ranger' && actions % 2 === 0 && alive()) volley();
    if (alive()) { // ...then a weapon attack, every turn
      strike();
      if ((cls === 'monk' || (cls === 'berserker' && hp < s.maxHp * 0.5)) && alive()) strike();
    }
    if (cls === 'cleric') heroHeal(Math.round(s.maxHp * 0.03), '');
    if (s.regen > 0) heroHeal(s.regen, '');
    if (s.mpRegen > 0) mp = Math.min(s.maxMp, mp + s.mpRegen);
  };

  // ---------- battle start ----------
  const begin = () => {
  if (run.restBar) { const b = addBarrier('rest', run.restBar); run.restBar = 0; if (b) ev('shield', `Well rested: barrier ${b}.`, -1, -1, b, true); }
  if (sp('piggy')) { const b = Math.floor(run.gold / 6); if (b) { s.atk += b; ev('status', `Piggy Bank: +${b} ATK from your savings.`, -1, -1, b, false, 'gold'); } }
  if (sp('tome')) { const b = Math.floor(run.xp / 3); if (b) { s.mag += b; ev('status', `Scholar: +${b} MAG from unspent xp.`, -1, -1, b, false, 'buff'); } }
  if (s.opener > 0) {
    foes.forEach((f, i) => harm(i, s.opener, 'phys'));
    ev('spell', `Battle start: ${s.opener} to all!`, -1, -2, s.opener);
    reap();
  }
  // foes' openers
  foes.forEach((f, i) => {
    if (has(f, 'venom')) hex('poison', 3, f);
    if (has(f, 'scorch')) hex('burn', 4, f);
    if (has(f, 'rally')) { foes.forEach(o => { if (o !== f) { o.atk = Math.round(o.atk * 1.25); o.mag = Math.round(o.mag * 1.25); } }); ev('status', `${cap(the(f))} rallies its allies: +25% damage.`, i, -2, 0, false, 'buff'); }
  });
  if (cls === 'ranger') volley();
  if (cls === 'druid') { const p = 1 + [...run.owned.items, ...run.owned.skills].filter(id => PETS.has(id)).length; s.mag += p; ev('status', `Wild Pack: +${p} MAG from your ${p} pet${p > 1 ? 's' : ''}.`, -1, -1, p, false, 'buff'); }
  if (sp('fallen') && alive()) { const b = Math.round(s.mag); batched(() => foes.forEach((f, i) => apply(i, 'burn', b))); ev('status', `Broken Halo: Burn ${b} on every foe.`, -1, -2, b, false, 'burn'); hex('burn', b, 'Broken Halo'); }
  trig('start', highest());
  if (sp('hourglass') && alive()) { ev('status', 'Hourglass: time bends, you act first.', -1, -1, 0, true, 'buff'); act(); }
  };

  const sting = (f: Foe) => { // a foe's edge condition: lands on blocked blows too, not on evades
    const e = f.edge; if (!e || e === 'atk' || e === 'def' || e === 'spd') return;
    hex(e, e === 'mark' ? 1 : edgeStacks(f.boss ? EDGE_BOSS : EDGE_ROOM), f);
  };
  let worn = 0; // Battered: speedy foes' hits since your last turn, each wearing armour down by BATTER
  const hurt = (f: Foe, i: number, raw: number, magic: boolean, verb: string, pre = false) => {
    const guard = magic || pre ? 0 : s.def * Math.max(0, 1 - BATTER * worn); // armour never stops the last 1; magic goes to MP below
    if (f.fast) worn++;
    let dmg = pre ? Math.max(1, Math.round(raw)) : Math.max(1, Math.round((raw - guard) * (1 + 0.1 * H.mark) * (H.tracked ? 1.2 : 1)));
    if (cls === 'knight') { dmg = Math.max(1, Math.round(dmg * 0.75)); s.maxMp += 2; mp += 2; }
    if (magic && sp('mirror')) { const d = harm(i, refl(i, dmg), 'true'); reflNow = true; ev('cast', `Your mirror reflects ${d} back at ${the(f)}.`, -1, i, d, true); reflNow = false; reap(); }
    if (barrier > 0) {
      const ab = Math.min(barrier, dmg); soak(ab); dmg -= ab;
      if (sp('bash') && f.hp > 0) { const d = harm(i, refl(i, ab), 'true'); reflNow = true; ev('cast', `Your spikes bite ${the(f)} for ${d}.`, -1, i, d); reflNow = false; reap(); }
      if (dmg === 0) { ev('block', `Your barrier absorbs ${the(f)}'s ${magic ? 'spell' : 'blow'}.`, i, -1, 0, magic); trig('block', i); return 0; }
    }
    if (magic && mp >= MP_PER_DMG) { // MP is a barrier against magic
      const ab = Math.min(dmg, Math.floor(mp / MP_PER_DMG)); mp -= ab * MP_PER_DMG; dmg -= ab;
      if (dmg === 0) { ev('block', `Your MP absorbs ${the(f)}'s spell (-${ab * MP_PER_DMG} MP).`, i, -1, 0, true); trig('block', i); return 0; }
    }
    justSaved = false; lose(dmg);
    const saved = justSaved;
    ev('hit', `${cap(the(f))} ${verb} you for ${dmg}.${saved ? ' You refuse to fall!' : ''}`, i, -1, dmg, magic);
    if (hp > 0) trig('hurt', i, dmg);
    if (sp('backwash') && hp > 0 && f.hp > 0 && (poison > 0 || H.bleed + H.burn + H.chill + H.shock + H.mark > 0)) { // Backwash: your conditions jump to the attacker
      batched(() => { for (const k of ['bleed', 'burn', 'chill', 'shock', 'mark'] as const) if (H[k] > 0) { apply(i, k, H[k], true); H[k] = 0; } if (poison > 0) { apply(i, 'poison', poison, true); poison = 0; } });
      ev('status', `Backwash: your afflictions wash onto ${the(f)}.`, -1, i, 0, false, 'wet');
    }
    return dmg;
  };

  function afterHit() { // hoisted: weapon spikes can hurt you before the foes' code below is reached
    if (hp > 0 && hp < s.maxHp * 0.5 && !low) { low = true; trig('low', lowest()); }
    if (hp > 0 && hp < s.maxHp * 0.3 && run.potionsUsed < s.potions) { run.potionsUsed++; heroHeal(s.maxHp * 0.5, 'You quaff a healing potion.'); }
    if (hp > 0 && hp < s.maxHp * 0.25 && wind) { wind = false; heroHeal(s.maxHp * 0.5, 'You catch your second wind.'); }
    if (hp <= 0 && run.revivesUsed < s.revives) {
      run.revivesUsed++; hp = s.maxHp * 0.5; poison = 0; H.bleed = H.burn = H.chill = H.mark = H.shock = 0;
      ev('revive', 'A holy light restores you!', -1, -1, Math.round(hp));
    }
  }

  let summoned = 0;
  const join = (m: Foe) => {
    foes.push(m); S.push({ burn: 0, chill: 0, shock: 0, poison: 0, bleed: 0, wet: 0, oil: 0, mark: 0, confuse: 0, tracked: 0, frozen: 0, blind: 0, guard: 0 });
    fg.push(0); turns.push(0); swiftCount.push(0); oilCount.push(0);
    weak.push({ atk: 0, def: 0, mag: 0, spd: 0 }); orig.push({ atk: m.atk, def: m.def, mag: m.mag, spd: m.spd });
  };
  /** A boss calls a minion from its lair: a fresh foe joins the fight. */
  const summon = (f: Foe, i: number) => {
    const th = THEME_OF[f.kind], names = th ? th.foes.slice(-2) : [];
    const pool = [...MONSTER_LIST, ...MINION_LIST];
    const t = pool.find(m => m.name === names[summoned % Math.max(1, names.length)]) ?? pool.find(m => m.name === 'skeleton')!;
    const hp = Math.max(8, Math.round(f.maxHp * 0.12));
    const m: Foe = { ch: t.ch, name: t.name, kind: t.name, hp, maxHp: hp, atk: Math.round(f.atk * 0.35), def: t.def, mag: Math.round(f.mag * 0.35), spd: n <= DAILY_ROOMS ? Math.min(t.spd, FOE_SPD_CAP) : t.spd, abil: t.abil.filter(a => a !== 'heal'), boss: false, art: t.art };
    summoned++;
    join(m);
    ev('status', `${cap(the(f))} summons ${/^[aeiou]/.test(m.name) ? 'an' : 'a'} ${m.name}!`, i, foes.length - 1, 0, true, 'buff');
    if (record) events[events.length - 1].add = { ...m };
  };
  /** The start of foe i's turn: its conditions tick and may cost it the turn. False: it doesn't act. */
  const foeTick = (i: number): boolean => {
    const f = foes[i], R = S[i];
    const t = ++turns[i];
    if (R.burn > 0) {
      const d = harm(i, R.burn, 'dot'); ev('dot', `${cap(the(f))} burns for ${d}.`, i, i, d, true, 'burn');
      if (!sp('pyro')) R.burn = Math.floor(R.burn / 2);
    }
    if (R.oil > 0) R.oil = Math.floor(R.oil / 2); // Oil fades like Burn
    if (R.poison > 0 && f.hp > 0) {
      const d = harm(i, R.poison * (sp('venomblood') ? 2 : 1), 'dot', 1); ev('dot', `Poison eats at ${the(f)} for ${d}.`, i, i, d, true, 'poison');
      if (sp('hydra')) heroHeal(Math.floor(d / 2), 'The hydra fang drinks.');
    }
    reap();
    if (f.hp <= 0) return false;
    if (R.guard > 0) R.guard--;
    if (R.frozen) { R.frozen = 0; R.guard = f.boss ? 3 : 2; ev('miss', `${cap(the(f))} is frozen and can't move!`, i, i, 0, false, 'chill'); return false; }
    if (has(f, 'regen') && f.hp < f.maxHp) { const h = Math.max(1, Math.round(f.maxHp * 0.04)); f.hp = Math.min(f.maxHp, f.hp + h); ev('fheal', `${cap(the(f))} regenerates.`, i, i, h); }
    if (has(f, 'heal') && t % 3 === 0) {
      let wi = -1;
      foes.forEach((o, j) => { if (o.hp > 0 && o.hp < o.maxHp * 0.6 && (wi < 0 || o.hp / o.maxHp < foes[wi].hp / foes[wi].maxHp)) wi = j; });
      if (wi >= 0) {
        const h = Math.round(f.mag * 2 + 4); foes[wi].hp = Math.min(foes[wi].maxHp, foes[wi].hp + h);
        ev('fheal', `${cap(the(f))} heals ${wi === i ? 'itself' : the(foes[wi])} (+${h}).`, i, wi, h, true); return false;
      }
    }
    if (R.bleed > 0) {
      const d = harm(i, R.bleed, 'dot'); ev('dot', `${cap(the(f))} bleeds for ${d}.`, i, i, d, false, 'bleed');
      if (sp('leech')) heroHeal(d, 'The leeches feed you.');
      if (!R.tracked && !sp('bloodmoon')) R.bleed--; reap(); if (f.hp <= 0) return false;
    }
    if (R.blind) { R.blind = 0; R.guard = f.boss ? 3 : 2; ev('miss', `${cap(the(f))} swings blindly through the steam.`, i, -1, 0, false, 'wet'); return false; }
    if (R.confuse > 0) {
      R.confuse--; if (!R.confuse) R.guard = f.boss ? 3 : 2;
      const j = foes.findIndex((o, k) => k !== i && o.hp > 0);
      const tgt = j >= 0 ? j : i;
      const d = harm(tgt, f.atk * 0.5, 'phys');
      ev('hit', `${cap(the(f))} is confused and hits ${tgt === i ? 'itself' : the(foes[tgt])} for ${d}.`, i, tgt, d, false, 'confuse');
      reap(); return false;
    }
    return true;
  };
  const foeTurn = (i: number) => {
    if (!foeTick(i)) return;
    const f = foes[i], R = S[i], t = turns[i];
    if (has(f, 'frenzy')) { const g = Math.max(1, Math.round(f.atk * 0.1)); f.atk += g; f.mag += f.mag ? g : 0; }
    if (has(f, 'zap') && t % 3 === 0) hex('shock', 2, f);
    if (has(f, 'oiler')) { // oils its strongest ally (or itself) so your blows slip
      let j = -1; foes.forEach((o, k) => { if (o.hp > 0 && k !== i && (j < 0 || o.hp > foes[j].hp)) j = k; }); if (j < 0) j = i;
      if (!pend.has(j)) pend.set(j, { ...S[j] });
      S[j].oil = Math.min(CAP.oil, S[j].oil + 2); flush(); oilYou(2);
      ev('status', `${cap(the(f))} slicks ${j === i ? 'itself' : the(foes[j])} with oil, and you with it.`, i, j, 2, false, 'oil');
    }
    if (has(f, 'harden') && t % 4 === 0) { f.def += 3; ev('status', `${cap(the(f))} hardens: +3 DEF.`, i, i, 3, false, 'buff'); }
    if (has(f, 'cleanse') && t % 4 === 0 && (['burn', 'chill', 'shock', 'poison', 'bleed', 'wet', 'oil', 'mark'] as Status[]).some(k => R[k] > 0)) {
      (['burn', 'chill', 'shock', 'poison', 'bleed', 'wet', 'oil', 'mark'] as Status[]).forEach(k => { R[k] = 0; });
      ev('status', `${cap(the(f))} cleanses itself of every condition.`, i, i, 0, true, 'buff');
    }
    if (has(f, 'summon') && t % 5 === 0 && summoned < 3) { summon(f, i); return; }
    if (has(f, 'breath') && t % 4 === 0) { if (hurt(f, i, f.mag * 2.2, true, 'breathes fire on')) foeHex(f); sting(f); afterHit(); return; }
    if (has(f, 'bolt') && t % 3 === 2) {
      const sp = FOE_SPELLS[f.spell ?? 'bolt'];
      const d = hurt(f, i, f.mag * sp.x, true, sp.verb);
      if (sp.leaves && d > 0) { const [k, m] = sp.leaves; if (k === 'oil') { oilYou(m); if (!pend.has(i)) pend.set(i, { ...S[i] }); S[i].oil = Math.min(CAP.oil, S[i].oil + m); flush(); ev('status', `${cap(the(f))}'s ${sp.name} slicks you both with oil.`, i, -1, m, true, 'oil'); } else hex(k, m, `${cap(the(f))}'s ${sp.name}`); }
      if (d) foeHex(f); sting(f);
      if (d && (sp.heal || has(f, 'drain'))) f.hp = Math.min(f.maxHp, f.hp + Math.round(d * (sp.heal ?? 0.5)));
      afterHit(); return;
    }
    if (ward > 0) { ward--; ev('block', `Your ward blocks ${the(f)}'s blow.`, i, -1); trig('block', i); sting(f); return; }
    const ethereal = has(f, 'ethereal');
    // Foes go for the unarmoured first: while any ally stands, blows land on the weakest one
    const a = allies.filter(x => x.hp > 0).sort((x, y) => x.hp - y.hp)[0];
    if (a) {
      const d = Math.max(1, Math.round((ethereal ? f.mag : f.atk) * (has(f, 'enrage') && f.hp < f.maxHp * 0.5 ? 1.5 : 1)));
      a.hp -= d;
      allyNow = allies.indexOf(a);
      ev('block', `${cap(the(f))} hits your ${a.name} for ${d}.${a.hp <= 0 ? ` Your ${a.name} crumbles.` : ''}`, i, -1, d, ethereal || has(f, 'arcane'));
      allyNow = -1;
      return;
    }
    if (!ethereal && !H.tracked && procs(s.evade + Math.min(5, H.oil), ++blows)) { ev('miss', `You ${H.oil ? 'slip past' : 'evade'} ${the(f)}.`, i, -1); trig('evade', i); return; }
    let atk = ethereal ? f.mag : f.atk;
    if (has(f, 'enrage') && f.hp < f.maxHp * 0.5) atk *= 1.5;
    const d = hurt(f, i, atk, ethereal || has(f, 'arcane'), has(f, 'enrage') && f.hp < f.maxHp * 0.5 ? 'furiously hits' : 'hits');
    sting(f);
    // any blow that reaches your HP, even for 1, leaves its conditions; barrier, evades and wards stop them
    if (d > 0 && has(f, 'poison')) poison = Math.min(10, poison + 2);
    if (d > 0) foeHex(f);
    if (d > 0 && has(f, 'drain')) f.hp = Math.min(f.maxHp, f.hp + Math.round(d * 0.5));
    if (d > 0 && s.thorns > 0 && f.hp > 0) {
      const th = harm(i, refl(i, d * s.thorns), 'true');
      reflNow = true; ev('hit', `Reflect hits ${the(f)} for ${th}.`, -1, i, th); reflNow = false;
    }
    reap();
    afterHit();
  };

  /** Your turn: your own conditions tick, then you act. */
  const heroTurn = () => {
    worn = 0;
    if (poison > 0) {
      lose(poison); ev('hit', `Poison burns you for ${poison}.`, -1, -1, poison, true); poison--;
      afterHit(); if (hp <= 0) return;
    }
    if (H.burn > 0) { const d = H.burn; lose(d); H.burn = Math.floor(H.burn / 2); ev('hit', `You burn for ${d}.`, -1, -1, d, true); afterHit(); if (hp <= 0) return; }
    if (H.bleed > 0) { const d = H.bleed; lose(d); if (!H.tracked) H.bleed--; ev('hit', `You bleed for ${d}.`, -1, -1, d, false); afterHit(); if (hp <= 0) return; }
    if (H.shock > 0 && poison > 0) { H.shock = 0; poison--; ev('react', 'Seizure! Poison and Shock lock you up: you lose your turn.', -1, -1, 0, true, 'react'); return; }
    if (H.shock > 0) { const d = 2 * H.shock; lose(d); H.shock--; ev('hit', `The shock jolts you for ${d}.`, -1, -1, d, true); afterHit(); if (hp <= 0) return; }
    if (H.chill > 0) H.chill--;
    if (H.oil > 0) H.oil = Math.floor(H.oil / 2); // Oil fades like Burn
    act();
  };

  // Rounds. You act once a round. Each foe is compared with you alone: for every full 10 SPD it has over you it acts once
  // more per round (8 vs 28: three times), and for every full 10 you have over it, it waits a round longer (28 vs 8: every
  // third round). Within 10 of each other you go one for one. Chill takes 1 SPD per stack on both sides; Frost Nova and pets can push a foe's
  // next action back. Inside a round, everyone's actions are spread evenly and the faster side moves first.
  const first = flags.has('firstStrike');
  let hg = first ? 100 : 0; // Always act first: a free opening action
  let rounds = 0;
  const maxRounds = opts.maxRounds ?? MAX_TICKS;
  const loop = () => { while (hp > 0 && alive() > 0 && rounds++ < maxRounds) {
    const me = s.spd - H.chill; // Chill: -1 SPD per stack
    hg += 100;
    const q: { who: number; t: number; spd: number }[] = [];
    const nh = Math.floor(hg / 100);
    for (let j = 0; j < nh; j++) q.push({ who: -1, t: j / nh, spd: first ? Infinity : me });
    foes.forEach((f, i) => {
      if (f.hp <= 0) return;
      const fs = f.spd - S[i].chill;
      fg[i] += 100 * paceOf(fs, me);
      const nf = Math.floor(fg[i] / 100 + 1e-6); // slow foes gain 1/2, 1/3... of an action a round
      for (let j = 0; j < nf; j++) q.push({ who: i, t: j / nf, spd: fs });
    });
    q.sort((a, b) => a.t - b.t || b.spd - a.spd || a.who - b.who);
    for (const x of q) {
      if (hp <= 0 || !alive()) break;
      if (x.who < 0) { if (hg < 100) continue; hg -= 100; heroTurn(); }
      else if (foes[x.who].hp > 0 && fg[x.who] >= 100 - 1e-6) { fg[x.who] -= 100; foeTurn(x.who); }
    }
  } };

  /** vs: a blow from the other hero lands on you. Their battle already took off your DEF and added their bonuses. */
  const receive = (d: number, mode: DmgMode, raw = false, blow = 0): number => {
    const outer = taking; taking = blow; // blows nest: your answer to this one may set off theirs
    try { return take(d, mode, raw); } finally { taking = outer; }
  };
  const take = (d: number, mode: DmgMode, raw: boolean): number => {
    if (hp <= 0 || d <= 0) return 0;
    const o = foes[0];
    if (raw || mode === 'dot') { // conditions and executions skip every defence
      const before = hp; lose(d); const got = Math.round(Math.min(before, before - hp));
      ev('hit', raw ? `${cap(the(o))} finishes you off.` : `You suffer ${Math.round(d)} from ${the(o)}'s conditions.`, raw ? 0 : -1, -1, Math.round(d), true);
      afterHit(); return Math.max(0, got);
    }
    if (mode === 'phys') {
      if (!H.tracked && procs(s.evade + Math.min(5, H.oil), ++blows)) { ev('miss', `You evade ${the(o)}.`, 0, -1); trig('evade', 0); return 0; }
      if (ward > 0) { ward--; ev('block', `Your ward blocks ${the(o)}'s blow.`, 0, -1); trig('block', 0); return 0; }
    }
    const before = hp;
    const got = hurt(o, 0, d, mode === 'magic', mode === 'magic' ? 'blasts' : 'hits', true);
    if (got > 0 && mode === 'phys' && s.thorns > 0 && o.hp > 0) {
      const th = harm(0, refl(0, got * s.thorns), 'true');
      reflNow = true; ev('hit', `Reflect hits ${the(o)} for ${th}.`, -1, 0, th); reflNow = false;
    }
    reap(); afterHit();
    return Math.max(0, Math.round(before - Math.max(hp, 0)));
  };
  const side: PvpSide = {
    hp: () => hp,
    stat: k => s[k] + (k === 'atk' ? frenzy : 0) - (k === 'spd' ? H.chill : 0),
    receive, heal: h => heroHeal(h, ''),
    snap: () => ({ hp: Math.max(0, Math.round(hp)), maxHp: s.maxHp, mp: Math.round(mp), maxMp: s.maxMp, fs: badges()[0], hs: heroBadges(),
      al: allies.length ? allies.map(a => `${Math.max(0, Math.round(a.hp))}/${a.maxHp}`).join(' ') : undefined }),
  };
  /** vs: what this battle needs from outside. */
  const vs = {
    side, first,
    /** Your speed this moment, with Chill you put on yourself and Chill the other hero put on you. */
    chillOnFoe: () => S[0].chill,
    /** The other hero's turn starts: the conditions you put on them tick. False: they lose the turn. */
    tick: () => foeTick(0),
    turn: () => heroTurn(),
    say: (kind: EvKind, msg: string) => ev(kind, msg),
    hpNow: () => hp, maxHp: s.maxHp, dealt: () => dmgOut,
  };

  const end = (): FightResult => {

  run.pts.hurt -= taken * SCORE.hurt;
  const timedOut = hp > 0 && alive() > 0, hpEnd = Math.max(0, Math.round(hp));
  if (hp <= 0 || alive() > 0) {
    const fi = foes.findIndex(f => f.hp > 0);
    run.killer = fi >= 0 ? the(foes[fi]) : 'exhaustion';
    run.dead = true; hp = 0;
    ev('death', `You were slain by ${run.killer} in room ${n}.`);
  } else {
    run.room = n;
    run.pending = true;
    run.pts.rooms += SCORE.room;
    if (n % DAILY_ROOMS === 0) run.pts.boss += SCORE.boss;
    ev('clear', `Victory! Room ${n} cleared in ${actions} actions.`);
    trig('clear');
    if (s.rest > 0) heroHeal(s.rest, `You rest (+${s.rest}).`);
    mp = s.maxMp; // MP fully regenerates between rooms; HP only via Rest
  }
  const base = heroStats(run.day, run.owned).stats; // battle buffs end with the battle
  run.lost = Math.round(base.maxHp - Math.min(hp, base.maxHp));
  run.mpLost = Math.round(base.maxMp - Math.min(mp, base.maxMp));
  return { events, foes: start, rounds: Math.min(rounds, maxRounds), dealt: dmgOut, timedOut, hpEnd };
  };
  return { begin, loop, end, vs, events, start };
}
const HERO_COND: Record<HeroCond, string> = { bleed: 'Bleeding', mark: 'Marked', burn: 'Burning', chill: 'Chilled', poison: 'Poisoned', tracked: 'Tracked', shock: 'Shocked' };
const STATUS_LABEL: Record<Status, string> = { burn: 'Burn', chill: 'Chill', shock: 'Shock', poison: 'Poison', bleed: 'Bleed', wet: 'Wet', oil: 'Oil', mark: 'Mark', confuse: 'Confusion', tracked: 'Tracked' };

/** The free skill or spell after clearing room n. Fixed for the day, whatever the hero owns or plays as.
 *  The pool opens up room by room at the same pace as the old item loot (cheapest skills first). */
export function lootFor(run: Run, n = run.room): Mod {
  const r = mulberry32(seedOf(`${run.day.date}:loot:${n}`));
  const share = ITEMS.filter(m => m.cost <= 30 + 12 * n).length / ITEMS.length;
  const pool = [...SKILLS].sort((a, b) => a.cost - b.cost || (a.id < b.id ? -1 : 1)).slice(0, Math.max(1, Math.round(share * SKILLS.length)));
  return pool[Math.floor(r() * pool.length)];
}
/** Loot the hero already owns is paid out as its value in xp instead. */
export const lootOwned = (run: Run, n = run.room) => run.owned.skills.includes(lootFor(run, n).id);
const takeLoot = (run: Run, n: number) => { const m = lootFor(run, n); if (run.owned.skills.includes(m.id)) run.xp += m.cost; else run.owned.skills.push(m.id); };

/** The Heal reward also grants barrier equal to half max HP for the next fight. */
export const restBarOf = (run: Run) => Math.round(heroStats(run.day, run.owned).stats.maxHp / 2);
export function choose(run: Run, c: Choice) {
  if (!run.pending) return;
  const n = run.room;
  if (n % DAILY_ROOMS === 0) c = 'all'; // a slain boss gives every reward
  if (c === 'all') {
    takeLoot(run, n);
    const p = purse(n); run.gold += p.gold; run.xp += p.xp;
    run.lost = 0; run.restBar = restBarOf(run);
  } else if (c === 'loot') {
    takeLoot(run, n);
  } else if (c === 'purse') {
    const p = purse(n); run.gold += p.gold; run.xp += p.xp;
  } else if (c === 'heal') { run.lost = 0; run.restBar = restBarOf(run); }
  // 'skip' (old replays only) takes nothing and no longer scores
  run.choices.push(c);
  run.pending = false;
  run.stages.push({ items: [], skills: [], npc: [], lv: run.lvPending || undefined });
  run.lvPending = 0;
  run.offers = offersAt(run.day.date, n, npcView(run));
  run.used = [];
}

export const levelOf = (run: Run) => 1 + (run.owned.boons ?? []).filter(b => b.startsWith('lv')).length;
export const nextLevelCost = (run: Run) => levelCost(levelOf(run) + 1);
/** Levels unlock once you are in the dungeon: room 1 is always fought at level 1. */
export const MAX_LEVEL = 41; // boons exist for levels 2-41
export const canLevel = (run: Run) => run.room > 0 && !run.dead && levelOf(run) < MAX_LEVEL;
/** Buy a level with xp, any time outside battle after room 1. Its stats count from the next fight on. */
export function levelUp(run: Run, record = true): boolean {
  const c = nextLevelCost(run);
  if (!canLevel(run) || run.xp < c) return false;
  run.xp -= c;
  (run.owned.boons ??= []).push(`lv${levelOf(run) + 1}`);
  if (record) { if (run.pending) run.lvPending = (run.lvPending ?? 0) + 1; else { const st = stageOf(run); st.lv = (st.lv ?? 0) + 1; } }
  return true;
}
export function npcView(run: Run) {
  const s = heroStats(run.day, run.owned).stats;
  const spells = run.owned.skills.filter(id => modById(id).flags?.some(f => f.startsWith('sp:')));
  return { gold: run.gold, xp: run.xp, items: [...run.owned.items], skills: [...run.owned.skills], spells, lost: run.lost, maxHp: s.maxHp, price: (m: Mod) => m.cost };
}
/** The NPC waiting after the current room, given what the hero carries. */
export const npcOf = (run: Run) => npcAt(run.day.date, run.room, npcView(run).spells.length);

/** Not taken yet this visit, and not something the hero already owns. */
export const offerOpen = (run: Run, o: Offer) => {
  const [k, id] = o.key.split(':');
  return !run.used.includes(o.key) && !(k === 'item' && run.owned.items.includes(id)) && !(k === 'skill' && run.owned.skills.includes(id));
};
/** Take one NPC offer (once per visit). */
export function npcBuy(run: Run, key: string): boolean {
  const o = run.offers.find(x => x.key === key);
  if (!o || run.used.includes(key) || run.room === 0 || run.pending || run.dead || run.gold < o.gold || run.xp < o.xp) return false;
  const [kind, id] = key.split(':');
  const drop = (arr: string[], x: string) => { const i = arr.indexOf(x); if (i < 0) return false; arr.splice(i, 1); return true; };
  switch (kind) {
    case 'item': if (run.owned.items.includes(id)) return false; run.owned.items.push(id); break;
    case 'skill': if (run.owned.skills.includes(id)) return false; run.owned.skills.push(id); break;
    case 'boon': (run.owned.boons ??= []).push(id); break;
    case 'heal': run.lost = Math.max(0, run.lost - +id); break;
    case 'sac': case 'unlearn': if (!drop(run.owned.skills, id)) return false; break;
    case 'pawn': if (!drop(run.owned.items, id)) return false; break;
    case 'front': if (!drop(run.owned.skills, id)) return false; run.owned.skills.unshift(id); break;
    case 'swap': break;
    default: return false;
  }
  run.gold += (o.gain?.gold ?? 0) - o.gold;
  run.xp += (o.gain?.xp ?? 0) - o.xp;
  run.used.push(key);
  (stageOf(run).npc ??= []).push(key);
  const s = heroStats(run.day, run.owned).stats;
  run.lost = Math.max(0, Math.min(run.lost, s.maxHp - 1));
  run.mpLost = Math.max(0, Math.min(run.mpLost, s.maxMp));
  return true;
}

export function cloneRun(r: Run): Run {
  const b = (x: Build): Build => ({ items: [...x.items], skills: [...x.skills], boons: x.boons && [...x.boons], npc: x.npc && [...x.npc], lv: x.lv });
  return { ...r, owned: b(r.owned), stages: r.stages.map(b), choices: [...r.choices], pts: { ...r.pts }, offers: r.offers, used: [...r.used] };
}

export function liveScore(run: Run) {
  const p = run.pts;
  return p.rooms + p.boss + p.kills + (p.hurt ?? 0);
}

export function finalScore(run: Run) {
  const gold = run.gold * SCORE.gold;
  return { total: Math.max(0, liveScore(run) + gold), gold };
}

/** Verification: replay a run from its class, purchases, NPC visits and reward choices. */
export function replay(date: string, cls: string, stages: Build[], choices: Choice[], finished: boolean): Run | string {
  const run = newRun(date, cls);
  if (run.cls !== cls) return 'bad class';
  if (!run.day.classes.some(c => c.id === cls)) return 'class not offered today';
  for (let i = 0; i < stages.length; i++) {
    if (run.room === 0) { for (const id of [...stages[i].items, ...stages[i].skills]) if (!buy(run, id)) return `illegal purchase ${id}`; }
    else for (const key of stages[i].npc ?? []) if (!npcBuy(run, key)) return `illegal npc action ${key} before room ${run.room + 1}`;
    for (let k = 0; k < (stages[i].lv ?? 0); k++) if (!levelUp(run)) return `illegal level up before room ${run.room + 1}`;
    if (i === choices.length && finished) break;
    fight(run, false);
    if (run.dead) { if (choices[i] === 'rise' && rise(run)) continue; break; }
    if (i < choices.length && choices[i] !== 'rise') choose(run, choices[i]); else return 'missing reward choice';
  }
  return run;
}

/** Autosave: rebuild a run in progress from its class, purchases and choices. It ends either on a cleared room's
 *  reward screen (pending) or at the stop after a reward, with that stop's purchases made. */
export interface Save { v: 1; date: string; cls: string; name: string; stages: Build[]; choices: Choice[]; pending?: boolean; lvPending?: number; infinite?: boolean }
export function resume(s: Save): Run | string {
  const run = newRun(s.date, s.cls);
  if (run.cls !== s.cls) return 'bad class';
  for (let i = 0; i < s.stages.length; i++) {
    if (run.room === 0) { for (const id of [...s.stages[i].items, ...s.stages[i].skills]) if (!buy(run, id)) return `illegal purchase ${id}`; }
    else for (const key of s.stages[i].npc ?? []) if (!npcBuy(run, key)) return `illegal npc action ${key}`;
    for (let k = 0; k < (s.stages[i].lv ?? 0); k++) if (!levelUp(run, false)) return 'illegal level up';
    run.stages[i].lv = s.stages[i].lv;
    if (i === s.choices.length && !s.pending) break; // standing at this stop, before its fight
    fight(run, false);
    if (run.dead) { if (s.choices[i] === 'rise' && rise(run)) continue; return 'dead'; }
    if (i < s.choices.length) choose(run, s.choices[i]); else break; // on the reward screen
  }
  for (let k = 0; k < (s.lvPending ?? 0); k++) if (!levelUp(run)) return 'illegal level up';
  return run;
}

/** The reference "random build": picks a random offered class, then buys random affordable things until nothing is affordable. */
export function randomRun(date: string, r: Rng, d = day(date)): Run {
  return newRun(date, d.classes[Math.floor(r() * d.classes.length)].id, d);
}
export function randomShopper(run: Run, r: Rng) {
  const mods = [...run.day.shop.items, ...run.day.shop.skills];
  for (;;) {
    const ok = mods.filter(m => !run.owned.items.includes(m.id) && !run.owned.skills.includes(m.id) && (ITEMS.includes(m) ? run.gold : run.xp) >= costOf(run, m.id)!);
    const lv = canLevel(run) && run.xp >= nextLevelCost(run) ? 1 : 0; // a level is one more thing to buy (not before room 1)
    if (!ok.length && !lv) return;
    const k = Math.floor(r() * (ok.length + lv));
    if (k === ok.length) levelUp(run); else buy(run, ok[k].id);
  }
}
export function randomNpc(run: Run, r: Rng) {
  for (;;) {
    const ok = run.offers.filter(o => o.spend && offerOpen(run, o) && run.gold >= o.gold && run.xp >= o.xp);
    const lv = run.xp >= nextLevelCost(run) ? 1 : 0;
    if (!ok.length && !lv) return;
    const k = Math.floor(r() * (ok.length + lv));
    if (k === ok.length) levelUp(run); else if (!npcBuy(run, ok[k].key)) return;
  }
}
export const randomChoice = (r: Rng): Choice => (['loot', 'purse', 'heal'] as Choice[])[Math.floor(r() * 3)];
/** One random build played through the daily rooms. */
export function randomPlay(date: string, r: Rng, d = day(date)): Run {
  const run = randomRun(date, r, d);
  randomShopper(run, r);
  while (!run.dead && run.room < DAILY_ROOMS) {
    fight(run, false);
    if (run.dead && rise(run)) randomShopper(run, r);
    else if (!run.dead) { choose(run, randomChoice(r)); if (run.room < DAILY_ROOMS) randomNpc(run, r); }
  }
  return run;
}

function bossType(f: Foe) { return BOSSES.find(b => b.ch === f.ch)?.name ?? 'monster'; }
const the = (f: Foe) => (f.boss ? f.name : `the ${f.name}`);
const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
function list(names: string[]): string {
  const c = new Map<string, number>();
  names.forEach(n => c.set(n, (c.get(n) ?? 0) + 1));
  const parts = [...c].map(([n, k]) => (k > 1 ? `${k} ${n}s` : `${/^[aeiou]/.test(n) ? 'an' : 'a'} ${n}`));
  return parts.length > 1 ? parts.slice(0, -1).join(', ') + ' and ' + parts[parts.length - 1] : parts[0];
}
