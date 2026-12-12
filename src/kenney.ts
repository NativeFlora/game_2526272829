// Kenney "Tiny Dungeon" skin (CC0); KTILES also holds Tiny Town, Farm and Ski (see KSTART). Heroes, monsters, weapons and the arena are built from its 16x16 tiles,
// recoloured per class; every other icon is snapped to the same 27-colour palette with its dark plum outline.
import { KPAL, KTILES } from './kenneydata';

export const INK = KPAL.A; // the pack's outline colour
type Map = Record<string, string>;
type Grid = { y: number; rows: string[] };

const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const hex = (r: number, g: number, b: number) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
const shade = (h: string, f: number) => { const [r, g, b] = rgb(h); return f >= 0 ? hex(r + (255 - r) * f, g + (255 - g) * f, b + (255 - b) * f) : hex(r * (1 + f), g * (1 + f), b * (1 + f)); };
/** A three-step ramp (light, mid, dark) from one colour. */
const ramp = (c: string): [string, string, string] => [shade(c, 0.3), c, shade(c, -0.35)];

/** While set, paint() leaves out each layer's outer outline (ink pixels touching transparency), so a figure's layers
 *  (body, weapon, hat, cape) merge into one shape; outlineAll() then draws a single outline around the result. */
let rimless = false, keepEdge = false; // keepEdge: a hat's ink along its own edge stays (the seam where it sits on the head)
function paint(ctx: CanvasRenderingContext2D, rows: string[] | string, ox: number, oy: number, map: Map = {}, flip = false, w = 16) {
  const s = typeof rows === 'string' ? rows : rows.join('');
  const W = typeof rows === 'string' ? w : rows[0].length, H = Math.ceil(s.length / W);
  const open = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H ? !keepEdge : s[y * W + x] === '.' || s[y * W + x] === undefined;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]; if (ch === '.') continue;
    if (rimless && ch === 'A') { const x = i % W, y = Math.floor(i / W); if (open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1)) continue; }
    const col = map[ch] ?? KPAL[ch]; if (!col || col === 'none') continue;
    const x = i % W, y = Math.floor(i / W);
    ctx.fillStyle = col; ctx.fillRect(ox + (flip ? W - 1 - x : x), oy + y, 1, 1);
  }
}
/** One ink outline around everything drawn on the canvas. */
function outlineAll(c: HTMLCanvasElement) {
  const ctx = c.getContext('2d')!, { width: w, height: h } = c, d = ctx.getImageData(0, 0, w, h).data;
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0;
  ctx.fillStyle = KPAL.A;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++)
    if (!solid(x, y) && (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1))) ctx.fillRect(x, y, 1, 1);
}
const canvas = (w = 24, h = 24) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// ---------- extra tiles drawn in the pack's style ----------
const EXTRA: Record<string, string[]> = {
  snake: [
    '................', '........AAAA....', '.......ALLLLA...', '......ALPELLLA..', '......ALLLLLLAM.', '.......APPLLAM..',
    '........ALLA....', '....AAAAALLA....', '...ALLLLLLPA....', '..ALPPPPLLA.....', '..ALA.AAAA......', '..ALLAAAAAAAA...',
    '...ALLLLLLLLLA..', '....APPPPPPPPA..', '.....AAAAAAAA...', '................'],
  bow: [
    '................', '..........AA....', '..........AHA...', '...........AHA..', '...........AWHA.', '...........AW.HA',
    '...........AW.HA', '...........AW.HA', '...........AW.HA', '...........AW.HA', '...........AWHA.', '...........AHA..',
    '..........AHA...', '..........AA....', '................', '................'],
  scythe: [
    '...AAAAAAAA.....', '...AHHDDDDBA....', '...AHHAAABDA....', '...AHHA..ABA....', '...AHHA...AA....', '...AHHA.........',
    '...AHHA.........', '...AHHA.........', '...AHHA.........', '...AHHA.........', '...AHHA.........', '...AHHA.........',
    '...AHHA.........', '...AHHA.........', '...AHHA.........', '...AAAA.........'],
  book: ['AAAAAA', 'AQQQWA', 'AQSQWA', 'AQQQWA', 'AAAAAA'],
  lantern: ['.AA.', 'AXXA', 'AZZA', 'AXXA', '.AA.'],
  lute: ['....AA', '...AHA', '..AHA.', 'AAHA..', 'AIIA..', 'AIIA..', '.AA...'],
  coin: ['.AAA.', 'AZXZA', 'AXZXA', 'AZXZA', '.AAA.'],
  claws: ['A.A.A', 'WAWAW', 'WAWAW', '.AAA.'],
  fist: ['.AAA.', 'AJJJA', 'AJNJA', '.AAA.'],
  flask: ['.AA.', '.AB.', 'ALLA', 'AUUA', '.AA.'],
  marotte: ['.AAA.', 'AMAZA', 'AJJJA', '.AHA.', '.AHA.', '.AHA.', '.AHA.', '..A..'],
};
/** Hats and headgear drawn over a base character (rows start at y, relative to the 16x16 tile). */
const HAT: Record<string, Grid> = {
  witch: { y: -4, rows: ['......AAA.......', '.....AQQQA......', '....AQQQQA......', '....AQQQQQA.....', '...AQQQQQQA.....', '.AAAAAAAAAAAAAA.', 'AQQQQQQQQQQQQQQA', '.AAAAAAAAAAAAAA.'] },
  halo: { y: -4, rows: ['................', '.....AAAAAA.....', '....AZZZZZZA....', '.....AAAAAA.....'] },
  wings: { y: 1, rows: [] }, // drawn behind (see BACK)
  valk: { y: 0, rows: ['....AAAAAAAA....', 'AA.ADDDDDDDDA.AA', 'AWAADBBBBBBDAAWA', '.AWADBBBBBBDAWA.', '..AAAAAAAAAAAA..'] },
  horns: { y: -2, rows: ['..AA........AA..', '.ACA........ACA.', '.ACCA......ACCA.', '..ACA......ACA..'] },
  ears: { y: 5, rows: ['AA............AA', 'APA..........APA', '.AA..........AA.'] },
  jester: { y: -2, rows: ['.AWA........AWA.', '..AMA......AZA..', '...AMMAAAAZZA...', '...AMMMMZZZZA...', '..AAAAAAAAAAAA..'] },
  tricorn: { y: 0, rows: ['....AAAAAAAA....', '..AAEEEEEEEEAA..', '.AEEEEEEEEEEEEA.', 'AEEEEZEEEEZEEEEA', '.AAAAAAAAAAAAAA.'] },
  turban: { y: -1, rows: ['.....AAAAAA.....', '...AAWWWWWWAA...', '..AWWMWWWWWWWA..', '..AWWWWWWWWWWA..', '...AAAAAAAAAA...'] },
  goggles: { y: 6, rows: ['..AAAAAAAAAA....', '..AVVAAAVVAA....'] },
  crown: { y: -2, rows: ['...A..A..A..A...', '..AZAAZAAZAAZA..', '..AZZZZZZZZZZA..', '..AAAAAAAAAAAA..'] },
  topknot: { y: -3, rows: ['......AAA.......', '.....AEEEA......', '......AAA.......'] },
  feather: { y: -3, rows: ['.........AA.....', '........AMMA....', '.......AMMA.....', '........AA......'] },
  antlers: { y: -3, rows: ['.A.A......A.A...', '.AHAA....AAHA...', '..AHHA..AHHA....', '...AA....AA.....'] },
  cap: { y: 0, rows: ['....AAAAAAAA....', '...AEEEEEEEEA...', '..AAAAAAAAAAAAA.'] },
  beak: { y: 8, rows: ['......AAAA......', '......ADDDA.....', '.......ADDDA....', '........AAA.....'] },
};
// Weapon tiles from the pack: [tile, dx, dy] — drawn with the grip at the character's right hand.
/** [tile or extra, dx, dy, recolour?, mirror?, behind?] (behind: big heads like hammers go behind the hero's head): mirror flips tiles drawn facing the body (the axe) so the edge points at the foe. */
const WPN: Record<string, [number | string, number, number, Map?, boolean?, boolean?]> = {
  sword: [105, 5, 0], dagger: [103, 5, 0], greatsword: [104, 5, 0], katana: [104, 5, 0, { D: '#e4edf9', B: '#c0cbdc' }],
  cutlass: [107, 5, 0], axe: [119, 5, 0, undefined, true], hammer: [117, 5, -2, undefined, false, true], mace: [117, 5, -2, { D: '#8b9bb4' }, false, true],
  staff: [130, 5, 0], wand: [129, 5, 0], totem: [130, 5, 0, { V: '#feae34', T: '#bd6c4a' }], spear: [131, 5, 0],
  scythe: [261, 9, 0, undefined, true], // Tiny Town's scythe, blade facing out
  bow: [250, 8, 1], book: ['book', 12, 9], lantern: ['lantern', 13, 9], lute: ['lute', 11, 7], coin: ['coin', 12, 10],
  claws: ['claws', 12, 11], marotte: ['marotte', 12, 5], fist: ['fist', 12, 11], flask: ['flask', 13, 9],
};

