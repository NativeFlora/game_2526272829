import { NEW_ITEMS, NEW_SKILLS, NEW_SPELLS, MORE_ITEMS, MORE_SKILLS, MORE_SPELLS, WEIRD_ITEMS, WEIRD_SKILLS } from './content';
import { ITEM_PRICE, SKILL_PRICE, REPRICE } from './prices';
import { describe } from './describe';
export interface Stats {
  maxHp: number; maxMp: number;
  atk: number; def: number;   // physical
  mag: number;               // magical (magic damage drains MP before HP: see MP_PER_DMG)
  spd: number;
  crit: number;      // rating: lowers a turn counter from 7 (see counter())
  critMult: number;  // crit damage multiplier
  evade: number;     // rating: every (7 - evade)th physical attack against you misses
  lifesteal: number; // fraction of damage dealt healed
  thorns: number;    // fraction of damage taken reflected
  regen: number;     // hp per hero turn
  mpRegen: number;   // mp per hero turn
  rest: number;      // HP restored after each cleared room (HP never refills on its own; MP refills fully)
  potions: number;   // heal 50% when below 30%
  revives: number;   // come back at 50% hp
  opener: number;    // flat damage to all foes at battle start
  splash: number;    // fraction of hit damage dealt to other foes
  execute: number;   // kill foes below this hp fraction
  rage: number;      // atk bonus below 50% hp
}

/** Rating -> "every Nth" (0 = never). Deterministic replacement for chance stats. */
export const every = (rating: number) => (rating > 0 ? Math.max(2, 7 - rating) : 0);
/** Turn counter for a +rating: counts down from 7. 2+ = every Nth; past that it flips negative:
 *  -N = N in a row, then one miss (6 -> -2, 7 -> -3...). 0 = never. */
export const counter = (rating: number) => (rating <= 0 ? 0 : rating <= 5 ? 7 - rating : 4 - rating);
/** Does the k-th event (1-based) proc for this rating? */
export const procs = (rating: number, k: number) => {
  const c = counter(rating);
  return c === 0 ? false : c > 0 ? k % c === 0 : k % (1 - c) !== 0;
};

export type Spell = string;
export type Flag = 'powerStrike' | 'secondWind' | 'firstStrike' | 'lastStand' | 'ward' | `sp:${string}`;

// ---------- interactions ----------
/** Statuses on foes. They react with each other (see REACTIONS) and with keystone specs. */
export type Status = 'burn' | 'chill' | 'shock' | 'poison' | 'bleed' | 'wet' | 'oil' | 'mark' | 'confuse' | 'tracked';
export const STATUS_INFO: Record<Status, { name: string; icon: string; color: string; desc: string }> = {
  burn: { name: 'Burn', icon: '🔥', color: '#ff8a3c', desc: 'Each turn: takes 2x its stacks as damage, then the stacks halve.' },
  chill: { name: 'Chill', icon: '❄', color: '#8ae0ff', desc: '-1 SPD per stack. At 5 stacks: those 5 become Frozen. While Guarded, Chill waits instead of being used up.' },
  shock: { name: 'Shock', icon: '⚡', color: '#ffe14a', desc: 'The next hit it takes deals +15% per stack.' },
  poison: { name: 'Poison', icon: '☠', color: '#8ae05a', desc: 'Each turn: takes 1x its stacks as damage. Never fades.' },
  bleed: { name: 'Bleed', icon: '🩸', color: '#ff5a7a', desc: 'On its attack: takes 2x its stacks as damage, then loses one stack.' },
  wet: { name: 'Wet', icon: '💧', color: '#4ab0ff', desc: 'Soaked. Oil and Wet repel: whichever came first washes the other away.' },
  oil: { name: 'Oil', icon: '🛢', color: '#c0a060', desc: 'Slippery: +1 Evade per stack (max 5). Reciprocal: whenever Oil is applied, by you or a foe, you get it too, so it slicks both sides. Halves each turn, like Burn. Fuel for Explosion. Oil and Wet repel: whichever came first washes the other away.' },
  mark: { name: 'Mark', icon: '◎', color: '#ff5ad0', desc: 'Takes +10% damage from everything per stack (max 10).' },
  confuse: { name: 'Confusion', icon: '💫', color: '#d176d0', desc: 'From Seizure (Poison + Shock) or Madness. Its next attack hits another foe (or itself) for half damage instead of you. Then it is Guarded.' },
  tracked: { name: 'Tracked', icon: '🎯', color: '#ff706d', desc: "Can't evade your blows, takes +20% from hits, and its Bleed never fades." },
};
/** Reactions: one stack of the trigger sets off ALL of the fuel. [name, inputs, text, trigger, fuel] */
export const REACTIONS = [
  ['Explosion', 'Burn + Oil', 'Burn ignites the Oil: 5x the Oil as damage, half to every other foe.', 'burn', 'oil'],
  ['Conduct', 'Wet + Shock', 'Wet arcs the Shock: 4x the Shock as damage to it and every wet foe.', 'wet', 'shock'],
  ['Steam', 'Wet + Burn', 'Wet boils off the Burn: 2x the Burn as damage, and its next attack misses.', 'wet', 'burn'],
  ['Thaw', 'Burn + Chill', 'Burn melts the Chill: 3x the Chill as damage.', 'burn', 'chill'],
  ['Freeze', 'Chill + Wet', 'Chill freezes the Wet: it skips its next turn.', 'chill', 'wet'],
  ['Toxic smoke', 'Burn + Poison', 'Burn turns the Poison to smoke: every other foe gets half of it.', 'burn', 'poison'],
  ['Seizure', 'Poison + Shock', 'Poison seizes up the Shock: Confusion 1. On you, you lose a turn.', 'poison', 'shock'],
  ['Hunt', 'Mark + Bleed', 'Mark follows the blood: the foe becomes Tracked.', 'mark', 'bleed'],
  ['Hemorrhage', 'Poison + Bleed', 'Poison thins the blood: all the Bleed lands at once, doubled.', 'poison', 'bleed'],
  ['Superconduct', 'Shock + Chill', 'Shock shatters the Chill: 2x the Chill as damage to every foe.', 'shock', 'chill'],
  ['Shatter', 'Hit on Frozen', 'The hit deals crit damage (a crit too: 4x) and breaks the ice.', '', ''],
] as const;
/** Each reaction's own colour. */
export const REACT_COLOR: Record<string, string> = {
  Explosion: '#ff7a3c', Conduct: '#ffe14a', Steam: '#e4edf9', Thaw: '#ffb27a', Freeze: '#8ae0ff', 'Toxic smoke': '#a8d84a',
  Seizure: '#c97aff', Hunt: '#ff5ad0', Hemorrhage: '#ff4a5a', Superconduct: '#6cc8ff', Shatter: '#d8f4ff',
};


