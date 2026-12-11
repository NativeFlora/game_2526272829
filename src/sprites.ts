import { NEW_SHAPES, NEW_SYMS } from './shapes';
import { NEW_ITEM_ART, NEW_SKILL_ART, MOD_ELEM, ELEM_COLOR } from './content';
import { SKILLS, ITEMS, STATUS_INFO } from './data';
import { SPELL_MASKS, SPELL_ICON, RAMP } from './spellart';
import { kClass, kMonster, kItemTile, kSkillTile, SKILL_TILE, kSnap, kNpc } from './kenney';
export { kNpc };
// Pixel sprites with voxel-style shading (outline, lit top edge, shaded bottom edge, 1px extrusion).
// Masks are 12x12; letters a-d pick palette slots, '.' is empty.

const S: Record<string, string> = {
  dagger: `
..........
.........aa.
........aaa.
.......aaa..
......aaa...
...c.aaa....
....cca.....
....bcc.....
...bb.c.....
..bb........`,
  sword: `
..........aa
.........aaa
........aaa.
.......aaa..
......aaa...
..c..aaa....
..ccaaa.....
...cca......
...bcc......
..bb.cc.....
.bb.........
bb..........`,
  scimitar: `
.........aa.
........aaa.
........aa..
.......aaa..
......aaa...
.....aaa....
..c.aaa.....
...ccaa.....
...bcc......
..bb..c.....
.bb.........`,
  rapier: `
...........a
..........a.
.........a..
........a...
.......a....
......a.....
..cc.a......
..c.c.......
...bcc......
..bb........
.bb.........`,
  axe: `
......aaa...
.....aaaaa..
....aaaaaa..
....aaabaa..
.....aab.a..
.....bb.....
....bb......
...bb.......
..bb........
.bb.........
bb..........`,
  mace: `
.......c.c..
......aaaa..
.....caaaac.
......aaaa..
......caa.c.
.....bb.....
....bb......
...bb.......
..bb........
.bb.........
bb..........`,
  knives: `
..a...a...a.
..a...a...a.
.aa..aa..aa.
.aa..aa..aa.
.aa..aa..aa.
.cc..cc..cc.
..b...b...b.
..b...b...b.
..d...d...d.`,
  crossbow: `
............
.aaaaaaaaaa.
a....bb....a
.....bb.....
..cccccccc..
.....bb.....
.....bb.....
.....bb.....
....bbbb....
....b..b....`,
  wand: `
.........d..
........ddd.
.........d..
........b...
.......b....
......b.....
.....b......
....b.......
...a........
..a.........`,
  staff: `
........ddd.
.......dcccd
.......dcdcd
........ccc.
........b...
.......b....
......b.....
.....b......
....b.......
...b........
..b.........
.b..........`,
  armor: `
..aa....aa..
.aaaa..aaaa.
.aaaabbaaaa.
..aaabbaaa..
..aaaaaaaa..
..aaaccaaa..
..aaaaaaaa..
..aaaaaaaa..
..cccccccc..
..aaaaaaaa..
..aaa..aaa..`,
  plate: `
.bb......bb.
bbbbaaaabbbb
bbbaaaaaabbb
.b.aaccaa.b.
...aaccaa...
...aaaaaa...
...aaaaaa...
...cccccc...
...aaaaaa...
...aa..aa...
...aa..aa...`,
  robe: `
....aaaa....
...aabbaa...
..aaabbaaa..
..aaaabaaa..
..aaaaaaaa..
.aaaaccaaaa.
.aaaaaaaaaa.
.aaaaaaaaaa.
aaaaaaaaaaaa
aaaaaaaaaaaa
acacacacacac`,
  cloak: `
....bbbb....
...bbbbbb...
...b.cc.b...
..aaaaaaaa..
..aaaaaaaa..
.aaaaaaaaaa.
.aaaaaaaaaa.
.aaaaaaaaaa.
aaaaaaaaaaaa
aaaaaaaaaaaa
a.aa.aa.aa.a`,
  hood: `
....aaaa....
...aaaaaa...
..aaaaaaaa..
..aa....aa..
.aa.bbbb.aa.
.aa.bddb.aa.
.aa.bbbb.aa.
.aaa....aaa.
aaaaaaaaaaaa
aaaacccaaaaa`,
  hornhelm: `
d..........d
dd..aaaa..dd
.dd.aaaa.dd.
..aaaaaaaa..
.aaaaccaaaa.
.aaaaccaaaa.
.aab.cc.baa.
.aab....baa.
.aaab..baaa.
..aaaaaaaa..
...aa..aa...`,
  crown: `
............
d....d....d.
a....a....a.
aa..aaa..aa.
aaa.ada.aaa.
aaaaaaaaaaa.
adaaaadaaaad
aaaaaaaaaaa.
.bbbbbbbbb..`,
  boots: `
..bbb..bbb..
..aaa..aaa..
..aaa..aaa..
..aaa..aaa..
..aaa..aaa..
..aaa..aaa..
..aaaa.aaaa.
..aaaaaaaaaa
..ccccccccc.`,
  gauntlet: `
............
...a.a.a....
...a.a.a.a..
...aaaaaaa..
..aaaaaaaa..
..aaaaaaaa..
a.aaaaaaa...
aaaaaaaaa...
.aaaaaaa....
..cccccc....
..bbbbbb....
..bbbbbb....`,
  shieldRound: `
...aaaaaa...
..abbbbbba..
.abbcbbcbba.
.abbbbbbbba.
.abcbbbbcba.
.abbbddbbba.
.abbbddbbba.
.abcbbbbcba.
..abbbbbba..
...abbbba...
....aaaa....`,
  shieldSpike: `
d....dd....d
.d.aaaaaa.d.
..abbbbbba..
.abbbbbbbba.
dabbbccbbbad
.abbbccbbba.
.abbbbbbbba.
dabbbbbbbbad
..abbbbbba..
.d.abbbba.d.
....aaaa....
.....dd.....`,
  tower: `
.aaaaaaaaaa.
.abbbbbbbba.
.abbbccbbba.
.abbbccbbba.
.abccccccba.
.abbbccbbba.
.abbbccbbba.
.abbbccbbba.
.abbbbbbbba.
..abbbbbba..
...abbbba...
....aaaa....`,
  ring: `
............
.....dd.....
....dddd....
....dddd....
...aaddaa...
..aa....aa..
..a......a..
..a......a..
..aa....aa..
...aaaaaa...`,
  amulet: `
..b......b..
...b....b...
....b..b....
.....bb.....
....aaaa....
...addda....
...addda....
...addda....
....aaaa....
.....aa.....`,
  ankh: `
....aaaa....
...a....a...
...a....a...
....a..a....
.aaaaaaaaaa.
.....dd.....
.....aa.....
.....aa.....
.....aa.....
.....aa.....
....aaaa....`,
  clover: `
............
...aa..aa...
..aaaa.aaaa.
..aaaaaaaa..
...aaaaaa...
..aaaaaaaa..
..aaaa.aaaa.
...aa..aa...
.....bb.....
......b.....
.......b....`,
  potion: `
.....cc.....
.....bb.....
.....bb.....
....bbbb....
...baaaab...
..baaaaaab..
..baadaaab..
..baaaaaab..
..baaaaaab..
...baaaab...
....bbbb....`,
  elixir: `
.....cc.....
.....bb.....
.....bb.....
....baab....
....baab....
...baaaab...
...badaab...
..baaaaaab..
..baaaaaab..
..baaaaaab..
...bbbbbb...`,
  bandolier: `
.c...c...c..
.b...b...b..
bab.bab.bab.
bab.bab.bab.
bab.bab.bab.
bab.bab.bab.
.b...b...b..
dddddddddddd
dddddddddddd`,
  herbs: `
.......aa...
......aaaa..
..aa..aaa...
.aaaa.aa....
.aaaaab.....
..aaab......
....b..aa...
....b.aaaa..
....baaaa...
....b.......
...bb.......`,
  drumstick: `
............
.....aaaa...
....aaaaaa..
...aaaaaaaa.
...aaadaaaa.
...aaaaaaaa.
....aaaaaa..
...ccaaaa...
..cc........
.cc.........
cdc.........
.c..........`,
  fang: `
............
..aaaaaaaa..
..abbbbbba..
...bbbbbb...
...bbbbbb...
....bbbb....
....bbbb....
.....bb.....
.....bd.....
......d.....`,
};