interface KSpec {
  t: number; map?: Map; hat?: string; hatMap?: Map; weapon?: string; back?: 'cape' | 'wings' | 'shield'; backCol?: string;
  /** A second tile drawn first at [dx, dy] (the centaur's cow body); the figure then keeps only its top `cut` rows, moved by [bdx, bdy]. */
  under?: [number | string, number, number, Map?]; cut?: number; bdx?: number; bdy?: number;
  /** Two-colour diamond motley over the clothes (the jester). */
  motley?: [string, string];
}
// Palette letters used for each base tile's clothes (light, mid, dark) and hair (light, dark).
const CLOTH: Record<number, [string, string, string?]> = { 84: ['S', 'Q'], 85: ['D', 'B'], 86: ['D', 'B'], 87: ['D', 'B', 'G'], 88: ['H', 'F'], 96: ['D', 'B', 'G'], 97: ['D', 'B', 'G'], 98: ['D', 'B', 'G'], 99: ['S', 'Q'], 100: ['N', 'F'], 111: ['D', 'B'], 112: ['L', 'P'] };
const HAIR: Record<number, [string, string]> = { 85: ['H', 'F'], 88: ['H', 'F'], 98: ['H', 'F'], 99: ['H', 'F'], 100: ['D', 'B'], 112: ['H', 'F'], 111: ['C', 'H'], 87: ['C', 'H'], 86: ['N', 'F'] };
const HAIRS: Record<string, [string, string]> = {
  black: ['#3a3448', '#262b44'], blonde: ['#fee761', '#feae34'], red: ['#e84537', '#763b36'], white: ['#e4edf9', '#aab7cc'], brown: ['#bd6c4a', '#763b36'],
  ginger: ['#feae34', '#bd6c4a'], dark: ['#763b36', '#3f2631'], green: ['#43e1b3', '#25956a'], blue: ['#75e3ff', '#0099db'], violet: ['#d176d0', '#9b4ca3'],
};
const skinOf = (c: string): Map => ({ J: c, N: shade(c, -0.15), C: shade(c, -0.05) });
function look(t: number, cloth?: string, hair?: string, skin?: string): Map {
  const m: Map = {};
  if (cloth && CLOTH[t]) { const [l, mi, d] = CLOTH[t], r = ramp(cloth); m[l] = r[0]; m[mi] = r[1]; if (d) m[d] = r[2]; }
  if (hair && HAIR[t]) { const [l, d] = HAIR[t], hc = HAIRS[hair] ?? [hair, shade(hair, -0.35)]; m[l] = hc[0]; m[d] = hc[1]; }
  if (skin) Object.assign(m, skinOf(skin));
  return m;
}