export type Src = 'flat' | 'atk' | 'mag' | 'def' | 'maxHp' | 'spd' | 'amt' | 'gold' | 'xp' | 'barrier' | 'missing' | 'mp' | 'spells';
export type Who = 'target' | 'all' | 'others' | 'lowest' | 'highest';
export type Act =
  /** mag: add that many stacks per point of MAG (Pyromancer: Burn equal to MAG). */
  | { k: 'st'; s: Status; n: number; to?: Who; mag?: number }
  /** Cast this spell for free: no MP, no rotation slot, and it doesn't count as casting (no 'cast' triggers). */
  | { k: 'spell'; sp: Spell }
  /** per: +pn damage per stack of that status on each target. drain: heal this share of the damage dealt. */
  | { k: 'dmg'; src: Src; x: number; to?: Who; magic?: boolean; per?: Status; pn?: number; drain?: number }
  | { k: 'heal'; src: Src; x: number }
  | { k: 'bar'; src: Src; x: number }
  | { k: 'mp'; n: number }
  /** Spend all of your MP (it still refills after the room). */
  | { k: 'spendmp' }
  | { k: 'buff'; stat: 'atk' | 'mag' | 'def' | 'spd'; n: number }
  | { k: 'gold'; n: number }
  /** A price paid by the hero: a condition on yourself. */
  | { k: 'self'; s: HeroCond; n: number }
  /** Lower a foe's stat for this battle (at most 40% of its starting value, 25% on bosses). */
  | { k: 'weaken'; stat: FoeStat; n: number; to?: Who }
  /** Push a foe's next action back (100 = one whole action). */
  | { k: 'delay'; n: number; to?: Who }
  /** Cure n stacks of your own conditions (worst first). */
  | { k: 'cure'; n: number }
  /** Freeze or blind a foe outright (Guarded foes shake it off). */
  | { k: 'freeze' | 'blind'; to?: Who }
  /** Deal x damage per stack of a status on each target; the stacks stay. */
  | { k: 'detonate'; s: Status; x: number; to?: Who }
  /** Pay this share of your max HP (never below 1 HP). */
  | { k: 'pay'; x: number };
export type FoeStat = 'atk' | 'def' | 'mag' | 'spd';
/** start: battle begins; turn: each hero turn; hit/crit: weapon hits; cast: after a spell; kill: a foe falls;
 *  hurt: you take damage; block: a blow is fully absorbed; evade: you dodge; react: any reaction fires;
 *  low: first time each battle you drop under 50% HP; clear: room cleared; loop: spell rotation restarts. */
export type Trig = 'start' | 'turn' | 'hit' | 'crit' | 'cast' | 'kill' | 'hurt' | 'block' | 'evade' | 'react' | 'low' | 'clear' | 'loop';
export interface Fx { on: Trig; n?: number; if?: Status; do: Act[]; say?: string }
/** Keystones: rule-bending effects handled directly by the sim. */
export type Spec =
  | 'piggy' | 'tome' | 'glass' | 'bloodmagic' | 'overflow' | 'bash' | 'echo' | 'pyro' | 'hydra' | 'domino' | 'snowball'
  | 'luckycat' | 'ouro' | 'prism' | 'hourglass' | 'contagion' | 'alchemy' | 'mirror' | 'frostbite' | 'chain' | 'venomblood'
  | 'stormheart' | 'leech' | 'tidal' | 'hoard' | 'martyr' | 'pack' | 'kiln' | 'grudge' | 'focus' | 'spite' | 'sage'
  | 'exsang' | 'deadeye' | 'exploit' | 'combo' | 'headsman' | 'backwash' | 'overcharge' | 'wild' | 'bloodmoon' | 'twin' | 'opener' | 'fallen';

export interface SpellDef { name: string; mp: number; acts?: Act[]; desc?: string }
const mHit = (x: number, to: Who = 'lowest', more: Partial<Extract<Act, { k: 'dmg' }>> = {}): Act => ({ k: 'dmg', src: 'mag', x, to, magic: true, ...more });
export const SPELLS: Record<Spell, SpellDef> = {
  missile: { name: 'Magic Missile', mp: 4, acts: [mHit(0.65), mHit(0.65), mHit(0.65)] },
  bolt: { name: 'Lightning Bolt', mp: 8, acts: [mHit(3.6, 'highest'), { k: 'st', s: 'shock', n: 3, to: 'highest' }] },
  fireball: { name: 'Fireball', mp: 12, acts: [mHit(2.4, 'all'), { k: 'st', s: 'burn', n: 3, to: 'all' }] },
  frost: { name: 'Frost Nova', mp: 9, acts: [mHit(1.5, 'all'), { k: 'st', s: 'chill', n: 2, to: 'all' }, { k: 'delay', n: 50, to: 'all' }] },
  heal: { name: 'Heal', mp: 8, acts: [{ k: 'heal', src: 'mag', x: 3 }, { k: 'heal', src: 'flat', x: 10 }] },
  drain: { name: 'Drain Life', mp: 7, acts: [mHit(2.4, 'lowest', { drain: 1 })] },
  shield: { name: 'Arcane Shield', mp: 6, acts: [{ k: 'bar', src: 'mag', x: 4 }] },
  raise: { name: 'Summon Skeleton', mp: 6 },
};

export type ClassId = string;
export interface HeroClass {
  id: ClassId; name: string; ability: string; desc: string; color: string; stats: Partial<Stats>;
  fx?: Fx[]; spec?: Spec[]; flags?: Flag[]; gold?: number; xp?: number; skin?: string;
  /** One free pick of this kind from the starting shop. */
  free?: 'items' | 'skills';
}
/** Class ability numbers tuned so each class scores as it did when it started with a spell (npm run classes). */
export const T = { mageHit: 0.8, necroEvery: 5, shamanHit: 0.2, shamanHeal: 0.15, witchHit: 1, pyroStart: 0.2, pyroHit: 0.1, cryoHit: 1, cryoMag: 0.1 };
export const CLASSES: HeroClass[] = [
  { id: 'knight', name: 'Knight', ability: 'Bulwark', desc: 'Take 0.75x damage\nOn defence: +2 MP', color: '#8a9aa8', stats: { maxHp: 20, def: 3, spd: -2, mag: -2 } },
  { id: 'rogue', name: 'Rogue', ability: 'Backstab', desc: '3x damage on your first hit each room, the first hit after a kill, and hits on Tracked foes\nOn evade: Track the attacker', color: '#5a7a4a', stats: { spd: 3, crit: 3, maxHp: -10, def: -2 }, fx: [{ on: 'evade', do: [{ k: 'st', s: 'tracked', n: 1, to: 'target' }] }] },
  { id: 'mage', name: 'Mage', ability: 'Arcane Flow', desc: `On attack: +${T.mageHit}x MAG\nEvery 2nd turn: cast 2 spells`, color: '#6a6a9a', stats: { mag: 6, maxMp: 14, maxHp: 4, atk: -2, def: 1 },
    fx: [{ on: 'hit', do: [{ k: 'dmg', src: 'mag', x: T.mageHit, to: 'target', magic: true }] }] },
  { id: 'cleric', name: 'Cleric', ability: 'Devotion', desc: 'Each turn: heal 3% max HP\nOn kill: heal 15% max HP', color: '#d0b47a', stats: { def: 1, maxHp: 38, rest: 12, atk: -2, spd: -1, maxMp: 24 } },
  { id: 'ranger', name: 'Ranger', ability: 'Volley', desc: 'Battle start and every 2nd turn: 1x ATK to all', color: '#4a7a5a', stats: { atk: 3, spd: 3, crit: 1, maxHp: 2 } },
  { id: 'berserker', name: 'Berserker', ability: 'Frenzy', desc: 'On attack: +1 ATK\nOn defence: +2 ATK\nBelow 50% HP: attack twice', color: '#a8503a', stats: { atk: 2, maxHp: 10, def: -1, maxMp: -2 }, fx: [{ on: 'hurt', do: [{ k: 'buff', stat: 'atk', n: 2 }] }] },
  { id: 'monk', name: 'Monk', ability: 'Flow', desc: 'Attack twice\nOn evade: 1x ATK to attacker', color: '#c0803a', stats: { spd: 2, evade: 1, maxHp: -8, mag: -3 }, fx: [{ on: 'evade', do: [{ k: 'dmg', src: 'atk', x: 1, to: 'target' }] }] },
  { id: 'warlock', name: 'Warlock', ability: 'Siphon', desc: 'Heal 15% of damage dealt\n+1 stack on every condition you apply', color: '#7a4a6a', stats: { mag: 4, maxMp: 8, maxHp: -10, def: -1 } },
];
const ca = {
  st: (s: Status, n: number, to: Who = 'target'): Act => ({ k: 'st', s, n, to }),
  dmg: (src: Src, x: number, to: Who = 'target', magic = false): Act => ({ k: 'dmg', src, x, to, magic }),
  heal: (src: Src, x: number): Act => ({ k: 'heal', src, x }),
  bar: (src: Src, x: number): Act => ({ k: 'bar', src, x }),
  buff: (stat: 'atk' | 'mag' | 'def' | 'spd', n: number): Act => ({ k: 'buff', stat, n }),
  gold: (n: number): Act => ({ k: 'gold', n }),
  spell: (sp: Spell): Act => ({ k: 'spell', sp }),
  stMag: (s: Status, x: number, to: Who = 'target'): Act => ({ k: 'st', s, n: 0, mag: x, to }),
};

