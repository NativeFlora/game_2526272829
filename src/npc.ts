// Between rooms the hero meets one NPC. Every offer can be taken once per visit and is paid in gold or xp.
import { ITEMS, SKILLS, SPELLS, Mod, Stats, Fx, Flag, Status, STATUS_INFO, spellMp } from './data';
import { describe } from './describe';
import { PETS } from './content';
import { Rng, mulberry32, seedOf, shuffle } from './rng';

// ---------- boons: permanent upgrades bought from NPCs (never in the shop) ----------
const B = (id: string, name: string, desc: string, icon: string, stats?: Partial<Stats>, fx?: Fx[], flags?: Flag[]): Mod =>
  ({ id, name, glyph: '*', cost: 0, desc, stats, fx, flags, icon } as Mod & { icon: string });
const st = (s: Status, n: number, to: 'target' | 'all' | 'highest' = 'target') => ({ k: 'st' as const, s, n, to });
/** Levels: reaching level L costs 10*L xp (2 -> 20, 3 -> 30...). Gains grow 25% per level so a level stays a great buy.
 * Each class levels its own way: stats its class bonus raises grow 35% faster, stats its class lowers grow 35% slower. */
export const levelCost = (to: number) => 10 * to;
const LV_BASE = { maxHp: 20, maxMp: 12.8, atk: 4, def: 3.2, mag: 4, spd: 1.6 }; // 80% of the old gains
export const levelGain = (to: number, cls?: { stats: Partial<Stats> }) => {
  const k = 1 + 0.25 * (to - 2);
  const tilt = (s: keyof typeof LV_BASE) => { const v = cls?.stats[s] ?? 0; return v > 0 ? 1.35 : v < 0 ? 0.65 : 1; };
  const g = {} as Record<keyof typeof LV_BASE, number>;
  for (const s of Object.keys(LV_BASE) as (keyof typeof LV_BASE)[]) g[s] = Math.round(LV_BASE[s] * k * tilt(s));
  return g;
};
const gainText = (g: ReturnType<typeof levelGain>) => `+${g.maxHp} HP, +${g.maxMp} MP, +${g.atk} ATK, +${g.def} DEF, +${g.mag} MAG, +${g.spd} SPD`;
export const levelText = (to: number, cls?: { stats: Partial<Stats> }) => gainText(levelGain(to, cls));
export const BOONS: Mod[] = [
  ...Array.from({ length: 40 }, (_, i) => B(`lv${i + 2}`, `Level ${i + 2}`, levelText(i + 2), 'crown', levelGain(i + 2))),
  B('b_atk3', 'Honed Edge', '+3 ATK', 'sword', { atk: 3 }), B('b_atk6', 'Tempered Edge', '+6 ATK', 'sword', { atk: 6 }), B('b_atk10', 'Masterwork Edge', '+10 ATK', 'axe', { atk: 10 }),
  B('b_def3', 'Riveted Plates', '+3 DEF', 'armor', { def: 3 }), B('b_def6', 'Reinforced Plates', '+6 DEF', 'plate', { def: 6 }), B('b_res4', 'Warded Lining', '+8 MP', 'robe', { maxMp: 8 }),
  B('b_hp20', 'Padded Coat', '+20 HP', 'armor', { maxHp: 20 }), B('b_hp40', 'Quilted Coat', '+40 HP', 'cloak', { maxHp: 40 }), B('b_hp5', 'Moss Charm', '+5 HP', 'herbs', { maxHp: 5 }),
  B('b_rest8', 'Bedroll', '+8 Rest', 'pillow', { rest: 8 }), B('b_rest6', 'Breathing Practice', '+6 Rest', 'herbs', { rest: 6 }), B('b_rest3', 'Hearty Recipe', '+3 Rest', 'drumstick', { rest: 3 }),
  B('b_mag3', 'Insight', '+3 MAG', 'wand', { mag: 3 }), B('b_mag6', 'Deep Insight', '+6 MAG', 'staff', { mag: 6 }), B('b_mp10', 'Mana Well', '+10 MP', 'potion', { maxMp: 10 }), B('b_mp12', 'Annotated Grimoire', '+12 MP', 'scroll', { maxMp: 12 }),
  B('b_mpr1', 'Still Mind', '+1 MP per turn', 'globe', { mpRegen: 1 }), B('b_regen2', 'Herbal Tonic', '+2 HP per turn', 'herbs', { regen: 2 }),
  B('b_potion', 'Healing Potion', '1 potion: heal 50% below 30%', 'potion', { potions: 1 }), B('b_revive', 'Blessing of Return', 'Revive once at 50% HP', 'ankh', { revives: 1 }),
  B('b_spd3', 'Marching Song', '+3 SPD', 'boots', { spd: 3 }), B('b_res10', 'Blessing of Warding', '+20 MP', 'amulet', { maxMp: 20 }),
  B('b_crit', 'Keen Edge', 'Crit +1', 'dagger', { crit: 1 }), B('b_critx', 'Wicked Edge', '+50% crit damage', 'rapier', { critMult: 0.5 }), B('b_evade', 'Light Step', 'Evade +1', 'boots', { evade: 1 }), B('b_focus', 'Focus Stone', '+4 MAG, +1 MP per turn', 'gem', { mag: 4, mpRegen: 1 }),
  B('b_life', 'Blood Pact', '-15 max HP, +6 ATK, 10% lifesteal', 'fang', { maxHp: -15, atk: 6, lifesteal: 0.1 }), B('b_steal', 'Velvet Kiss', '15% lifesteal', 'fang', { lifesteal: 0.15 }),
  B('b_first', 'Scout Report', 'Always act first', 'spyglass', undefined, undefined, ['firstStrike']), B('b_power', 'Drill: Power Strike', 'Every 3rd attack x3', 'mace', undefined, undefined, ['powerStrike']),
  B('b_vol12', 'Arrow Bundle', 'Battle start: 12 dmg to all', 'crossbow', { opener: 12 }), B('b_vol25', 'Ballista Bolts', 'Battle start: 25 dmg to all', 'crossbow', { opener: 25 }),
  B('b_hymn', 'Battle Hymn', 'Battle start: +5 ATK for 5 turns', 'horn', undefined, [{ on: 'start', do: [{ k: 'buff', stat: 'atk', n: 3 }] }]),
  B('b_mark2', 'Scout Marks', 'Battle start: Mark 2 to all', 'spyglass', undefined, [{ on: 'start', do: [st('mark', 2, 'all')] }]),
  B('b_poison3', 'Witch Brew', 'Battle start: Poison 3 to all', 'flask', undefined, [{ on: 'start', do: [st('poison', 3, 'all')] }]),
  B('b_chill3', 'Frost Hex', 'Battle start: Chill 3 to all', 'globe', undefined, [{ on: 'start', do: [st('chill', 3, 'all')] }]),
  B('b_oil2', 'Oil Bombs', 'Battle start: Oil 2 to all', 'bomb', undefined, [{ on: 'start', do: [st('oil', 2, 'all')] }]),
  ...(['burn', 'wet', 'shock', 'oil'] as Status[]).map(s => B(`b_start_${s}`, `${STATUS_INFO[s].name} Ward`, `Battle start: ${STATUS_INFO[s].name} 2 to all`, 'gem', undefined, [{ on: 'start', do: [st(s, 2, 'all')] }])),
  ...(['burn', 'chill', 'shock', 'poison', 'bleed', 'wet', 'oil'] as Status[]).map(s => B(`b_ench_${s}`, `${STATUS_INFO[s].name} Enchantment`, `Your hits ${STATUS_INFO[s].name} 1`, 'sword', undefined, [{ on: 'hit', do: [st(s, 1)] }])),
];
for (const m of BOONS) if (!/^lv\d+$/.test(m.id)) m.desc = describe(m, SPELLS, spellMp);
export const boonIcon = (m: Mod) => (m as Mod & { icon?: string }).icon ?? 'gem';