/** Class looks: base tile, outfit colour, hair, headgear and weapon. */
export const K_CLASS: Record<string, KSpec> = {
  knight: { t: 96, map: look(96, '#c0cbdc'), weapon: 'sword', back: 'shield' },
  rogue: { t: 99, map: look(99, '#25956a', '#3a3448'), weapon: 'dagger', back: 'cape', backCol: '#25956a' },
  mage: { t: 84, weapon: 'staff' },
  cleric: { t: 100, map: look(100, '#e4edf9', 'blonde'), weapon: 'mace', hat: 'halo' },
  ranger: { t: 112, weapon: 'bow' },
  berserker: { t: 87, map: look(87, '#8b9bb4'), weapon: 'axe' },
  monk: { t: 88, map: look(88, '#feae34', 'dark'), weapon: 'fist' },
  warlock: { t: 99, map: look(99, '#3a3448', 'violet'), weapon: 'book', back: 'cape', backCol: '#9b4ca3' },
  druid: { t: 99, map: look(99, '#25956a', 'brown'), hat: 'antlers', weapon: 'staff' },
  paladin: { t: 97, map: look(97, '#feae34'), weapon: 'hammer', back: 'shield' },
  necro: { t: 111, map: { ...look(111, '#52607c'), C: '#3a3448', H: '#262b44', J: '#c0cbdc', N: '#aab7cc' }, weapon: 'scythe' },
  bard: { t: 85, map: look(85, '#e84537', 'ginger'), hat: 'feather', weapon: 'lute', back: 'cape', backCol: '#e84537' },
  alchemist: { t: 100, map: look(100, '#25956a', 'brown'), hat: 'goggles', weapon: 'flask' },
  shaman: { t: 88, map: look(88, '#0099db', 'black'), weapon: 'totem' },
  samurai: { t: 98, map: look(98, '#e84537', 'black'), hat: 'topknot', weapon: 'katana' },
  gladiator: { t: 88, map: look(88, '#feae34', 'brown'), weapon: 'sword', back: 'shield' },
  witch: { t: 99, map: look(99, '#3a3448', 'red'), hat: 'witch', hatMap: { Q: '#3a3448' }, weapon: 'wand' },
  templar: { t: 97, map: look(97, '#e4edf9'), weapon: 'sword', back: 'cape', backCol: '#e84537' },
  pyro: { t: 99, map: look(99, '#e84537', 'ginger'), weapon: 'wand' },
  cryo: { t: 100, map: look(100, '#0099db', 'white'), weapon: 'staff' },
  pirate: { t: 86, map: look(86, '#3a3448'), hat: 'tricorn', weapon: 'cutlass' },
  valkyrie: { t: 99, map: look(99, '#8b9bb4', 'blonde'), hat: 'valk', weapon: 'spear', back: 'cape', backCol: '#0099db' },
  fallen: { t: 100, map: look(100, '#3a3448', 'black'), hat: 'halo', hatMap: { Z: '#aab7cc' }, weapon: 'greatsword', back: 'wings', backCol: '#52607c' },
  goblin: { t: 85, map: look(85, '#bd6c4a', 'dark', '#43e1b3'), hat: 'ears', hatMap: { P: '#43e1b3' }, weapon: 'dagger' },
  plague: { t: 111, map: { ...look(111, '#3a3448'), C: '#262b44', H: '#3f2631' }, hat: 'beak', weapon: 'lantern' },
  clock: { t: 98, map: look(98, '#cf8254', 'ginger'), hat: 'goggles', weapon: 'hammer' },
  vampire: { t: 99, map: look(99, '#e84537', 'black', '#e4edf9'), weapon: 'claws', back: 'cape', backCol: '#763b36' },
  ghost: { t: 100, map: look(100, '#75e3ff', 'white', '#e4edf9'), weapon: 'lantern' },
  lich: { t: 84, map: { ...skinOf('#e4edf9'), S: '#43e1b3', Q: '#25956a' }, weapon: 'staff' },
  merchant: { t: 86, map: look(86, '#feae34'), hat: 'turban', weapon: 'coin' },
  scholar: { t: 99, map: look(99, '#52607c', 'brown'), hat: 'cap', weapon: 'book' },
  dragonborn: { t: 98, map: look(98, '#e84537', 'red', '#cf8254'), hat: 'horns', weapon: 'greatsword' },
  jester: { t: 99, map: look(99, '#e84537', 'blonde'), hat: 'jester', weapon: 'marotte', motley: ['#e84537', '#feae34'] },
};