const on = (t: Trig, ...d: Act[]): Fx => ({ on: t, do: d });
const nth = (t: Trig, n: number, ...d: Act[]): Fx => ({ on: t, n, do: d });
const cl = (id: string, name: string, ability: string, desc: string, color: string, stats: Partial<Stats>, x: Partial<HeroClass> = {}): HeroClass =>
  ({ id, name, ability, desc, color, stats, ...x });
CLASSES.push(
  cl('druid', 'Druid', 'Wild Pack', 'Battle start: Poison 4 to all, +1 MAG per pet\nEach turn (pet): 0.6x ATK to weakest', '#6a9a4a', { maxHp: 8, mag: 2, atk: 1 },
    { fx: [{ on: 'turn', do: [ca.dmg('atk', 0.6, 'lowest')], say: 'Your wolf bites' }, on('start', ca.st('poison', 4, 'all'))] }),
  cl('paladin', 'Paladin', 'Smite', 'On attack: spend 3 MP per level for +1x MAG', '#e0c070', { def: 5, maxHp: 16, spd: -1, maxMp: 12 }),
  cl('necro', 'Necromancer', 'Raise Dead', 'Battle start: raise a skeleton (4x MAG HP) in front of you\nEach turn: each skeleton deals 1x MAG to weakest\nEvery 5th attack: raise another, up to 3 (at 3, mend them)', '#7a8a6a', { mag: 4, maxHp: -12, def: -2 },
    { fx: [on('start', ca.spell('raise')), nth('hit', T.necroEvery, ca.spell('raise'))] }),
  cl('bard', 'Bard', 'Battle Hymn', 'Battle start: +5 ATK, +5 MAG\nEach turn: +1 SPD\nEvery 3rd turn: 1x MAG barrier', '#c87a4a', { spd: 1, maxMp: 7 },
    { fx: [on('start', ca.buff('atk', 5), ca.buff('mag', 5)), on('turn', ca.buff('spd', 1)), nth('turn', 3, ca.bar('mag', 1))] }),
  cl('alchemist', 'Alchemist', 'Volatile Mix', 'Battle start: Oil 3 to all\nEach turn (pet): 0.8x MAG to weakest\n2x reaction damage', '#9a7a3a', { mag: 8, maxHp: 2, spd: -1, maxMp: 16 },
    { fx: [on('start', ca.st('oil', 3, 'all')), { on: 'turn', do: [ca.dmg('mag', 0.8, 'lowest', true)], say: 'Your flask splashes' }], spec: ['alchemy'] }),
  cl('shaman', 'Shaman', 'Storm Totem', 'On attack: +0.2x MAG, heal 0.15x MAG\nEach turn: Shock 1 to all\nYour Shock is 2x as strong', '#4a8a9a', { maxMp: 9, mag: 3, maxHp: 28, def: 0, atk: -3 },
    { fx: [on('hit', ca.dmg('mag', T.shamanHit, 'target', true), ca.heal('mag', T.shamanHeal)), on('turn', ca.st('shock', 1, 'all'))] }),
  cl('samurai', 'Samurai', 'Iaijutsu', 'Always act first', '#b04a3a', { atk: 4, crit: 2, def: 1, mag: -2, maxHp: 10 }, { flags: ['firstStrike'] }),
  cl('gladiator', 'Gladiator', 'Crowd Pleaser', 'On kill: +4 ATK, +4 gold', '#c8902a', { atk: 4, maxHp: 18, def: 2, mag: -2 },
    { fx: [on('kill', ca.buff('atk', 4), ca.gold(4))] }),
  cl('witch', 'Witch', 'Hex Brew', 'On attack: Poison 1\nOn cast: Mark 1, Poison 2\nOn kill: Mark 1 to all', '#6a4a7a', { mag: 7, maxMp: 14, maxHp: -12, def: -2 },
    { fx: [on('hit', ca.st('poison', T.witchHit)), on('cast', ca.st('mark', 1), ca.st('poison', 2)), on('kill', ca.st('mark', 1, 'all'))] }),
  cl('templar', 'Templar', 'Aegis', 'Battle start: all MP becomes a 3.5x barrier\nOn block: heal 4', '#a8a8a0', { def: 5, maxHp: 6, spd: -2, maxMp: 2 },
    { fx: [on('start', ca.bar('mp', 3.5), { k: 'spendmp' }), on('block', ca.heal('flat', 4))] }),
  cl('pyro', 'Pyromancer', 'Kindle', 'Battle start: Burn 0.2x MAG to all\nOn attack: Burn 0.1x MAG', '#e0602a', { mag: 5, maxHp: 4, maxMp: -2 },
    { fx: [on('start', ca.stMag('burn', T.pyroStart, 'all')), on('hit', ca.stMag('burn', T.pyroHit))] }),
  cl('cryo', 'Cryomancer', 'Hoarfrost', `Battle start: Chill 2 to all\nEvery 3rd turn: Chill 1 to all\nOn attack: Chill ${T.cryoHit}, +${T.cryoMag}x MAG\nHits deal +3 per Chill on the target`, '#7ab0c8', { mag: 5, maxHp: 18, maxMp: 16 },
    { fx: [on('start', ca.st('chill', 2, 'all')), on('hit', ca.st('chill', T.cryoHit), ca.dmg('mag', T.cryoMag, 'target', true)), nth('turn', 3, ca.st('chill', 1, 'all'))], spec: ['snowball'] }),
  cl('pirate', 'Pirate', 'Plunder', 'Battle start: Bleed 5 to all\nOn attack: +1 gold\nOn kill: 1x ATK to all', '#8a5a3a', { atk: 3, maxHp: 6, def: 1, maxMp: -2 },
    { fx: [on('start', ca.st('bleed', 5, 'all')), on('hit', ca.gold(1)), on('kill', ca.dmg('atk', 1, 'all'))] }),
  cl('valkyrie', 'Valkyrie', 'Chooser of the Slain', 'Once per battle, on falling: rise at 30% HP, cleansed\nBelow 50% HP: 1.5x ATK', '#d0d8e0', { maxHp: 28, atk: 2, def: 1, rage: 0.5 },
    { flags: ['lastStand'] }),
  cl('fallen', 'Fallen Angel', 'Broken Halo', 'Battle start: Burn equal to MAG to all foes and you\nBurn on you becomes barrier', '#5a5a6a', { mag: 5, maxHp: -2, def: -1, maxMp: 6 },
    { spec: ['fallen'] }),
  cl('goblin', 'Goblin Deserter', 'Cut and Run', 'On evade: 0.8x ATK to attacker, +2 gold', '#7a9a3a', { evade: 4, spd: 3, maxHp: -8, atk: -1 },
    { fx: [on('evade', ca.dmg('atk', 0.8), ca.gold(2))], skin: '#8ab04a' }),
  cl('plague', 'Plague Doctor', 'Miasma', 'Each turn: Poison 2 to all\nOn kill: the foe\'s conditions spread to all', '#4a4a3a', { maxHp: 26, atk: -3, maxMp: 16 },
    { fx: [on('turn', ca.st('poison', 2, 'all'))], spec: ['contagion'] }),
  cl('clock', 'Clockwork Knight', 'Wind-up', 'Each turn: +2 ATK, +1 DEF', '#a07a4a', { def: 5, spd: -4, maxHp: 10, mag: -2 },
    { fx: [on('turn', ca.buff('atk', 2), ca.buff('def', 1))] }),
  cl('vampire', 'Vampire', 'Blood Thirst', 'On attack: Bleed 1, heal 25% of the damage\nOn kill: heal 15% max HP, +3 ATK', '#8a2a3a', { lifesteal: 0.25, maxHp: 8, atk: 2, maxMp: -2 },
    { fx: [on('hit', ca.st('bleed', 1)), on('kill', ca.heal('maxHp', 0.15), ca.buff('atk', 3))], skin: '#e8dcd8' }),
  cl('ghost', 'Ghost', 'Incorporeal', 'On kill: 15% max HP barrier', '#b8c8c8', { evade: 5, maxHp: 4, atk: -1, maxMp: 4 }, { skin: '#d8e8e8', fx: [on('kill', ca.bar('maxHp', 0.15))] }),
  cl('lich', 'Lich', 'Phylactery', 'Once per run, on dying in rooms 1-5: restart at the first shop with your gear, levels, gold and XP\nNo new gold or XP. Only the last life scores', '#6a8a7a', { maxHp: -16, atk: -2, mag: 2, maxMp: 8 }, { skin: '#d8d0b8' }),
  cl('merchant', 'Merchant', 'Deep Pockets', 'Your first starting-shop item is free\nOn kill: +2 gold', '#b08a3a', { rest: 8, maxHp: 8 }, { free: 'items', fx: [on('kill', ca.gold(2))] }),
  cl('scholar', 'Scholar', 'Studious', 'Your first starting-shop skill or spell is free', '#7a6a9a', { mag: 4, maxMp: 8, maxHp: 14, def: 1 }, { free: 'skills' }),
  cl('dragonborn', 'Dragonborn', 'Fire Breath', 'Every 2nd turn: 1x ATK, Burn 3 to all', '#a84a2a', { maxHp: 8, atk: 4, def: 2, spd: -2 },
    { fx: [nth('turn', 2, ca.dmg('atk', 1, 'all'), ca.st('burn', 3, 'all'))], skin: '#c8784a' }),
  cl('jester', 'Jester', 'Mayhem', 'On attack: Wet 2, Oil 2 or Shock 2 (changes each room)', '#c84a7a', { spd: 4, atk: 3, maxHp: 12, crit: 2, def: 1 }),
);