type Pal = [string, string?, string?, string?];
export const ITEM_ART: Record<string, [string, Pal]> = {
  dagger: ['dagger', ['#c8d0e0', '#7a4a2a', '#b08a3a']],
  ration: ['drumstick', ['#b5653a', , '#eee3c8', '#e08a50']],
  warding: ['amulet', ['#a0a8b8', '#6a5a3a', , '#4ad0ff']],
  hood: ['hood', ['#3a6a8a', '#16202e', '#8ac0e0', '#ffd84a']],
  leather: ['armor', ['#8a5a32', '#5a3a20', '#c09050']],
  wand0: ['wand', ['#7a5030', '#8a6040', , '#8affd8']],
  herbs: ['herbs', ['#4ac060', '#2a7a3a']],
  potion: ['potion', ['#e04050', '#c0d0e0', '#8a5a3a', '#ffb0b8']],
  charm: ['clover', ['#40c060', '#2a8040']],
  mace: ['mace', ['#9aa0b0', '#6a4a2a', '#c0c8d0']],
  ring: ['ring', ['#ffd84a', , , '#e04050']],
  robe: ['robe', ['#5a4ab0', '#c0b0ff', '#ffd84a']],
  knives: ['knives', ['#d0d8e8', '#5a3a20', '#b08a3a', '#3a2a1a']],
  sword: ['sword', ['#e0e8f0', '#5a3a20', '#d0a040']],
  gauntlet: ['gauntlet', ['#8a8a9a', '#5a3a20', '#c04040']],
  bandolier: ['bandolier', ['#e04050', '#c0d0e0', '#8a5a3a', '#6a4a2a']],
  chain: ['armor', ['#a0a8b8', '#6a7080', '#c0a050']],
  boots: ['boots', ['#4ad0ff', '#c0f0ff', '#ffffff']],
  elixir: ['elixir', ['#50e090', '#c0d0e0', '#ffd84a', '#ffffff']],
  cloak: ['cloak', ['#3aa060', '#2a6a40', '#ffd84a']],
  rapier: ['rapier', ['#f0f4ff', '#3a2a5a', '#ffd84a']],
  crossbow: ['crossbow', ['#8a6040', '#5a3a20', '#c0c8d0']],
  thorn: ['shieldSpike', ['#6a4a2a', '#3a7a3a', '#c0c040', '#d0d0d0']],
  sorcery: ['ring', ['#c0c8e0', , , '#b050ff']],
  pendant: ['amulet', ['#ffd84a', '#ffd84a', , '#ff3050']],
  fang: ['fang', ['#c04050', '#f4ecd8', , '#c00020']],
  tower: ['tower', ['#9aa0b0', '#3a5a9a', '#ffd84a']],
  axe: ['axe', ['#c0c8d0', '#6a4a2a']],
  brand: ['sword', ['#ff8a3a', '#5a2a1a', '#ffd84a']],
  wand: ['wand', ['#3a3a5a', '#5a5a8a', , '#ffe84a']],
  helm: ['hornhelm', ['#8a8a9a', '#3a3a3a', '#c04040', '#f0e8d0']],
  shadow: ['cloak', ['#2a2a4a', '#1a1a2a', '#b050ff']],
  plate: ['plate', ['#c0c8d8', '#8a90a0', '#ffd84a']],
  crown: ['crown', ['#6a8a3a', '#4a3a2a', , '#e04050']],
  power: ['gauntlet', ['#ffd84a', '#8a3a3a', '#ff5050']],
  mithril: ['armor', ['#d8f0ff', '#8ac0e0', '#4ad0ff']],
  staff: ['staff', ['#000', '#7a5030', '#6a3ab0', '#ffd84a']],
  dragon: ['shieldRound', ['#2a6a4a', '#3aa070', '#8af0b0', '#ff6040']],
  vorpal: ['scimitar', ['#b0f0ff', '#3a2a5a', '#b050ff']],
  amulet: ['ankh', ['#ffd84a', , , '#4ad0ff']],
};