/** Recolour a whole tile into one colour's ramp, keeping each pixel's lightness (a chicken becomes a drake). */
function tone(t: number, color: string, keep = ''): Map {
  const m: Map = {};
  for (const ch of new Set(KTILES[t].replace(/\./g, ''))) {
    if (ch === 'A' || keep.includes(ch)) continue;
    const [r, g, b] = rgb(KPAL[ch]), l = (0.3 * r + 0.59 * g + 0.11 * b) / 255;
    m[ch] = l > 0.5 ? shade(color, (l - 0.5) * 1.1) : shade(color, (l - 0.5) * 1.3);
  }
  return m;
}
/** Tiny Farm's cow without its head (the centaur's rider takes its place). */
const HEADLESS_COW = [...KTILES[385]].map((ch, i) => ((i % 16) >= 7 && (i >> 4) <= 10 ? '.' : ch)).join('');
/** Monsters: base tile and recolour (they face left). */
export const K_MON: Record<string, KSpec | { extra: string; map?: Map }> = {
  rat: { t: 123 }, bat: { t: 120 }, kobold: { t: 108, map: tone(108, '#bd6c4a') }, // kobold: the pack's little ghost, recoloured red-brown
  jackal: { t: 124, map: { B: '#cf8254', D: '#eaa56c', G: '#763b36', a: '#e19a65' } },
  hobgoblin: { t: 474 }, // Tiny Ski's yeti
  'goblin shaman': { t: 111, map: { ...skinOf('#43e1b3'), D: '#9b4ca3', B: '#3a3448' }, weapon: 'totem' },
  goblin: { t: 85, map: look(85, '#bd6c4a', 'dark', '#43e1b3'), hat: 'ears', hatMap: { P: '#43e1b3' }, weapon: 'dagger' },
  snake: { extra: 'snake' },
  orc: { t: 87, map: { ...look(87, '#52607c'), ...skinOf('#25956a') }, weapon: 'axe' },
  skeleton: { t: 86, map: { ...skinOf('#e4edf9'), H: '#aab7cc', F: '#52607c', D: '#8b9bb4', B: '#52607c', E: '#262b44' }, weapon: 'sword' },
  zombie: { t: 85, map: look(85, '#52607c', 'dark', '#8bb488') },
  centaur: { t: 112, map: look(112, '#cf8254', 'dark'), weapon: 'spear', under: [HEADLESS_COW, 0, 0], cut: 11, bdx: 1, bdy: -2 }, // rider's top half on Tiny Farm's cow
  troll: { t: 109, map: skinOf('#43a0a0'), weapon: 'hammer' },
  wraith: { t: 121, map: { D: '#52607c', W: '#8b9bb4', B: '#262b44', a: '#5a6988' } },
  vampire: { t: 111, map: { ...skinOf('#e4edf9'), C: '#e84537', H: '#763b36', D: '#3a3448', B: '#262b44' }, weapon: 'claws' },
  drake: { t: 386, map: tone(386, '#43e1b3') }, // Tiny Farm's chicken, scaled green
  'goblin king': { t: 87, map: { ...skinOf('#43e1b3'), D: '#fee761', B: '#feae34', G: '#bd6c4a' }, hat: 'crown', weapon: 'mace' },
  ogre: { t: 109, map: skinOf('#eaa56c'), weapon: 'hammer' },
  xorn: { t: 110, map: { M: '#8b9bb4', O: '#c0cbdc', F: '#52607c' } },
  minotaur: { t: 109, map: skinOf('#bd6c4a'), hat: 'horns', weapon: 'axe' },
  lich: { t: 84, map: { ...skinOf('#e4edf9'), S: '#43e1b3', Q: '#25956a' }, hat: 'crown', weapon: 'staff' },
  dragon: { t: 386, map: tone(386, '#e84537') },
  // minions of the newer bosses
  spider: { t: 122 }, snowman: { t: 465 }, sporeling: { t: 161 }, yeti: { t: 476 },
  // newer bosses
  deathknight: { t: 96, map: { ...look(96, '#3a3448'), E: '#e84537' }, weapon: 'greatsword', back: 'cape', backCol: '#763b36' },
  'spider broodmother': { t: 122, map: tone(122, '#9b4ca3') },
  'ice king': { t: 84, map: { ...skinOf('#e4edf9'), S: '#75e3ff', Q: '#0099db' }, hat: 'crown', hatMap: { Z: '#e4edf9', X: '#75e3ff' }, weapon: 'staff' },
  'fungus hive': { t: 161, map: tone(161, '#b04ad0', 'K'), under: [161, -5, 1, tone(161, '#43e1b3', 'K')] }, // a cluster of caps
};

