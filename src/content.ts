// The interacting pool: 100 items and 100 skills built on statuses, reactions, triggers, pets and keystones.
import type { Act, Fx, HeroCond, Mod, Spec, SpellDef, Src, Stats, Status, Trig, Who } from './data';

// ---------- builders ----------
const st = (s: Status, n: number, to: Who = 'target'): Act => ({ k: 'st', s, n, to });
const dmg = (src: Src, x: number, to: Who = 'target', magic = false): Act => ({ k: 'dmg', src, x, to, magic });
const heal = (src: Src, x: number): Act => ({ k: 'heal', src, x });
const bar = (src: Src, x: number): Act => ({ k: 'bar', src, x });
const mp = (n: number): Act => ({ k: 'mp', n });
const buff = (stat: 'atk' | 'mag' | 'def' | 'spd', n: number): Act => ({ k: 'buff', stat, n });
const gold = (n: number): Act => ({ k: 'gold', n });
const weaken = (stat: 'atk' | 'def' | 'mag' | 'spd', n: number, to: Who = 'target'): Act => ({ k: 'weaken', stat, n, to });
const delay = (n: number, to: Who = 'target'): Act => ({ k: 'delay', n, to });
const cure = (n: number): Act => ({ k: 'cure', n });
/** A spell's magic hit: x times MAG. */
const mhit = (x: number, to: Who = 'lowest', more: { per?: Status; pn?: number; drain?: number } = {}): Act => ({ k: 'dmg', src: 'mag', x, to, magic: true, ...more });
const freeze = (to: Who = 'target'): Act => ({ k: 'freeze', to });
const blind = (to: Who = 'target'): Act => ({ k: 'blind', to });
const detonate = (s: Status, x: number, to: Who = 'target'): Act => ({ k: 'detonate', s, x, to });
const pay = (x: number): Act => ({ k: 'pay', x });
const on = (t: Trig, ...d: Act[]): Fx => ({ on: t, do: d });
const nth = (t: Trig, n: number, ...d: Act[]): Fx => ({ on: t, n, do: d });
const vs = (t: Trig, s: Status, ...d: Act[]): Fx => ({ on: t, if: s, do: d });
const pet = (say: string, ...d: Act[]): Fx => ({ on: 'turn', do: d, say });
/** The price of power: a condition on yourself. */
const self = (s: HeroCond, n: number): Act => ({ k: 'self', s, n });

type Art = [string, (string | undefined)[]];
export const NEW_ITEM_ART: Record<string, Art> = {};
export const NEW_SKILL_ART: Record<string, [string, string]> = {};
export const MOD_ELEM: Record<string, string> = {};
export const PETS = new Set<string>();

interface Extra { stats?: Partial<Stats>; fx?: Fx[]; spec?: Spec[]; spell?: string }
function I(id: string, name: string, cost: number, desc: string, elem: string, art: Art, x: Extra = {}): Mod {
  NEW_ITEM_ART[id] = art; MOD_ELEM[id] = elem;
  if (x.fx?.some(f => f.say)) PETS.add(id);
  return { id, name, glyph: '*', cost, desc, stats: x.stats, fx: x.fx, spec: x.spec, flags: x.spell ? [`sp:${x.spell}`] : undefined };
}
function K(id: string, name: string, cost: number, desc: string, elem: string, sym: string, x: Extra = {}): Mod {
  NEW_SKILL_ART[id] = [sym, ELEM_COLOR[elem] ?? '#c09a30']; MOD_ELEM[id] = elem;
  if (x.fx?.some(f => f.say)) PETS.add(id);
  return { id, name, glyph: '+', cost, desc, stats: x.stats, fx: x.fx, spec: x.spec, flags: x.spell ? [`sp:${x.spell}`] : undefined };
}

export const ELEM_COLOR: Record<string, string> = {
  fire: '#e8602a', frost: '#3a9ad8', storm: '#c9a420', poison: '#4aa84a', blood: '#c83a5a', water: '#2a7ad8', oil: '#8a6a3a',
  hunt: '#c8407a', pet: '#e07ab0', guard: '#3f6fcf', odd: '#9a5ad8', power: '#c84a52', mana: '#7d52d6', life: '#3aa05a', gold: '#c09a30',
};
// palettes: [main, dark, light, accent]
const P = {
  fire: ['#ff7a3c', '#c8382a', '#ffd84a', '#fff1a8'], frost: ['#8ae0ff', '#3a8ad0', '#e8fbff', '#ffffff'],
  storm: ['#ffe14a', '#8a6ad0', '#fff7c0', '#6cc8ff'], poison: ['#7ae05a', '#3a8a3a', '#d0ff8a', '#c05ad0'],
  blood: ['#ff4a6a', '#8a1a3a', '#ff9aaa', '#ffd84a'], water: ['#4ab0ff', '#2a5ab0', '#bfe8ff', '#ffffff'],
  oil: ['#6a5040', '#2e2218', '#d0a860', '#ffb050'], hunt: ['#c8864a', '#6a4a2a', '#ff5a9a', '#f0e8d8'],
  pink: ['#ff8ac8', '#c04a8a', '#ffd0e8', '#ffffff'], gold: ['#ffd84a', '#b08020', '#fff3a0', '#ff6a6a'],
  steel: ['#c8d4e8', '#6a7a9a', '#ffffff', '#ffd84a'], glass: ['#c8f4ff', '#6ab0d0', '#ffffff', '#ff8ac8'],
  violet: ['#b48aff', '#5a3aa0', '#e8d8ff', '#ffd84a'], green: ['#6ad08a', '#2a7a4a', '#c8ffd8', '#ffd84a'],
} as const;
const pal = (k: keyof typeof P) => [...P[k]];

// ---------- new spells ----------
export const NEW_SPELLS: Record<string, SpellDef> = {
  ember: { name: 'Ember', mp: 5, acts: [st('burn', 6, 'lowest')] },
  frostbolt: { name: 'Frostbolt', mp: 6, acts: [mhit(1.5), st('chill', 3, 'lowest')] },
  spark: { name: 'Spark', mp: 4, acts: [mhit(0.6), st('shock', 2, 'lowest')] },
  toxin: { name: 'Toxin', mp: 5, acts: [st('poison', 5, 'highest')] },
  waterjet: { name: 'Water Jet', mp: 4, acts: [mhit(0.6), st('wet', 2, 'lowest')] },
  tidal: { name: 'Tidal Wave', mp: 10, acts: [st('wet', 2, 'all'), mhit(0.6, 'all', { per: 'wet', pn: 3 })] },
  rain: { name: 'Rain Dance', mp: 5, acts: [st('wet', 2, 'all')] },
  chainl: { name: 'Chain Lightning', mp: 11, acts: [mhit(0.8, 'all', { per: 'shock', pn: 4 })] },
  blizzard: { name: 'Blizzard', mp: 14, acts: [st('chill', 4, 'all')] },
  inferno: { name: 'Inferno', mp: 16, acts: [st('burn', 8, 'all')] },
  plague: { name: 'Plague', mp: 12, acts: [st('poison', 4, 'all')] },
  hex: { name: 'Hex', mp: 5, acts: [st('mark', 3, 'highest')] },
  bloodlet: { name: 'Bloodletting', mp: 6, acts: [mhit(1), st('bleed', 4, 'lowest')] },
  slick: { name: 'Slick', mp: 4, acts: [st('oil', 3, 'all')] },
  meteor: { name: 'Meteor', mp: 20, acts: [mhit(4, 'highest'), mhit(1.2, 'others')] },
  mend: { name: 'Mend', mp: 5, acts: [cure(3), heal('mag', 1)] },
  bubble: { name: 'Bubble', mp: 5, acts: [bar('mag', 2), st('wet', 1, 'all')] },
  thunder: { name: 'Thunderclap', mp: 9, acts: [mhit(1, 'all'), delay(50, 'all')] },
  manaleech: { name: 'Mana Surge', mp: 6, acts: [dmg('mp', 1, 'highest', true)] },
  sunbeam: { name: 'Sunbeam', mp: 9, acts: [mhit(1.2, 'all'), blind('highest')] },
};