export interface Mod {
  id: string; name: string; glyph: string; cost: number; desc: string;
  stats?: Partial<Stats>; flags?: Flag[]; fx?: Fx[]; spec?: Spec[];
}

export const BASE: Stats = {
  maxHp: 40, maxMp: 15, atk: 6, def: 0, mag: 5, spd: 10, crit: 0, critMult: 2, evade: 0,
  lifesteal: 0, thorns: 0, regen: 0, mpRegen: 0, rest: 0, potions: 0, revives: 0, opener: 0, splash: 0, execute: 0, rage: 0,
};

/** Magic damage drains MP before HP, this much MP per point of damage. */
export const MP_PER_DMG = 1;
/** Battle-start buffs: x1.6 strength, for your first 5 turns of each fight. */
export const START_BOOST = 1.6, START_TURNS = 5;

export const BUDGET = { gold: 120, xp: 40 };
export const DAILY_ROOMS = 5;
export const PRICE_SWING = 0.3;
export const SHOP_SIZE = { items: 10, skills: 10 };

// After each cleared room the player picks one of these
export const purse = (n: number) => ({ gold: 10 + 5 * n, xp: 3 + n });

// Score: how far you got. Each kill and each cleared room counts, unspent gold adds, HP lost subtracts.
// 100 gold = 1,000 points (one kill); 100 damage taken = -1,000 points. XP and damage dealt give nothing.
export const SCORE = {
  room: 2000,         // per room cleared
  boss: 10000,        // per boss room cleared
  kill: 1000,         // per foe defeated (bosses x4)
  gold: 10,           // per unspent gold at the end
  hurt: 10,           // minus, per point of HP lost (barriers and blocks don't count)
};

const m = (id: string, name: string, glyph: string, cost: number, desc: string, stats?: Partial<Stats>, flags?: Flag[], fx?: Fx[]): Mod =>
  ({ id, name, glyph, cost, desc, stats, flags, fx });