const BACKS: Record<string, Grid> = {
  cape: { y: 9, rows: ['.AAAAAAAAAAAAAA.', 'AXXA........AXXA', 'AXXA........AXXA', 'AXXA........AXXA', 'AXXXA......AXXXA', '.AAAA......AAAA.'] },
  wings: { y: 4, rows: ['AA............AA', 'AXA..........AXA', 'AXXA........AXXA', 'AXXXA......AXXXA', '.AXXA......AXXA.', '..AA........AA..'] },
};

function drawSpec(spec: KSpec | { extra: string; map?: Map }, flip: boolean): HTMLCanvasElement {
  rimless = true;
  try { const c = drawLayers(spec, flip); outlineAll(c); return c; } finally { rimless = false; }
}
function drawLayers(spec: KSpec | { extra: string; map?: Map }, flip: boolean): HTMLCanvasElement {
  const c = canvas(), ctx = c.getContext('2d')!;
  const fx = (x: number, w: number) => (flip ? 24 - x - w : x); // mirror whole placements for monsters
  if ('extra' in spec) { paint(ctx, EXTRA[spec.extra], fx(4, 16), 6, spec.map, flip); return c; }
  if (spec.under) paint(ctx, typeof spec.under[0] === 'string' ? spec.under[0] : KTILES[spec.under[0]], fx(4 + spec.under[1], 16), 6 + spec.under[2], spec.under[3], flip);
  const ox = 4 + (spec.bdx ?? 0), oy = 6 + (spec.bdy ?? 0); // the 16x16 body sits at the bottom middle of a 24x24 canvas
  const body = spec.cut ? KTILES[spec.t].slice(0, spec.cut * 16) : KTILES[spec.t];
  if (spec.back && BACKS[spec.back]) {
    const b = BACKS[spec.back], col = spec.backCol ?? '#8b9bb4';
    paint(ctx, b.rows, fx(ox, 16), oy + b.y, { X: col }, flip);
  }
  const weapon = (back: boolean) => {
    if (!spec.weapon || !WPN[spec.weapon]) return;
    const [src, dx, dy, m, mir, behind] = WPN[spec.weapon];
    if (!!behind !== back) return;
    const rows = typeof src === 'number' ? KTILES[src] : EXTRA[src];
    const w = typeof rows === 'string' ? 16 : rows[0].length;
    paint(ctx, rows, fx(ox + dx, w), oy + dy, m, flip !== !!mir, w);
    // the fist goes back over the grip, so the weapon sits in the hand
    if (typeof src === 'number' || src === 'scythe') {
      const body = KTILES[spec.t];
      for (let y = 11; y <= 13; y++) for (let x = 12; x <= 13; x++) {
        const ch = body[y * 16 + x]; if (ch === '.' || ch === 'A') continue;
        const col = spec.map?.[ch] ?? KPAL[ch]; if (!col || col === 'none') continue;
        ctx.fillStyle = col; ctx.fillRect(fx(ox + x, 1), oy + y, 1, 1);
      }
    }
  };
  weapon(true);
  if (spec.back === 'shield') paint(ctx, KTILES[102], fx(ox - 5, 16), oy + 3, {}, flip);
  paint(ctx, body, fx(ox, 16), oy, spec.map, flip);
  if (spec.motley && CLOTH[spec.t]) { // diamonds of two colours over every clothing pixel
    const cl = CLOTH[spec.t].filter(Boolean) as string[], [a, b] = spec.motley.map(ramp);
    for (let i = 0; i < body.length; i++) {
      const ch = body[i]; if (!cl.includes(ch)) continue;
      const x = i % 16, y = i >> 4, r = ((((x + y) >> 1) + ((x - y + 16) >> 1)) & 1) ? a : b, k = cl.indexOf(ch);
      ctx.fillStyle = r[Math.min(2, k)]; ctx.fillRect(fx(ox, 16) + (flip ? 15 - x : x), oy + y, 1, 1);
    }
  }
  if (spec.hat && HAT[spec.hat]) { const h = HAT[spec.hat]; keepEdge = true; paint(ctx, h.rows, fx(ox, 16), oy + h.y, spec.hatMap, flip); keepEdge = false; }
  weapon(false);
  return c;
}
const cache = new Map<string, string>();
/** A class's sprite; unarmed drops the weapon and shield (friendly folk between rooms). */
export function kClass(id: string, unarmed = false): string | undefined {
  const s0 = K_CLASS[id]; if (!s0) return undefined;
  const s = unarmed ? { ...s0, weapon: undefined, back: s0.back === 'shield' ? undefined : s0.back } : s0;
  const k = 'c:' + id + (unarmed ? ':u' : ''); if (!cache.has(k)) cache.set(k, drawSpec(s, false).toDataURL());
  return cache.get(k);
}
/** Friendly folk between rooms: plain Tiny Dungeon townsfolk, never armed. The base figure follows the NPC's
 *  calling, its clothes take the NPC's colour, and the hair and skin vary by name so no two look alike. */