// Skill emblems: 10x10 symbols drawn on a coloured rune tile.
const SYM: Record<string, string> = {
  heart: `
.ss..ss.
ssssssss
ssssssss
ssssssss
.ssssss.
..ssss..
...ss...`,
  shield: `
ssssssss
shhhhhhs
shhsshhs
shssssh.
.shsshs.
..shhs..
...ss...`,
  star: `
...s....
...s....
sssssss.
.sssss..
..sss...
.ss.ss..
s.....s.`,
  target: `
..ssss..
.s....s.
s..ss..s
s.shhs.s
s..ss..s
.s....s.
..ssss..`,
  drop: `
...s....
..sss...
..sss...
.sssss..
.ssshs..
.sshss..
..sss...`,
  fist: `
.s.s.s..
sssssss.
sssssss.
ssssssss
.ssssss.
.ssssss.
..ssss..`,
  wing: `
.......s
.....sss
...sssss
.sssss..
sssss...
.sss....
s.......`,
  eye: `
........
..ssss..
.ss..ss.
ss.hh.ss
.ss..ss.
..ssss..`,
  blade: `
......ss
.....ss.
....ss..
...ss...
.sss....
.ss.....
s.s.....`,
  plates: `
ssssssss
s.s..s.s
ssssssss
.s..s..s
ssssssss
s.s..s.s
ssssssss`,
  orb: `
..ssss..
.shhhss.
shhsssss
shssssss
ssssssss
.ssssss.
..ssss..`,
  spikes: `
s..s..s.
s..s..s.
ss.ss.ss
ssssssss
ssssssss
ssssssss`,
  burst: `
s..s..s.
.s.s.s..
..sss...
sssssss.
..sss...
.s.s.s..
s..s..s.`,
  heartplus: `
.ss..ss.
ssssssss
sssshsss
sshhhhss
.sshhss.
..ssss..
...ss...`,
  bricks: `
ssss.sss
........
ss.ssss.
........
ssss.sss
........
ss.ssss.`,
  rune: `
.ssssss.
s..s...s
s.sss..s
s..s.s.s
s....s.s
s...sss.
.ssssss.`,
  leaf: `
....sss.
..sssss.
.ssshss.
.sshss..
.shss...
s.ss....
s.......`,
  twin: `
s......s
.s....s.
..s..s..
...ss...
..s..s..
.ss..ss.
ss....ss`,
  cross: `
...ss...
...ss...
ssssssss
ssssssss
...ss...
...ss...
...ss...`,
  arc: `
..sssss.
.s.....s
s......s
s.....ss
.....sss
........`,
  swirl: `
.ssss...
s....s..
...s..s.
..s.s.s.
..s...s.
...sss..`,
  feather: `
......ss
....ssss
...ssss.
..ssss..
.sss....
.s......
s.......`,
  flake: `
s..s..s.
.s.s.s..
..sss...
sssssss.
..sss...
.s.s.s..
s..s..s.`,
  dropskull: `
..ssss..
.ssssss.
.s.ss.s.
.ssssss.
..s.s...
...s....
...s....`,
  dagger: `
.....s..
....s...
...s....
.ss.....
..s.....
.s.s....`,
  triple: `
s.s.s...
.s.s.s..
..s.s.s.
...s.s.s
..s.s.s.
.s.s.s..`,
  skull: `
..ssss..
.ssssss.
.s.ss.s.
.ssssss.
..ssss..
..s.s.s.`,
  bolt: `
....sss.
...sss..
..sss...
.ssssss.
...sss..
..ss....
.s......`,
  flame: `
...s....
..ss.s..
..sss.s.
.ssshss.
.sshhss.
.shhhss.
..ssss..`,
  banner: `
s.......
sssssss.
ssshsss.
sssssss.
sss.....
s.......
s.......`,
  fangs: `
ssssssss
s.ssss.s
s..ss..s
s......s
.s....s.`,
  bubble: `
..ssss..
.s.h..s.
s.h....s
s......s
s......s
.s....s.
..ssss..`,
  muscle: `
..ss....
.ssss...
.s.sss..
....ssss
...sssss
..ssssss
.sssss..`,
  fireball: `
.....ss.
...ssss.
..sshss.
.sshhss.
sshhss..
.ssss...
..ss....`,
  spiral: `
.ssssss.
s......s
s.ssss.s
s.s..s.s
s.s.ss.s
s.s....s
..ssssss`,
  halo: `
.ssssss.
s......s
.ssssss.
........
...ss...
..ssss..
...ss...`,
  phoenix: `
s..ss..s
ss.ss.ss
.sshhss.
..ssss..
...ss...
..s..s..
.s....s.`,
  missile: `
......ss
.....sss
....sss.
.s.sss..
..sss...
.s.s....
s.......`,
};
const OFF = '#c84a52', DEF = '#3f6fcf', MAG = '#7d52d6', VIT = '#3aa05a', SPD = '#2a9fa8', SPC = '#c09a30';
export const SKILL_ART: Record<string, [string, string]> = {
  tough: ['heart', VIT], grit: ['shield', DEF], missile: ['missile', MAG], precision: ['target', OFF],
  manaflow: ['drop', MAG], brawler: ['fist', OFF], quick: ['wing', SPD], meditate: ['eye', VIT],
  hide: ['heartplus', VIT], training: ['blade', OFF], ironskin: ['plates', DEF], keen: ['eye', OFF],
  arcane: ['orb', MAG], retaliate: ['spikes', DEF], pstrike: ['burst', OFF], endure: ['heart', SPC],
  wall: ['bricks', DEF], spellward: ['rune', DEF], deadly: ['target', SPC], regen: ['leaf', VIT],
  brace: ['shield', SPC], heal: ['cross', VIT], cleave: ['arc', OFF], wind: ['swirl', VIT],
  evade: ['feather', SPD], frost: ['flake', MAG], drain: ['dropskull', MAG], ambush: ['dagger', SPD],
  steady: ['leaf', SPD], assassin: ['skull', OFF], bolt: ['bolt', MAG], berserk: ['flame', OFF],
  laststand: ['banner', SPC], vamp: ['fangs', OFF], shield: ['bubble', MAG], giant: ['muscle', OFF],
  fireball: ['fireball', MAG], trance: ['spiral', SPD], ward: ['halo', SPC], phoenix: ['phoenix', SPC],
};