// ---------- 100 items ----------
export const NEW_ITEMS: Mod[] = [
  // fire
  I('tinder', 'Tinderbox', 15, 'Battle start: Burn 3 to all', 'fire', ['candle', pal('fire')], { fx: [on('start', st('burn', 3, 'all'))] }),
  I('pepper', 'Hot Pepper', 18, '+3 ATK. Hits on burning foes deal +30% ATK', 'fire', ['pepper', pal('fire')], { stats: { atk: 3 }, fx: [vs('hit', 'burn', dmg('atk', 0.3))] }),
  I('fireflask', 'Fire Flask', 24, 'Battle start: Burn 6 to the strongest foe', 'fire', ['flask', pal('fire')], { fx: [on('start', st('burn', 6, 'highest'))] }),
  I('cinder', 'Cinder Ring', 30, '+4 MAG. Your spells Burn 2', 'fire', ['ring', pal('fire')], { stats: { mag: 4 }, fx: [on('cast', st('burn', 2))] }),
  I('bellows', 'Bellows', 36, 'Each turn: Burn 1 to all', 'fire', ['bellows', pal('oil')], { fx: [on('turn', st('burn', 1, 'all'))] }),
  I('emberblade', 'Ember Blade', 39, '+9 ATK. Hits Burn 2', 'fire', ['sword', pal('fire')], { stats: { atk: 9 }, fx: [on('hit', st('burn', 2))] }),
  I('lavaboots', 'Lava Boots', 42, '+4 SPD. When hurt: Burn 4 the attacker', 'fire', ['boots', pal('fire')], { stats: { spd: 4 }, fx: [on('hurt', st('burn', 4))] }),
  I('salamander', 'Pet Salamander', 45, 'Each turn it bites the weakest foe: 3 dmg + Burn 2', 'fire', ['lizard', pal('fire')], { fx: [pet('Your salamander bites', dmg('flat', 3, 'lowest'), st('burn', 2, 'lowest'))] }),
  I('plume', 'Phoenix Plume', 54, 'When a foe falls: Burn 4 to all', 'fire', ['feather', pal('fire')], { fx: [on('kill', st('burn', 4, 'all'))] }),
  I('fireworks', 'Firework Crate', 60, 'Every 3rd hit: 10 dmg + Burn 2 to all', 'fire', ['rocket', pal('pink')], { fx: [nth('hit', 3, dmg('flat', 10, 'all'), st('burn', 2, 'all'))] }),
  I('kiln', 'Dwarven Kiln', 66, 'Burn you apply is doubled', 'fire', ['kiln', pal('oil')], { spec: ['kiln'] }),
  I('lantern', 'Everflame Lantern', 72, 'Burn never fades', 'fire', ['lamp', pal('fire')], { spec: ['pyro'] }),
  I('flametongue', 'Flametongue', 78, '+15 ATK. Crits Burn 6', 'fire', ['scimitar', pal('fire')], { stats: { atk: 15 }, fx: [on('crit', st('burn', 6))] }),
  // frost
  I('frostdagger', 'Frost Dagger', 21, '+5 ATK. Hits Chill 1', 'frost', ['dagger', pal('frost')], { stats: { atk: 5 }, fx: [on('hit', st('chill', 1))] }),
  I('coldflask', 'Cold Snap Flask', 24, 'Battle start: Chill 3 to the strongest foe', 'frost', ['flask', pal('frost')], { fx: [on('start', st('chill', 3, 'highest'))] }),
  I('snowglobe', 'Snow Globe', 27, 'Battle start: Chill 2 to all', 'frost', ['globe', pal('frost')], { fx: [on('start', st('chill', 2, 'all'))] }),
  I('skates', 'Ice Skates', 33, '+5 SPD. Hits on chilled foes deal +40% ATK', 'frost', ['boots', pal('frost')], { stats: { spd: 5 }, fx: [vs('hit', 'chill', dmg('atk', 0.4))] }),
  I('penguin', 'Pet Penguin', 42, 'Each turn it slides into the strongest foe: -2 SPD and Chill 1', 'frost', ['penguin', ['#2a3a5a', '#141c2e', '#f4f8ff', '#ffb03a']], { fx: [pet('Your penguin slides', weaken('spd', 2, 'highest'), st('chill', 1, 'highest'))] }),
  I('sling', 'Snowball Sling', 45, 'Hits deal +3 per Chill on the target', 'frost', ['sling', pal('frost')], { spec: ['snowball'] }),
  I('yeti', 'Yeti Fur', 51, '+40 HP, +12 MP. Blocks Chill 2 the attacker', 'frost', ['cloak', ['#f4f8ff', '#a0b8d0', '#ffffff', '#8ae0ff']], { stats: { maxHp: 40, maxMp: 12 }, fx: [on('block', st('chill', 2))] }),
  I('frostcharm', 'Frostbite Charm', 57, 'Frozen foes take +150% from hits instead of +50%', 'frost', ['amulet', pal('frost')], { spec: ['frostbite'] }),
  I('rime', 'Rime Mail', 63, '+12 DEF. When hurt: Chill 2 the attacker', 'frost', ['armor', pal('frost')], { stats: { def: 12 }, fx: [on('hurt', st('chill', 2))] }),
  I('glacieraxe', 'Glacier Axe', 69, '+20 ATK, -2 SPD. Hits Chill 2', 'frost', ['axe', pal('frost')], { stats: { atk: 20, spd: -2 }, fx: [on('hit', st('chill', 2))] }),
  I('wintercrown', 'Winter Crown', 84, '+6 MAG. Each turn: Chill 1 to all', 'frost', ['crown', pal('frost')], { stats: { mag: 6 }, fx: [on('turn', st('chill', 1, 'all'))] }),
  // storm
  I('copper', 'Copper Ring', 18, '+3 MAG, +8 MP. Your spells Shock 1', 'storm', ['ring', ['#e08a4a', '#8a4a2a', '#ffc08a', '#6cc8ff']], { stats: { mag: 3, maxMp: 8 }, fx: [on('cast', st('shock', 1))] }),
  I('staticgloves', 'Static Gloves', 24, '+3 ATK. Hits Shock 1', 'storm', ['gauntlet', pal('storm')], { stats: { atk: 3 }, fx: [on('hit', st('shock', 1))] }),
  I('stormbottle', 'Storm in a Bottle', 27, 'Battle start: Shock 3 to all', 'storm', ['flask', pal('storm')], { fx: [on('start', st('shock', 3, 'all'))] }),
  I('sparkboots', 'Spark Boots', 39, '+6 SPD. Every 2nd turn: Shock 2 the weakest foe', 'storm', ['boots', pal('storm')], { stats: { spd: 6 }, fx: [nth('turn', 2, st('shock', 2, 'lowest'))] }),
  I('owl', 'Pet Owl', 42, 'Each turn it screeches at the strongest foe: -2 MAG and Shock 1', 'storm', ['owl', ['#c8a070', '#6a4a2a', '#fff3d0', '#ffe14a']], { fx: [pet('Your owl screeches', weaken('mag', 2, 'highest'), st('shock', 1, 'highest'))] }),
  I('drum', 'Thunder Drum', 48, 'When a foe falls: Shock 4 to all', 'storm', ['drum', pal('storm')], { fx: [on('kill', st('shock', 4, 'all'))] }),
  I('rod', 'Lightning Rod', 54, '+8 DEF. When hurt: Shock 2 to all', 'storm', ['rod', pal('steel')], { stats: { def: 8 }, fx: [on('hurt', st('shock', 2, 'all'))] }),
  I('tesla', 'Tesla Coil', 66, 'When a hit uses up Shock, half of it jumps to the next foe', 'storm', ['coil', pal('storm')], { spec: ['chain'] }),
  I('galvanic', 'Galvanic Plate', 72, '+16 DEF. Blocks zap the attacker: 12 dmg + Shock 3', 'storm', ['plate', pal('storm')], { stats: { def: 16 }, fx: [on('block', dmg('flat', 12), st('shock', 3))] }),
  I('hammer', 'Thunder Hammer', 75, '+16 ATK. Every 3rd hit: 8 dmg + Shock 2 to all', 'storm', ['mace', pal('storm')], { stats: { atk: 16 }, fx: [nth('hit', 3, dmg('flat', 8, 'all'), st('shock', 2, 'all'))] }),
  I('stormstaff', 'Stormcaller Staff', 81, '+12 MAG, +20 MP. Your spells Shock 2 to all', 'storm', ['staff', pal('storm')], { stats: { mag: 12, maxMp: 20 }, fx: [on('cast', st('shock', 2, 'all'))] }),
  // poison
  I('mushroom', 'Witchcap Mushroom', 18, '+15 HP. When hurt: Poison 2 the attacker', 'poison', ['mushroom', pal('poison')], { stats: { maxHp: 15 }, fx: [on('hurt', st('poison', 2))] }),
  I('toxflask', 'Toxic Flask', 21, 'Battle start: Poison 3 to the strongest foe', 'poison', ['flask', pal('poison')], { fx: [on('start', st('poison', 3, 'highest'))] }),
  I('venomdagger', 'Venom Dagger', 27, '+5 ATK. Hits Poison 1', 'poison', ['dagger', pal('poison')], { stats: { atk: 5 }, fx: [on('hit', st('poison', 1))] }),
  I('serpentring', 'Serpent Ring', 33, '+4 MAG. Your spells Poison 2', 'poison', ['ring', pal('poison')], { stats: { mag: 4 }, fx: [on('cast', st('poison', 2))] }),
  I('toad', 'Pet Toad', 39, 'Each turn it eats a bug off you (cures 1 stack of your conditions) and licks the weakest foe: Poison 1', 'poison', ['frog', pal('green')], { fx: [pet('Your toad licks', cure(1), st('poison', 1, 'lowest'))] }),
  I('gland', 'Venom Gland', 45, 'Hits on poisoned foes deal +30% ATK', 'poison', ['gland', pal('poison')], { fx: [vs('hit', 'poison', dmg('atk', 0.3))] }),
  I('blightbow', 'Blight Bow', 54, '+6 ATK. Hits Poison 2', 'poison', ['bow', pal('poison')], { stats: { atk: 6 }, fx: [on('hit', st('poison', 2))] }),
  I('censer', 'Smoking Censer', 57, 'Battle start: Poison 3 to all', 'poison', ['lamp', pal('poison')], { fx: [on('start', st('poison', 3, 'all'))] }),
  I('hydrafang', 'Hydra Fang', 60, 'Poison damage heals you for half', 'poison', ['fang', pal('poison')], { spec: ['hydra'] }),
  I('plaguemask', 'Plague Mask', 66, '+6 DEF. Each turn: Poison 1 to all', 'poison', ['mask', pal('oil')], { stats: { def: 6 }, fx: [on('turn', st('poison', 1, 'all'))] }),
  // blood
  I('serrated', 'Serrated Knife', 21, '+4 ATK. Hits Bleed 1', 'blood', ['dagger', pal('blood')], { stats: { atk: 4 }, fx: [on('hit', st('bleed', 1))] }),
  I('whip', 'Briar Whip', 30, '+15 HP. When hurt: Bleed 2 the attacker', 'blood', ['whip', pal('green')], { stats: { maxHp: 15 }, fx: [on('hurt', st('bleed', 2))] }),
  I('hook', 'Butcher Hook', 36, 'Hits on bleeding foes deal +30% ATK', 'blood', ['hook', pal('steel')], { fx: [vs('hit', 'bleed', dmg('atk', 0.3))] }),
  I('batpet', 'Pet Bat', 39, 'Each turn it nips the weakest foe: 2 dmg + Bleed 1, and you heal 2', 'blood', ['batpet', ['#7a5aa8', '#3a2a5a', '#c8b0ff', '#ff5a7a']], { fx: [pet('Your bat nips', dmg('flat', 2, 'lowest'), st('bleed', 1, 'lowest'), heal('flat', 2))] }),
  I('leechjar', 'Leech Jar', 42, 'You heal for all Bleed damage foes take', 'blood', ['jar', pal('blood')], { spec: ['leech'] }),
  I('hemoring', 'Hemomancer Ring', 48, 'Out of MP? Spells cost 2 HP per MP instead', 'blood', ['ring', pal('blood')], { spec: ['bloodmagic'] }),
  I('chalice', 'Blood Chalice', 54, 'When a foe falls: heal 8, Bleed 2 to all', 'blood', ['chalice', pal('blood')], { fx: [on('kill', heal('flat', 8), st('bleed', 2, 'all'))] }),
  I('bloodaxe', 'Bloodthirsty Axe', 35, '+14 ATK. Crits Bleed 5. Each turn: Bleed 2 on you', 'blood', ['axe', pal('blood')], { stats: { atk: 14 }, fx: [on('crit', st('bleed', 5)), on('turn', self('bleed', 2))] }),
  I('razormail', 'Razor Mail', 69, '+10 DEF. When hurt or blocking: Bleed 2 the attacker', 'blood', ['armor', pal('blood')], { stats: { def: 10 }, fx: [on('hurt', st('bleed', 2)), on('block', st('bleed', 2))] }),
  // water
  I('pistol', 'Water Pistol', 18, 'Hits make foes Wet 1', 'water', ['pistol', pal('water')], { fx: [on('hit', st('wet', 1))] }),
  I('fish', 'Pet Fish', 24, 'Each turn it blows a bubble: 4 barrier, and Wet 1 on the weakest foe', 'water', ['fish', ['#ff9a3c', '#c0502a', '#ffe0a0', '#ffffff']], { fx: [pet('Your fish', bar('flat', 4), st('wet', 1, 'lowest'))] }),
  I('cloud', 'Rain Cloud', 33, 'Every 2nd turn: Wet 1 to all', 'water', ['cloud', pal('water')], { fx: [nth('turn', 2, st('wet', 1, 'all'))] }),
  I('slime', 'Pet Slime', 36, 'Each turn it gums up the strongest foe: -2 SPD and Wet 1', 'water', ['slime', ['#5ad0ff', '#2a7ab0', '#d0f4ff', '#ffffff']], { fx: [pet('Your slime boings', weaken('spd', 2, 'highest'), st('wet', 1, 'highest'))] }),
  I('bubblewand', 'Bubble Wand', 39, '+4 MAG. Blocks blow bubbles: Wet 2 to all', 'water', ['wand', pal('water')], { stats: { mag: 4 }, fx: [on('block', st('wet', 2, 'all'))] }),
  I('tidecharm', 'Tide Charm', 45, 'Wet foes take +20% damage', 'water', ['shell', pal('pink')], { spec: ['tidal'] }),
  I('divinghelm', 'Diving Helm', 51, '+8 DEF, +16 MP. Battle start: Wet 2 to all', 'water', ['helm', ['#e0a040', '#8a5a20', '#bfe8ff', '#4ab0ff']], { stats: { def: 8, maxMp: 16 }, fx: [on('start', st('wet', 2, 'all'))] }),
  I('trident', 'Trident', 60, '+12 ATK. Hits Wet 2', 'water', ['trident', pal('water')], { stats: { atk: 12 }, fx: [on('hit', st('wet', 2))] }),
  // oil
  I('oilflask', 'Oil Flask', 18, 'Battle start: Oil 2 to all', 'oil', ['flask', pal('oil')], { fx: [on('start', st('oil', 2, 'all'))] }),
  I('greasy', 'Greasy Gloves', 27, '+3 ATK. Hits Oil 1', 'oil', ['gauntlet', pal('oil')], { stats: { atk: 3 }, fx: [on('hit', st('oil', 1))] }),
  I('molotov', 'Molotov', 33, 'Every 4th hit: Oil 3 the target', 'oil', ['potion', pal('fire')], { fx: [nth('hit', 4, st('oil', 3))] }),
  I('beetle', 'Pet Beetle', 36, 'Each turn it bores into the strongest foe: -2 DEF and Oil 1', 'oil', ['beetle', ['#4a8a6a', '#1e3a2e', '#8ae0b0', '#ffd84a']], { fx: [pet('Your beetle bores', weaken('def', 2, 'highest'), st('oil', 1, 'highest'))] }),
  I('oillamp', 'Oil Lamp', 45, 'Battle start: Oil 3 to all', 'oil', ['lamp', pal('gold')], { fx: [on('start', st('oil', 3, 'all'))] }),
  I('keg', 'Powder Keg', 57, 'When a foe falls: 12 dmg + Oil 1 to all', 'oil', ['bomb', ['#3a3a4a', '#16161e', '#8a8aa0', '#ff7a3c']], { fx: [on('kill', dmg('flat', 12, 'all'), st('oil', 1, 'all'))] }),
  I('apron', 'Alchemist Apron', 63, 'Reactions deal double damage', 'oil', ['robe', pal('violet')], { spec: ['alchemy'] }),
  // hunt / mark
  I('spyglass', 'Spyglass', 24, 'Battle start: Mark 3 the strongest foe', 'hunt', ['spyglass', pal('gold')], { fx: [on('start', st('mark', 3, 'highest'))] }),
  I('horn', 'Hunting Horn', 30, 'Battle start: Mark 2 to all', 'hunt', ['horn', pal('hunt')], { fx: [on('start', st('mark', 2, 'all'))] }),
  I('trapkit', 'Trap Kit', 36, 'Battle start: 10 dmg + Bleed 2 to the strongest foe', 'hunt', ['trap', pal('steel')], { fx: [on('start', dmg('flat', 10, 'highest'), st('bleed', 2, 'highest'))] }),
  I('bounty', 'Bounty Poster', 42, 'When a foe falls: +1 gold, Mark 1 to all', 'hunt', ['scroll', pal('hunt')], { fx: [on('kill', gold(1), st('mark', 1, 'all'))] }),
  I('hawk', 'Pet Hawk', 45, 'Each turn it dives at the strongest foe: 3 dmg + Mark 1', 'hunt', ['owl', ['#a86a3a', '#5a3418', '#f0d8b0', '#ffd84a']], { fx: [pet('Your hawk dives', dmg('flat', 3, 'highest'), st('mark', 1, 'highest'))] }),
  I('grudge', 'Grudge Stone', 51, 'When hurt: Mark 1 the attacker, +1 ATK this battle', 'hunt', ['stone', pal('violet')], { fx: [on('hurt', st('mark', 1), buff('atk', 1))] }),
  I('hunterbow', 'Hunter Bow', 66, '+10 ATK. Crits Mark 3', 'hunt', ['bow', pal('hunt')], { stats: { atk: 10 }, fx: [on('crit', st('mark', 3))] }),
  // pets & friends
  I('bee', 'Pet Bee', 33, 'Each turn it brings you honey (heal 3) and stings the weakest foe: Poison 1', 'pet', ['bee', ['#ffd84a', '#3a2a1a', '#ffffff', '#c8f4ff']], { fx: [pet('Your bee', heal('flat', 3), st('poison', 1, 'lowest'))] }),
  I('crab', 'Pet Crab', 39, '+6 DEF. Blocks: it pinches the attacker for 6', 'pet', ['crab', ['#ff6a4a', '#a02a1a', '#ffb0a0', '#ffffff']], { stats: { def: 6 }, fx: [on('block', dmg('flat', 6))] }),
  I('cat', 'Pet Cat', 48, 'Crit +1. Crits find a coin: +1 gold', 'pet', ['cat', ['#ffb05a', '#a8602a', '#fff0d8', '#ff8ac8']], { stats: { crit: 1 }, fx: [on('crit', gold(1))] }),
  I('ghost', 'Pet Ghost', 54, 'Each turn it haunts the strongest foe: 0.4x MAG (magic) and -2 ATK', 'pet', ['ghost', ['#e8f0ff', '#8a9ac8', '#ffffff', '#ff8ac8']], { fx: [pet('Your ghost haunts', dmg('mag', 0.4, 'highest', true), weaken('atk', 2, 'highest'))] }),
  I('whistle', 'Pack Whistle', 63, 'Your pets act twice each turn', 'pet', ['whistle', pal('gold')], { spec: ['pack'] }),
  // guard
  I('pillow', 'Comfy Pillow', 15, '+3 Rest, +10 HP', 'guard', ['pillow', pal('pink')], { stats: { rest: 3, maxHp: 10 } }),
  I('buckler', 'Buckler', 21, 'Battle start: 12 barrier', 'guard', ['buckler', pal('steel')], { fx: [on('start', bar('flat', 12))] }),
  I('overflowcup', 'Overflow Cup', 39, 'Healing past full HP becomes barrier', 'guard', ['chalice', pal('gold')], { spec: ['overflow'] }),
  I('spikebuckler', 'Spiked Buckler', 45, 'Barrier hits back: deals what it absorbs to the attacker. Battle start: 10 barrier', 'guard', ['buckler', pal('blood')], { spec: ['bash'], fx: [on('start', bar('flat', 10))] }),
  I('windcloak', 'Wind Cloak', 48, 'Evade +2. Evades cut the attacker for 8', 'guard', ['cloak', pal('glass')], { stats: { evade: 2 }, fx: [on('evade', dmg('flat', 8))] }),
  I('shell', 'Turtle Shell', 51, '+10 DEF, -2 SPD. Each turn: 3 barrier', 'guard', ['turtle', pal('green')], { stats: { def: 10, spd: -2 }, fx: [on('turn', bar('flat', 3))] }),
  I('mirror', 'Mirror Shield', 66, 'Reflect all spell damage you take', 'guard', ['mirror', pal('glass')], { spec: ['mirror'] }),
  I('aegis', 'Aegis', 84, '+12 DEF. Battle start: 30 barrier. Blocks heal 5', 'guard', ['tower', pal('gold')], { stats: { def: 12 }, fx: [on('start', bar('flat', 30)), on('block', heal('flat', 5))] }),
  // oddities
  I('lunchbox', 'Lunchbox', 27, '+10 Rest, +15 HP', 'odd', ['lunchbox', pal('pink')], { stats: { rest: 10, maxHp: 15 } }),
  I('piggy', 'Piggy Bank', 30, '+1 ATK for every 6 unspent gold', 'odd', ['piggy', pal('pink')], { spec: ['piggy'] }),
  I('horseshoe', 'Lucky Horseshoe', 36, 'Crit +2. Crits heal 4', 'odd', ['horseshoe', pal('steel')], { stats: { crit: 2 }, fx: [on('crit', heal('flat', 4))] }),
  I('idol', 'Cursed Idol', 45, '-15 HP. Battle start: Mark 4 to all', 'odd', ['idol', pal('violet')], { stats: { maxHp: -15 }, fx: [on('start', st('mark', 4, 'all'))] }),
  I('coincannon', 'Coin Cannon', 48, 'Battle start: shoot your unspent gold at the strongest foe (1 dmg each)', 'odd', ['cannon', pal('gold')], { fx: [on('start', dmg('gold', 1, 'highest'))] }),
  I('contagion', 'Contagion Jar', 54, 'When a foe falls, its statuses spread to every other foe', 'odd', ['jar', pal('poison')], { spec: ['contagion'] }),
  I('glasssword', 'Glass Sword', 57, 'Deal +60% damage. Max HP -40%', 'odd', ['sword', pal('glass')], { spec: ['glass'] }),
  I('echobell', 'Echo Bell', 60, 'Every 2nd spell chimes: 0.6x MAG to all (magic)', 'odd', ['bell', pal('gold')], { fx: [nth('cast', 2, dmg('mag', 0.6, 'all', true))] }),
  I('prism', 'Prism', 63, 'Your spells also apply 2 of one element, changing each room: Burn, then Chill, then Shock', 'odd', ['gem', pal('glass')], { spec: ['prism'] }),
  I('doll', 'Nesting Doll', 66, 'Revive once at 50% HP. When a foe falls: heal 3', 'odd', ['doll', pal('blood')], { stats: { revives: 1 }, fx: [on('kill', heal('flat', 3))] }),
  I('hourglass', 'Hourglass', 69, 'Take a free turn at the start of every battle', 'odd', ['hourglass', pal('gold')], { spec: ['hourglass'] }),
];