// 40 items, gold 15..90: few, expensive, powerful
export const ITEMS: Mod[] = [
  m('dagger', 'Dagger', ')', 15, '+5 ATK', { atk: 5 }),
  m('ration', 'Food Ration', ':', 15, '+12 Rest', { rest: 12 }),
  m('warding', 'Charm of Warding', '"', 15, '+14 MP', { maxMp: 14 }),
  m('hood', 'Hood of Wisdom', ']', 15, '+24 MP', { maxMp: 24 }),
  m('leather', 'Leather Armor', ']', 18, '+5 DEF', { def: 5 }),
  m('wand0', 'Apprentice Wand', '/', 18, '+5 MAG, +12 MP', { mag: 5, maxMp: 12 }),
  m('herbs', 'Healing Herbs', ',', 21, '+3 HP per turn, +5 Rest', { regen: 3, rest: 5 }),
  m('potion', 'Healing Potion', '!', 24, '1 potion: heal 50% below 30%', { potions: 1 }),
  m('charm', 'Lucky Charm', '*', 27, 'Crit +2', { crit: 2 }),
  m('mace', 'Mace', ')', 27, '+8 ATK, +8 HP', { atk: 8, maxHp: 8 }),
  m('ring', 'Ring of Vigor', '=', 48, '+50 HP', { maxHp: 50 }),
  m('robe', 'Mage Robe', ']', 30, '+39 MP, +2 DEF', { maxMp: 39, def: 2 }),
  m('knives', 'Throwing Knives', ')', 33, 'Battle start: 15 dmg + Bleed 2 to all', { opener: 15 }, undefined, [{ on: 'start', do: [{ k: 'st', s: 'bleed', n: 2, to: 'all' }] }]),
  m('sword', 'Long Sword', ')', 60, '+13 ATK', { atk: 13 }),
  m('gauntlet', 'Spiked Gauntlets', '[', 36, '+5 ATK, reflect 35%', { atk: 5, thorns: 0.35 }),
  m('bandolier', 'Potion Bandolier', '!', 42, '2 potions', { potions: 2 }),
  m('chain', 'Chain Mail', ']', 42, '+10 DEF, +25 HP', { def: 10, maxHp: 25 }),
  m('boots', 'Boots of Haste', '[', 45, '+8 SPD', { spd: 8 }),
  m('elixir', 'Elixir of Life', '!', 60, '+5 HP per turn, +25 HP', { regen: 5, maxHp: 25 }),
  m('cloak', 'Elven Cloak', '[', 48, 'Evade +2', { evade: 2 }),
  m('rapier', 'Rapier', ')', 48, '+8 ATK, +4 SPD, crit +1', { atk: 8, spd: 4, crit: 1 }),
  m('crossbow', 'Crossbow', '}', 51, 'Battle start: 35 dmg + Mark 1 to all', { opener: 35 }, undefined, [{ on: 'start', do: [{ k: 'st', s: 'mark', n: 1, to: 'all' }] }]),
  m('thorn', 'Spiked Shield', ']', 54, '+5 DEF, reflect 100%', { def: 5, thorns: 1 }),
  m('sorcery', 'Ring of Sorcery', '=', 54, '+10 MAG, +2 MP per turn', { mag: 10, mpRegen: 2 }),
  m('pendant', 'Ruby Pendant', '"', 57, '+150% crit damage, crit +1', { critMult: 1.5, crit: 1 }),
  m('fang', 'Vampire Fang', '/', 60, '15% lifesteal. Hits Bleed 1', { lifesteal: 0.15 }, undefined, [{ on: 'hit', do: [{ k: 'st', s: 'bleed', n: 1 }] }]),
  m('tower', 'Tower Shield', ']', 60, '+15 DEF, +25 HP, -2 SPD', { def: 15, maxHp: 25, spd: -2 }),
  m('axe', 'Battle Axe', ')', 66, '+25 ATK, -6 SPD, -5 DEF', { atk: 25, spd: -6, def: -5 }),
  m('brand', 'Flame Brand', ')', 66, '+8 ATK, 70% splash. Hits Burn 2', { atk: 8, splash: 0.7 }, undefined, [{ on: 'hit', do: [{ k: 'st', s: 'burn', n: 2 }] }]),
  m('wand', 'Wand of Lightning', '/', 69, 'Battle start: 55 dmg + Shock 2 to all', { opener: 55 }, undefined, [{ on: 'start', do: [{ k: 'st', s: 'shock', n: 2, to: 'all' }] }]),
  m('helm', 'Berserker Helm', ']', 72, '+5 ATK, +100% ATK below 50% HP', { atk: 5, rage: 1 }),
  m('shadow', 'Cloak of Shadows', '[', 72, 'Evade +3, act first', { evade: 3 }, ['firstStrike']),
  m('plate', 'Plate Armor', ']', 75, '+20 DEF, -2 SPD', { def: 20, spd: -2 }),
  m('crown', 'Crown of Spikes', '^', 78, 'Reflect 150%, +35 HP', { thorns: 1.5, maxHp: 35 }),
  m('power', 'Gauntlets of Power', '[', 78, '+18 ATK, crit +1', { atk: 18, crit: 1 }),
  m('mithril', 'Mithril Coat', ']', 85, '+15 DEF, +16 MP, +25 HP', { def: 15, maxHp: 25, maxMp: 16 }),
  m('staff', 'Archmage Staff', '/', 125, '+18 MAG, +35 MP', { mag: 18, maxMp: 35 }),
  m('dragon', 'Dragonscale Shield', ']', 87, '+18 DEF, reflect 50%, +25 HP, -3 SPD', { def: 18, thorns: 0.5, maxHp: 25, spd: -3 }),
  m('vorpal', 'Vorpal Blade', ')', 130, '+15 ATK, execute foes below 30%', { atk: 15, execute: 0.3 }),
  m('amulet', 'Amulet of Yendor', '"', 90, 'Revive once at 50% HP, +20 HP', { revives: 1, maxHp: 20 }),
];