// ---------- NPCs ----------
export interface Offer { key: string; name: string; desc: string; gold: number; xp: number; gain?: { gold?: number; xp?: number }; icon: string; spend: boolean; markup?: boolean }
interface View { gold: number; xp: number; items: string[]; skills: string[]; spells: string[]; lost: number; maxHp: number; price: (m: Mod) => number }
export interface Npc { id: string; name: string; role: string; line: string; look: [string, string]; offers: (v: View, r: Rng) => Offer[] }

const isSpell = (m: Mod) => !!m.flags?.some(f => f.startsWith('sp:'));
const boon = (id: string, gold: number, xp = 0): Offer => {
  const m = BOONS.find(b => b.id === id)!;
  return { key: `boon:${id}`, name: m.name, desc: m.desc, gold, xp, icon: `b:${id}`, spend: true };
};
const mod = (m: Mod, kind: 'item' | 'skill', price: number): Offer =>
  ({ key: `${kind}:${m.id}`, name: m.name, desc: m.desc, gold: kind === 'item' ? price : 0, xp: kind === 'skill' ? price : 0, icon: `${kind === 'item' ? 'i' : 's'}:${m.id}`, spend: true });
const pick = <T,>(r: Rng, a: T[], n: number) => shuffle(r, a).slice(0, n);
const swing = (r: Rng, c: number) => Math.max(1, Math.round(c * (0.85 + 0.3 * r())));
const byId = (id: string) => [...ITEMS, ...SKILLS].find(m => m.id === id)!;