// ---------- rendering ----------
const hex = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const shade = (h: string, f: number) => {
  const [r, g, b] = hex(h);
  const m = (v: number) => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f))));
  return `rgb(${m(r)},${m(g)},${m(b)})`;
};
const OUTLINE = '#070b14';

function grid(mask: string, w: number): string[] {
  return mask.replace(/^\n/, '').split('\n').map(l => l.padEnd(w, '.').slice(0, w));
}

/** Draw a masked shape with outline, lit top, shaded bottom and 1px extrusion. */
function drawMask(ctx: CanvasRenderingContext2D, rows: string[], ox: number, oy: number, color: (ch: string) => string | undefined) {
  const H = rows.length, W = rows[0].length;
  const at = (x: number, y: number) => (y >= 0 && y < H && x >= 0 && x < W ? rows[y][x] : '.');
  const px = (x: number, y: number, c: string) => { ctx.fillStyle = c; ctx.fillRect(ox + x, oy + y, 1, 1); };
  // outline (incl. extrusion row)
  for (let y = -1; y <= H + 1; y++) for (let x = -1; x <= W; x++) {
    if (at(x, y) !== '.' || at(x, y - 1) !== '.') continue;
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => at(x + dx, y + dy) !== '.' || at(x + dx, y + dy - 1) !== '.');
    if (near) px(x, y, OUTLINE);
  }
  // extrusion (voxel depth)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const c = color(at(x, y)); if (c && at(x, y + 1) === '.') px(x, y + 1, shade(c, -0.55));
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const ch = at(x, y), c = color(ch); if (!c) continue;
    const top = at(x, y - 1) !== ch, bottom = at(x, y + 1) !== ch, left = at(x - 1, y) !== ch;
    px(x, y, top ? shade(c, 0.35) : bottom ? shade(c, -0.3) : left ? shade(c, 0.12) : c);
  }
}

