// Compact replays. A run is fully set by its day (the seed), its class and the player's decisions, so a replay
// stores only those: every decision is an index into the menu the sim offers at that moment (the day's shop, the
// stranger's offers, the reward choice, one more level or not, fight or retire, rise or not). The sim is replayed
// while packing and unpacking, so each index takes only the bits its own menu needs (mixed radix into one big
// integer), and nothing the sim can work out (prices, offers, fights, scores) is stored. Typically ~10-40 bytes.
import { DAILY_ROOMS } from './data';
import { newRun, buy, npcBuy, fight, choose, rise, canRise, canLevel, levelUp, nextLevelCost, Build, Choice } from './sim';

const EPOCH = Date.UTC(2020, 0, 1);
const DAYS = 1 << 16; // 2020 to 2199
const REWARDS: Choice[] = ['loot', 'purse', 'heal'];
const MAX_STAGES = 400;

export interface Decisions { d: string; c: string; s: Build[]; ch: Choice[]; x: 0 | 1 }

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function toB64(v: bigint): string {
  let out = '';
  do { out = B64[Number(v & 63n)] + out; v >>= 6n; } while (v > 0n);
  return out;
}
function fromB64(s: string): bigint {
  let v = 0n;
  for (const ch of s) { const k = B64.indexOf(ch); if (k < 0) throw new Error('bad char'); v = (v << 6n) | BigInt(k); }
  return v;
}

/** Walk a run's decisions. `pick(radix, value?)` writes a symbol when packing (value given) and reads one when unpacking.
 *  Both directions run the same code, so they can't drift apart. */
function walk(pick: (radix: number, value?: number) => number, src?: Decisions): Decisions {
  const day = pick(DAYS, src ? Math.round((Date.parse(src.d) - EPOCH) / 864e5) : undefined);
  if (day < 0 || day >= DAYS) throw new Error('date out of range');
  const date = new Date(EPOCH + day * 864e5).toISOString().slice(0, 10);
  const probe = newRun(date);
  const ci = pick(probe.day.classes.length, src ? probe.day.classes.findIndex(c => c.id === src.c) : undefined);
  if (ci < 0) throw new Error('class not offered');
  const cls = probe.day.classes[ci].id;
  const run = newRun(date, cls);
  const stages: Build[] = [], choices: Choice[] = [];
  let dead = false;
  /** An ordered list of picks from a menu; the extra last symbol ends the list. */
  const list = <T>(menu: T[], want: T[] | undefined, take: (x: T) => void): T[] => {
    const out: T[] = [];
    for (let k = 0; k <= menu.length; k++) {
      const i = pick(menu.length + 1, want ? (k < want.length ? menu.indexOf(want[k]) : menu.length) : undefined);
      if (i < 0) throw new Error('not on the menu');
      if (i === menu.length) break;
      out.push(menu[i]); take(menu[i]);
    }
    return out;
  };
  for (let i = 0; i < MAX_STAGES; i++) {
    const want = src?.s[i];
    if (src && !want) throw new Error('stages end early');
    const st: Build = { items: [], skills: [] };
    if (run.room === 0) {
      const sh = run.day.shop;
      st.items = list(sh.items.map(m => m.id), want?.items, id => buy(run, id));
      st.skills = list(sh.skills.map(m => m.id), want?.skills, id => buy(run, id));
    } else {
      st.npc = list(run.offers.map(o => o.key), want ? want.npc ?? [] : undefined, k => npcBuy(run, k));
    }
    let lv = 0;
    while (canLevel(run) && run.xp >= nextLevelCost(run)) {
      if (!pick(2, src ? +(lv < (want!.lv ?? 0)) : undefined)) break;
      levelUp(run, false); lv++;
    }
    if (src && lv !== (want!.lv ?? 0)) throw new Error('levels');
    if (lv) st.lv = lv;
    stages.push(st);
    // retire here (only at a stranger), or fight
    if (run.room > 0 && pick(2, src ? +(i === src.ch.length && !src.x) : undefined)) break;
    fight(run, false);
    if (run.dead) {
      if (canRise(run) && pick(2, src ? +(src.ch[i] === 'rise') : undefined)) { rise(run); choices.push('rise'); continue; }
      dead = true; break;
    }
    let c: Choice = 'all';
    if (run.room % DAILY_ROOMS !== 0) c = REWARDS[pick(3, src ? REWARDS.indexOf(src.ch[i]) : undefined)];
    if (!c) throw new Error('reward');
    choose(run, c); choices.push(c);
  }
  return { d: date, c: cls, s: stages, ch: choices, x: dead ? 1 : 0 };
}

/** Pack a run's decisions. Throws if they don't fit (an old 'skip' reward, or a purchase off the menu). */
export function packReplay(src: Decisions): string {
  const syms: [number, number][] = [];
  const back = walk((r, v) => { if (v === undefined || v < 0 || v >= r) throw new Error('bad symbol'); syms.push([v, r]); return v; }, src);
  if (norm(back) !== norm(src)) throw new Error('does not round-trip');
  let v = 0n;
  for (let k = syms.length - 1; k >= 0; k--) v = v * BigInt(syms[k][1]) + BigInt(syms[k][0]);
  return toB64(v);
}
export function unpackReplay(code: string): Decisions {
  let v = fromB64(code);
  return walk(r => { const R = BigInt(r), s = Number(v % R); v /= R; return s; });
}
/** Stages compared field by field, ignoring empty lists and zero levels. */
function norm(s: Decisions): string {
  return JSON.stringify({ d: s.d, c: s.c, ch: s.ch, x: s.x ? 1 : 0, s: s.s.map(b => [b.items ?? [], b.skills ?? [], b.npc ?? [], b.lv ?? 0]) });
}