const NPC_TILE: Record<string, number[]> = {
  mage: [84, 100], cleric: [100, 99], monk: [111, 88], ranger: [112, 85], knight: [97, 98], berserker: [87, 86], rogue: [99, 85], warlock: [86, 111],
};
const NPC_HAIR = ['black', 'blonde', 'red', 'white', 'brown', 'ginger', 'dark'];
const NPC_SKIN = ['#f7c282', '#e19a65', '#cf8254', '#bd6c4a', '#f4d6b0'];
export function kNpc(seed: string, role: string, color: string): string {
  const k = 'n:' + seed + role + color; if (cache.has(k)) return cache.get(k)!;
  let h = 0; for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pool = NPC_TILE[role] ?? [85, 99, 98, 86, 372, 373], t = pool[h % pool.length]; // 372-373: Tiny Farm's farmers
  const used = [...(CLOTH[t] ?? []), ...(HAIR[t] ?? [])], skinOk = !used.some(c => c === 'J' || c === 'N' || c === 'C');
  const map = look(t, color, NPC_HAIR[(h >>> 3) % NPC_HAIR.length], skinOk ? NPC_SKIN[(h >>> 6) % NPC_SKIN.length] : undefined);
  cache.set(k, drawSpec({ t, map }, false).toDataURL());
  return cache.get(k)!;
}
export function kMonster(name: string): string | undefined {
  const s = K_MON[name]; if (!s) return undefined;
  const k = 'm:' + name; if (!cache.has(k)) cache.set(k, drawSpec(s, true).toDataURL());
  return cache.get(k);
}