// ---------- 100 skills ----------
export const NEW_SKILLS: Mod[] = [
  // spells
  K('ember', 'Ember', 9, 'Spell (5 MP): 0.8x MAG + Burn 4 to the weakest foe', 'fire', 'flame', { spell: 'ember' }),
  K('frostbolt', 'Frostbolt', 12, 'Spell (6 MP): 1x MAG + Chill 2 to the weakest foe', 'frost', 'flake', { spell: 'frostbolt' }),
  K('spark', 'Spark', 9, 'Spell (4 MP): 0.6x MAG + Shock 2 to the weakest foe', 'storm', 'bolt', { spell: 'spark' }),
  K('toxin', 'Toxin', 9, 'Spell (5 MP): Poison 4 the strongest foe', 'poison', 'dropskull', { spell: 'toxin' }),
  K('waterjet', 'Water Jet', 6, 'Spell (4 MP): 0.6x MAG + Wet 2 to the weakest foe', 'water', 'drop', { spell: 'waterjet' }),
  K('rain', 'Rain Dance', 12, 'Spell (5 MP): Wet 2 to all', 'water', 'cloud', { spell: 'rain' }),
  K('hex', 'Hex', 9, 'Spell (5 MP): Mark 3 the strongest foe', 'hunt', 'target', { spell: 'hex' }),
  K('slick', 'Slick', 9, 'Spell (4 MP): Oil 3 to all', 'oil', 'barrel', { spell: 'slick' }),
  K('mend', 'Mend', 12, 'Spell (5 MP): heal 2x MAG', 'life', 'heartplus', { spell: 'mend' }),
  K('manaleech', 'Mana Surge', 12, 'Spell (6 MP): 1x MAG to the weakest foe, regain 3 MP', 'mana', 'swirl', { spell: 'manaleech' }),
  K('bloodlet', 'Bloodletting', 15, 'Spell (6 MP): 1x MAG + Bleed 4 to the weakest foe', 'blood', 'fangs', { spell: 'bloodlet' }),
  K('bubble', 'Bubble', 15, 'Spell (5 MP): barrier 2x MAG, Wet 1 to all', 'water', 'bubble', { spell: 'bubble' }),
  K('thunder', 'Thunderclap', 21, 'Spell (9 MP): 1.8x MAG + Shock 3 to the strongest foe', 'storm', 'bolt', { spell: 'thunder' }),
  K('tidal', 'Tidal Wave', 24, 'Spell (10 MP): 0.8x MAG + Wet 2 to all', 'water', 'wave', { spell: 'tidal' }),
  K('plague', 'Plague', 24, 'Spell (12 MP): Poison 3 to all', 'poison', 'skull', { spell: 'plague' }),
  K('chainl', 'Chain Lightning', 27, 'Spell (11 MP): 1x MAG + Shock 1 to all', 'storm', 'arc', { spell: 'chainl' }),
  K('sunbeam', 'Sunbeam', 27, 'Spell (9 MP): 1.4x MAG to all, heal 0.5x MAG', 'life', 'sun', { spell: 'sunbeam' }),
  K('blizzard', 'Blizzard', 30, 'Spell (14 MP): 1.2x MAG + Chill 2 to all', 'frost', 'flake', { spell: 'blizzard' }),
  K('inferno', 'Inferno', 33, 'Spell (16 MP): 1x MAG + Burn 5 to all', 'fire', 'fireball', { spell: 'inferno' }),
  K('meteor', 'Meteor', 36, 'Spell (20 MP): 2.6x MAG + Burn 3 to all', 'fire', 'burst', { spell: 'meteor' }),
  // fire
  K('firefist', 'Fire Fist', 12, 'Hits Burn 1', 'fire', 'fist', { fx: [on('hit', st('burn', 1))] }),
  K('hotblood', 'Hot Blood', 12, 'When hurt: Burn 2 the attacker', 'fire', 'flame', { fx: [on('hurt', st('burn', 2))] }),
  K('kindling', 'Kindling', 12, 'When a burning foe falls: Burn 4 to all', 'fire', 'leaf', { fx: [vs('kill', 'burn', st('burn', 4, 'all'))] }),
  K('pyromancy', 'Pyromancy', 18, '+4 MAG. Your spells Burn 1 to all', 'fire', 'fireball', { stats: { mag: 4 }, fx: [on('cast', st('burn', 1, 'all'))] }),
  K('heatwave', 'Heatwave', 21, 'Battle start: Burn 2 to all', 'fire', 'sun', { fx: [on('start', st('burn', 2, 'all'))] }),
  K('combust', 'Combustion', 24, 'Hits on burning foes deal +40% ATK', 'fire', 'burst', { fx: [vs('hit', 'burn', dmg('atk', 0.4))] }),
  K('wildfire', 'Wildfire', 12, 'Each turn: Burn 1 to all foes, and Burn 1 on you', 'fire', 'flame', { fx: [on('turn', st('burn', 1, 'all'), self('burn', 1))] }),
  // frost
  K('frosttouch', 'Frost Touch', 12, 'Hits Chill 1', 'frost', 'flake', { fx: [on('hit', st('chill', 1))] }),
  K('coldheart', 'Cold Heart', 15, '+8 MP. When hurt: Chill 2 the attacker', 'frost', 'heart', { stats: { maxMp: 8 }, fx: [on('hurt', st('chill', 2))] }),
  K('snowfight', 'Snowball Fight', 9, 'Hits Chill 1 to all foes. -5 ATK', 'frost', 'orb', { stats: { atk: -5 }, fx: [on('hit', st('chill', 1, 'all'))] }),
  K('icearmor', 'Ice Armor', 18, '+6 DEF. Blocks Chill 3 the attacker', 'frost', 'shield', { stats: { def: 6 }, fx: [on('block', st('chill', 3))] }),
  K('lullaby', 'Lullaby', 21, 'Battle start: Chill 3 to all (so sleepy)', 'frost', 'note', { fx: [on('start', st('chill', 3, 'all'))] }),
  K('brittle', 'Brittle', 24, 'Hits on chilled foes deal +50% ATK', 'frost', 'spikes', { fx: [vs('hit', 'chill', dmg('atk', 0.5))] }),
  K('grasp', "Winter's Grasp", 27, 'Your spells Chill 2 to all', 'frost', 'swirl', { fx: [on('cast', st('chill', 2, 'all'))] }),
  // storm
  K('static', 'Static', 9, 'Hits Shock 1', 'storm', 'bolt', { fx: [on('hit', st('shock', 1))] }),
  K('surge', 'Storm Surge', 15, 'Battle start: Shock 2 to all', 'storm', 'arc', { fx: [on('start', st('shock', 2, 'all'))] }),
  K('reflexes', 'Lightning Reflexes', 18, '+4 SPD. Evades Shock 3 the attacker', 'storm', 'wing', { stats: { spd: 4 }, fx: [on('evade', st('shock', 3))] }),
  K('overcharge', 'Overcharge', 14, 'Your spells deal double damage but cost double MP', 'storm', 'burst', { spec: ['overcharge'] }),
  K('thunderstruck', 'Thunderstruck', 24, 'When a foe falls: Shock 3 to all', 'storm', 'arc', { fx: [on('kill', st('shock', 3, 'all'))] }),
  K('stormheart', 'Storm Heart', 27, 'Conduct arcs to every foe, wet or not', 'storm', 'heart', { spec: ['stormheart'] }),
  // poison
  K('envenom', 'Envenom', 12, 'Hits Poison 1', 'poison', 'drop', { fx: [on('hit', st('poison', 1))] }),
  K('toxicskin', 'Toxic Skin', 15, 'When hurt: Poison 2 the attacker', 'poison', 'dropskull', { fx: [on('hurt', st('poison', 2))] }),
  K('miasma', 'Miasma', 21, 'Every 2nd turn: Poison 1 to all', 'poison', 'swirl', { fx: [nth('turn', 2, st('poison', 1, 'all'))] }),
  K('plaguebearer', 'Plague Bearer', 24, 'When a foe falls: Poison 3 to all', 'poison', 'skull', { fx: [on('kill', st('poison', 3, 'all'))] }),
  K('virulence', 'Virulence', 27, 'Poison ticks deal double', 'poison', 'dropskull', { spec: ['venomblood'] }),
  // blood
  K('lacerate', 'Lacerate', 12, 'Hits Bleed 1', 'blood', 'blade', { fx: [on('hit', st('bleed', 1))] }),
  K('vamptouch', 'Vampiric Touch', 15, 'Hits heal 2', 'blood', 'fangs', { fx: [on('hit', heal('flat', 2))] }),
  K('openveins', 'Exsanguinate', 15, 'Hits on bleeding foes drain all their Bleed at once: 3 damage per stack', 'blood', 'blade', { spec: ['exsang'] }),
  K('bloodlust', 'Bloodlust', 21, 'When a foe falls: heal 6, +2 ATK this battle', 'blood', 'fangs', { fx: [on('kill', heal('flat', 6), buff('atk', 2))] }),
  K('martyr', 'Martyr', 24, 'When hurt: 40% of the damage hits every foe', 'blood', 'cross', { fx: [on('hurt', dmg('amt', 0.4, 'all'))] }),
  // water
  K('soak', 'Soak', 9, 'Hits make foes Wet 1', 'water', 'drop', { fx: [on('hit', st('wet', 1))] }),
  K('sneeze', 'Sneeze', 6, 'Battle start: Wet 1 to all. Achoo!', 'water', 'bubble', { fx: [on('start', st('wet', 1, 'all'))] }),
  K('hydro', 'Hydrotherapy', 15, '+16 Rest', 'water', 'drop', { stats: { rest: 16 } }),
  K('downpour', 'Downpour', 18, 'Battle start: Wet 2 to all', 'water', 'cloud', { fx: [on('start', st('wet', 2, 'all'))] }),
  K('riptide', 'Riptide', 24, 'Hits on wet foes deal +40% ATK', 'water', 'wave', { fx: [vs('hit', 'wet', dmg('atk', 0.4))] }),
  K('flood', 'Flood', 27, 'When a foe falls: Wet 3 to all', 'water', 'wave', { fx: [on('kill', st('wet', 3, 'all'))] }),
  // oil
  K('grease', 'Grease Fire', 15, 'Hits Oil 1', 'oil', 'barrel', { fx: [on('hit', st('oil', 1))] }),
  K('fuel', 'Fuel', 21, 'Battle start: Oil 2 to all', 'oil', 'barrel', { fx: [on('start', st('oil', 2, 'all'))] }),
  K('demolition', 'Demolitions', 27, 'Every reaction: 8 dmg to all', 'oil', 'burst', { fx: [on('react', dmg('flat', 8, 'all'))] }),
  // mark
  K('glare', 'Glare', 12, 'Battle start: Mark 1 to all', 'hunt', 'eye', { fx: [on('start', st('mark', 1, 'all'))] }),
  K('prey', 'Prey', 15, 'When a foe falls: Mark 2 the weakest', 'hunt', 'paw', { fx: [on('kill', st('mark', 2, 'lowest'))] }),
  K('exploit', 'Exploit Weakness', 16, 'You deal +8% damage for each different status on the foe', 'hunt', 'eye', { spec: ['exploit'] }),
  K('predator', 'Predator', 24, 'Hits on marked foes deal +30% ATK', 'hunt', 'paw', { fx: [vs('hit', 'mark', dmg('atk', 0.3))] }),
  // reactions
  K('thrill', 'Thrill', 15, 'Every reaction: heal 4', 'odd', 'sparkle', { fx: [on('react', heal('flat', 4))] }),
  K('steampower', 'Steam Power', 18, 'Every reaction: 8 barrier', 'odd', 'cloud', { fx: [on('react', bar('flat', 8))] }),
  K('catalyst', 'Catalyst', 21, 'Every reaction: +3 MP, +1 MAG this battle', 'mana', 'sparkle', { fx: [on('react', mp(3), buff('mag', 1))] }),
  K('chainreact', 'Chain Reaction', 27, 'Every reaction: 0.5x MAG to all (magic)', 'odd', 'burst', { fx: [on('react', dmg('mag', 0.5, 'all', true))] }),
  K('mastery', 'Elemental Mastery', 33, 'Every status you apply gets +1 stack', 'odd', 'star', { spec: ['sage'] }),
  // summons
  K('frogsummon', 'Summon Frog', 15, 'A frog friend: each turn it snaps a fly for you (+1 MP) and splashes the weakest foe: Wet 1', 'pet', 'paw', { fx: [pet('Your frog croaks', mp(1), st('wet', 1, 'lowest'))] }),
  K('wisp', 'Summon Wisp', 18, 'A wisp: each turn 0.4x MAG (magic) + Burn 1 to the weakest foe', 'pet', 'flame', { fx: [pet('Your wisp flickers', dmg('mag', 0.4, 'lowest', true), st('burn', 1, 'lowest'))] }),
  K('familiar', 'Familiar', 24, 'A familiar: each turn 0.3x MAG (magic) to the weakest foe and +1 MP', 'pet', 'moon', { fx: [pet('Your familiar hisses', dmg('mag', 0.3, 'lowest', true), mp(1))] }),
  K('beastbond', 'Beast Bond', 27, 'Your pets act twice each turn', 'pet', 'paw', { spec: ['pack'] }),
  // guard & life
  K('nap', 'Nap', 6, '+6 Rest', 'life', 'moon', { stats: { rest: 6 } }),
  K('picnic', 'Picnic', 12, 'After each room: heal 15% max HP', 'life', 'heartplus', { fx: [on('clear', heal('maxHp', 0.15))] }),
  K('hug', 'Hug', 15, 'When hurt: heal 3', 'life', 'heart', { fx: [on('hurt', heal('flat', 3))] }),
  K('panic', 'Panic Button', 15, 'First drop under 50% HP each battle: 25 barrier', 'guard', 'shield', { fx: [on('low', bar('flat', 25))] }),
  K('counter', 'Counter', 15, 'Every 2nd time you are hurt: hit back for 0.5x ATK', 'power', 'fist', { fx: [nth('hurt', 2, dmg('atk', 0.5))] }),
  K('bulwark', 'Bulwark', 18, 'Blocks heal 4', 'guard', 'shield', { fx: [on('block', heal('flat', 4))] }),
  K('sing', 'Sing', 6, 'Each turn: heal 4 and +1 MP', 'life', 'note', { fx: [on('turn', heal('flat', 4), mp(1))] }),
  K('adrenaline', 'Adrenaline', 18, 'First drop under 50% HP each battle: +8 ATK, +4 SPD', 'power', 'muscle', { fx: [on('low', buff('atk', 8), buff('spd', 4))] }),
  K('barriermastery', 'Barrier Mastery', 21, 'Battle start: barrier 2x MAG', 'guard', 'shield', { fx: [on('start', bar('mag', 2))] }),
  K('parry', 'Parry', 24, 'Evade +1. Evades strike back for 1x ATK', 'guard', 'blade', { stats: { evade: 1 }, fx: [on('evade', dmg('atk', 1))] }),
  // power
  K('sharpen', 'Sharpen', 9, 'Battle start: +5 ATK for 5 turns', 'power', 'blade', { fx: [on('start', buff('atk', 3))] }),
  K('hiccups', 'Hiccups', 6, 'Each turn: 4 damage to all foes, and Burn 1 on you. Hic!', 'odd', 'bubble', { fx: [on('turn', dmg('flat', 4, 'all'), self('burn', 1))] }),
  K('warmup', 'Warm Up', 18, 'Each turn: +1 ATK this battle', 'power', 'muscle', { fx: [on('turn', buff('atk', 1))] }),
  K('quickdraw', 'Quick Draw', 18, 'Battle start: 1.5x ATK to the weakest foe', 'power', 'dagger', { fx: [on('start', dmg('atk', 1.5, 'lowest'))] }),
  K('combo', 'Combo', 18, 'Each hit in a row on the same foe deals +25% more than the last', 'power', 'twin', { spec: ['combo'] }),
  K('momentum', 'Momentum', 12, 'Each hit: +1 SPD this battle. -4 ATK', 'power', 'triple', { stats: { atk: -4 }, fx: [on('hit', buff('spd', 1))] }),
  K('rampage', 'Rampage', 24, 'When a foe falls: +4 ATK this battle', 'power', 'muscle', { fx: [on('kill', buff('atk', 4))] }),
  K('overkill', 'Desperation', 27, '+1% damage for every 1% of HP you are missing', 'power', 'skull', { spec: ['domino'] }),
  K('whirlwind', 'Whirlwind', 10, '50% splash. -4 ATK', 'power', 'spiral', { stats: { splash: 0.5, atk: -4 } }),
  K('grudgeskill', 'Grudge', 24, 'Hits deal +15% of your missing HP', 'power', 'fist', { fx: [on('hit', dmg('missing', 0.15))] }),
  // mana & gold
  K('manatap', 'Mana Tap', 12, 'When a foe falls: +4 MP', 'mana', 'orb', { fx: [on('kill', mp(4))] }),
  K('clarity', 'Clarity', 12, '+12 MP. Spells heal 2', 'mana', 'eye', { stats: { maxMp: 12 }, fx: [on('cast', heal('flat', 2))] }),
  K('tome', 'Scholar', 18, '+1 MAG for every 3 unspent xp', 'mana', 'rune', { spec: ['tome'] }),
  K('arcanestrike', 'Arcane Strike', 21, 'Hits add 0.3x MAG (magic)', 'mana', 'missile', { fx: [on('hit', dmg('mag', 0.3, 'target', true))] }),
  K('ouroboros', 'Ouroboros', 27, 'Each time your spell rotation loops: regain half your MP', 'mana', 'spiral', { fx: [on('loop', mp(0))], spec: ['ouro'] }),
  K('spellweave', 'Spellweave', 12, 'Your first spell each battle is cast twice', 'mana', 'star', { spec: ['twin'] }),
  K('pincher', 'Penny Pincher', 12, 'Battle start: throw half your unspent gold at the strongest foe', 'gold', 'coin', { fx: [on('start', dmg('gold', 0.5, 'highest'))] }),
  K('treasure', 'Treasure Sense', 5, 'When a foe falls: +3 gold. -2 SPD', 'gold', 'coin', { stats: { spd: -2 }, fx: [on('kill', gold(3))] }),
];