export const NPCS: Npc[] = [
  { id: 'trader', name: 'Pip', role: 'Trader', line: 'Fresh from the deep! Five fine wares, one each.', look: ['rogue', '#e0a040'],
    offers: (v, r) => pick(r, ITEMS, 5).sort((a, b) => a.cost - b.cost).map(m => mod(m, 'item', swing(r, m.cost))) },
  { id: 'teacher', name: 'Old Moss', role: 'Teacher', line: 'Sit, sit. I can teach you a trick or five.', look: ['monk', '#7ab05a'],
    offers: (v, r) => pick(r, SKILLS.filter(m => !isSpell(m)), 5).sort((a, b) => a.cost - b.cost).map(m => mod(m, 'skill', swing(r, m.cost))) },
  { id: 'archmage', name: 'Vell', role: 'Archmage', line: 'Spells, darling. Three of them, very sparkly.', look: ['mage', '#6a8aff'],
    offers: (v, r) => pick(r, SKILLS.filter(m => isSpell(m)), 3).sort((a, b) => a.cost - b.cost).map(m => mod(m, 'skill', swing(r, m.cost))) },
  { id: 'nurse', name: 'Hollis', role: 'Nurse', line: 'Oh dear, look at you. Hold still.', look: ['cleric', '#ff9ac8'],
    offers: v => [
      { key: 'heal:25', name: 'Patch up', desc: 'Heal 25 HP', gold: 10, xp: 0, icon: 'i:herbs', spend: true },
      { key: 'heal:50', name: 'Stitch up', desc: 'Heal 50 HP', gold: 18, xp: 0, icon: 'i:potion', spend: true },
      { key: 'heal:999', name: 'Full care', desc: `Heal to full (${v.lost} missing)`, gold: 30, xp: 0, icon: 'i:elixir', spend: true },
    ] },
  { id: 'smith', name: 'Brunhild', role: 'Smith', line: 'That blade is sad. I can make it happy.', look: ['berserker', '#c8783a'],
    offers: () => [boon('b_atk3', 15), boon('b_atk6', 28), boon('b_atk10', 45)] },
  { id: 'armorer', name: 'Gorm', role: 'Armorer', line: 'Plates! Rivets! Lining! Pick your comfort.', look: ['knight', '#8a9ab0'],
    offers: () => [boon('b_def3', 15), boon('b_def6', 28), boon('b_res4', 15)] },
  { id: 'altar', name: 'The Hungry Altar', role: 'Altar', line: 'Feed me a spell. I pay in gold.', look: ['warlock', '#c84a5a'],
    offers: v => v.skills.map(byId).filter(isSpell).map(m => ({ key: `sac:${m.id}`, name: `Sacrifice ${m.name}`, desc: `Forget this spell, gain ${m.cost * 2} gold`, gold: 0, xp: 0, gain: { gold: m.cost * 2 }, icon: `s:${m.id}`, spend: false })) },
  { id: 'pawn', name: 'Grubb', role: 'Pawnbroker', line: 'I buy anything. Well, items.', look: ['rogue', '#8a7a5a'],
    offers: v => v.items.map(byId).map(m => ({ key: `pawn:${m.id}`, name: `Sell ${m.name}`, desc: `Gain ${Math.round(m.cost * 0.7)} gold`, gold: 0, xp: 0, gain: { gold: Math.round(m.cost * 0.7) }, icon: `i:${m.id}`, spend: false })) },
  { id: 'changer', name: 'Penny', role: 'Coin Changer', line: 'Gold for wisdom, wisdom for gold. Small fee.', look: ['cleric', '#ffd84a'],
    offers: () => [
      { key: 'swap:g2x', name: 'Buy wisdom', desc: '15 gold for 5 xp', gold: 15, xp: 0, gain: { xp: 5 }, icon: 'star', spend: true },
      { key: 'swap:x2g', name: 'Sell wisdom', desc: '5 xp for 15 gold', gold: 0, xp: 5, gain: { gold: 15 }, icon: 'coin', spend: false },
    ] },
  { id: 'enchanter', name: 'Ysolde', role: 'Enchanter', line: 'Your weapon could sing with the elements.', look: ['mage', '#c86ae0'],
    offers: (v, r) => pick(r, ['burn', 'chill', 'shock', 'poison', 'bleed', 'wet', 'oil'], 3).map(s => boon(`b_ench_${s}`, 22)) },
  { id: 'alchemist', name: 'Fizz', role: 'Alchemist', line: 'Bubbles! Potions! Mostly safe!', look: ['ranger', '#5ad0a0'],
    offers: () => [boon('b_potion', 18), boon('b_regen2', 20), boon('b_oil2', 14)] },
  { id: 'tailor', name: 'Nettle', role: 'Tailor', line: 'Let me pad that. You will thank me.', look: ['monk', '#e07ab0'],
    offers: () => [boon('b_hp20', 14), boon('b_hp40', 26), boon('b_rest8', 14)] },
  { id: 'sage', name: 'Hermit Ulm', role: 'Sage', line: 'Wisdom costs wisdom.', look: ['mage', '#8a9a6a'],
    offers: () => [boon('b_mag3', 0, 8), boon('b_mag6', 0, 15), boon('b_mp10', 0, 6)] },
  { id: 'monk', name: 'Brother Tam', role: 'Monk', line: 'Breathe in. Breathe out. Pay up.', look: ['monk', '#e8a25a'],
    offers: () => [boon('b_rest6', 10), boon('b_regen2', 16), boon('b_mpr1', 0, 10)] },
  { id: 'fletcher', name: 'Quill', role: 'Fletcher', line: 'Arrows for the opening salvo?', look: ['ranger', '#6fcf5a'],
    offers: () => [boon('b_vol12', 18), boon('b_vol25', 34)] },
  { id: 'beasts', name: 'Mother Hen', role: 'Beastmaster', line: 'These little ones need a home.', look: ['ranger', '#c8a060'],
    offers: (v, r) => pick(r, ITEMS.filter(m => PETS.has(m.id)), 2).map(m => mod(m, 'item', swing(r, m.cost))) },
  { id: 'jeweler', name: 'Glim', role: 'Jeweler', line: 'Sparkle with purpose.', look: ['rogue', '#6ae0e0'],
    offers: () => [boon('b_crit', 20), boon('b_evade', 22), boon('b_focus', 24)] },
  { id: 'scout', name: 'Fennick', role: 'Scout', line: "I've seen what's ahead. Want the edge?", look: ['ranger', '#4a8a5a'],
    offers: () => [boon('b_mark2', 14), boon('b_first', 25)] },
  { id: 'cook', name: 'Auntie Brisket', role: 'Cook', line: 'Eat! You look like a skeleton. Not that kind.', look: ['cleric', '#ff9a5a'],
    offers: () => [
      { key: 'heal:20', name: 'Hot stew', desc: 'Heal 20 HP', gold: 8, xp: 0, icon: 'i:drumstick', spend: true },
      boon('b_rest3', 10),
      { key: 'heal:999', name: 'Feast', desc: 'Heal to full', gold: 35, xp: 0, icon: 'i:lunchbox', spend: true },
    ] },
  { id: 'priest', name: 'Father Oswin', role: 'Priest', line: 'The light provides. For a donation.', look: ['cleric', '#f4f0e0'],
    offers: () => [boon('b_revive', 55), boon('b_res10', 22), boon('b_potion', 18)] },
  { id: 'witch', name: 'Granny Vex', role: 'Witch', line: 'Curses, dearie? Fresh batch.', look: ['warlock', '#7ae05a'],
    offers: () => [boon('b_poison3', 18), boon('b_mark2', 14), boon('b_chill3', 16)] },
  { id: 'bard', name: 'Lute', role: 'Bard', line: 'A song for your next fight?', look: ['rogue', '#ff7ac0'],
    offers: () => [boon('b_spd3', 16), boon('b_hymn', 18), boon('b_chill3', 16)] },
  { id: 'librarian', name: 'Ms. Quire', role: 'Librarian', line: 'Shh. Books are for borrowing. These are for buying.', look: ['mage', '#a08060'],
    offers: () => [boon('b_mp12', 0, 6), boon('b_mpr1', 0, 10), boon('b_mag3', 0, 8)] },
  { id: 'collector', name: 'Mister Hush', role: 'Collector', line: 'I collect... memories. Your skills, specifically.', look: ['warlock', '#5a5a7a'],
    offers: v => v.skills.map(byId).map(m => ({ key: `unlearn:${m.id}`, name: `Sell ${m.name}`, desc: `Forget it, gain ${Math.round(m.cost * 0.6)} xp`, gold: 0, xp: 0, gain: { xp: Math.round(m.cost * 0.6) }, icon: `s:${m.id}`, spend: false })) },
  { id: 'drill', name: 'Sergeant Pike', role: 'Drillmaster', line: 'Drop and give me twenty. Gold.', look: ['knight', '#c84a3a'],
    offers: () => [boon('b_crit', 18), boon('b_critx', 20), boon('b_power', 30)] },
  { id: 'shrine', name: 'Mossy Shrine', role: 'Shrine', line: 'A quiet place. Coins clink softly.', look: ['cleric', '#6ac08a'],
    offers: () => [
      { key: 'heal:15', name: 'Rest a while', desc: 'Heal 15 HP', gold: 4, xp: 0, icon: 'i:herbs', spend: true },
      boon('b_hp5', 6), boon('b_rest3', 6),
    ] },
  { id: 'tutor', name: 'Wick', role: 'Spell Tutor', line: 'Order matters! Which spell goes first?', look: ['mage', '#ffd84a'],
    offers: v => v.spells.slice(1).map(id => byId(id)).map(m => ({ key: `front:${m.id}`, name: `${m.name} first`, desc: 'Move it to the front of your rotation', gold: 0, xp: 2, icon: `s:${m.id}`, spend: true })) },
  { id: 'curio', name: 'Madame Odd', role: 'Curio Dealer', line: 'Strange things for strange heroes.', look: ['warlock', '#b48aff'],
    offers: (v, r) => pick(r, ITEMS.filter(m => !!m.spec?.length), 3).sort((a, b) => a.cost - b.cost).map(m => mod(m, 'item', swing(r, m.cost))) },
  { id: 'elemental', name: 'Ember & Brook', role: 'Elementalists', line: 'Fire, water, sparks and slick. Pick a mood.', look: ['mage', '#ff7a3c'],
    offers: (v, r) => pick(r, ['burn', 'wet', 'shock', 'oil'], 3).map(s => boon(`b_start_${s}`, 15)) },
  { id: 'vampire', name: 'Count Velvet', role: 'Vampire', line: 'A little nibble? It makes you stronger. Promise.', look: ['warlock', '#c03a5a'],
    offers: () => [boon('b_life', 8), boon('b_steal', 24)] },
];