// ---------- items: pack tiles where one fits, everything else snapped to the pack palette ----------
// Tiny Dungeon 0-131, Tiny Town 132-263, Tiny Farm 264-395, Tiny Ski 396-527 (see KSTART).
const ITEM_TILE: Record<string, number> = {
  sword: 105, dagger: 103, knives: 103, rapier: 104, scimitar: 107, axe: 119, mace: 117, staff: 130, wand: 129, rod: 129, trident: 131,
  buckler: 102, tower: 102, shieldRound: 102, shieldSpike: 102,
  bow: 250, crossbow: 251, bomb: 237, scroll: 238, hook: 352, gem: 225, stone: 353, jar: 387, lunchbox: 239, drumstick: 389,
  mushroom: 161, herbs: 305, clover: 304, pepper: 308, bee: 226, slime: 108, batpet: 120, ghost: 121,
};
/** Skill symbols that a pack tile shows better: drawn on the skill's rune stone. */
export const SKILL_TILE: Record<string, number> = { shield: 102, blade: 105, dagger: 103, target: 227, coin: 225, barrel: 82, leaf: 304 };
const POTION_TILE = (c: string) => { const [r, g, b] = rgb(c); return r > g && r > b ? 115 : g > r && g >= b ? 114 : b > r && b > g ? 116 : 113; };
const mix = (a: string, b: string, f: number) => { const x = rgb(a), y = rgb(b); return hex(x[0] + (y[0] - x[0]) * f, x[1] + (y[1] - x[1]) * f, x[2] + (y[2] - x[2]) * f); };
/** Grey, steel and white pixels: the parts of a tile that take on an effect's colour. */
const metal = (h: string) => { const [r, g, b] = rgb(h), mx = Math.max(r, g, b), mn = Math.min(r, g, b); return h !== INK && mx > 90 && (mx - mn) / mx < 0.28; };
/** Tint a tile toward an effect colour: metal takes most of it (with spatters of pure colour, like blood on a bleed
 *  blade); tiles with no metal (a mushroom, a hive) shift their own colours part of the way instead. */