// ---------- round 2: 100 more items, 100 more skills, with Confusion and Tracked ----------
ELEM_COLOR.mind = '#b04ac8';
const every = (t: Trig, n: number, say: string, ...d: Act[]): Fx => ({ on: t, n, do: d, say });
export const MORE_SPELLS: Record<string, SpellDef> = {
  befuddle: { name: 'Befuddle', mp: 6, acts: [weaken('atk', 3, 'highest'), weaken('mag', 3, 'highest')] },
  huntshot: { name: "Hunter's Shot", mp: 6, acts: [mhit(1, 'highest'), st('tracked', 1, 'highest')] },
  napalm: { name: 'Napalm', mp: 8, acts: [st('oil', 2, 'all'), st('burn', 1, 'all')] },
  icelance: { name: 'Ice Lance', mp: 7, acts: [mhit(1, 'highest', { per: 'chill', pn: 4 })] },
  acidrain: { name: 'Acid Rain', mp: 9, acts: [st('poison', 2, 'all'), weaken('def', 2, 'all')] },
  tempest: { name: 'Tempest', mp: 13, acts: [st('shock', 3, 'all'), st('wet', 1, 'all')] },
  bloodleech: { name: 'Blood Price', mp: 7, acts: [pay(0.1), mhit(3, 'highest')] },
  madness: { name: 'Madness', mp: 10, acts: [st('confuse', 1, 'highest')] },
  frostnova: { name: 'Flash Freeze', mp: 10, acts: [freeze('highest')] },
  venombolt: { name: 'Venom Bolt', mp: 5, acts: [detonate('poison', 2, 'highest')] },
  staticfield: { name: 'Static Field', mp: 6, acts: [st('shock', 2, 'all')] },
  bloodrain: { name: 'Blood Rain', mp: 11, acts: [st('bleed', 3, 'all')] },
  stoneskin: { name: 'Stoneform', mp: 6, acts: [buff('def', 4)] },
  barrage: { name: 'Arcane Barrage', mp: 12, acts: [dmg('spells', 1, 'highest', true)] },
};