Object.assign(S, NEW_SHAPES);
Object.assign(SYM, NEW_SYMS);
Object.assign(ITEM_ART, NEW_ITEM_ART);
Object.assign(SKILL_ART, NEW_SKILL_ART);
const cache = new Map<string, string>();
const canvas = () => { const c = document.createElement('canvas'); c.width = 16; c.height = 16; return c; };

export function itemSprite(id: string): string {
  const k = 'i:' + id;
  if (cache.has(k)) return cache.get(k)!;
  const [shape, pal] = ITEM_ART[id] ?? ['potion', ['#888']];
  const m = ITEMS.find(x => x.id === id);
  const st = m?.fx?.flatMap(f => (f.if ? [f.if] : []).concat(f.do.filter(a => a.k === 'st').map(a => (a as { s: keyof typeof STATUS_INFO }).s)))[0];
  const el = MOD_ELEM[id], tint = st ? (st === 'bleed' ? '#d0203a' : STATUS_INFO[st].color) : el && el !== 'guard' && el !== 'power' ? ELEM_COLOR[el] : undefined;
  const tile = kItemTile(shape, pal as (string | undefined)[], tint); // the effect's colour: its status, else its element
  const c = canvas(), ctx = c.getContext('2d')!;
  const rows = grid(S[shape], 12);
  if (!tile) drawMask(ctx, rows, 2, 1, ch => (ch === '.' ? undefined : pal['abcd'.indexOf(ch)] ?? pal[0]));
  const url = (tile ?? kSnap(c)).toDataURL();
  cache.set(k, url);
  return url;
}