function tintTile(ctx: CanvasRenderingContext2D, t: number, tint: string, ox = 0, oy = 0) {
  const rows = KTILES[t];
  const chars = new Set(rows.replace(/\./g, ''));
  const steel = [...chars].filter(ch => metal(KPAL[ch]));
  const map: Map = {};
  if (steel.length) for (const k of steel) map[k] = mix(KPAL[k], tint, (rgb(KPAL[k]).reduce((a, b) => a + b) > 600) ? 0.4 : 0.6);
  else for (const k of chars) if (KPAL[k] !== INK) map[k] = mix(KPAL[k], tint, 0.4);
  paint(ctx, rows, ox, oy, map);
  if (!steel.length) return;
  let n = 0;
  for (let i = 0; i < 256; i++) {
    if (!steel.includes(rows[i])) continue;
    const x = i % 16, y = i >> 4;
    if ((x * 7 + y * 3 + n) % 5 === 0 && rows[i + 16] !== undefined) { ctx.fillStyle = shade(tint, -0.25); ctx.fillRect(ox + x, oy + y, 1, 1); if (steel.includes(rows[i + 16]) && y % 2) { ctx.fillRect(ox + x, oy + y + 1, 1, 1); n++; } }
  }
}
/** A pack tile for an item shape, tinted by its effect (status or element colour). Potions pick the bottle by colour. */
export function kItemTile(shape: string, pal: (string | undefined)[], tint?: string): HTMLCanvasElement | null {
  let t = ITEM_TILE[shape];
  const potion = t === undefined && ['potion', 'flask', 'elixir'].includes(shape);
  if (potion) t = POTION_TILE(pal[0] ?? '#888888');
  if (t === undefined) return null;
  const c = canvas(16, 16), ctx = c.getContext('2d')!;
  if (tint && !potion) tintTile(ctx, t, tint); else paint(ctx, KTILES[t], 0, 0);
  return c;
}
/** A pack tile drawn over a skill's rune stone (16x16 canvas, already holding the stone). */
export function kSkillTile(ctx: CanvasRenderingContext2D, sym: string, tint: string): boolean {
  const t = SKILL_TILE[sym]; if (t === undefined) return false;
  tintTile(ctx, t, tint);
  return true;
}
const PAL_RGB = Object.entries(KPAL).filter(([k]) => /^[A-Za]$/.test(k)).map(([, v]) => rgb(v)); // Tiny Dungeon's 27 colours
/** Snap a sprite to the pack's palette and give it the pack's 1px plum outline. */
export function kSnap(src: HTMLCanvasElement): HTMLCanvasElement {
  const w = src.width, h = src.height, d = src.getContext('2d')!.getImageData(0, 0, w, h);
  const out = canvas(w, h), o = out.getContext('2d')!, od = o.createImageData(w, h);
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d.data[(y * w + x) * 4 + 3] > 40;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (solid(x, y)) {
      const [r, g, b] = [d.data[i], d.data[i + 1], d.data[i + 2]];
      let best = PAL_RGB[0], bd = 1e9;
      for (const p of PAL_RGB) { const dd = (p[0] - r) ** 2 * 0.3 + (p[1] - g) ** 2 * 0.59 + (p[2] - b) ** 2 * 0.11; if (dd < bd) { bd = dd; best = p; } }
      if (r + g + b < 120) best = rgb(INK); // near-black lines become the plum ink
      od.data.set([best[0], best[1], best[2], 255], i);
    } else if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) {
      od.data.set([...rgb(INK), 255], i);
    }
  }
  o.putImageData(od, 0, 0);
  return out;
}

// ---------- backdrops ----------
/** A tiled image (data URL) from a grid of tile numbers, drawn at 1x; CSS scales it up pixelated. */
export function kTiles(grid: number[][], map: Map = {}): string {
  const c = canvas(grid[0].length * 16, grid.length * 16), ctx = c.getContext('2d')!;
  grid.forEach((row, y) => row.forEach((t, x) => { if (t >= 0) paint(ctx, KTILES[t], x * 16, y * 16, map); }));
  return c.toDataURL();
}
/** Arena: a wall band with a window and banner over a dusty floor. */
export function kArena(): string {
  const W = 24, H = 7;
  const g: number[][] = [];
  for (let y = 0; y < H; y++) g.push(Array.from({ length: W }, (_, x) => {
    if (y === 0) return 40;
    if (y === 1) return x % 8 === 3 ? 28 : x % 8 === 7 ? 29 : 40;
    const r = (x * 7 + y * 13) % 17;
    return r === 0 ? 49 : r === 5 ? 42 : 48;
  }));
  return kTiles(g);
}
export const kWall = () => kTiles([[40, 40], [40, 40]], {});