export const MORE_ITEMS: Mod[] = [
  // fire
  I('torch', 'Torch', 15, '+2 ATK. Hits Burn 1', 'fire', ['candle', pal('fire')], { stats: { atk: 2 }, fx: [on('hit', st('burn', 1))] }),
  I('brazier', 'Brazier', 33, 'Every 2nd turn: Burn 2 the strongest foe', 'fire', ['lamp', pal('fire')], { fx: [nth('turn', 2, st('burn', 2, 'highest'))] }),
  I('flamewhip', 'Flame Whip', 48, '+8 ATK. Hits Burn 1 to all', 'fire', ['whip', pal('fire')], { stats: { atk: 8 }, fx: [on('hit', st('burn', 1, 'all'))] }),
  I('scorchmail', 'Scorched Mail', 54, '+12 DEF. Blocks Burn 4 the attacker', 'fire', ['armor', pal('fire')], { stats: { def: 12 }, fx: [on('block', st('burn', 4))] }),
  I('dragonscale', 'Dragon Scale', 57, '+10 DEF, +12 MP. When hurt: Burn 3 to all', 'fire', ['shell', pal('fire')], { stats: { def: 10, maxMp: 12 }, fx: [on('hurt', st('burn', 3, 'all'))] }),
  I('magmacore', 'Magma Core', 63, '+30 HP. Each turn: Burn 1 to all, heal 2', 'fire', ['globe', pal('fire')], { stats: { maxHp: 30 }, fx: [on('turn', st('burn', 1, 'all'), heal('flat', 2))] }),
  I('cinderaxe', 'Cinder Axe', 72, '+18 ATK, -4 SPD. Hits on burning foes deal +40% ATK', 'fire', ['axe', pal('fire')], { stats: { atk: 18, spd: -4 }, fx: [vs('hit', 'burn', dmg('atk', 0.4))] }),
  // frost
  I('icicle', 'Icicle', 15, '+3 ATK. Crits Chill 2', 'frost', ['dagger', pal('frost')], { stats: { atk: 3 }, fx: [on('crit', st('chill', 2))] }),
  I('winterboots', 'Winter Boots', 27, '+4 SPD. Evades Chill 2 the attacker', 'frost', ['boots', pal('frost')], { stats: { spd: 4 }, fx: [on('evade', st('chill', 2))] }),
  I('frostlantern', 'Frost Lantern', 36, 'Every 2nd turn: Chill 1 to all', 'frost', ['lamp', pal('frost')], { fx: [nth('turn', 2, st('chill', 1, 'all'))] }),
  I('snowman', 'Pet Snowman', 39, 'Each turn it pelts the strongest foe: Chill 1, and knocks back its next action by a third', 'frost', ['ghost', pal('frost')], { fx: [pet('Your snowman pelts', st('chill', 1, 'highest'), delay(34, 'highest'))] }),
  I('iceshield', 'Ice Shield', 45, '+8 DEF. Battle start: 15 barrier, Chill 1 to all', 'frost', ['buckler', pal('frost')], { stats: { def: 8 }, fx: [on('start', bar('flat', 15), st('chill', 1, 'all'))] }),
  I('frostspear', 'Frost Spear', 54, '+12 ATK. Hits on chilled foes: Chill 1 more, +20% ATK', 'frost', ['trident', pal('frost')], { stats: { atk: 12 }, fx: [vs('hit', 'chill', st('chill', 1), dmg('atk', 0.2))] }),
  I('glacierheart', 'Glacier Heart', 60, '+40 HP. When hurt: Chill 3 the attacker', 'frost', ['stone', pal('frost')], { stats: { maxHp: 40 }, fx: [on('hurt', st('chill', 3))] }),
  I('permafrost', 'Permafrost Ring', 66, '+6 MAG. Your spells Chill 1 to all', 'frost', ['ring', pal('frost')], { stats: { mag: 6 }, fx: [on('cast', st('chill', 1, 'all'))] }),
  // storm
  I('battery', 'Battery', 21, '+10 MP. Every 3rd turn: Shock 2 to all', 'storm', ['coil', pal('storm')], { stats: { maxMp: 10 }, fx: [nth('turn', 3, st('shock', 2, 'all'))] }),
  I('conductor', 'Conductor Rod', 33, 'Hits on wet foes Shock 2', 'storm', ['rod', pal('storm')], { fx: [vs('hit', 'wet', st('shock', 2))] }),
  I('eel', 'Pet Eel', 42, 'Each turn it zaps the strongest foe: Shock 2 and -1 SPD', 'storm', ['fish', pal('storm')], { fx: [pet('Your eel zaps', st('shock', 2, 'highest'), weaken('spd', 1, 'highest'))] }),
  I('stormhelm', 'Storm Helm', 48, '+16 MP. Battle start: Shock 3 to all', 'storm', ['helm', pal('storm')], { stats: { maxMp: 16 }, fx: [on('start', st('shock', 3, 'all'))] }),
  I('capacitor', 'Capacitor', 51, 'Every reaction: Shock 2 to all', 'storm', ['gem', pal('storm')], { fx: [on('react', st('shock', 2, 'all'))] }),
  I('voltblade', 'Volt Blade', 60, '+10 ATK. Crits Shock 4 to all', 'storm', ['sword', pal('storm')], { stats: { atk: 10 }, fx: [on('crit', st('shock', 4, 'all'))] }),
  I('thundercrown', 'Thunder Crown', 78, '+8 MAG, +10 MP. Each turn: Shock 1 to all', 'storm', ['crown', pal('storm')], { stats: { mag: 8, maxMp: 10 }, fx: [on('turn', st('shock', 1, 'all'))] }),
  // poison
  I('nightshade', 'Nightshade', 15, 'Battle start: Poison 2 the weakest foe', 'poison', ['herbs', pal('poison')], { fx: [on('start', st('poison', 2, 'lowest'))] }),
  I('blowgun', 'Blowgun', 27, 'Every 2nd hit: Poison 2', 'poison', ['pistol', pal('poison')], { fx: [nth('hit', 2, st('poison', 2))] }),
  I('spidersilk', 'Spider Silk', 33, '+3 SPD. Evades Poison 3 the attacker', 'poison', ['cloak', pal('green')], { stats: { spd: 3 }, fx: [on('evade', st('poison', 3))] }),
  I('acidvial', 'Acid Vial', 39, 'Battle start: Poison 2 and Mark 1 to all', 'poison', ['flask', pal('poison')], { fx: [on('start', st('poison', 2, 'all'), st('mark', 1, 'all'))] }),
  I('scorpion', 'Pet Scorpion', 45, 'Each turn it pinches the strongest foe: -2 DEF and Poison 1', 'poison', ['crab', pal('poison')], { fx: [pet('Your scorpion pinches', weaken('def', 2, 'highest'), st('poison', 1, 'highest'))] }),
  I('witchbrew', 'Witch Brew', 51, 'Every reaction: Poison 2 to all', 'poison', ['potion', pal('poison')], { fx: [on('react', st('poison', 2, 'all'))] }),
  I('rotmail', 'Rotting Mail', 57, '+10 DEF. When hurt: Poison 3 the attacker', 'poison', ['armor', pal('poison')], { stats: { def: 10 }, fx: [on('hurt', st('poison', 3))] }),
  I('plaguesword', 'Plague Sword', 69, '+12 ATK. Hits Poison 1 to all', 'poison', ['sword', pal('poison')], { stats: { atk: 12 }, fx: [on('hit', st('poison', 1, 'all'))] }),
  // blood
  I('fangnecklace', 'Fang Necklace', 24, '+2 ATK. Crits Bleed 3', 'blood', ['fang', pal('blood')], { stats: { atk: 2 }, fx: [on('crit', st('bleed', 3))] }),
  I('caltrops', 'Caltrops', 30, 'When hurt: Bleed 3 the attacker', 'blood', ['trap', pal('blood')], { fx: [on('hurt', st('bleed', 3))] }),
  I('bloodstone', 'Bloodstone', 36, '+25 HP. When a bleeding foe falls: heal 10', 'blood', ['stone', pal('blood')], { stats: { maxHp: 25 }, fx: [vs('kill', 'bleed', heal('flat', 10))] }),
  I('barbcloak', 'Barbed Cloak', 42, '+6 DEF. Evades Bleed 3 the attacker', 'blood', ['cloak', pal('blood')], { stats: { def: 6 }, fx: [on('evade', st('bleed', 3))] }),
  I('sawblade', 'Sawblade', 45, '+6 ATK. Every 2nd hit: Bleed 2 to all', 'blood', ['hook', pal('blood')], { stats: { atk: 6 }, fx: [nth('hit', 2, st('bleed', 2, 'all'))] }),
  I('wolf', 'Pet Wolf', 51, 'Each turn it bites the weakest foe: 4 dmg + Bleed 1', 'blood', ['cat', ['#8b9bb4', '#52607c', '#e4edf9', '#ff4a6a']], { fx: [pet('Your wolf bites', dmg('flat', 4, 'lowest'), st('bleed', 1, 'lowest'))] }),
  I('cleaver', 'Butcher Cleaver', 54, '+12 ATK. Hits on bleeding foes deal +40% ATK', 'blood', ['axe', pal('blood')], { stats: { atk: 12 }, fx: [vs('hit', 'bleed', dmg('atk', 0.4))] }),
  I('ritualknife', 'Ritual Knife', 63, '+8 ATK. Hits Bleed 2', 'blood', ['dagger', pal('blood')], { stats: { atk: 8 }, fx: [on('hit', st('bleed', 2))] }),
  // water
  I('waterskin', 'Waterskin', 21, '+3 Rest, +10 HP. Battle start: Wet 1 the strongest foe', 'water', ['jar', pal('water')], { stats: { rest: 3, maxHp: 10 }, fx: [on('start', st('wet', 1, 'highest'))] }),
  I('conch', 'Conch', 30, 'Every 3rd turn: Wet 2 to all, heal 4', 'water', ['shell', pal('water')], { fx: [nth('turn', 3, st('wet', 2, 'all'), heal('flat', 4))] }),
  I('fishnet', 'Fishing Net', 36, '+4 DEF. Blocks Wet 2 and Mark 1 the attacker', 'water', ['trap', pal('water')], { stats: { def: 4 }, fx: [on('block', st('wet', 2), st('mark', 1))] }),
  I('tidering', 'Tide Ring', 39, '+4 MAG. Your spells Wet 1 to all', 'water', ['ring', pal('water')], { stats: { mag: 4 }, fx: [on('cast', st('wet', 1, 'all'))] }),
  I('mistcloak', 'Mist Cloak', 45, 'Evade +1. Evades Wet 2 to all', 'water', ['cloak', pal('water')], { stats: { evade: 1 }, fx: [on('evade', st('wet', 2, 'all'))] }),
  I('octopus', 'Pet Octopus', 48, 'Each turn it inks the strongest foe: -2 ATK, -2 MAG and Wet 1', 'water', ['slime', pal('violet')], { fx: [pet('Your octopus inks', weaken('atk', 2, 'highest'), weaken('mag', 2, 'highest'), st('wet', 1, 'highest'))] }),
  I('coralarmor', 'Coral Armor', 54, '+10 DEF, +8 MP. When hurt: Wet 2 the attacker', 'water', ['armor', pal('pink')], { stats: { def: 10, maxMp: 8 }, fx: [on('hurt', st('wet', 2))] }),
  I('harpoon', 'Harpoon', 57, '+12 ATK. Battle start: 1x ATK + Wet 2 to the strongest foe', 'water', ['trident', pal('water')], { stats: { atk: 12 }, fx: [on('start', dmg('atk', 1, 'highest'), st('wet', 2, 'highest'))] }),
  // oil
  I('tarpot', 'Tar Pot', 24, 'When hurt: Oil 2 the attacker', 'oil', ['jar', pal('oil')], { fx: [on('hurt', st('oil', 2))] }),
  I('lampoil', 'Lamp Oil', 30, '+4 MAG. Your spells Oil 1', 'oil', ['lamp', pal('oil')], { stats: { mag: 4 }, fx: [on('cast', st('oil', 1))] }),
  I('tarboots', 'Tar Boots', 33, '+20 HP, -1 SPD. Blocks Oil 2 to all', 'oil', ['boots', pal('oil')], { stats: { maxHp: 20, spd: -1 }, fx: [on('block', st('oil', 2, 'all'))] }),
  I('sludge', 'Pet Sludge', 39, 'Each turn it oozes under the strongest foe: -1 SPD, -1 DEF and Oil 1', 'oil', ['slime', pal('oil')], { fx: [pet('Your sludge oozes', weaken('spd', 1, 'highest'), weaken('def', 1, 'highest'), st('oil', 1, 'highest'))] }),
  I('flintlock', 'Flintlock', 42, '+6 ATK. Crits Oil 3', 'oil', ['pistol', pal('oil')], { stats: { atk: 6 }, fx: [on('crit', st('oil', 3))] }),
  I('firebomb', 'Fire Bomb Kit', 46, 'Battle start: Oil 4 the strongest foe. Hits Burn 1', 'oil', ['bomb', pal('fire')], { fx: [on('start', st('oil', 4, 'highest')), on('hit', st('burn', 1))] }),
  I('refinery', 'Refinery', 60, 'Every reaction: Oil 1 to all', 'oil', ['kiln', pal('oil')], { fx: [on('react', st('oil', 1, 'all'))] }),
  // hunt & Tracked
  I('snare', 'Snare', 27, 'Battle start: Bleed 2 the strongest foe', 'hunt', ['trap', pal('hunt')], { fx: [on('start', st('bleed', 2, 'highest'))] }),
  I('skinknife', 'Skinning Knife', 30, '+5 ATK. Hits on marked foes Bleed 2', 'hunt', ['dagger', pal('hunt')], { stats: { atk: 5 }, fx: [vs('hit', 'mark', st('bleed', 2))] }),
  I('trackboots', 'Tracker Boots', 33, '+4 SPD. Battle start: Mark 2 the strongest foe', 'hunt', ['boots', pal('hunt')], { stats: { spd: 4 }, fx: [on('start', st('mark', 2, 'highest'))] }),
  I('falcon', 'Pet Falcon', 42, 'Each turn it rakes the strongest foe: -1 DEF, -1 SPD and Mark 1', 'hunt', ['owl', pal('hunt')], { fx: [pet('Your falcon rakes', weaken('def', 1, 'highest'), weaken('spd', 1, 'highest'), st('mark', 1, 'highest'))] }),
  I('ledger', 'Bounty Ledger', 45, 'Hits on Tracked foes deal +40% ATK', 'hunt', ['scroll', pal('blood')], { fx: [vs('hit', 'tracked', dmg('atk', 0.4))] }),
  I('warhorn', 'War Horn', 48, 'When a foe falls: Mark 2 to all', 'hunt', ['horn', pal('blood')], { fx: [on('kill', st('mark', 2, 'all'))] }),
  I('bloodhound', 'Pet Bloodhound', 54, 'Each turn it hunts the weakest foe: Mark 1. Every 3rd turn it pins it down (Tracked)', 'hunt', ['cat', pal('hunt')], { fx: [pet('Your bloodhound hunts', st('mark', 1, 'lowest')), { on: 'turn', n: 3, do: [st('tracked', 1, 'lowest')], say: 'Your bloodhound pins' }] }),
  I('longbow', 'Longbow', 60, '+10 ATK. Every 3rd hit: Mark 2 to all', 'hunt', ['bow', pal('hunt')], { stats: { atk: 10 }, fx: [nth('hit', 3, st('mark', 2, 'all'))] }),
  // mind & Confusion
  I('jesterbells', 'Jester Bells', 30, 'Every 4th turn: Shock 2 the strongest foe', 'mind', ['bell', pal('violet')], { fx: [nth('turn', 4, st('shock', 2, 'highest'))] }),
  I('smokebomb', 'Smoke Bomb', 36, 'First drop under 50% HP each battle: Shock 2 to all', 'mind', ['bomb', pal('violet')], { fx: [on('low', st('shock', 2, 'all'))] }),
  I('hypnomirror', 'Hypno Mirror', 39, 'Battle start: Shock 2 the strongest foe', 'mind', ['mirror', pal('violet')], { fx: [on('start', st('shock', 2, 'highest'))] }),
  I('lotus', 'Lotus Incense', 42, 'Every reaction: Shock 2 the strongest foe', 'mind', ['lamp', pal('pink')], { fx: [on('react', st('shock', 2, 'highest'))] }),
  I('parrot', 'Pet Parrot', 45, 'Every 3rd turn it squawks at the strongest foe: Shock 2', 'mind', ['owl', ['#e84537', '#763b36', '#fee761', '#0099db']], { fx: [every('turn', 3, 'Your parrot squawks', st('shock', 2, 'highest'))] }),
  I('kaleidoscope', 'Kaleidoscope', 48, 'Every 2nd reaction: Shock 2', 'mind', ['spyglass', pal('violet')], { fx: [nth('react', 2, st('shock', 2))] }),
  I('dreamdust', 'Dream Dust', 54, 'Battle start: Shock 3 to all', 'mind', ['jar', pal('violet')], { fx: [on('start', st('shock', 3, 'all'))] }),
  I('madmask', 'Mask of Madness', 57, '+8 ATK. Crits Shock 2', 'mind', ['mask', pal('violet')], { stats: { atk: 8 }, fx: [on('crit', st('shock', 2))] }),
  I('puppet', 'Puppet Strings', 63, 'Hits on confused foes deal +50% ATK', 'mind', ['doll', pal('violet')], { fx: [vs('hit', 'confuse', dmg('atk', 0.5))] }),
  I('whispercrown', 'Crown of Whispers', 72, '+8 MAG. Every 3rd spell: Shock 2', 'mind', ['crown', pal('violet')], { stats: { mag: 8 }, fx: [nth('cast', 3, st('shock', 2))] }),
  // guard
  I('cushion', 'Feather Cushion', 18, '+6 Rest. When hurt: heal 2', 'guard', ['pillow', pal('glass')], { stats: { rest: 6 }, fx: [on('hurt', heal('flat', 2))] }),
  I('gambeson', 'Gambeson', 27, '+25 HP, +4 DEF', 'guard', ['robe', pal('steel')], { stats: { maxHp: 25, def: 4 } }),
  I('kiteshield', 'Kite Shield', 39, '+10 DEF. Blocks: 6 barrier', 'guard', ['tower', pal('steel')], { stats: { def: 10 }, fx: [on('block', bar('flat', 6))] }),
  I('wardstone', 'Ward Stone', 45, '+8 MP. Each turn: 2 barrier', 'guard', ['stone', pal('glass')], { stats: { maxMp: 8 }, fx: [on('turn', bar('flat', 2))] }),
  I('thornshield', 'Thorn Shield', 51, '+8 DEF. Blocks Bleed 3 the attacker', 'guard', ['buckler', pal('green')], { stats: { def: 8 }, fx: [on('block', st('bleed', 3))] }),
  I('guardidol', 'Guardian Idol', 60, 'First drop under 50% HP each battle: 40 barrier', 'guard', ['idol', pal('gold')], { fx: [on('low', bar('flat', 40))] }),
  I('fortress', 'Fortress Plate', 78, '+20 DEF, +30 HP, -3 SPD', 'guard', ['plate', pal('steel')], { stats: { def: 20, maxHp: 30, spd: -3 } }),
  // power
  I('knuckles', 'Brass Knuckles', 24, '+5 ATK. Crits follow up for 0.5x ATK', 'power', ['gauntlet', pal('gold')], { stats: { atk: 5 }, fx: [on('crit', dmg('atk', 0.5))] }),
  I('foil', 'Fencing Foil', 39, '+6 ATK, +4 SPD, Evade +1', 'power', ['rapier', pal('steel')], { stats: { atk: 6, spd: 4, evade: 1 } }),
  I('rageband', 'Rage Band', 42, 'First drop under 50% HP each battle: +10 ATK', 'power', ['ring', pal('blood')], { fx: [on('low', buff('atk', 10))] }),
  I('longsword', 'Longsword', 60, '+12 ATK', 'power', ['sword', pal('steel')], { stats: { atk: 12 } }),
  I('trophybelt', 'Trophy Belt', 54, 'When a foe falls: +2 ATK this battle', 'power', ['bandolier', pal('hunt')], { fx: [on('kill', buff('atk', 2))] }),
  I('warhammer', 'War Hammer', 63, '+18 ATK, -5 SPD. Every 3rd hit: 8 dmg to all', 'power', ['mace', pal('steel')], { stats: { atk: 18, spd: -5 }, fx: [nth('hit', 3, dmg('flat', 8, 'all'))] }),
  I('greataxe', 'Greataxe', 75, '+24 ATK, -6 SPD, -15 HP', 'power', ['axe', pal('steel')], { stats: { atk: 24, spd: -6, maxHp: -15 } }),
  // mana & life
  I('manacrystal', 'Mana Crystal', 24, '+14 MP', 'mana', ['gem', pal('violet')], { stats: { maxMp: 14 } }),
  I('wizardhat', 'Wizard Hat', 30, '+5 MAG, +8 MP', 'mana', ['hood', pal('violet')], { stats: { mag: 5, maxMp: 8 } }),
  I('moonamulet', 'Moon Amulet', 36, '+4 MAG, +8 MP. Each turn: +1 MP', 'mana', ['amulet', pal('glass')], { stats: { mag: 4, maxMp: 8 }, fx: [on('turn', mp(1))] }),
  I('spellbook', 'Spellbook', 45, '+8 MAG, +10 MP', 'mana', ['scroll', pal('violet')], { stats: { mag: 8, maxMp: 10 } }),
  I('arcaneorb', 'Arcane Orb', 54, '+6 MAG. Your spells deal 0.3x MAG to all (magic)', 'mana', ['globe', pal('violet')], { stats: { mag: 6 }, fx: [on('cast', dmg('mag', 0.3, 'all', true))] }),
  I('runestaff', 'Rune Staff', 63, '+12 MAG. Every 2nd spell: +3 MP', 'mana', ['staff', pal('violet')], { stats: { mag: 12 }, fx: [nth('cast', 2, mp(3))] }),
  I('goldapple', 'Golden Apple', 27, '+30 HP', 'life', ['herbs', pal('gold')], { stats: { maxHp: 30 } }),
  I('lifeflask', 'Life Flask', 33, 'Every 3rd turn: heal 8', 'life', ['flask', pal('green')], { fx: [nth('turn', 3, heal('flat', 8))] }),
  I('heartcharm', 'Heart Charm', 42, '+20 HP. Blocks and Evades heal 3', 'life', ['amulet', pal('pink')], { stats: { maxHp: 20 }, fx: [on('block', heal('flat', 3)), on('evade', heal('flat', 3))] }),
  I('trollblood', 'Troll Blood', 57, '+3 HP per turn', 'life', ['potion', pal('green')], { stats: { regen: 3 } }),
  I('phoenixegg', 'Phoenix Egg', 66, 'Revive once at 50% HP', 'life', ['globe', pal('fire')], { stats: { revives: 1 } }),
  // oddities
  I('cursedcoin', 'Cursed Coin', 36, '-10 HP. Battle start: Mark 2 + Shock 2 the strongest foe', 'odd', ['horseshoe', pal('violet')], { stats: { maxHp: -10 }, fx: [on('start', st('mark', 2, 'highest'), st('shock', 2, 'highest'))] }),
  I('tarot', 'Tarot Deck', 45, 'Battle start: Burn 3, Shock 1 to all', 'odd', ['scroll', pal('violet')], { fx: [on('start', st('burn', 3, 'all'), st('shock', 1, 'all'))] }),
  I('voodoo', 'Voodoo Doll', 48, 'When hurt: 30% of the damage hits the attacker, Mark 1', 'odd', ['doll', pal('oil')], { fx: [on('hurt', dmg('amt', 0.3), st('mark', 1))] }),
  I('mimic', 'Pet Mimic', 54, 'Each turn it chomps the weakest foe for 4. Every 3rd turn it spits out a coin: +1 gold', 'odd', ['lunchbox', pal('gold')], { fx: [pet('Your mimic chomps', dmg('flat', 4, 'lowest')), { on: 'turn', n: 3, do: [gold(1)], say: 'Your mimic' }] }),
  // ---- high risk, high reward: big upsides with a real cost to you ----
  I('thundermaul', 'Thunder Maul', 46, '+18 ATK. Every hit: Shock 1 on you', 'storm', ['mace', pal('storm')], { stats: { atk: 18 }, fx: [on('hit', self('shock', 1))] }),
  I('cursedblade', 'Cursed Blade', 44, '+14 ATK, +2 Crit. Battle start: Bleed 4 on you', 'blood', ['sword', pal('blood')], { stats: { atk: 14, crit: 2 }, fx: [on('start', self('bleed', 4))] }),
  I('frostbrand', 'Frostbrand', 38, '+12 ATK. Hits Chill 2. Battle start: Chill 3 on you', 'frost', ['scimitar', pal('frost')], { stats: { atk: 12 }, fx: [on('hit', st('chill', 2)), on('start', self('chill', 3))] }),
  I('viperfang', 'Viper Fang', 32, '+9 ATK. Hits Poison 2. Battle start: Poison 4 on you', 'poison', ['dagger', pal('poison')], { stats: { atk: 9 }, fx: [on('hit', st('poison', 2)), on('start', self('poison', 4))] }),
  I('berserkhelm', 'Berserker Helm', 38, '+10 ATK, +4 SPD, -5 DEF', 'power', ['helm', pal('blood')], { stats: { atk: 10, spd: 4, def: -5 } }),
  I('hellfire', 'Hellfire Tome', 40, '+14 MAG. Every spell: Burn 2 on you', 'fire', ['scroll', pal('fire')], { stats: { mag: 14 }, fx: [on('cast', self('burn', 2))] }),
  I('overring', 'Overcharged Ring', 34, '+8 MAG, +10 MP. Every spell: Shock 1 on you', 'storm', ['ring', pal('storm')], { stats: { mag: 8, maxMp: 10 }, fx: [on('cast', self('shock', 1))] }),
  I('witchlamp', 'Witchfire Lantern', 42, '+8 MAG. Battle start: Burn 3 to all, and Burn 2 on you', 'fire', ['lamp', pal('violet')], { stats: { mag: 8 }, fx: [on('start', st('burn', 3, 'all'), self('burn', 2))] }),
  I('bloodpact', 'Blood Pact', 36, '+30 max HP. Each turn: Bleed 1 on you', 'blood', ['amulet', pal('blood')], { stats: { maxHp: 30 }, fx: [on('turn', self('bleed', 1))] }),
  I('hunterhood', "Hunter's Hood", 40, '+5 SPD, +3 Crit. Battle start: Mark 2 on you', 'hunt', ['hood', pal('hunt')], { stats: { spd: 5, crit: 3 }, fx: [on('start', self('mark', 2))] }),
  I('lodestone', 'Lodestone Shield', 38, '+14 DEF, -4 SPD', 'guard', ['buckler', pal('steel')], { stats: { def: 14, spd: -4 } }),
  I('glasshalo', 'Glass Halo', 44, '+10 MAG, +12 MP. Battle start: you are Tracked', 'odd', ['crown', pal('glass')], { stats: { mag: 10, maxMp: 12 }, fx: [on('start', self('tracked', 1))] }),
];