// 40 skills, xp 6..36
export const SKILLS: Mod[] = [
  m('tough', 'Toughness', '+', 6, '+25 HP', { maxHp: 25 }),
  m('grit', 'Grit', '+', 6, '+3 DEF, +6 MP', { def: 3, maxMp: 6 }),
  m('missile', 'Magic Missile', '+', 9, 'Spell (4 MP): 1.3x MAG to one foe', {}, ['sp:missile']),
  m('precision', 'Precision', '+', 9, 'Crit +1', { crit: 1 }),
  m('manaflow', 'Mana Flow', '+', 9, '+2 MP per turn', { mpRegen: 2 }),
  m('brawler', 'Brawler', '+', 9, '+5 ATK', { atk: 5 }),
  m('quick', 'Quickness', '+', 12, '+5 SPD', { spd: 5 }),
  m('meditate', 'Meditation', '+', 12, '+15 Rest', { rest: 15 }),
  m('hide', 'Thick Hide', '+', 20, '+45 HP', { maxHp: 45 }),
  m('training', 'Weapon Training', '+', 18, '+8 ATK', { atk: 8 }),
  m('ironskin', 'Iron Skin', '+', 15, '+8 DEF', { def: 8 }),
  m('keen', 'Keen Eye', '+', 15, 'Crit +2', { crit: 2 }),
  m('arcane', 'Arcane Mind', '+', 26, '+8 MAG, +20 MP', { mag: 8, maxMp: 20 }),
  m('retaliate', 'Spiked Hide', '+', 15, 'Reflect 60%', { thorns: 0.6 }),
  { ...m('pstrike', 'Power Strike', '+', 8, 'Your first hit each battle deals x3'), spec: ['opener'] },
  m('endure', 'Endurance', '+', 36, '+75 HP', { maxHp: 75 }),
  m('wall', 'Shield Wall', '+', 18, '+10 DEF, +12 HP, -2 SPD', { def: 10, maxHp: 12, spd: -2 }),
  m('spellward', 'Spell Ward', '+', 18, '+24 MP', { maxMp: 24 }),
  m('deadly', 'Deadly Aim', '+', 18, '+150% crit damage', { critMult: 1.5 }),
  m('regen', 'Regeneration', '+', 21, '+5 HP per turn', { regen: 5 }),
  m('brace', 'Brace', '+', 21, 'Battle start: barrier 3x DEF', {}, undefined, [{ on: 'start', do: [{ k: 'bar', src: 'def', x: 3 }] }]),
  m('heal', 'Heal', '+', 21, 'Spell (8 MP): heal 3x MAG + 10 below 45%', {}, ['sp:heal']),
  m('cleave', 'Cleave', '+', 21, '80% splash', { splash: 0.8 }),
  m('wind', 'Second Wind', '+', 24, 'Each battle: heal 50% once below 25%', {}, ['secondWind']),
  m('evade', 'Evasion', '+', 24, 'Evade +2', { evade: 2 }),
  m('frost', 'Frost Nova', '+', 24, 'Spell (9 MP): 1x MAG + Chill 2 to all, slows them', {}, ['sp:frost']),
  m('drain', 'Drain Life', '+', 24, 'Spell (7 MP): 1.6x MAG, heals you', {}, ['sp:drain']),
  m('ambush', 'Ambush', '+', 27, 'Always act first, +3 SPD', { spd: 3 }, ['firstStrike']),
  m('steady', 'Steady Breath', '+', 8, 'Each turn: heal 3% max HP. -2 SPD', { spd: -2 }, undefined, [{ on: 'turn', do: [{ k: 'heal', src: 'maxHp', x: 0.03 }] }]),
  m('assassin', 'Assassinate', '+', 27, 'Execute foes below 25%', { execute: 0.25 }),
  m('bolt', 'Lightning Bolt', '+', 27, 'Spell (8 MP): 2.6x MAG + Shock 3 to one foe', {}, ['sp:bolt']),
  m('berserk', 'Berserk', '+', 30, '+150% ATK below 50% HP', { rage: 1.5 }),
  m('laststand', 'Last Stand', '+', 30, 'Each battle: survive anything lethal at 1 HP', {}, ['lastStand']),
  m('vamp', 'Vampirism', '+', 30, '10% lifesteal', { lifesteal: 0.1 }),
  m('shield', 'Arcane Shield', '+', 30, 'Spell (6 MP): battle start, barrier 4x MAG', {}, ['sp:shield']),
  m('giant', "Giant's Strength", '+', 50, '+20 ATK', { atk: 20 }),
  m('fireball', 'Fireball', '+', 36, 'Spell (12 MP): 1.6x MAG + Burn 3 to all', {}, ['sp:fireball']),
  m('trance', 'Battle Trance', '+', 36, '+10 SPD, crit +2', { spd: 10, crit: 2 }),
  m('ward', 'Holy Ward', '+', 36, 'Each battle: block first 3 hits, +8 DEF', { def: 8 }, ['ward']),
  m('phoenix', 'Phoenix Soul', '+', 36, 'Revive once at 50% HP', { revives: 1 }),
];