/** Spell a skill teaches, if any. */
export function spellOf(id: string): string | undefined {
  const f = SKILLS.find(m => m.id === id)?.flags?.find(x => x.startsWith('sp:'));
  return f ? f.slice(3) : undefined;
}

/** Glow: soft halo around bright pixels, like Noita's spell icons. */
function glow(ctx: CanvasRenderingContext2D, rows: string[], ox: number, oy: number, col: string, hot: string) {
  const H = rows.length, W = rows[0].length;
  const at = (x: number, y: number) => (y >= 0 && y < H && x >= 0 && x < W ? rows[y][x] : '.');
  ctx.fillStyle = col;
  for (let y = -1; y <= H; y++) for (let x = -1; x <= W; x++) {
    if (at(x, y) !== '.') continue;
    let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (hot.includes(at(x + dx, y + dy))) n++;
    if (n) { ctx.globalAlpha = Math.min(0.6, 0.18 * n); ctx.fillRect(ox + x, oy + y, 1, 1); }
  }
  ctx.globalAlpha = 1;
}

function spellIcon(sp: string): string {
  const [mask, rk] = SPELL_ICON[sp] ?? ['bolt', 'arcane'];
  const ramp = RAMP[rk];
  const c = canvas(), ctx = c.getContext('2d')!;
  const rows = grid(SPELL_MASKS[mask], 16);
  while (rows.length < 16) rows.push('.'.repeat(16));
  glow(ctx, rows, 0, 0, ramp[2], '34');
  const rock: Record<string, string> = { k: '#3a2e2e', r: '#6a5a5a', l: '#9a8a8a' };
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const ch = rows[y][x]; if (ch === '.') continue;
    ctx.fillStyle = rock[ch] ?? ramp['1234'.indexOf(ch)] ?? ramp[1];
    ctx.fillRect(x, y, 1, 1);
  }
  return c.toDataURL();
}