export const MORE_SKILLS: Mod[] = [
  // spells
  K('befuddle', 'Befuddle', 15, 'Spell (6 MP): Shock 2 the strongest foe', 'mind', 'spiral', { spell: 'befuddle' }),
  K('huntshot', "Hunter's Shot", 15, 'Spell (6 MP): 0.8x MAG + Mark 2 to the strongest foe', 'hunt', 'target', { spell: 'huntshot' }),
  K('napalm', 'Napalm', 18, 'Spell (8 MP): Oil 3 to all', 'oil', 'fireball', { spell: 'napalm' }),
  K('icelance', 'Ice Lance', 15, 'Spell (7 MP): 1.4x MAG + Chill 2 to the strongest foe', 'frost', 'missile', { spell: 'icelance' }),
  K('acidrain', 'Acid Rain', 21, 'Spell (9 MP): Wet 1 + Poison 2 to all', 'poison', 'cloud', { spell: 'acidrain' }),
  K('tempest', 'Tempest', 30, 'Spell (13 MP): 1x MAG + Shock 3 to all', 'storm', 'arc', { spell: 'tempest' }),
  K('bloodleech', 'Blood Price', 15, 'Spell (7 MP): 1x MAG to the weakest foe, heal 0.6x MAG', 'blood', 'fangs', { spell: 'bloodleech' }),
  K('madness', 'Madness', 33, 'Spell (14 MP): Shock 2 to all', 'mind', 'swirl', { spell: 'madness' }),
  K('frostnova', 'Flash Freeze', 24, 'Spell (10 MP): 0.8x MAG + Chill 3 to all', 'frost', 'flake', { spell: 'frostnova' }),
  K('venombolt', 'Venom Bolt', 12, 'Spell (5 MP): 0.7x MAG + Poison 3 to the weakest foe', 'poison', 'dropskull', { spell: 'venombolt' }),
  K('staticfield', 'Static Field', 12, 'Spell (6 MP): Shock 2 to all', 'storm', 'bolt', { spell: 'staticfield' }),
  K('bloodrain', 'Blood Rain', 24, 'Spell (11 MP): Bleed 3 to all', 'blood', 'drop', { spell: 'bloodrain' }),
  K('stoneskin', 'Stoneform', 12, 'Spell (6 MP): barrier 3x MAG', 'guard', 'bricks', { spell: 'stoneskin' }),
  K('barrage', 'Arcane Barrage', 27, 'Spell (12 MP): 2x MAG to the weakest foe, 1x MAG to the strongest', 'mana', 'triple', { spell: 'barrage' }),
  // fire
  K('sparks', 'Sparks', 9, 'Each spell: Burn 2 to all foes, and Burn 1 on you', 'fire', 'sparkle', { fx: [on('cast', st('burn', 2, 'all'), self('burn', 1))] }),
  K('firewalk', 'Fire Walk', 15, '+3 SPD. Evades Burn 3 the attacker', 'fire', 'wing', { stats: { spd: 3 }, fx: [on('evade', st('burn', 3))] }),
  K('fireward', 'Fire Ward', 18, '+12 MP. Blocks Burn 3 the attacker', 'fire', 'shield', { stats: { maxMp: 12 }, fx: [on('block', st('burn', 3))] }),
  K('ashheart', 'Ash Heart', 18, 'When a burning foe falls: heal 6', 'fire', 'heart', { fx: [vs('kill', 'burn', heal('flat', 6))] }),
  K('blaze', 'Blaze', 21, 'Every 2nd turn: Burn 2 the weakest foe', 'fire', 'flame', { fx: [nth('turn', 2, st('burn', 2, 'lowest'))] }),
  K('scorch', 'Scorch', 24, 'Every reaction: Burn 2', 'fire', 'burst', { fx: [on('react', st('burn', 2))] }),
  K('ignition', 'Ignition', 21, 'Hits on oiled foes deal +40% ATK', 'oil', 'fireball', { fx: [vs('hit', 'oil', dmg('atk', 0.4))] }),
  // frost
  K('chillwind', 'Chill Wind', 9, 'Battle start: Chill 2 and -2 SPD on every foe', 'frost', 'swirl', { fx: [on('start', st('chill', 2, 'all'), weaken('spd', 2, 'all'))] }),
  K('numb', 'Numbing Cold', 15, 'When hurt: Chill 1 to all', 'frost', 'flake', { fx: [on('hurt', st('chill', 1, 'all'))] }),
  K('frostfang', 'Frost Fang', 8, 'Hits Chill 2. Each turn: Chill 1 on you', 'frost', 'fangs', { fx: [on('hit', st('chill', 2)), on('turn', self('chill', 1))] }),
  K('iceveins', 'Ice Veins', 18, '+5 DEF. Evades Chill 2 the attacker', 'frost', 'drop', { stats: { def: 5 }, fx: [on('evade', st('chill', 2))] }),
  K('coldsnap', 'Cold Snap', 21, 'When a foe falls: Chill 2 to all', 'frost', 'burst', { fx: [on('kill', st('chill', 2, 'all'))] }),
  K('deepfreeze', 'Deep Freeze', 24, 'Hits on wet foes Chill 2', 'frost', 'orb', { fx: [vs('hit', 'wet', st('chill', 2))] }),
  K('hoarfrost', 'Hoarfrost', 27, 'Every reaction: Chill 1 to all', 'frost', 'star', { fx: [on('react', st('chill', 1, 'all'))] }),
  // storm
  K('chargeup', 'Charge Up', 15, 'Every 2nd turn: Shock 1 to all', 'storm', 'arc', { fx: [nth('turn', 2, st('shock', 1, 'all'))] }),
  K('staticskin', 'Static Skin', 15, 'When hurt: Shock 2 the attacker', 'storm', 'spikes', { fx: [on('hurt', st('shock', 2))] }),
  K('arcflash', 'Arc Flash', 9, 'Each spell: Shock 1 to all foes, and Shock 1 on you', 'storm', 'burst', { fx: [on('cast', st('shock', 1, 'all'), self('shock', 1))] }),
  K('thunderguard', 'Thunder Guard', 18, '+5 DEF. Blocks Shock 3 the attacker', 'storm', 'shield', { stats: { def: 5 }, fx: [on('block', st('shock', 3))] }),
  K('galvanize', 'Galvanize', 21, 'Hits on wet foes Shock 2', 'storm', 'fist', { fx: [vs('hit', 'wet', st('shock', 2))] }),
  K('ionize', 'Ionize', 27, 'Every reaction: Shock 1 to all', 'storm', 'sparkle', { fx: [on('react', st('shock', 1, 'all'))] }),
  // poison
  K('spores', 'Spores', 12, 'Battle start: Poison 1 to all', 'poison', 'leaf', { fx: [on('start', st('poison', 1, 'all'))] }),
  K('toxicedge', 'Toxic Edge', 8, 'Hits Poison 2. -25 HP', 'poison', 'blade', { stats: { maxHp: -25 }, fx: [on('hit', st('poison', 2))] }),
  K('venomspit', 'Venom Spit', 18, 'Evades Poison 3 the attacker', 'poison', 'drop', { fx: [on('evade', st('poison', 3))] }),
  K('rot', 'Rot', 10, 'Each turn: Poison 1 to all foes, and Poison 1 on you', 'poison', 'skull', { fx: [on('turn', st('poison', 1, 'all'), self('poison', 1))] }),
  K('corrosion', 'Corrosion', 24, 'Hits on poisoned foes Mark 1', 'poison', 'target', { fx: [vs('hit', 'poison', st('mark', 1))] }),
  K('blight', 'Blight', 24, 'When a poisoned foe falls: Poison 3 to all', 'poison', 'dropskull', { fx: [vs('kill', 'poison', st('poison', 3, 'all'))] }),
  K('neurotoxin', 'Neurotoxin', 27, 'Hits on poisoned foes Shock 1', 'poison', 'bolt', { fx: [vs('hit', 'poison', st('shock', 1))] }),
  // blood
  K('rend', 'Rend', 15, 'Every 2nd hit: Bleed 2', 'blood', 'blade', { fx: [nth('hit', 2, st('bleed', 2))] }),
  K('thornskin', 'Thorn Skin', 15, 'When hurt: Bleed 2 the attacker', 'blood', 'spikes', { fx: [on('hurt', st('bleed', 2))] }),
  K('bloodscent', 'Blood Scent', 18, 'Hits on bleeding foes Mark 1', 'blood', 'eye', { fx: [vs('hit', 'bleed', st('mark', 1))] }),
  K('hemophage', 'Hemophage', 21, 'Hits on bleeding foes heal 3', 'blood', 'fangs', { fx: [vs('hit', 'bleed', heal('flat', 3))] }),
  K('bloodmoon', 'Blood Moon', 16, 'Bleed on foes never fades', 'blood', 'moon', { spec: ['bloodmoon'] }),
  K('gore', 'Gore', 10, 'Hits Bleed 2. Each turn: Bleed 1 on you', 'blood', 'burst', { fx: [on('hit', st('bleed', 2)), on('turn', self('bleed', 1))] }),
  K('sanguine', 'Sanguine Pact', 27, '+15 HP. When a bleeding foe falls: +2 ATK this battle', 'blood', 'cross', { stats: { maxHp: 15 }, fx: [vs('kill', 'bleed', buff('atk', 2))] }),
  // water
  K('splash', 'Splash', 9, 'Every 2nd hit: Wet 1 to all', 'water', 'wave', { fx: [nth('hit', 2, st('wet', 1, 'all'))] }),
  K('drench', 'Backwash', 12, 'When hurt: every condition on you jumps onto the attacker', 'water', 'drop', { spec: ['backwash'] }),
  K('springwater', 'Spring Water', 15, '+10 Rest', 'water', 'heartplus', { stats: { rest: 10 } }),
  K('tidecall', 'Tide Call', 18, 'When hurt: Wet 2 the attacker', 'water', 'wave', { fx: [on('hurt', st('wet', 2))] }),
  K('mistform', 'Mist Form', 21, 'Evade +1. Evades Wet 2 the attacker', 'water', 'cloud', { stats: { evade: 1 }, fx: [on('evade', st('wet', 2))] }),
  K('undertow', 'Undertow', 24, 'Every reaction: Wet 1 to all', 'water', 'bubble', { fx: [on('react', st('wet', 1, 'all'))] }),
  // oil
  K('slippery', 'Slippery', 12, 'Evades Oil 2 the attacker', 'oil', 'drop', { fx: [on('evade', st('oil', 2))] }),
  K('oilslick', 'Oil Slick', 8, 'When hurt: Oil 2 to all foes, and +1 SPD this battle', 'oil', 'barrel', { fx: [on('hurt', st('oil', 2, 'all'), buff('spd', 1))] }),
  K('tarpit', 'Tar Pit', 18, 'When hurt: Oil 2 to all', 'oil', 'bubble', { fx: [on('hurt', st('oil', 2, 'all'))] }),
  K('sabotage', 'Sabotage', 10, 'Battle start: Oil 2 and -3 DEF on every foe', 'oil', 'barrel', { fx: [on('start', st('oil', 2, 'all'), weaken('def', 3, 'all'))] }),
  K('flashpoint', 'Flashpoint', 24, 'Hits on oiled foes Burn 2', 'oil', 'flame', { fx: [vs('hit', 'oil', st('burn', 2))] }),
  K('firebrand', 'Firebrand', 27, 'When a foe falls: Oil 2 to all', 'oil', 'fireball', { fx: [on('kill', st('oil', 2, 'all'))] }),
  // hunt & Tracked
  K('stalk', 'Stalk', 12, 'Battle start: Mark 2 the weakest foe', 'hunt', 'paw', { fx: [on('start', st('mark', 2, 'lowest'))] }),
  K('huntersmark', "Hunter's Mark", 8, 'Battle start: the strongest foe is Tracked', 'hunt', 'target', { fx: [on('start', st('tracked', 1, 'highest'))] }),
  K('bloodtrail', 'Blood Trail', 18, 'When a foe falls: Mark 2 to all', 'hunt', 'drop', { fx: [on('kill', st('mark', 2, 'all'))] }),
  K('deadeye', 'Deadeye', 14, 'You always attack the strongest foe, and deal it +30% damage', 'hunt', 'eye', { spec: ['deadeye'] }),
  K('pursuit', 'Pursuit', 24, 'Hits on Tracked foes Bleed 2', 'hunt', 'paw', { fx: [vs('hit', 'tracked', st('bleed', 2))] }),
  K('throat', 'Go for the Throat', 27, 'Hits on Tracked foes deal +40% ATK', 'hunt', 'fangs', { fx: [vs('hit', 'tracked', dmg('atk', 0.4))] }),
  K('trophyhunter', 'Trophy Hunter', 21, 'When a Tracked foe falls: +1 gold, heal 6', 'hunt', 'coin', { fx: [vs('kill', 'tracked', gold(1), heal('flat', 6))] }),
  // mind & Confusion
  K('jest', 'Jest', 15, 'Battle start: Shock 2 the weakest foe', 'mind', 'note', { fx: [on('start', st('shock', 2, 'lowest'))] }),
  K('taunt', 'Taunt', 8, 'When hurt: +2 DEF this battle. Battle start: Mark 2 on you', 'mind', 'fist', { fx: [on('hurt', buff('def', 2)), on('start', self('mark', 2))] }),
  K('illusion', 'Illusion', 21, 'Evades Shock 2 the attacker', 'mind', 'wing', { fx: [on('evade', st('shock', 2))] }),
  K('dazzle', 'Dazzle', 10, 'Battle start: Shock 2 and -2 ATK on every foe. -10 MP', 'mind', 'sparkle', { stats: { maxMp: -10 }, fx: [on('start', st('shock', 2, 'all'), weaken('atk', 2, 'all'))] }),
  K('bewilder', 'Bewilder', 12, 'Battle start: -4 SPD on every foe', 'mind', 'spiral', { fx: [on('start', weaken('spd', 4, 'all'))] }),
  K('hysteria', 'Hysteria', 24, 'When a foe falls: Shock 2 the strongest foe', 'mind', 'skull', { fx: [on('kill', st('shock', 2, 'highest'))] }),
  K('vertigo', 'Vertigo', 21, 'Every 2nd reaction: Shock 2', 'mind', 'swirl', { fx: [nth('react', 2, st('shock', 2))] }),
  K('mindbreak', 'Mind Break', 27, 'Hits on confused foes deal +50% ATK', 'mind', 'burst', { fx: [vs('hit', 'confuse', dmg('atk', 0.5))] }),
  // guard
  K('guardup', 'Guard Up', 15, 'Battle start: barrier 2x DEF', 'guard', 'shield', { fx: [on('start', bar('def', 2))] }),
  K('turtleup', 'Turtle Up', 18, 'First drop under 50% HP each battle: +10 DEF', 'guard', 'plates', { fx: [on('low', buff('def', 10))] }),
  K('deflect', 'Deflect', 21, 'Blocks hit back for 0.6x ATK', 'guard', 'blade', { fx: [on('block', dmg('atk', 0.6))] }),
  K('shieldwall', 'Shield Wall', 24, 'Each turn: 2 barrier', 'guard', 'shield', { fx: [on('turn', bar('flat', 2))] }),
  K('bastion', 'Bastion', 27, 'Battle start: 20 barrier. Blocks: 4 barrier', 'guard', 'bricks', { fx: [on('start', bar('flat', 20)), on('block', bar('flat', 4))] }),
  // power
  K('heavyblow', 'Heavy Blow', 9, '+12 ATK. -4 SPD', 'power', 'fist', { stats: { atk: 12, spd: -4 } }),
  K('fury', 'Fury', 15, 'When hurt: +1 ATK this battle', 'power', 'muscle', { fx: [on('hurt', buff('atk', 1))] }),
  K('headsman', 'Headsman', 10, 'Execute foes below 30% HP. Hits on foes above half HP deal -30%', 'power', 'dagger', { spec: ['headsman'] }),
  K('drive', 'Drive', 21, 'When a foe falls: +3 ATK this battle', 'power', 'banner', { fx: [on('kill', buff('atk', 3))] }),
  K('bladedance', 'Blade Dance', 24, 'Every 2nd hit: 0.5x ATK to the weakest foe', 'power', 'twin', { fx: [nth('hit', 2, dmg('atk', 0.5, 'lowest'))] }),
  K('overpower', 'Wild Magic', 10, 'Your spells deal double damage, but your weapon hits heal foes instead of hurting them', 'mana', 'burst', { spec: ['wild'] }),
  // mana & life
  K('channel', 'Channel', 15, 'Each turn: +1 MP', 'mana', 'rune', { fx: [on('turn', mp(1))] }),
  K('manashield', 'Mana Shield', 21, 'When hurt: +1 MP', 'mana', 'shield', { fx: [on('hurt', mp(1))] }),
  K('spellsurge', 'Spell Surge', 12, 'Each spell: +2 MAG this battle', 'mana', 'burst', { fx: [on('cast', buff('mag', 2))] }),
  K('overload', 'Overload', 27, 'Every reaction: 0.4x MAG (magic), +1 MP', 'mana', 'arc', { fx: [on('react', dmg('mag', 0.4, 'target', true), mp(1))] }),
  K('dressing', 'Field Dressing', 12, '+10 Rest', 'life', 'heartplus', { stats: { rest: 10 } }),
  K('secondwind', 'Second Wind', 15, 'First drop under 50% HP each battle: heal 20% max HP', 'life', 'heart', { fx: [on('low', heal('maxHp', 0.2))] }),
  K('feast', 'Feast', 21, 'When a foe falls: heal 8', 'life', 'heartplus', { fx: [on('kill', heal('flat', 8))] }),
  K('regrowth', 'Regrowth', 24, 'Every 2nd turn: heal 4', 'life', 'leaf', { fx: [nth('turn', 2, heal('flat', 4))] }),
  // oddities & summons
  K('jinx', 'Jinx', 15, 'Battle start: Mark 2 the strongest foe', 'odd', 'eye', { fx: [on('start', st('mark', 2, 'highest'))] }),
  K('prankster', 'Prankster', 6, 'Hits Wet 1 and Oil 1. Slippery!', 'odd', 'bubble', { fx: [on('hit', st('wet', 1), st('oil', 1))] }),
  K('chaos', 'Chaos Theory', 9, 'Battle start: Burn 2, Chill 2 and Shock 2 on every foe, and on you', 'odd', 'sparkle', { fx: [on('start', st('burn', 2, 'all'), st('chill', 2, 'all'), st('shock', 2, 'all'), self('burn', 2), self('chill', 2), self('shock', 2))] }),
  K('raven', 'Summon Raven', 18, 'A raven: each turn it pecks the eyes of the strongest foe: -2 ATK', 'pet', 'feather', { fx: [pet('Your raven pecks', weaken('atk', 2, 'highest'))] }),
  K('imp', 'Summon Imp', 21, 'An imp: each turn it taunts the strongest foe: -2 DEF and Burn 1', 'pet', 'flame', { fx: [pet('Your imp jeers', weaken('def', 2, 'highest'), st('burn', 1, 'highest'))] }),
  K('serpent', 'Summon Serpent', 21, 'A serpent: each turn it coils around the strongest foe: -2 SPD and Poison 1', 'pet', 'dropskull', { fx: [pet('Your serpent coils', weaken('spd', 2, 'highest'), st('poison', 1, 'highest'))] }),
  // ---- high risk, high reward ----
  K('reckless', 'Reckless Swing', 18, '+8 ATK, -4 DEF', 'power', 'blade', { stats: { atk: 8, def: -4 } }),
  K('bloodrage', 'Blood Rage', 16, 'Hits Bleed 2. Every 2nd hit: Bleed 1 on you', 'blood', 'fangs', { fx: [on('hit', st('bleed', 2)), nth('hit', 2, self('bleed', 1))] }),
  K('painengine', 'Pain Engine', 16, 'When hurt: +2 ATK this battle. Battle start: Mark 1 on you', 'power', 'muscle', { fx: [on('hurt', buff('atk', 2)), on('start', self('mark', 1))] }),
  K('overclock', 'Overclock', 16, '+6 SPD. Every 3rd turn: Shock 1 on you', 'storm', 'bolt', { stats: { spd: 6 }, fx: [nth('turn', 3, self('shock', 1))] }),
  K('deathwish', 'Death Wish', 18, 'Crit +4, Crit damage +50%. Battle start: you are Tracked', 'hunt', 'skull', { stats: { crit: 4, critMult: 0.5 }, fx: [on('start', self('tracked', 1))] }),
  K('coldblood', 'Cold Blood', 15, '+6 ATK, +2 Crit. Battle start: Chill 2 on you', 'frost', 'flake', { stats: { atk: 6, crit: 2 }, fx: [on('start', self('chill', 2))] }),
  K('burnout', 'Burnout', 18, '+8 MAG. Every 2nd spell: Burn 2 on you', 'fire', 'flame', { stats: { mag: 8 }, fx: [nth('cast', 2, self('burn', 2))] }),
];