/** The last stop before the boss is always this shop. Nobody else sells down here, so some prices are +50%. */
export const LAST_SHOP: Npc = {
  id: 'lastshop', name: 'Mumble', role: 'Shopkeeper', line: "Last shop before the big one. Only shop, actually. Prices reflect that.", look: ['rogue', '#ffb84a'],
  offers: (v, r) => {
    const markup = (i: number) => i % 2 === 0; // every other shelf is "premium"
    const items = pick(r, ITEMS, 4).sort((a, b) => a.cost - b.cost);
    const skills = pick(r, SKILLS, 3).sort((a, b) => a.cost - b.cost);
    return [...items.map((m, i) => ({ m, kind: 'item' as const, up: markup(i) })), ...skills.map((m, i) => ({ m, kind: 'skill' as const, up: markup(i + 1) }))]
      .map(({ m, kind, up }) => ({ ...mod(m, kind, Math.round(swing(r, m.cost) * (up ? 1.5 : 1))), markup: up }));
  },
};
/** Which NPC waits after room n (n >= 1), and what they offer right now. */
/** Who waits after room n. The spell tutor only comes if you have 2+ spells to reorder; otherwise the nurse does. */
export function npcAt(date: string, n: number, spells = 2): Npc {
  if (n === 4) return LAST_SHOP;
  const r = mulberry32(seedOf(`${date}:npc:${n}`));
  const npc = NPCS[Math.floor(r() * NPCS.length)];
  return npc.id === 'tutor' && spells < 2 ? NPCS.find(x => x.id === 'nurse')! : npc;
}
export function offersAt(date: string, n: number, v: View): Offer[] {
  const npc = npcAt(date, n, v.spells.length);
  const r = mulberry32(seedOf(`${date}:npc:${n}:offers`));
  r();
  return npc.offers(v, r);
}
export type { View as NpcView };