function perkIcon(sym: string, col: string): string {
  const c = canvas(), ctx = c.getContext('2d')!;
  // round rune-stone badge with an element rim
  const disc = grid(`
....rrrrrr....
..rrddddddrr..
.rddddddddddr.
.rddddddddddr.
rddddddddddddr
rddddddddddddr
rddddddddddddr
rddddddddddddr
rddddddddddddr
rddddddddddddr
.rddddddddddr.
.rddddddddddr.
..rrddddddrr..
....rrrrrr....`, 14);
  for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) {
    const ch = disc[y][x]; if (ch === '.') continue;
    ctx.fillStyle = ch === 'r' ? (y < 7 ? shade(col, 0.15) : shade(col, -0.35)) : shade(col, -0.78);
    ctx.fillRect(1 + x, 1 + y, 1, 1);
  }
  if (SKILL_TILE[sym] !== undefined) { // a pack tile instead of the rune symbol, tinted to the skill's element
    const out = kSnap(c), o = out.getContext('2d')!;
    kSkillTile(o, sym, col);
    return out.toDataURL();
  }
  const rows = grid(SYM[sym] ?? SYM.star, 8);
  glow(ctx, rows, 4, 4, shade(col, 0.2), 'sh');
  for (let y = 0; y < rows.length; y++) for (let x = 0; x < 8; x++) {
    const ch = rows[y][x]; if (ch === '.') continue;
    const top = y === 0 || rows[y - 1][x] === '.';
    ctx.fillStyle = ch === 'h' ? '#ffffff' : top ? shade(col, 0.75) : shade(col, 0.45);
    ctx.fillRect(4 + x, 4 + y, 1, 1);
  }
  return kSnap(c).toDataURL();
}

export function skillSprite(id: string): string {
  const k = 's:' + id;
  if (cache.has(k)) return cache.get(k)!;
  const sp = spellOf(id);
  const [sym, col] = SKILL_ART[id] ?? ['star', SPC];
  const url = sp ? spellIcon(sp) : perkIcon(sym, col);
  cache.set(k, url);
  return url;
}

export function coinSprite(): string {
  if (cache.has('coin')) return cache.get('coin')!;
  const c = canvas(), ctx = c.getContext('2d')!;
  drawMask(ctx, grid(`
...aaaa...
..abbbba..
.abbccbba.
.abcbbbba.
.abbccbba.
.abbbbcba.
.abbccbba.
..abbbba..
...aaaa...`, 10), 3, 3, ch => ({ a: '#b07a1a', b: '#ffd84a', c: '#b07a1a' } as Record<string, string>)[ch]);
  const url = kSnap(c).toDataURL(); cache.set('coin', url); return url;
}
export function starSprite(): string {
  if (cache.has('star')) return cache.get('star')!;
  const c = canvas(), ctx = c.getContext('2d')!;
  drawMask(ctx, grid(`
.....a.....
....aaa....
....aaa....
aaaaaaaaaaa
.aaaaaaaaa.
..aaaaaaa..
..aaaaaaa..
.aaaa.aaaa.
.aa.....aa.`, 11), 2, 3, ch => (ch === 'a' ? '#c08aff' : undefined));
  const url = kSnap(c).toDataURL(); cache.set('star', url); return url;
}


/** A boon icon: an item shape in a gold-and-violet "upgrade" palette. */
export function shapeSprite(shape: string, key: string): string {
  const k = 'b:' + key;
  if (cache.has(k)) return cache.get(k)!;
  const pal = ['#ffd84a', '#b48aff', '#fff3a0', '#ff7ac0'];
  const c = canvas(), ctx = c.getContext('2d')!;
  drawMask(ctx, grid(S[shape] ?? S.gem, 12), 2, 1, ch => (ch === '.' ? undefined : pal['abcd'.indexOf(ch)] ?? pal[0]));
  const url = kSnap(c).toDataURL(); cache.set(k, url); return url;
}

/** Every class and monster has a pack sprite (kenney.ts caches them); unknown ids fall back to a stock one. */
export function classSprite(id: string, _color?: string, unarmed = false): string {
  return kClass(id, unarmed) ?? kClass('rogue', unarmed)!;
}
export function monsterSprite(name: string): string {
  return kMonster(name) ?? kMonster('rat')!;
}