// ---------- weird gear: a big upside, a real price ----------
export const WEIRD_ITEMS: Mod[] = [
  I('w_die', 'Loaded Die', 50, 'Crit +5. -30 HP', 'odd', ['gem', pal('gold')], { stats: { crit: 5, maxHp: -30 } }),
  I('w_leadboots', 'Lead Boots', 50, '+20 DEF, +40 HP, -10 SPD', 'guard', ['boots', pal('steel')], { stats: { def: 20, maxHp: 40, spd: -10 } }),
  I('w_featherboots', 'Featherweight Boots', 45, '+14 SPD, -8 DEF, -20 HP', 'odd', ['boots', pal('glass')], { stats: { spd: 14, def: -8, maxHp: -20 } }),
  I('w_thorncrown', 'Crown of Thorns', 100, '+20 ATK, +20 MAG. Each turn: Bleed 2 on you', 'blood', ['crown', pal('blood')], { stats: { atk: 20, mag: 20 }, fx: [on('turn', self('bleed', 2))] }),
  I('w_hungrysword', 'Hungry Sword', 60, '+30 ATK. Every hit: Bleed 1 on you', 'blood', ['sword', pal('blood')], { stats: { atk: 30 }, fx: [on('hit', self('bleed', 1))] }),
  I('w_volcano', 'Volcano Heart', 45, '+10 MAG. Battle start: Burn 8 to all, and Burn 6 on you', 'fire', ['globe', pal('fire')], { stats: { mag: 10 }, fx: [on('start', st('burn', 8, 'all'), self('burn', 6))] }),
  I('w_icecoffin', 'Ice Coffin', 60, '+25 DEF, +50 MP. Each turn: Chill 1 on you', 'frost', ['tower', pal('frost')], { stats: { def: 25, maxMp: 50 }, fx: [on('turn', self('chill', 1))] }),
  I('w_lightningrod', 'Lightning Rod', 50, 'Each turn: Shock 3 to all, and Shock 1 on you', 'storm', ['rod', pal('storm')], { fx: [on('turn', st('shock', 3, 'all'), self('shock', 1))] }),
  I('w_censer', 'Plague Censer', 55, 'Each turn: Poison 2 to all. Battle start: Poison 5 on you', 'poison', ['lamp', pal('poison')], { fx: [on('turn', st('poison', 2, 'all')), on('start', self('poison', 5))] }),
  I('w_beggarbowl', "Beggar's Bowl", 30, 'When a foe falls: +6 gold. -10 ATK', 'gold', ['chalice', pal('gold')], { stats: { atk: -10 }, fx: [on('kill', gold(6))] }),
  I('w_midas', 'Midas Glove', 40, 'Every hit: +1 gold. -6 ATK, -6 DEF', 'gold', ['gauntlet', pal('gold')], { stats: { atk: -6, def: -6 }, fx: [on('hit', gold(1))] }),
  I('w_ancientshell', 'Ancient Shell', 55, 'Each turn: 8 barrier. -8 SPD, -8 ATK', 'guard', ['turtle', pal('green')], { stats: { spd: -8, atk: -8 }, fx: [on('turn', bar('flat', 8))] }),
  I('w_ragemask', 'Rage Mask', 50, '+200% ATK below 50% HP. -10 DEF', 'power', ['mask', pal('blood')], { stats: { rage: 2, def: -10 } }),
  I('w_ghostlantern', 'Ghost Lantern', 45, 'Evade +4. -40 HP', 'odd', ['lamp', pal('glass')], { stats: { evade: 4, maxHp: -40 } }),
  I('w_manabomb', 'Mana Bomb', 45, '+30 MP, +2 MP per turn. -20 HP', 'mana', ['bomb', pal('violet')], { stats: { maxMp: 30, mpRegen: 2, maxHp: -20 } }),
  I('w_monocle', 'Cursed Monocle', 45, 'Battle start: Mark 5 to all, and Mark 3 on you', 'hunt', ['spyglass', pal('violet')], { fx: [on('start', st('mark', 5, 'all'), self('mark', 3))] }),
  I('w_giantclub', "Giant's Club", 95, '+40 ATK, -12 SPD, -10 DEF', 'power', ['mace', pal('oil')], { stats: { atk: 40, spd: -12, def: -10 } }),
  I('w_oathring', 'Oath Ring', 50, 'Battle start: +15 ATK and +15 MAG for 5 turns, and you are Tracked', 'odd', ['ring', pal('gold')], { fx: [on('start', buff('atk', 9), buff('mag', 9), self('tracked', 1))] }),
  I('w_leechjar', 'Leech Jar', 50, '15% lifesteal. -35 HP', 'blood', ['jar', pal('blood')], { stats: { lifesteal: 0.15, maxHp: -35 } }),
  I('w_unstable', 'Unstable Bomb', 55, 'Battle start: 40 dmg to all, and Burn 4 on you', 'fire', ['bomb', pal('fire')], { stats: { opener: 40 }, fx: [on('start', self('burn', 4))] }),
];
export const WEIRD_SKILLS: Mod[] = [
  K('w_bloodrage', 'Blood Rage', 20, '+15 ATK. Each turn: Bleed 1 on you', 'blood', 'fangs', { stats: { atk: 15 }, fx: [on('turn', self('bleed', 1))] }),
  K('w_glassmind', 'Glass Mind', 30, '+20 MAG. -30 HP', 'mana', 'orb', { stats: { mag: 20, maxHp: -30 } }),
  K('w_turtle', 'Turtle Stance', 18, '+15 DEF, +30 MP. -6 SPD, -6 ATK', 'guard', 'shield', { stats: { def: 15, spd: -6, atk: -6, maxMp: 30 } }),
  K('w_frenzy', 'Frenzied Pace', 20, '+12 SPD. -10 DEF', 'power', 'swirl', { stats: { spd: 12, def: -10 } }),
  K('w_martyr', 'Martyrdom', 18, 'When hurt: half the damage back at the attacker. -8 DEF', 'blood', 'heart', { stats: { def: -8 }, fx: [on('hurt', dmg('amt', 0.5))] }),
  K('w_overload', 'Overload', 28, 'Every spell: 1x MAG to all (magic), and Shock 2 on you', 'storm', 'bolt', { fx: [on('cast', dmg('mag', 1, 'all', true), self('shock', 2))] }),
  K('w_pyrophile', 'Pyrophile', 26, '+20 MAG. Battle start: Burn 5 on you', 'fire', 'flame', { stats: { mag: 20 }, fx: [on('start', self('burn', 5))] }),
  K('w_deathmark', 'Death Mark', 16, 'Battle start: Mark 6 the strongest foe, and you are Tracked', 'hunt', 'target', { fx: [on('start', st('mark', 6, 'highest'), self('tracked', 1))] }),
  K('w_shortfuse', 'Short Fuse', 22, 'Every 2nd hit: 1.5x ATK more, and Burn 1 on you', 'power', 'burst', { fx: [nth('hit', 2, dmg('atk', 1.5), self('burn', 1))] }),
  K('w_hoarder', 'Hoarder', 14, 'When a foe falls: +5 gold. -5 ATK, -5 MAG', 'gold', 'coin', { stats: { atk: -5, mag: -5 }, fx: [on('kill', gold(5))] }),
  K('w_icewall', 'Ice Wall', 16, 'Battle start: 40 barrier, and Chill 4 on you', 'frost', 'flake', { fx: [on('start', bar('flat', 40), self('chill', 4))] }),
  K('w_toxicblood', 'Toxic Blood', 16, 'When hurt: Poison 4 the attacker. Each turn: Poison 1 on you', 'poison', 'dropskull', { fx: [on('hurt', st('poison', 4)), on('turn', self('poison', 1))] }),
  K('w_reckless', 'Reckless Abandon', 34, '+25 ATK. -15 DEF, -30 MP', 'power', 'fist', { stats: { atk: 25, def: -15, maxMp: -30 } }),
  K('w_stoneskin', 'Stone Skin', 24, '+30 DEF. -10 SPD', 'guard', 'bricks', { stats: { def: 30, spd: -10 } }),
  K('w_manaburn', 'Mana Burn', 18, '+4 MP per turn. -20 HP', 'mana', 'swirl', { stats: { mpRegen: 4, maxHp: -20 } }),
  K('w_thunderbody', 'Thunder Body', 18, 'When hurt or blocking: Shock 3 to all. -15 HP', 'storm', 'arc', { stats: { maxHp: -15 }, fx: [on('hurt', st('shock', 3, 'all')), on('block', st('shock', 3, 'all'))] }),
  K('w_bloodfeast', 'Blood Feast', 16, 'When a foe falls: heal 25. -25 HP', 'blood', 'skull', { stats: { maxHp: -25 }, fx: [on('kill', heal('flat', 25))] }),
  K('w_hairtrigger', 'Hair Trigger', 26, '+15 SPD. -12 DEF, -12 HP', 'hunt', 'eye', { stats: { spd: 15, def: -12, maxHp: -12 } }),
  K('w_darkpact', 'Dark Pact', 30, 'Crit +4, +100% crit damage. Battle start: Bleed 5 on you', 'odd', 'rune', { stats: { crit: 4, critMult: 1 }, fx: [on('start', self('bleed', 5))] }),
  K('w_meatshield', 'Meat Shield', 30, '+120 HP. -8 ATK, -8 SPD', 'life', 'heartplus', { stats: { maxHp: 120, atk: -8, spd: -8 } }),
];