ITEMS.push(...NEW_ITEMS, ...MORE_ITEMS, ...WEIRD_ITEMS);
/** Heavy gear: armour slows you down. Items with DEF lose SPD: under 10 DEF -1, 10+ DEF -2 (folded into any SPD cost they already had). */
export const armourSlow = (def: number) => (def >= 10 ? 2 : def > 0 ? 1 : 0);
for (const m of ITEMS) {
  const p = armourSlow(m.stats?.def ?? 0);
  if (!p) continue;
  const had = m.stats!.spd ?? 0, spd = had - p;
  m.stats = { ...m.stats, spd };
  m.desc = had < 0 ? m.desc.replace(`${had} SPD`, `${spd} SPD`) : `${m.desc}, ${spd} SPD`;
}
SKILLS.push(...NEW_SKILLS, ...MORE_SKILLS, ...WEIRD_SKILLS);
/** Spell MP cost multiplier (spells were too expensive for caster builds to keep up). */
export const SPELL_COST = 0.65;
/** Damage multiplier for the classic damage spells (missile, bolt, drain, frost, fireball). */
export const SPELL_POWER = 1.5;
/** Multiplier on burn/poison/bleed ticks against foes, so status-stacking builds keep up with weapon builds. */
export const DOT_POWER = 2;
export const spellMp = (base: number, _mage = false) => Math.ceil(base * SPELL_COST);
for (const m of [...ITEMS, ...SKILLS]) {
  m.desc = m.desc.replace(/Spell \((\d+) MP\)/, (_, n) => `Spell (${spellMp(+n)} MP)`);
  if (['missile', 'bolt', 'drain', 'frost', 'fireball'].includes(m.id)) m.desc = m.desc.replace(/([\d.]+)x MAG/, (_, n) => `${+(+n * SPELL_POWER).toFixed(1)}x MAG`);
}
/** Strategy balance: price nudges so damage, defence, crit, evade, magic and status stacking all win about equally. */
const STRATEGY: Record<string, RegExp> = { magic: /Spell \(|MAG|MP\b|spell/, crit: /[Cc]rit/, evade: /[Ee]vade|act first|free turn/, stack: /Burn|Chill|Shock|Poison|Bleed|Wet|Mark|Oil|Confusion|Tracked|Frozen|[Ss]tatus|[Rr]eaction|Conduct/, damage: /ATK|splash|[Kk]ill foes|x3/, defence: /HP|DEF|[Rr]eflect|barrier|[Rr]evive|Rest|heal/ };
export const PRICE_NUDGE: Record<string, number> = { damage: 0.6, evade: 1.45, crit: 1.1, magic: 0.55, defence: 0.75, stack: 0.9 };
for (const m of [...ITEMS, ...SKILLS]) {
  const k = Object.keys(STRATEGY).find(k => STRATEGY[k].test(m.desc));
  if (k && PRICE_NUDGE[k]) m.cost = Math.max(3, Math.round(m.cost * PRICE_NUDGE[k]));
}
for (const m of ITEMS) if (ITEM_PRICE[m.id] !== undefined) m.cost = ITEM_PRICE[m.id];
for (const m of SKILLS) if (SKILL_PRICE[m.id] !== undefined) m.cost = SKILL_PRICE[m.id];
/** Stretch each price category's scale around its median: cheap things stay cheap, strong things cost more. 1 = as set. */
export const PRICE_STRETCH = { items: 1, skills: 1 };
const stretch = (ms: Mod[], k: number, floor: number) => {
  if (k === 1) return;
  const cs = ms.map(m => m.cost).sort((a, b) => a - b), med = cs[cs.length >> 1];
  for (const m of ms) m.cost = Math.max(floor, Math.round(med * (m.cost / med) ** k));
};
/** Multiply a whole category (a longer scale with the same ratios). 1 = as set. */
export const PRICE_SCALE = { items: 1, skills: 1 };
for (const [ms, k] of [[ITEMS, PRICE_SCALE.items], [SKILLS.filter(m => SKILL_PRICE[m.id] !== undefined), PRICE_SCALE.skills]] as const) if (k !== 1) for (const m of ms) m.cost = Math.max(2, Math.round(m.cost * k));
stretch(ITEMS, PRICE_STRETCH.items, 2); stretch(SKILLS, PRICE_STRETCH.skills, 3);
/** Pull every price this fraction of the way toward the dearest in its category: compresses the cheap end up. */
export const PRICE_PULL = { items: 0, skills: 0.07 };
for (const [ms, k] of [[ITEMS, PRICE_PULL.items], [SKILLS, PRICE_PULL.skills]] as const) if (k) { const top = Math.max(...ms.map(m => m.cost)); for (const m of ms) m.cost = Math.round(m.cost + k * (top - m.cost)); }
/** Spells cost this share of their price (after the pull), so a caster can afford a rotation. */
export const SPELL_PRICE = 0.6;
for (const m of SKILLS) if (m.flags?.some(f => f.startsWith('sp:'))) m.cost = Math.max(3, Math.round(m.cost * SPELL_PRICE));
/** Every skill and spell costs this much more xp, applied last. */
export const SKILL_MARKUP = 1.25;
for (const m of SKILLS) m.cost = Math.max(3, Math.round(m.cost * SKILL_MARKUP));
for (const m of [...ITEMS, ...SKILLS]) if (REPRICE[m.id] !== undefined) m.cost = REPRICE[m.id];
Object.assign(SPELLS, NEW_SPELLS, MORE_SPELLS);
/** Descriptions come from what each mod does (describe.ts): written after pricing, which still reads the old text. */
for (const m of [...ITEMS, ...SKILLS]) m.desc = describe(m, SPELLS, spellMp);

export type Ability = 'oiler' | 'swift' | 'poison' | 'drain' | 'regen' | 'enrage' | 'bolt' | 'heal' | 'breath' | 'ethereal' | 'arcane' | 'armored' | 'track'
  | 'venom' | 'scorch' | 'zap' | 'rally' | 'frenzy' | 'cleanse' | 'harden' | 'summon' | 'spikes';
/** Extra tricks an elite can roll: one from room 2, two from room 4. */
export const ELITE_TRAITS: Ability[] = ['venom', 'scorch', 'zap', 'rally', 'frenzy', 'cleanse', 'harden', 'spikes'];
/** What each boss's blows leave on you (melee: Bleed, Mark; casters: elements, Poison). */
export const BOSS_HEX: Record<string, [HeroCond, number][]> = {
  'goblin king': [['bleed', 2]], ogre: [['mark', 1]], xorn: [['mark', 1], ['bleed', 1]], minotaur: [['bleed', 3]],
  lich: [['chill', 2], ['poison', 2]], dragon: [['burn', 3]],
  deathknight: [['bleed', 2], ['chill', 1]], 'spider broodmother': [['poison', 3]], 'ice king': [['chill', 3]], 'fungus hive': [['poison', 2], ['mark', 1]],
};
export type HeroCond = 'bleed' | 'mark' | 'burn' | 'chill' | 'poison' | 'tracked' | 'shock';
/** Infinite mode: foes grow exponentially from this room, and some of them track you. */
export const HARD_FROM = 20;
export const ABILITY_DESC: Record<Ability, string> = {
  oiler: 'oils its allies', swift: 'evades every 6th blow', poison: 'poisons', drain: 'drains life', regen: 'regenerates', enrage: 'enrages',
  bolt: 'casts spells', heal: 'heals allies', breath: 'breathes fire', ethereal: 'magic attacks', arcane: 'casts its blows', armored: 'armored', track: 'tracks you',
  venom: 'opens with poison', scorch: 'opens with fire', zap: 'shocks you', rally: 'rallies allies', frenzy: 'grows stronger', cleanse: 'cleanses itself',
  harden: 'hardens', summon: 'summons minions', spikes: 'spiked',
};

export interface MonsterType {
  ch: string; name: string; hp: number; atk: number; def: number; mag: number; spd: number; abil: Ability[]; minRoom: number; art: string[];
}

export const MONSTERS: MonsterType[] = [
  { ch: 'r', name: 'rat', hp: 8, atk: 3, def: 0, mag: 0, spd: 18, abil: ['swift'], minRoom: 1, art: ['', ' (\\_/)', '~( r )>'] },
  { ch: 'k', name: 'kobold', hp: 12, atk: 4, def: 0, mag: 0, spd: 10, abil: ['oiler'], minRoom: 1, art: [' k ', '/|\\-', '/ \\'] },
  { ch: 'b', name: 'bat', hp: 9, atk: 3, def: 0, mag: 0, spd: 22, abil: ['swift'], minRoom: 1, art: ['/\\ /\\', '  b  ', ''] },
  { ch: 'j', name: 'jackal', hp: 11, atk: 5, def: 0, mag: 0, spd: 18, abil: [], minRoom: 2, art: ['    _j', '~(___)', ' // \\\\'] },
  { ch: 'h', name: 'hobgoblin', hp: 18, atk: 6, def: 1, mag: 0, spd: 8, abil: [], minRoom: 3, art: [' (h)', '-/|\\', ' / \\'] },
  { ch: 'g', name: 'goblin shaman', hp: 12, atk: 3, def: 0, mag: 7, spd: 10, abil: ['bolt', 'heal'], minRoom: 3, art: [' (g)~', '-/|\\', ' / \\'] },
  { ch: 'S', name: 'snake', hp: 14, atk: 7, def: 1, mag: 0, spd: 20, abil: ['poison'], minRoom: 4, art: ['   _S', '  ( )', '~~~~/'] },
  { ch: 'o', name: 'orc', hp: 24, atk: 8, def: 2, mag: 0, spd: 8, abil: ['enrage'], minRoom: 5, art: [' [o]', '-/#\\-', ' / \\'] },
  { ch: 'Z', name: 'zombie', hp: 34, atk: 7, def: 2, mag: 0, spd: 5, abil: [], minRoom: 7, art: [' (Z)', '--|--', ' / \\'] },
  { ch: 'C', name: 'centaur', hp: 28, atk: 10, def: 2, mag: 4, spd: 22, abil: ['swift'], minRoom: 10, art: ['    C/', '   /|', '~(___)', ' /| |\\'] },
  { ch: 'T', name: 'troll', hp: 45, atk: 12, def: 3, mag: 0, spd: 6, abil: ['regen'], minRoom: 13, art: [' (TT)', '/|##|\\', ' |  |', ' /  \\'] },
  { ch: 'W', name: 'wraith', hp: 30, atk: 13, def: 4, mag: 12, spd: 12, abil: ['ethereal', 'drain'], minRoom: 16, art: [' .W.', '(   )', ' \\~~/', '  ~~'] },
  { ch: 'V', name: 'vampire', hp: 50, atk: 15, def: 4, mag: 10, spd: 11, abil: ['drain'], minRoom: 20, art: [' /V\\', '/(V)\\', ' / \\'] },
];
// Minions that only appear in themed dungeons (see THEMES).
export const MINIONS: MonsterType[] = [
  { ch: 's', name: 'skeleton', hp: 10, atk: 5, def: 1, mag: 0, spd: 11, abil: [], minRoom: 1, art: [] },
  { ch: 'n', name: 'goblin', hp: 9, atk: 4, def: 0, mag: 0, spd: 14, abil: [], minRoom: 1, art: [] },
  { ch: 'd', name: 'drake', hp: 30, atk: 10, def: 3, mag: 6, spd: 12, abil: ['breath'], minRoom: 1, art: [] },
  { ch: 'x', name: 'spider', hp: 7, atk: 4, def: 0, mag: 0, spd: 20, abil: ['poison'], minRoom: 1, art: [] },
  { ch: 'y', name: 'snowman', hp: 22, atk: 6, def: 3, mag: 4, spd: 6, abil: ['harden'], minRoom: 1, art: [] },
  { ch: 'f', name: 'sporeling', hp: 9, atk: 3, def: 0, mag: 3, spd: 8, abil: ['poison', 'ethereal'], minRoom: 1, art: [] },
  { ch: 'w', name: 'yeti', hp: 40, atk: 11, def: 2, mag: 0, spd: 9, abil: ['enrage'], minRoom: 1, art: [] },
];
/** Each boss sets the dungeon's roster: who you meet (weak -> strong), how many, and how hard each hits. */
export const THEMES: Record<string, { foes: string[]; count: number; str: number; note: string }> = {
  'goblin king': { foes: ['goblin', 'kobold', 'hobgoblin', 'goblin shaman', 'orc'], count: 0, str: 1, note: 'goblins and orcs' },
  ogre: { foes: ['goblin shaman', 'hobgoblin', 'orc', 'troll'], count: 0, str: 1.1, note: 'brutes' },
  xorn: { foes: ['bat', 'rat', 'snake', 'troll'], count: 0, str: 1, note: 'cave crawlers' },
  minotaur: { foes: ['jackal', 'orc', 'centaur', 'troll'], count: 0, str: 1, note: 'labyrinth beasts' },
  lich: { foes: ['bat', 'skeleton', 'zombie', 'wraith'], count: 2, str: 0.55, note: 'hordes of weak undead' },
  dragon: { foes: ['kobold', 'drake', 'centaur', 'troll'], count: -1, str: 1.6, note: 'oily kobolds and fierce drakes' },
  deathknight: { foes: ['skeleton', 'zombie', 'skeleton', 'wraith'], count: 0, str: 0.9, note: 'the risen dead' },
  'spider broodmother': { foes: ['spider', 'bat', 'snake', 'spider'], count: 2, str: 0.55, note: 'swarms of spiders' },
  'ice king': { foes: ['bat', 'snowman', 'wraith', 'yeti'], count: 0, str: 1, note: 'frozen courtiers' },
  'fungus hive': { foes: ['sporeling', 'rat', 'zombie', 'sporeling'], count: 1, str: 0.8, note: 'spore-ridden things' },
};


export const BOSSES: MonsterType[] = [
  { ch: 'G', name: 'goblin king', hp: 60, atk: 9, def: 2, mag: 8, spd: 14, abil: ['heal', 'summon', 'rally'], minRoom: 5, art: [' vVv', ' (G)', '/|#|\\', ' | |', ' / \\'] },
  { ch: 'O', name: 'ogre', hp: 90, atk: 13, def: 3, mag: 0, spd: 7, abil: ['enrage', 'zap'], minRoom: 5, art: ['  ___', ' ( O )', '/|###|\\', ' |###|', ' /   \\'] },
  { ch: 'X', name: 'xorn', hp: 110, atk: 16, def: 9, mag: 0, spd: 5, abil: ['armored', 'harden', 'spikes'], minRoom: 5, art: [' /X X\\', '| XXX |', ' \\___/', ' /| |\\'] },
  { ch: 'M', name: 'minotaur', hp: 100, atk: 15, def: 4, mag: 0, spd: 16, abil: ['frenzy'], minRoom: 5, art: ['  \\_M_/', '  ( oo )', ' /|####|\\', '  |#  #|', '  /    \\'] },
  { ch: 'L', name: 'lich', hp: 75, atk: 17, def: 3, mag: 20, spd: 12, abil: ['arcane', 'bolt', 'drain', 'summon', 'cleanse'], minRoom: 5, art: ['  _L_', ' (x x)', '/|~~~|\\', ' |~~~|', ' /___\\'] },
  { ch: 'D', name: 'dragon', hp: 140, atk: 19, def: 6, mag: 16, spd: 20, abil: ['breath', 'scorch'], minRoom: 5, art: ['      __/D\\', ' /\\  /  __/', '/  \\/  (', '\\_/\\  __)', '   /_/ \\_'] },
  { ch: 'K', name: 'deathknight', hp: 120, atk: 18, def: 8, mag: 6, spd: 10, abil: ['armored', 'drain', 'summon'], minRoom: 5, art: [] },
  { ch: 'B', name: 'spider broodmother', hp: 85, atk: 11, def: 3, mag: 0, spd: 18, abil: ['summon', 'venom', 'poison'], minRoom: 5, art: [] },
  { ch: 'I', name: 'ice king', hp: 95, atk: 9, def: 5, mag: 18, spd: 12, abil: ['arcane', 'bolt', 'harden', 'cleanse'], minRoom: 5, art: [] },
  { ch: 'F', name: 'fungus hive', hp: 150, atk: 8, def: 2, mag: 10, spd: 4, abil: ['regen', 'summon', 'poison', 'spikes'], minRoom: 5, art: [] },
];

export const BOSS_NAMES = ['Grubnash', 'Morwick', 'Vexa', 'Throg', 'Skarn', 'Ilmenor', 'Belzug', 'Quorra', 'Haldrek', 'Nyx', 'Ozric', 'Fenwyth', 'Krull', 'Zebulon', 'Mardok', 'Ysolde'];
export const BOSS_EPITHETS = ['the Cruel', 'the Unwashed', 'the Hungry', 'the Ancient', 'Bonegnawer', 'the Hollow', 'of the Deep', 'the Patient', 'Ironhide', 'the Mad', 'Gravecaller', 'the Gilded'];
export const HERO_NAMES = ['Rodney', 'Brin', 'Tamsin', 'Oswin', 'Mira', 'Corvin', 'Elsbet', 'Garrick', 'Wren', 'Ulric', 'Isolde', 'Fennick',
  'Aldric', 'Bryony', 'Cade', 'Dagny', 'Edda', 'Fitz', 'Gwen', 'Hobb', 'Ivo', 'Juno', 'Kestrel', 'Lark', 'Maud', 'Nell', 'Orrin', 'Pell',
  'Quill', 'Rook', 'Sabine', 'Tobin', 'Ula', 'Vesna', 'Wystan', 'Yara', 'Zeke', 'Bram', 'Cora', 'Dunstan', 'Elowen', 'Hale', 'Merrin', 'Thorne'];

