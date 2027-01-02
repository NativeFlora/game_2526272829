import { REACT_COLOR, BOSS_HEX, CLASSES, Stats, SKILLS, spellMp, ABILITY_DESC, DAILY_ROOMS, HERO_NAMES, SPELLS, STATUS_INFO, REACTIONS, Status, HeroClass, ITEMS, SCORE, Mod, counter, THEMES, purse } from './data';
import {
  day as makeDay, newRun, buy, sell, fight, rotationOf, npcBuy, npcOf, withClass, choose, lootFor, lootOwned, finalScore, replay, heroStats, hpOf, mpOf, roomFoes, modById, levelUp, levelOf, nextLevelCost, canLevel, MAX_LEVEL, costOf, resume, Save,
  canRise, rise, stageOf, lifeStart, dailyCut,
  Run, Ev, Foe, Choice, Build, PvpResult, FOE_SPELLS, foeSpellFor, FoeSpell,
} from './sim';
import { exchanges } from './exchanges';
import { captionFor, moodOf } from './captions';
import { utcDate } from './rng';
import { badName, cleanName } from './names';
import { synergy } from './synergy';
import { MOD_ELEM, ELEM_COLOR, PETS } from './content';
import { spellOf, itemSprite, skillSprite, coinSprite, starSprite, classSprite, monsterSprite, shapeSprite, kNpc } from './sprites';
import { boonIcon, levelText, Offer } from './npc';
import { boardDb, boardUid, uploadReplay, fetchReplay, openedCode, shareBase } from './board';
import { packReplay, unpackReplay } from './replaycode';
import { vsPlay, vsNeed, VsMatchPlay, VsSide, VS_ROUNDS, VS_WINS } from './duel';
import { VsLink, VsState, VsPlayer, hostMatch, vsOnline } from './vsnet';

import { kArena, kWall } from './kenney';
import { homeScene, startWalkers } from './home';
import { spellBeam, retaliate, spellRamp } from './fx';
import { sfx as rawSfx, Sfx, startReel, reelRestart, reelLine, reelDropIn, renderReel, unlock, setVolume, setMuted, setBattle, audioState, gridDelay, setGrid, mumble } from './audio';
/** Sound: in battle it lands on the music's beat grid; quiet while a battle is being skipped (bar the final beat). */
const sfx = (k: Sfx) => { const b = mode === 'battle'; if (director && skip) return; if (!(b && skip) || k === 'clear' || k === 'death') rawSfx(k, b && !skip); };
// Kenney Tiny Dungeon backdrops, painted once and handed to the stylesheet.
// Not needed while the home field covers the page, so painted after the first frame (or on leaving home, if sooner).
let backdrops = false;
let backdropsReady: Promise<unknown> = Promise.resolve();
/** Paint the pack backdrops and decode them, so the first frame that shows them doesn't have to. */
function paintBackdrops() {
  if (backdrops) return; backdrops = true;
  const urls = [kArena(), kWall()], r = document.documentElement.style;
  r.setProperty('--k-arena', `url(${urls[0]})`); r.setProperty('--k-wall', `url(${urls[1]})`);
  backdropsReady = Promise.all(urls.map(u => { const i = new Image(); i.src = u; return i.decode().catch(() => {}); }));
}
const screen = document.getElementById('screen') as HTMLDivElement;
const ui = document.getElementById('ui') as HTMLDivElement;
const DATE = new URLSearchParams(location.search).get('date') ?? utcDate();

// ---------- persistence ----------
const mem: Record<string, string> = {};
let boardRaw = "", boardParsed: Entry[] = [];
let booted = false; // set once the boot code has run: until then nothing below the home field is drawn
const ls = {
  get(k: string): string | null { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
  set(k: string, v: string) { mem[k] = v; try { localStorage.setItem(k, v); } catch {} },
};
interface Entry {
  name: string; date: string; cls: string; score: number; rooms: number; dead: boolean; killer: string; daily?: number;
  stages: Build[]; choices: Choice[]; at: number; ranked?: boolean; mine?: boolean; shared?: boolean;
}
const store = {
  get name() {
    const saved = ls.get('dungeio:name'); if (saved) return saved;
    const n = HERO_NAMES[Math.floor(Math.random() * HERO_NAMES.length)]; ls.set('dungeio:name', n); return n;
  },
  set name(v: string) { ls.set('dungeio:name', v); },
  board(): Entry[] { const raw = ls.get('dungeio:board:' + DATE) ?? '[]'; if (raw !== boardRaw) { boardRaw = raw; try { boardParsed = JSON.parse(raw); } catch { boardParsed = []; } } return boardParsed; },
  save(e: Entry) { const b = this.board(); b.push(e); ls.set('dungeio:board:' + DATE, JSON.stringify(b)); },
};

// ---------- autosave: the run in progress, saved after every cleared room ----------
// Kept as a cookie (mirrored in localStorage, since file:// pages have no cookies). It holds only the day, class,
// purchases and choices: the deterministic sim rebuilds everything else. Starting a new daily run while a save
// exists submits the saved run as it stands, so quitting and retrying never dodges a bad room.
const SAVE_KEY = 'dungeio_save';
function readSave(): Save | null {
  let raw: string | null = null;
  try { const m = document.cookie.match(new RegExp(`(?:^|; )${SAVE_KEY}=([^;]*)`)); if (m) raw = decodeURIComponent(m[1]); } catch {}
  raw ??= ls.get(SAVE_KEY);
  try { const sv = raw ? JSON.parse(raw) as Save : null; return sv && sv.v === 1 && sv.date === DATE ? sv : null; } catch { return null; }
}
function writeSave() {
  if (inVs()) { vsPersist(); return; }
  if (isRandom() || watching || run.dead || (run.room === 0 && !run.choices.length)) return;
  const sv: Save = { v: 1, date: DATE, cls: run.cls, name, stages: run.stages, choices: run.choices, pending: run.pending || undefined, lvPending: run.lvPending || undefined, infinite: infinite || undefined };
  const raw = JSON.stringify(sv);
  try { document.cookie = `${SAVE_KEY}=${encodeURIComponent(raw)}; max-age=${2 * 86400}; path=/; SameSite=Lax`; } catch {}
  ls.set(SAVE_KEY, raw);
}
function clearSave() {
  try { document.cookie = `${SAVE_KEY}=; max-age=0; path=/; SameSite=Lax`; } catch {}
  ls.set(SAVE_KEY, '');
}
/** Pick the saved run back up where it was: its reward screen, or the stranger after it. */
function resumeSave(): boolean {
  const sv = readSave(); if (!sv) return false;
  const r = resume(sv);
  if (typeof r === 'string') { clearSave(); return false; }
  speed = 1; runDate = DATE; run = r; name = sv.name; infinite = !!sv.infinite; view = { run, name }; cursor = 0; hover = ''; say = '';
  mode = run.pending ? 'choice' : run.room === 0 ? 'shop' : run.room === DAILY_ROOMS && !infinite ? 'victory' : 'npc';
  render(); return true;
}
/** Before a new run overrides today's ranked save: say what happens and let them back out. */
function warnOverride() {
  const sv = readSave()!; document.getElementById('warn')?.remove();
  const el = document.createElement('div'); el.id = 'warn'; el.className = 'warn-wrap';
  el.innerHTML = `<div class="warn card" role="dialog" aria-modal="true" aria-labelledby="warn-h"><h2 id="warn-h">Submit your daily run?</h2>
    <p>You have a run in progress (room ${sv.choices.length - lifeStart(sv.choices) + 1}). Starting a new run ends it and submits it as today's ranked score. Every run after that is practice.</p>
    <div class="btns"><button class="primary" data-act="warnno">Keep delving</button><button data-act="warnyes">Submit and start new</button></div></div>`;
  ui.appendChild(el); (el.querySelector('[data-act="warnno"]') as HTMLButtonElement).focus();
}
/** A new daily run while a save exists: the saved run is scored and submitted as it stands. */
function submitSave() {
  const sv = readSave(); if (!sv) return;
  clearSave();
  const r = resume(sv); if (typeof r === 'string') return;
  if (r.pending) choose(r, 'skip'); // an unpicked reward is forfeited: the run is scored as it stood
  const ranked = !store.board().some(e => e.ranked);
  const e: Entry = { name: sv.name, date: DATE, cls: r.cls, score: finalScore(r).total, rooms: r.room, dead: false, killer: '', stages: r.stages, choices: r.choices, at: Date.now(), ranked };
  store.save(e);
  if (ranked) submitShared(e);
}

// Shared daily board (artifact db): one doc per player, runs/<uid>, holding their ranked run of the day.
let db: any = null, uid: string | null = null;
let shared: Entry[] = [];
let sharedState: 'off' | 'loading' | 'ok' = 'off';
async function connect() {
  const c = (window as any).claude;
  if (!c?.use) {
    // Hosted off-Claude (e.g. GitHub Pages): the board Worker stands in for the artifact db.
    const f = boardDb();
    if (!f) return;
    db = f; uid = boardUid();
    await loadShared();
    return;
  }
  try {
    const [d, u] = await Promise.all([c.use('db'), c.use('user')]);
    if (!d) return;
    db = d;
    uid = u ? await u.id() : null;
    await loadShared();
  } catch { db = null; }
}
/** Re-simulate an entry and keep it only if its claimed score is real. */
/** Score at the end of the 5 daily rooms (or at death inside them). Infinite runs are re-simulated up to room 5. */
const dailyMemo = new Map<string, number>();
function withDaily(e: Entry): Entry {
  if (e.daily !== undefined) return e;
  const mk = `${e.date}|${e.cls}|${e.at}|${e.score}|${e.choices.length}`, known = dailyMemo.get(mk);
  if (known !== undefined) return { ...e, daily: known };
  const out = dailyOf(e); dailyMemo.set(mk, out.daily!); return out;
}
/** Re-simulating an infinite run back to room 5 is a full replay, so withDaily remembers each answer. */
function dailyOf(e: Entry): Entry {
  const cut = dailyCut(e.choices);
  if (e.rooms < DAILY_ROOMS || (e.rooms === DAILY_ROOMS && !e.dead && e.choices.length <= cut)) return { ...e, daily: e.score };
  const r = replay(e.date, e.cls, e.stages.slice(0, cut), e.choices.slice(0, cut), true);
  return { ...e, daily: typeof r === 'string' ? e.score : finalScore(r).total };
}
const verifiedMemo = new Map<string, Entry | null>();
/** Each shared run is replayed once per page load, not on every board refresh. */
function verified(e: any): Entry | null {
  const k = JSON.stringify(e);
  if (!verifiedMemo.has(k)) verifiedMemo.set(k, verify(e));
  return verifiedMemo.get(k)!;
}
function verify(e: any): Entry | null {
  try {
    if (!e || e.date !== DATE || !Array.isArray(e.stages) || !Array.isArray(e.choices)) return null;
    const r = replay(DATE, String(e.cls), e.stages, e.choices, !e.dead);
    if (typeof r === 'string' || r.dead !== !!e.dead || finalScore(r).total !== e.score) return null;
    return withDaily({ ...e, name: cleanName(e.name), rooms: r.room, killer: r.killer });
  } catch { return null; }
}
async function loadShared() {
  if (!db) return;
  sharedState = 'loading';
  try {
    const snap = await db.collection('runs').where('date', '==', DATE).get();
    shared = snap.docs.map((d: any) => verified(d.data())).filter(Boolean).map((e: Entry) => ({ ...e, shared: true }));
    sharedState = 'ok';
  } catch { sharedState = 'off'; }
  if (mode === 'end' || mode === 'title') render();
}
async function submitShared(e: Entry) {
  if (!db || !uid) return;
  try {
    const ref = db.collection('runs').doc(uid);
    const cur = await ref.get();
    if (cur.exists && cur.data()?.date === DATE) return; // one ranked run per player per day
    await ref.set({ name: e.name, date: e.date, cls: e.cls, score: e.score, rooms: e.rooms, dead: e.dead, stages: e.stages, choices: e.choices, at: e.at });
    await loadShared();
  } catch {}
}
function boardEntries(): Entry[] {
  const local = store.board().map(e => withDaily({ ...e, mine: true }));
  const all = [...shared];
  for (const e of local) if (!all.some(x => x.at === e.at && x.score === e.score)) all.push(e);
  const key = (e: Entry) => (showInfinite ? e.score : e.daily ?? e.score);
  const mineOf = (e: Entry) => e.mine || local.some(x => x.at === e.at && x.score === e.score);
  return all.filter(e => showOthers || mineOf(e)).filter(e => !(hidePractice && e.ranked === false)).filter(e => !showInfinite || e.rooms > DAILY_ROOMS || (e.rooms === DAILY_ROOMS && e.dead)).sort((a, b) => key(b) - key(a));
}
let showInfinite = false;
const boardToggles = () => `<label class="infbox"><input type="checkbox" data-act="others" ${showOthers ? 'checked' : ''}> Show other players' runs</label><label class="infbox"><input type="checkbox" data-act="hideprac" ${hidePractice ? 'checked' : ''}> Hide my practice runs</label><label class="infbox"><input type="checkbox" data-act="infboard" ${showInfinite ? 'checked' : ''}> Show infinite-mode scores</label>`;
let tipMode = 0;
/** Board view toggles. Every visit starts on the standard view: everyone's ranked daily scores. */
let hidePractice = true;
let showOthers = true;
/** Today's ranked run from this browser, if it's been played. */
function myDaily(): Entry | null { const e = store.board().find(x => x.ranked); return e ? withDaily({ ...e, mine: true }) : null; }
const boardKey = (e: Entry) => (showInfinite ? e.score : e.daily ?? e.score);
/** Rank (1 = best) and percentile (share of other runs you beat) of a run on the current board. */
function placing(e: Entry, board: Entry[]) {
  const i = board.findIndex(x => x.at === e.at && x.score === e.score);
  const others = board.filter(x => x.ranked !== false && !(x.at === e.at && x.score === e.score)); // practice runs don't count
  const k = boardKey(e), n = others.length + 1;
  const rank = 1 + others.filter(x => boardKey(x) > k).length;
  const atLeast = others.filter(x => boardKey(x) <= k).length;
  return { on: i >= 0, rank, n, pct: others.length ? Math.round((atLeast / others.length) * 100) : 100 };
}
function boardRows(board: Entry[], limit: number, hi?: Entry) {
  return `<ol class="board">${board.slice(0, limit).map((e, i) => { const daily = !showInfinite, sc = daily ? e.daily ?? e.score : e.score, rooms = daily ? Math.min(e.rooms, DAILY_ROOMS) : e.rooms, died = daily ? e.dead && e.rooms < DAILY_ROOMS : e.dead;
    const me = hi ? e.at === hi.at && e.score === hi.score : e.at === lastAt;
    const sel = picked && e.at === picked.at && e.score === picked.score;
    return `<li class="${me ? 'me' : ''}${sel ? ' sel' : ''}"><span class="btag" data-act="sel:${i}"><span class="bname">${h(e.name)}<em>${h(CLASSES.find(c => c.id === e.cls)?.name ?? '')}</em></span><span class="mute">${died ? `died in room ${rooms + 1}` : `cleared room ${rooms}`}${e.ranked === false ? ' · practice' : ''}</span></span><b>${sc.toLocaleString()}</b><button class="watchbtn" data-act="watchi:${i}" data-tip="Watch this run">▶</button></li>`; }).join('') || `<li class="empty"><span class="mute">${showInfinite ? 'No infinite runs yet.' : 'No runs yet.'}</span></li>`}</ol>`;
}
function htmlBoard() {
  const board = boardEntries(), me = myDaily();
  const sel = (picked && board.find(x => x.at === picked!.at && x.score === picked!.score)) || me || board[0] || null;
  const pl = sel ? placing(sel, board) : null;
  const sc = sel ? boardKey(sel) : 0;
  const mine = !!sel && !!me && sel.at === me.at && sel.score === me.score;
  const cls = sel ? CLASSES.find(c => c.id === sel.cls) : undefined;
  return `
  <section class="hero-band res-head"><div><h1>Results</h1><p class="lede">${DATE} · ${!me ? 'the board opens once your daily run is done' : sharedState === 'ok' ? 'everyone who played today' : 'runs from this browser'}${me && sharedState === 'loading' ? ' (loading…)' : ''}</p></div><button class="primary" data-act="menu">Back</button></section>
  <section class="results${me ? '' : ' solo'}">
    <div class="res-left">${me ? `
    <div class="card"><h2>${mine ? 'Your daily run' : sel ? 'Selected run' : 'Your daily run'}</h2>${sel && pl ? `
      <div class="hero-row">${img(classSprite(sel.cls, cls?.color ?? "#888"), 'px big char')}<div><b>${h(sel.name)}</b> <span class="mute">${h(cls?.name ?? '')}</span>${sel.ranked === false ? ' <span class="mute small">(practice)</span>' : ''}
        <div class="mute runline">${sel.rooms >= DAILY_ROOMS && !(sel.dead && sel.rooms === DAILY_ROOMS) ? `Cleared room ${DAILY_ROOMS}` : `Died in room ${Math.min(sel.rooms, DAILY_ROOMS - 1) + 1}`}${sel.rooms > DAILY_ROOMS ? `, then reached room ${sel.rooms + (sel.dead ? 1 : 0)} in infinite mode` : ''}</div></div></div>
      <div class="place"><div><span>Class</span><b class="clsname" style="color:${cls?.color ?? '#ccc'}">${h(cls?.name ?? '?')}</b></div><div><span>Score</span><b>${sc.toLocaleString()}</b></div><div><span>Rank</span><b>${pl.rank} / ${pl.n}</b></div></div>
      <p class="mute small">${pl.n > 1 ? `${mine ? 'You' : h(sel.name)} scored at least as high as ${pl.pct}% of the other ranked runs on today's ${showInfinite ? 'infinite' : 'daily'} board.` : 'Nobody else is on the board yet.'}</p>
      ${pl.on ? '' : '<p class="mute small">This run isn\'t on this board (no infinite rooms).</p>'}
      <button class="primary" data-act="watchsel">Watch this run</button>` : '<p class="mute">Finish today\'s ranked run to see where you place.</p>'}
    </div>
    ` : ''}${htmlReplays(me ? sel : null)}</div>
    ${me ? `
    <div class="card scores"><h2>${showInfinite ? 'Infinite scores' : 'Daily scores'}</h2>
      ${boardToggles()}
      <div class="board-scroll">${boardRows(board, 100, me ?? undefined)}</div>
      <p class="mute small">Tap a name to see the run, or ▶ to watch it. Click the arena or press Space to pause.</p>
    </div>
    ` : ''}
  </section>`;
}
// ---------- replays: a run's day, class, name, purchases and choices. Shared as short links (dunge.io/<code>),
// kept in this browser as text; older replay files can still be loaded. ----------
const REPLAY_TAG = 'DUNGEIO-REPLAY-1:', PACKED_TAG = 'DUNGEIO-REPLAY-2:';
const replayData = (e: Entry) => ({ d: e.date, c: e.cls, n: e.name, s: e.stages, ch: e.choices, x: (e.dead ? 1 : 0) as 0 | 1 });
/** A run's decisions packed into a few characters (src/replaycode.ts), or null for the odd old run that won't pack. */
function packed(e: Entry): string | null { try { return packReplay(replayData(e)); } catch { return null; } }
/** A replay as text, for this browser's list: `DUNGEIO-REPLAY-2:<packed>:<name>`, or the old JSON form if it won't pack. */
function encodeReplay(e: Entry): string {
  const p = packed(e);
  if (p) return `${PACKED_TAG}${p}:${e.name}`;
  const bytes = new TextEncoder().encode(JSON.stringify(replayData(e)));
  let bin = ''; bytes.forEach(b => { bin += String.fromCharCode(b); });
  return REPLAY_TAG + btoa(bin);
}
const decoded = new Map<string, Entry | string>();
/** Read a replay file back and re-run it through the sim: the score shown is what the run really scores. */
function decodeReplay(text: string): Entry | string {
  const t = text.trim();
  if (decoded.has(t)) return decoded.get(t)!;
  let out: Entry | string;
  try {
    if (t.startsWith(PACKED_TAG)) { const b = t.slice(PACKED_TAG.length), i = b.indexOf(':'); return remember(t, replayEntry({ ...unpackReplay(b.slice(0, i)), n: b.slice(i + 1) })); }
    if (!t.startsWith(REPLAY_TAG)) throw new Error('tag');
    out = replayEntry(JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(t.slice(REPLAY_TAG.length).replace(/\s+/g, '')), c => c.charCodeAt(0)))));
  } catch { out = "That isn't a dunge.io replay file."; }
  return remember(t, out);
}
function remember(t: string, out: Entry | string) { decoded.set(t, out); return out; }
function replayEntry(o: any): Entry | string {
  const r = replay(String(o.d), String(o.c), o.s, o.ch, !o.x);
  return typeof r === 'string' ? `That replay doesn't check out (${r}).`
    : { name: cleanName(o.n), date: String(o.d), cls: String(o.c), score: finalScore(r).total, rooms: r.room, dead: r.dead, killer: r.killer, stages: o.s, choices: o.ch, at: 0, ranked: false };
}
/** Share a replay: upload it (it never joins a board), then hand over its short link: the share sheet on phones,
 *  the clipboard elsewhere. The link also shows beside the button, to copy by hand if the clipboard is blocked. */
const shareLinks = new Map<string, string>();
async function shareReplay(e: Entry, btn: HTMLElement | null) {
  const label = btn?.textContent ?? '';
  const say = (t: string, link = '') => {
    if (!btn?.isConnected) return;
    let out = btn.closest('.card')?.querySelector<HTMLElement>('#rmsg') ?? btn.parentElement!.querySelector<HTMLElement>('.sharelink');
    if (!out) { out = document.createElement('span'); out.className = 'sharelink small'; btn.insertAdjacentElement('afterend', out); }
    out.innerHTML = link ? `${h(t)} <input readonly value="${h(link)}" size="${link.length}">` : h(t);
    out.querySelector('input')?.select();
  };
  const key = encodeReplay(e);
  let link = shareLinks.get(key);
  if (!link) {
    const p = packed(e);
    if (!p) { say("This replay is from an older version of the game and can't be shared."); return; }
    if (btn) { btn.textContent = 'Sharing…'; (btn as HTMLButtonElement).disabled = true; }
    try { link = shareBase() + await uploadReplay({ r: p, n: e.name }); shareLinks.set(key, link); }
    catch (err) { say((err as Error).message === 'limit' ? 'Too many shares today. Try again tomorrow.' : "Couldn't reach the server. Try again in a moment."); }
    finally { if (btn) { btn.textContent = label; (btn as HTMLButtonElement).disabled = false; } }
    if (!link) return;
  }
  const coarse = (() => { try { return matchMedia('(hover: none) and (pointer: coarse)').matches; } catch { return false; } })();
  if (coarse && navigator.share) {
    try { await navigator.share({ url: link, title: `dunge.io replay: ${e.name}`, text: `${e.name}: ${e.score.toLocaleString()} pts on dunge.io` }); say('Link:', link); return; }
    catch (err) { if ((err as Error)?.name === 'AbortError') { say('Link:', link); return; } }
  }
  try { await navigator.clipboard.writeText(link); say('Link copied:', link); } catch { say('Link:', link); }
}
/** Opened from a short link: fetch that replay, keep it in this browser and play it. */
async function openShared(code: string) {
  let e: Entry | string;
  try { const o = await fetchReplay(code); e = o ? replayEntry({ ...unpackReplay(o.r), n: o.n }) : "That replay link doesn't exist."; }
  catch { e = "Couldn't load that replay. Check your connection and reload."; }
  // straight to the replay (or the replays card, if it won't open): no home field
  paintBackdrops(); homeEl.hidden = true; homeEl.innerHTML = ''; document.body.classList.remove('at-home');
  if (typeof e === 'string') { replayMsg = e; mode = 'board'; render(); return; }
  library.add(encodeReplay(e)); replayMsg = `Opened ${e.name}'s run from a link.`;
  mode = 'board'; watch(e); // Back leads to the replays card
}
/** One file picker for the whole page, outside the re-rendered UI, so a re-render while the picker is open
 *  (phones resize the viewport around it) can't drop the chosen file. Any file type: phones often don't
 *  tag .txt files as text/plain. */
const replayPicker = (() => {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.style.cssText = 'position:fixed;left:-9999px;width:1px;height:1px;opacity:0';
  inp.addEventListener('change', () => { const f = inp.files?.[0]; inp.value = ''; if (f) loadReplayFile(f); });
  document.body.appendChild(inp);
  return inp;
})();
/** Replays saved in this browser (encoded text, newest first). */
const library = {
  all(): string[] { try { const v = JSON.parse(ls.get('dungeio:replays') ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } },
  add(text: string) { const t = text.trim(); ls.set('dungeio:replays', JSON.stringify([t, ...this.all().filter(x => x !== t)].slice(0, 40))); },
  drop(i: number) { const a = this.all(); a.splice(i, 1); ls.set('dungeio:replays', JSON.stringify(a)); },
  entries(): Entry[] { return this.all().map(t => decodeReplay(t)).filter((e): e is Entry => typeof e !== 'string'); },
};
let replayMsg = '';
function htmlReplays(sel: Entry | null) {
  const lib = library.entries();
  const rows = lib.map((e, i) => { const cls = CLASSES.find(c => c.id === e.cls);
    return `<li><span class="btag"><span class="bname">${h(e.name)}<em>${h(cls?.name ?? '')}</em></span><span class="mute">${h(e.date)} · ${e.dead ? `died in room ${e.rooms + 1}` : `cleared room ${e.rooms}`}</span></span><b>${e.score.toLocaleString()}</b><span class="libbtns"><button class="watchbtn" data-act="libw:${i}" data-tip="Watch this replay">▶</button><button class="watchbtn" data-act="libd:${i}" data-tip="Share a link to this replay">🔗</button><button class="watchbtn" data-act="libx:${i}" data-tip="Remove from this browser">✕</button></span></li>`; }).join('');
  return `<div class="card"><h2>Replays</h2>
    <p class="mute small">A replay holds a run's day, class and choices. Share one as a short link: anyone who opens it watches the run. Shared replays never join a board.</p>
    <div class="btns">${sel ? `<button data-act="dlsel" data-tip="Copy a short link to ${h(sel.name)}'s run">Share run</button><button data-act="savesel" data-tip="Keep ${h(sel.name)}'s run in this browser">Save here</button>` : ''}<button data-act="upload" data-tip="Open a replay file saved by an older version of the game">Load replay file</button></div>
    <p class="small" id="rmsg">${h(replayMsg)}</p>
    <h3>Saved in this browser</h3>
    <ol class="board">${rows || '<li class="empty"><span class="mute">No saved replays yet.</span></li>'}</ol>
  </div>`;
}
async function loadReplayFile(f: File) {
  const text = await f.text(), e = decodeReplay(text);
  if (typeof e === 'string') { replayMsg = e; render(); return; }
  library.add(text); replayMsg = `Loaded ${e.name}'s run.`;
  watch(e);
}

/** The menu: where Delve leads once today's ranked run is done, and the Menu button under Delve at any time. */
function htmlMenu() {
  const me = myDaily(), sv = readSave();
  const item = (act: string, label: string, note: string, off = false) =>
    `<button class="menu-i${off ? ' off' : ''}" ${off ? 'disabled' : `data-act="${act}"`}><b>${label}</b><span>${note}</span></button>`;
  return `<section class="menu-page">
    <h1>Menu</h1>
    ${item('daily', sv && !isRandom() ? 'Continue daily' : 'Daily', sv ? `Run in progress, room ${sv.choices.length - lifeStart(sv.choices) + 1}.` : me ? `Ranked run done: ${(me.daily ?? me.score).toLocaleString()}. Delve again for practice.` : `Today's dungeon. Your first run is ranked.`)}
    ${item('board', 'Results', me ? "Today's board and your replays: save, load and watch runs." : 'Your replays: save, load and watch runs. The board opens once your daily run is done.')}
    ${item('random', 'Random', 'A random day\'s dungeon. Unranked practice.')}
    ${item('vs', 'Vs', !vsOnline() ? 'Needs the online board.' : vs ? `Match ${vs.code} in progress: back to it.` : 'Challenge a friend, live: the same dungeon, and every room is each other.', !vsOnline())}
  </section>`;
}

// ---------- state ----------
type Mode = 'title' | 'shop' | 'npc' | 'battle' | 'choice' | 'victory' | 'rise' | 'end' | 'board' | 'menu' | 'vs' | 'vswait' | 'vsend';
let mode: Mode = 'title';
let run: Run = newRun(DATE);
let name = store.name;
let infinite = false;
let hover = '';
let cursor = 0;
let speed = 1, skip = false, token = 0, paused = false;
let backTo: Mode = 'end';
let lastAt = 0;
let lastFinal = finalScore(run);
let watching: Entry | null = null;
/** Filming a replay (scripts/clip.ts, only in the page it builds): sets each part's speed; 0 cuts the part out. */
type Part = 'card' | 'shop' | 'meet' | 'fight' | 'reward';
let director: ((part: Part, room: number) => number) | null = null;
function cue(part: Part, room: number) {
  if (!director) return;
  const v = director(part, room);
  if (v > 0) { speed = v; refreshCtl(); } else skip = true;
}
/** The leaderboard entry picked by tapping its name. */
let picked: Entry | null = null;
let view = { run, name };
const shopMods = () => [...run.day.shop.items, ...run.day.shop.skills];
const isItem = (m: Mod) => ITEMS.includes(m);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const plus = (rating: number) => (rating > 0 ? `+${rating}` : '0');
const h = (s: unknown) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[c]);
/** Keyword colours: statuses (and their adjectives), reactions and stats, so the eye finds them in any description. */
const KW_COL: Record<string, string> = {};
{
  const adj: Record<string, string> = { burn: 'burning', chill: 'chilled', shock: 'shocked', poison: 'poisoned', bleed: 'bleeding', wet: 'wet', oil: 'oiled', mark: 'marked', confuse: 'confused', tracked: 'Tracked' };
  for (const [k, v] of Object.entries(STATUS_INFO)) { KW_COL[v.name] = v.color; if (adj[k]) KW_COL[adj[k]] = v.color; }
  KW_COL.Frozen = KW_COL.frozen = '#8ae0ff';
  for (const r of REACTIONS) KW_COL[r[0]] = REACT_COLOR[r[0]] ?? '#feae34';
  Object.assign(KW_COL, { ATK: '#ff7a4a', DEF: '#a8b6cc', MAG: '#d176d0', SPD: '#43e1b3', HP: '#ff5a6a', MP: '#6a9cff', Crit: '#fee761', crit: '#fee761', Crits: '#fee761', Evade: '#69ffd4', Evades: '#69ffd4', barrier: '#aab7cc', Barrier: '#aab7cc', heal: '#43c08a', gold: '#e8b830', Reflect: '#c0cbdc', Execute: '#ff6a55', Rest: '#43c08a', Revive: '#ff706d', Spell: '#b08cff' });
}
Object.assign(KW_COL, { Splash: '#c0cbdc', Lifesteal: '#ff5a6a', Overkill: '#ff6a55', Battered: '#a8b6cc', XP: '#8ac0d8', Gold: '#e8b830', Block: '#aab7cc', Guarded: '#aab7cc' });
/** Trigger keywords that open an effect line ("On attack:", "Every 2nd turn:"...). */
const TRIGGER_WORDS = ['Battle start', 'Each turn', 'On attack', 'On defence', 'On block', 'On evade', 'On crit', 'On cast', 'On kill', 'On reaction', 'Room clear', 'Rotation loop', 'Below 50% HP', 'Below 25% HP', 'Each battle',
  'On Burn', 'On Chill', 'On Shock', 'On Poison', 'On Bleed', 'On Wet', 'On Oil', 'On Mark', 'On Confusion', 'On Tracked'];
for (const w of TRIGGER_WORDS) KW_COL[w] = '#feae34';
KW_COL['(pet)'] = '#e07ab0';
const KW_RE = new RegExp(`(?<![\\w(])(${Object.keys(KW_COL).sort((a, b) => b.length - a.length).map(k => k.replace(/[()]/g, '\\$&')).join('|')})(?![\\w)])`, 'g');
/** Where a keyword is explained in the almanac: [page, entry]. Clicking a highlighted keyword opens it there. */
const almSlug = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const KW_ALM: Record<string, [string, string]> = {};
{
  const adj: Record<string, string> = { burning: 'Burn', chilled: 'Chill', shocked: 'Shock', poisoned: 'Poison', bleeding: 'Bleed', oiled: 'Oil', marked: 'Mark', confused: 'Confusion', wet: 'Wet' };
  for (const v of Object.values(STATUS_INFO)) KW_ALM[v.name] = ['cond', almSlug(v.name)];
  for (const [a, n] of Object.entries(adj)) KW_ALM[a] = ['cond', almSlug(n)];
  KW_ALM.Frozen = KW_ALM.frozen = ['cond', 'frozen'];
  for (const r of REACTIONS) KW_ALM[r[0]] = ['react', almSlug(r[0])];
  const t = (e: string) => ['terms', almSlug(e)] as [string, string];
  Object.assign(KW_ALM, { HP: t('HP'), MP: t('MP'), ATK: t('ATK / DEF'), DEF: t('ATK / DEF'), MAG: t('MAG'), SPD: t('SPD'),
    Crit: t('Crit'), crit: t('Crit'), Crits: t('Crit'), Evade: t('Evade'), Evades: t('Evade'), barrier: t('Barrier'), Barrier: t('Barrier'), Reflect: t('Reflect'),
    Execute: t('Execute'), Rest: t('Rest'), Spell: t('Spell rotation'), Splash: t('Splash'), Lifesteal: t('Lifesteal'), Overkill: t('Overkill'),
    Battered: t('Battered'), gold: t('Gold'), Gold: t('Gold'), XP: t('XP'), Block: t('Block'), '(pet)': t('Pets'), Guarded: ['cond', 'guarded'] });
  for (const w of TRIGGER_WORDS) KW_ALM[w] = t('Triggers');
}
/** A multi-line description as tooltip lines, one bullet per effect. */
const bullets = (d: string) => d.split('\n').map(l => `• ${l}`).join('\n');
/** Escape, then colour every keyword; the ones the almanac explains are links to their entry. */
const paintText = (s: string): string => s.includes('\n') ? s.split('\n').map(l => `<span class="dl">• ${paintText(l.replace(/^• /, ''))}</span>`).join('') : h(s).replace(KW_RE, w => { const a = tipMode === 0 ? KW_ALM[w] : undefined; /* links only in the full tooltip mode */ return `<span class="kw${a ? ' lk' : ''}" style="--kc:${KW_COL[w]}"${a ? ` data-k="${a[0]}:${a[1]}" role="link" tabindex="0"` : ''}>${w}</span>`; });
const spriteOf = (m: Mod) => (isItem(m) ? itemSprite(m.id) : skillSprite(m.id));
const img = (src: string, cls = 'px') => `<img class="${cls}" src="${src}" alt="">`;
const heroImg = () => classSprite(view.run.day.cls.id, view.run.day.cls.color);
/** Spells cast in this order, one per turn, looping; with too little MP the hero attacks instead. */
function rotationHtml() {
  const rot = rotationOf(run.day, run.owned), mage = run.day.cls.id === 'mage';
  if (!rot.length) return `<p class="mute small">No spells yet: each turn is a weapon attack.</p>`;
  return `<h3>Spell rotation</h3><ol class="rot">${rot.map(sp => `<li>${h(SPELLS[sp as keyof typeof SPELLS].name)} <span class="mp">${Math.ceil(spellMp(SPELLS[sp as keyof typeof SPELLS].mp, mage) / 2)}/${spellMp(SPELLS[sp as keyof typeof SPELLS].mp, mage)} MP</span></li>`).join('')}</ol>
    <p class="mute small">${paintText('Spell, then attack, each turn. First lap: half MP.')}</p>`;
}

function render() {
  const pre = mode === 'battle';
  setBattle(pre);
  screen.style.display = pre ? '' : 'none';
  ui.style.display = pre ? 'none' : '';
  if (pre) return;
  ui.innerHTML = ({ title: htmlTitle, shop: htmlShop, npc: htmlNpc, choice: htmlChoice, victory: htmlVictory, rise: htmlRise, end: htmlEnd, board: htmlBoard, menu: htmlMenu, vs: htmlVs, vswait: htmlVsWait, vsend: htmlVsEnd } as Record<string, () => string>)[mode]();
  if (inVs() && VS_BAR.includes(mode)) ui.insertAdjacentHTML('afterbegin', vsBarHtml());
  ui.dataset.mode = mode;
  document.getElementById('date')!.textContent = inVs() ? `vs · ${vs!.code}` : isRandom() ? 'random delve' : DATE;
  const hs = document.getElementById('hscore')!; const live = mode !== 'title' && !run.dead || mode === 'end';
  hs.innerHTML = mode === 'title' || mode === 'board' || mode === 'menu' || mode.startsWith('vs') || inVs() ? '' : `<span class="hsl">score</span> <b>${finalScore(run).total.toLocaleString()}</b>`; hs.style.display = live || mode !== 'title' ? '' : 'none';
  if (mode === 'title') { const n = document.getElementById('name') as HTMLInputElement; n.value = name; }
  if (mode === 'shop') showDetail(hover || shopMods()[cursor].id);
  inlineTips(ui);
  typeTalk();
  fitResults();
}
/** Results on desktop: the two columns end at the bottom of the window, so the page itself doesn't scroll. */
function fitResults() {
  const r = ui.querySelector<HTMLElement>('.results'); if (!r) return;
  const top = r.getBoundingClientRect().top + window.scrollY, below = document.documentElement.scrollHeight - top - r.offsetHeight;
  r.style.setProperty('--res-off', `${Math.ceil(top + Math.max(0, below)) + 2}px`);
}
window.addEventListener('resize', () => { if (mode === 'board') { const r = ui.querySelector<HTMLElement>('.results'); r?.style.removeProperty('--res-off'); fitResults(); } });
/** With tooltips on, the tip text is written inside each box, on every screen. */
const INLINE_SEL = '.tile, .choice, .stat, .kit-i, .clscard, .foes li, .abil li, .offer';
function inlineTips(root: HTMLElement) {
  if (document.body.classList.contains('notips')) return;
  document.body.classList.add('tipsin');
  root.querySelectorAll<HTMLElement>(INLINE_SEL).forEach(el => {
    if (el.closest('.hud') || el.querySelector('.tipin') || el.matches('.clscard')) return; // class cards list their ability lines already
    const lines = (el.dataset.tip ?? '').split('\n');
    let body = (lines.length > 1 ? lines.slice(1) : lines).filter(l => l && !/^(No combos|Costs |You own|Usually |Worth )/.test(l));
    if (body[0]?.startsWith('• ')) body = body.filter(l => l.startsWith('• ')).map(l => l.slice(2)); // a description: every effect line
    if (el.matches('.kit-i') && lines.length > 1) body[0] = `${lines[0].replace(/ \(.*\)$/, '')}: ${body[0]}`;
    if (!body.length) return;
    const d = document.createElement('div'); d.className = 'tipin';
    d.innerHTML = el.matches('.offer') ? body.filter(l => l !== 'You own this.').map(paintText).join('<br>')
      : el.matches('.stat, .foes li') ? paintText(body.slice(0, 2).join(' ')) : paintText(body.join('\n'));
    el.appendChild(d); el.dataset.inline = '1';
  });
}

const STAT_TIP: Record<string, string> = {
  HP: 'Health. Carries over.', MP: 'Spell fuel, and a barrier against magic. Refills each room.',
  ATK: 'Weapon damage.', DEF: 'Blocks physical.', MAG: 'Spell power.',
  SPD: 'Turn order. Each 10 SPD ahead = an extra turn.', CRIT: 'Crit counter.', EVADE: 'Evade counter.', REST: 'HP back after each room.',
};
const countTip = (rating: number) => {
  const c = counter(rating);
  return c === 0 ? `Never.` : c > 0 ? `Every ${c === 2 ? '2nd' : c === 3 ? '3rd' : `${c}th`}.` : `${-c} in a row, then 1 miss.`;
};
type StatSet = ReturnType<typeof heroStats>['stats'];
// "Standard" hero: the median of every class over a spread of days, before any purchases.
let STANDARD: StatSet | null = null;
function standard(): StatSet {
  if (STANDARD) return STANDARD;
  const all: StatSet[] = [];
  const t0 = Date.UTC(2026, 10, 1);
  for (let i = 0; i < 12; i++) {
    const d = makeDay(new Date(t0 + i * 86400000 * 5).toISOString().slice(0, 10));
    for (const c of CLASSES) all.push(heroStats(withClass(d, c.id), { items: [], skills: [], boons: [] }).stats);
  }
  const med = (k: keyof StatSet) => { const v = all.map(s => s[k] as number).sort((a, b) => a - b); return v[v.length >> 1]; };
  STANDARD = Object.fromEntries(Object.keys(all[0]).map(k => [k, med(k as keyof StatSet)])) as unknown as StatSet;
  return STANDARD;
}
/** red / orange / yellow / green against the standard hero */
function grade(k: keyof StatSet, v: number): string {
  const std = standard()[k] as number;
  if (k === 'crit' || k === 'evade') { const d = v - std; return d <= -2 ? 'g-red' : d < 0 ? 'g-orange' : d === 0 ? 'g-yellow' : 'g-green'; }
  if (std === 0) return v > 0 ? 'g-green' : 'g-yellow';
  const r = v / std;
  return r < 0.8 ? 'g-red' : r < 0.95 ? 'g-orange' : r <= 1.1 ? 'g-yellow' : 'g-green';
}
/** Base stats (class and levels, no gear) and totals (with gear, and Glass Sword's damage folded into ATK/MAG). */
function statPair(r: Run): [StatSet, StatSet] {
  const base = heroStats(r.day, { items: [], skills: [], boons: r.owned.boons ?? [] }).stats;
  const full = heroStats(r.day, r.owned);
  const tot = { ...full.stats };
  // keystones that read your purse at battle start: show what they will add right now
  if (full.spec.has('piggy')) tot.atk += Math.floor(r.gold / 6);
  if (full.spec.has('tome')) tot.mag += Math.floor(r.xp / 3);
  if (full.spec.has('glass')) { tot.atk = Math.round(tot.atk * 1.6); tot.mag = Math.round(tot.mag * 1.6); }
  return [base, tot];
}
const myStats = (r: Run = run) => { const [b, t] = statPair(r); return statGrid(t, undefined, false, b); };
/** s: the stats shown. from: if given, the change from it shows in brackets (green up, red down). */
function statGrid(s: StatSet, base?: StatSet, graded = false, from?: StatSet) {
  const cells: [string, string, string][] = [
    ['HP', `${s.maxHp}`, 'hp'], ['MP', `${s.maxMp}`, 'mp'], ['ATK', `${s.atk}`, ''], ['DEF', `${s.def}`, ''],
    ['MAG', `${s.mag}`, 'mag'], ['SPD', `${s.spd}`, ''], ['CRIT', plus(s.crit), ''], ['EVADE', plus(s.evade), ''], ['REST', `${s.rest}`, 'rest'],
  ];
  const key: Record<string, keyof typeof s> = { HP: 'maxHp', MP: 'maxMp', ATK: 'atk', DEF: 'def', MAG: 'mag', SPD: 'spd', CRIT: 'crit', EVADE: 'evade', REST: 'rest' };
  const up = (k: string) => (base && (s[key[k]] as number) > (base[key[k]] as number) ? ' up' : '');
  const gr = (k: string) => (graded ? ' ' + grade(key[k], s[key[k]] as number) : '');
  const totOf = (k: string) => {
    if (!from) return '';
    const d = (s[key[k]] as number) - (from[key[k]] as number);
    return d ? ` <i class="tot ${d > 0 ? 'hi' : 'lo'}">(${d > 0 ? '+' : ''}${d})</i>` : '';
  };
  return `<div class="stats${from ? ' withtot' : ''}">${cells.map(([k, v, c]) => `<div class="stat ${c}${up(k)}${gr(k)}" data-tip="${h(STAT_TIP[k] + (k === 'CRIT' || k === 'EVADE' ? ' ' + countTip(s[key[k]] as number) : ''))}"><span>${k}</span><b>${v}${totOf(k)}</b></div>`).join('')}</div>`;
}
function extras(s: ReturnType<typeof heroStats>['stats'], r: Run) {
  return [
    s.mpRegen && `+${s.mpRegen} MP per turn`, s.lifesteal && `lifesteal ${pct(s.lifesteal)}`,
    s.thorns && `reflect ${pct(s.thorns)}`, s.regen && `+${s.regen} HP per turn`, s.splash && `splash ${pct(s.splash)}`,
    s.opener && `battle start: ${s.opener} to all`, s.execute && `execute <${pct(s.execute)}`, s.rage && `+${pct(s.rage)} ATK below 50% HP`,
    s.critMult > 2 && `crit damage x${s.critMult}`,
    s.potions - r.potionsUsed > 0 && `${s.potions - r.potionsUsed} potion${s.potions - r.potionsUsed > 1 ? 's' : ''}`,
    s.revives - r.revivesUsed > 0 && `${s.revives - r.revivesUsed} revive`,
  ].filter(Boolean).map(t => `<span class="chip">${t}</span>`).join('');
}
function heroBar() {
  const s = heroStats(run.day, run.owned).stats;
  return `<section class="bar-top">
    <div class="who">${img(heroImg(), 'px sm char')}<b>${h(name)}</b><span class="mute small">${h(run.day.cls.name)}${inVs() ? ' · vs' : isRandom() ? ' · random delve' : ''}</span>${lvTag(run)}</div>
    ${meter('HP', hpOf(run), s.maxHp, 'hp')}${meter('MP', mpOf(run), s.maxMp, 'mp')}
    ${purseHtml(run)}
    ${kitHtml(run)}
  </section>`;
}
const purseHtml = (r: Run) => `<div class="hpurse"><span data-tip="${h(`Gold: ${r.gold}\nBuys items. Unspent: +${SCORE.gold} score each.`)}">${img(coinSprite(), 'px sm')}<b>${r.gold}</b> gold</span><span data-tip="${h(`XP: ${r.xp}\nBuys skills, spells, levels. Unspent: worthless.`)}">${img(starSprite(), 'px sm')}<b>${r.xp}</b> xp</span></div>`;
const meter = (label: string, v: number, max: number, cls: string) =>
  `<div class="meter ${cls}"><span>${label}</span><div class="bar"><i style="width:${Math.max(0, Math.min(100, (v / Math.max(1, max)) * 100))}%"></i></div><b>${v}/${max}</b></div>`;

// ---------- title ----------
/** A class ability, one effect per line: its description split at each sentence. */
const abilityLines = (c: HeroClass) => c.desc.split('\n');
const abilityTip = (c: HeroClass) => `${c.ability}.\n${abilityLines(c).map(l => `• ${l}`).join('\n')}`;
function classCard(c: HeroClass) {
  const on = run.day.cls.id === c.id;
  return `<button class="clscard ${on ? 'on' : ''}" style="--cc:${c.color}" data-act="cls:${c.id}" data-tip="${h(abilityTip(c))}">
    ${img(classSprite(c.id, c.color), 'px big char')}<b>${h(c.name)}</b><span class="ab">${h(c.ability)}.</span><ul class="abl">${abilityLines(c).map(l => `<li>${paintText(l)}</li>`).join('')}</ul></button>`;
}
// ---------- home: a full-screen field above the game; Delve pans down into it ----------
const homeEl = document.getElementById('home')!;
const walkerSprite = () => { const c = CLASSES[Math.floor(Math.random() * CLASSES.length)]; return classSprite(c.id, c.color); };
function drawHome() {
  const sc = homeScene(window.innerWidth, window.innerHeight);
  const me = myDaily();
  homeEl.innerHTML = `<div class="hs-layer"><canvas class="hs-bg" width="${sc.w}" height="${sc.h}" style="width:${sc.w * sc.scale}px;height:${sc.h * sc.scale}px"></canvas></div>
    <div class="home-sky" style="height:${Math.round(sc.sky * sc.scale * 0.8)}px">
      <h1 class="home-title">dunge<b>.</b>io</h1>
      <p class="home-sub">A new dungeon every day · ${DAILY_ROOMS} rooms · one boss · one ranked run</p>
    </div>
    <div class="home-earth" style="top:${Math.round((sc.ground + 8) * sc.scale)}px">
      <div class="home-btns">${readSave() ? `<button class="delve" data-home="delve">Continue delve</button><button class="lbtn" data-home="new" data-tip="Start over. Your saved run is submitted as today's score.">New delve</button>` : '<button class="delve" data-home="delve">Delve</button>'}</div>
      <button class="mbtn" data-home="menu">Menu</button>
      <p class="home-note">${readSave() ? `<b>Run in progress</b>: room ${readSave()!.choices.length - lifeStart(readSave()!.choices) + 1}. Starting a new delve submits it as today's score. ` : ''}${me ? "Today's ranked run is done. Delve again for practice." : 'Your first run today is ranked.'}</p>
    </div>`;
  (homeEl.querySelector('.hs-bg') as HTMLCanvasElement).getContext('2d')!.putImageData(sc.img, 0, 0);
  startWalkers(homeEl.querySelector('.hs-layer')!, sc, walkerSprite);
}
/** Wait until a freshly drawn part of the page has its images decoded and has been painted once. */
async function settle(root: HTMLElement) {
  void root.offsetHeight; // lay the new page out now, not on the pan's first frame
  await Promise.all([backdropsReady, ...[...root.querySelectorAll('img')].map(i => i.decode().catch(() => {}))]);
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
}
/** Smoothly scroll the window to y over ms, easing in and out. */
function pan(y: number, ms = 1000) {
  return new Promise<void>(res => {
    const y0 = window.scrollY, t0 = performance.now();
    const step = (now: number) => {
      const f = Math.min(1, (now - t0) / ms), e = f < 0.5 ? 4 * f * f * f : 1 - Math.pow(-2 * f + 2, 3) / 2;
      window.scrollTo(0, y0 + (y - y0) * e);
      if (f < 1) requestAnimationFrame(step); else res();
    };
    requestAnimationFrame(step);
  });
}
let panning = false;
/** Leave the field: show the game below, pan down to it, then drop the field from the page. */
async function leaveHome(to: 'delve' | 'board' | 'new' | 'menu') {
  if (panning || homeEl.hidden) return; panning = true;
  paintBackdrops();
  if (to === 'delve' && !readSave() && myDaily() && !isRandom()) to = 'menu'; // today's ranked run is done: Delve opens the menu
  if (to === 'board' || to === 'menu') { mode = to; render(); } else if (to === 'new' || !resumeSave()) preview(DATE);
  document.body.classList.remove('at-home'); // the game below only exists once you Delve
  sfx('room');
  await settle(ui); // paint the page below before moving, so the pan doesn't stutter on its first frames
  await pan(homeEl.offsetHeight, 1100);
  homeEl.hidden = true; homeEl.innerHTML = '';
  window.scrollTo(0, 0); panning = false;
}
/** Back to the field: put it above the page and pan up to it. */
async function goHome() {
  if (panning) return;
  keepName(); token++; watching = null; rlOpen(false); infinite = false; paused = false; view = { run, name };
  const reset = () => { if (mode !== 'title' || isRandom()) preview(DATE); };
  if (!homeEl.hidden) { reset(); pan(0, 600); return; }
  panning = true;
  // the screen you leave stays put while the field slides in above it; it resets to the delve start once out of sight
  const y = window.scrollY;
  homeEl.hidden = false; drawHome();
  window.scrollTo(0, homeEl.offsetHeight + y);
  await settle(homeEl);
  await pan(0, 1000 + Math.min(400, y / 2)); panning = false;
  document.body.classList.add('at-home');
  reset();
}
homeEl.addEventListener('click', e => { const t = (e.target as HTMLElement).closest('[data-home]') as HTMLElement | null; if (t) leaveHome(t.dataset.home as 'delve' | 'board' | 'new' | 'menu'); });
let homeResize = 0;
window.addEventListener('resize', () => { if (homeEl.hidden || panning) return; clearTimeout(homeResize); homeResize = window.setTimeout(drawHome, 200); });

function htmlTitle() {
  const d = run.day, boss = d.boss;
  const ranked = !store.board().some(e => e.ranked);
  const top = boardEntries()[0];
  const plain = withClassStats();
  const vsT = inVs() ? vsOpp() : null;
  return `
  <section class="hero-band">
    <h1>${vsT ? `Vs ${h(vsT.name)}` : isRandom() ? 'Random delve' : "Today's delve"}</h1>
    ${vsT ? `<p class="lede vs-keep">You and ${h(vsT.name)} get the same dungeon: the same three classes, the same shop, the same rooms and strangers. Every room is each other: ${VS_ROUNDS} rounds, first to ${VS_WINS} wins (a draw counts for both; a Lich takes one more win to beat), and you both pick a reward after every round. Pick your class.</p>` : `<p class="lede">${DAILY_ROOMS} rooms, one boss. Shop once at the start, then meet a stranger between rooms. HP carries between rooms; MP refills. Score is how far you get, plus unspent gold, minus damage taken.</p>`}
  </section>
  <section class="cols">
    <div class="card">
      <h2>Your hero</h2>
      <div class="hero-row">${img(heroImg(), 'px big char')}
        <label class="field"><span>Name</span><input id="name" maxlength="16" autocomplete="off" spellcheck="false"><em class="namewarn" id="namewarn"${badName(name) ? '' : ' hidden'}>Other players will see this name as Anonymous.</em></label>
      </div>
      ${statGrid(heroStats(d, run.owned).stats, undefined, true, plain)}
      <p class="mute small">Your stats with your class. The class's changes are in brackets. Green is above a standard hero, yellow is about standard, orange is a little below and red is well below. Hover any stat for what it does.</p>
    </div>
    ${vsT ? vsNextCard(false) : `<div class="card boss">
      <h2>Room ${DAILY_ROOMS} boss</h2>
      <div class="boss-row">${img(monsterSprite(boss.name), 'px big char boss-spr')}
        <div><div class="boss-name">${h(d.bossName)}</div><div class="mute">the ${h(boss.name)}</div>
        <ul class="abil">${bossTraits(boss).map(([n]) => `<li>${h(n)}</li>`).join('')}</ul></div>
      </div>
      ${THEMES[boss.name] ? `<p class="lair">Its lair: ${h(cap1(andList(THEMES[boss.name].foes.map(f => f + 's'))))}</p>` : ''}
      <p class="mute small">Rooms 1 to 4 are built to wear you down. The boss is built to finish the job. You'll learn how its tricks work before room 4.</p>
    </div>`}
  </section>
  <section class="card" style="margin-top:16px">
    <h2>Choose your class</h2>
    <div class="classes">${d.classes.map(classCard).join('')}</div>
  </section>
  <section class="cta">
    <div class="purse">${img(coinSprite(), 'px sm')}<b>${run.gold}</b> gold <span class="sep"></span> ${img(starSprite(), 'px sm')}<b>${run.xp}</b> xp</div>
    ${vsT ? `<div class="btns" style="margin-top:0"><button class="primary" data-act="start">Enter as ${h(d.cls.name)}</button><button data-act="vsleave">Leave match</button></div>
    <div class="mute small vs-keep">Leaving before the duel forfeits the match.</div>` : `${readSave() ? `<div class="mute small">You have a run in progress (room ${readSave()!.choices.length - lifeStart(readSave()!.choices) + 1}). Starting a new one submits it as your score for today.</div>` : ''}
    <div class="btns" style="margin-top:0">${readSave() ? '<button class="primary" data-act="resume">Continue delve</button>' : ''}<button class="${readSave() ? '' : 'primary'}" data-act="start">Enter as ${h(d.cls.name)}</button><button data-act="menu">Back to menu</button></div>
    <div class="mute small">${isRandom() ? 'Random delves are practice and stay off the board.' : ranked ? 'Your first run today is ranked.' : 'Ranked run used today. This one is practice.'}${top && !isRandom() ? ` Today's best: <b>${(top.daily ?? top.score).toLocaleString()}</b> by ${h(top.name)}.` : ''}</div>`}
  </section>`;
}
/** The day's base spread without the class lean, for highlighting. */
function withClassStats() { const b = { ...run.day.base }; for (const [k, v] of Object.entries(run.day.cls.stats)) (b as any)[k] -= v as number; return b; }
const HERO_COND_TIP: Record<string, string> = {
  bleed: 'HP loss each turn, then -1.', mark: '+10% damage taken per stack.', burn: 'HP loss each turn, then halves.',
  chill: '-1 SPD per stack, -1 a turn.', poison: 'HP loss each turn, then -1.', tracked: '', shock: '-2 HP per stack each turn, then -1.',
};
const ABILITY_TIP: Record<string, string> = {
  oiler: 'Each turn: Oil 2 on its strongest ally (or itself).', swift: 'Evades every 6th hit.', poison: 'Hits Poison you.', drain: 'Heals half its damage.',
  regen: 'Heals 4% HP a turn.', enrage: '+50% damage below half HP.', bolt: 'Casts a spell every 3rd turn.',
  heal: 'Heals an ally every 3rd turn.', breath: 'Fire breath every 4th turn.', ethereal: 'Magic attacks. No evading.', arcane: 'Its blows are magic: your MP absorbs them.',
  armored: 'Very high DEF.',
  track: 'Hits leave you Tracked. From room 20.',
  venom: 'Battle start: Poison 3 on you.', scorch: 'Battle start: Burn 4 on you.', zap: 'Shock 2 on you every 3rd turn.',
  rally: 'Battle start: allies +25% damage.', frenzy: '+10% ATK each turn.', cleanse: 'Clears its conditions every 4th turn.',
  harden: '+3 DEF every 4th turn.', summon: 'Calls a minion every 5th turn (max 3).', spikes: 'Your hits on it cost you 20%.',
};
/** A boss's tricks: [purple name, how and when it works]. The title shows only the names; the full workings come before room 4. */
/** A caster's spell, in words: its name, and how it works. */
const spellWords = (sp: FoeSpell): [string, string] => { const x = FOE_SPELLS[sp]; return [`casts ${x.name}`, `Every 3rd turn: ${x.x}x MAG magic damage${x.leaves ? `, ${x.leaves[0] === 'oil' ? 'Oil' : HERO_COND_TIP[x.leaves[0]] ? x.leaves[0][0].toUpperCase() + x.leaves[0].slice(1) : x.leaves[0]} ${x.leaves[1]} on you` : ''}${x.heal ? `, heals ${Math.round(x.heal * 100)}% of it` : ''}.`]; };
function bossTraits(boss: { name: string; abil: string[] }): [string, string][] {
  const sp = foeSpellFor(run.day.date, DAILY_ROOMS, 0);
  const hex = (BOSS_HEX[boss.name] ?? []).map(([k, n]): [string, string] => [`${k === 'mark' ? 'marks' : k === 'bleed' ? 'makes you bleed' : k === 'burn' ? 'burns' : k === 'chill' ? 'chills' : 'poisons'} (${n})`, `Its hits leave you ${k === 'mark' ? 'Marked' : k} ${n}. ${HERO_COND_TIP[k as keyof typeof HERO_COND_TIP]}`]);
  return [...boss.abil.map((a): [string, string] => (a === 'bolt' ? spellWords(sp) : [ABILITY_DESC[a as keyof typeof ABILITY_DESC], ABILITY_TIP[a]])), ...hex];
}
const cap1 = (t: string) => t[0].toUpperCase() + t.slice(1);
const andList = (a: string[]) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);
/** Random delve: a random past day other than today, unranked and kept off the board. */
let runDate = DATE;
const isRandom = () => runDate !== DATE;
function randomDate() {
  for (;;) {
    const d = new Date(Date.UTC(2020, 0, 1) + Math.floor(Math.random() * 3000) * 864e5).toISOString().slice(0, 10);
    if (d !== DATE) return d;
  }
}
function keepName() {
  const n = document.getElementById('name') as HTMLInputElement | null;
  if (n) name = n.value;
  name = name.trim().slice(0, 16) || store.name; store.name = name;
}
function preview(date: string, cls?: string) { keepName(); runDate = date; run = newRun(runDate, cls); view = { run, name }; mode = 'title'; render(); }
function startRun() {
  keepName(); speed = 1;
  if (inVs()) { run = newRun(runDate, run.cls); vs!.run = run; view = { run, name }; cursor = 0; hover = ''; mode = 'shop'; say = ''; render(); vsSend(); return; }
  submitSave(); // a new run (daily or random) overrides the saved one: it is scored as it stands, no retries
  run = newRun(runDate, run.cls); view = { run, name }; infinite = false; cursor = 0; hover = '';
  mode = 'shop'; say = ''; render();
}

// ---------- shop ----------
function owned(m: Mod) { return (isItem(m) ? run.owned.items : run.owned.skills).includes(m.id); }
function boughtNow(m: Mod) { const st = stageOf(run); return (isItem(m) ? st.items : st.skills).includes(m.id); }
const price = (m: Mod) => costOf(run, m.id) ?? run.day.price[m.id];
function afford(m: Mod) { return (isItem(m) ? run.gold : run.xp) >= price(m); }
const oneOf = (a: string[]) => a[Math.floor(Math.random() * a.length)];
let say = '';
const SHOP_HELLO = ["Welcome, welcome! Buy now. Once you're down those stairs, I don't deliver.", "Fresh stock! Well. Fresh-ish. Everything must go!", "Ooh, an adventurer! Spend wisely, or don't. I'm not your mum."];
const SHOP_BUY = ['Excellent choice!', 'Pleasure doing business!', "That one's my favourite. Don't tell the others.", 'Use it well! Or at all!', 'Ka-ching!'];
const SHOP_SELL = ['Changed your mind? Full refund. I am very generous.', 'Back on the shelf it goes.'];
const SHOP_POOR = ["You can't afford that, friend.", 'Bit short there, hero.', 'Window shopping is free!'];
const NPC_BUY = ['Thank you kindly!', 'Pleasure!', 'Good luck down there!', 'Come back alive, alright?'];
function toggleMod(m: Mod) {
  if (owned(m)) { if (sell(run, m.id)) { say = oneOf(SHOP_SELL); sfx('sell'); } }
  else if (buy(run, m.id)) { say = oneOf(SHOP_BUY); sfx('buy'); } else { say = oneOf(SHOP_POOR); sfx('click'); }
  render();
}
/** Jump King-style speech bubble; the text types itself out once, mumbled aloud in the speaker's own voice. */
const talk = (text: string, tail: 'left' | 'down' = 'left', voice = 'mumble') => `<div class="talk ${tail}" data-say="${h(text)}" data-voice="${h(voice)}"><span></span></div>`;
/** A speaker's base pitch: fixed per name, from a low grumble to a squeak. */
const voicePitch = (who: string) => { let x = 7; for (const c of who) x = (x * 31 + c.charCodeAt(0)) >>> 0; return 120 + (x % 260); };
let typed = '';
function typeTalk() {
  document.querySelectorAll<HTMLElement>('.talk').forEach(el => {
    const text = el.dataset.say ?? '', out = el.querySelector('span')!;
    if (text === typed) { out.textContent = text; return; }
    typed = text; let k = 0;
    const pitch = voicePitch(el.dataset.voice ?? ''), quiet = mode === 'battle';
    const tick = () => {
      if (!el.isConnected) return;
      const ch = text[k]; out.textContent = text.slice(0, ++k);
      if (!quiet && /[a-z0-9]/i.test(ch) && (k === 1 || !/[a-z0-9]/i.test(text[k - 2]) || k % 3 === 0)) mumble(pitch, ch); // a syllable every few letters
      if (k < text.length) setTimeout(tick, /[.!?]/.test(ch) ? 220 : /[,;:]/.test(ch) ? 120 : 38);
    };
    tick();
  });
}

/** Colour for a mod with no element tag: the first status it applies, else its main stat. */
function elemOfMod(m: Mod): string | undefined {
  const st = m.fx?.flatMap(f => f.do).find(a => a.k === 'st');
  if (st && st.k === 'st') return STATUS_INFO[st.s].color;
  const sp = spellOf(m.id); if (sp) return ({ fireball: '#e8602a', frost: '#3a9ad8', bolt: '#c9a420', drain: '#c83a5a', heal: '#3aa05a' } as Record<string, string>)[sp] ?? '#7d52d6';
  const k = Object.keys(m.stats ?? {})[0];
  return k ? ({ atk: '#c84a52', def: '#3f6fcf', maxHp: '#3aa05a', mag: '#7d52d6', maxMp: '#7d52d6', spd: '#43a0a0', crit: '#c09a30', evade: '#43a0a0', rest: '#3aa05a' } as Record<string, string>)[k] : undefined;
}
function tile(m: Mod, i: number) {
  const own = owned(m), ok = afford(m);
  const syn = !own && ownedMods().some(o => synergy(m, o));
  const cls = ['tile', own ? 'own' : ok ? '' : 'poor', cursor === i ? 'cursor' : '', syn ? 'syn' : ''].join(' ');
  const k = kindOf(m);
  const ec = ELEM_COLOR[MOD_ELEM[m.id] ?? ''] ?? elemOfMod(m);
  return `<button class="${cls}${k === 'spell' ? ' spellslot' : ''}"${ec ? ` style="--ec:${ec}"` : ''} data-act="buy:${m.id}" data-hover="${m.id}" data-i="${i}" data-tip="${h(modTip(m))}">${syn ? '<i class="spark">✦</i>' : ''}${k === 'item' ? '' : `<span class="kind ${k}">${k}</span>`}${img(spriteOf(m))}
    <span class="tname">${h(m.name)}</span><span class="price ${isItem(m) ? 'g' : 'x'}">${own ? '✓ owned' : price(m) === 0 ? 'FREE' : price(m) + (isItem(m) ? 'g' : 'xp')}</span></button>`;
}
const kindOf = (m: Mod) => (isItem(m) ? 'item' : spellOf(m.id) ? 'spell' : 'skill');
/** Everything about one item/skill/spell, plainly, for its tooltip. */
function modTip(m: Mod, opts: { kit?: boolean } = {}): string {
  const k = kindOf(m), e = MOD_ELEM[m.id];
  const lines = [`${m.name} (${k}${e ? `, ${ELEM_NAME[e]}` : ''})`, ...m.desc.split('\n').map(l => `• ${l}`)];
  if (!opts.kit && run.day.price[m.id] !== undefined && !owned(m)) lines.push(`Costs ${price(m)} ${isItem(m) ? 'gold' : 'xp'}.`);
  if (owned(m) && !opts.kit) lines.push('You own this.');
  const mine = ownedMods().filter(o => o.id !== m.id).map(o => [o, synergy(m, o)] as const).filter(([, w]) => w);
  if (mine.length) lines.push('Combos with: ' + mine.map(([o, w]) => `${o.name} (${w})`).join(', ') + '.');
  else if (!opts.kit) lines.push('No combos with what you carry yet.');
  return lines.join('\n');
}
const ownedMods = () => [...run.owned.items, ...run.owned.skills].map(modById);
const ELEM_NAME: Record<string, string> = { fire: 'fire', frost: 'frost', storm: 'storm', poison: 'poison', blood: 'blood', water: 'water', oil: 'oil', hunt: 'hunt', pet: 'pet', guard: 'guard', odd: 'oddity', mind: 'mind', power: 'power', mana: 'mana', life: 'life', gold: 'gold' };
const elemTag = (m: Mod) => { const e = MOD_ELEM[m.id]; return e ? `<span class="tag el" style="--ec:${ELEM_COLOR[e]}">${ELEM_NAME[e]}</span>` : ''; };
function legend() {
  return `<details class="legend"><summary>How statuses and reactions work</summary>
    <div class="lg"><div>${(Object.keys(STATUS_INFO) as Status[]).map(k => `<p><b style="color:${STATUS_INFO[k].color}">${STATUS_INFO[k].icon} ${STATUS_INFO[k].name}</b> ${paintText(STATUS_INFO[k].desc)}</p>`).join('')}</div>
    <div>${REACTIONS.map(([n, how, what]) => `<p><b>${n}</b> <span class="mute">${paintText(how)}</span> ${paintText(what)}</p>`).join('')}</div></div></details>`;
}
function htmlShop() {
  const next = run.room + 1;
  const { stats: s } = heroStats(run.day, run.owned);
  const nf = roomFoes(run.day, next);
  const boss = next % DAILY_ROOMS === 0;
  if (!say) say = oneOf(SHOP_HELLO);
  return `
  <section class="keeper">${img(kNpc('mumble', 'rogue', '#ffb84a'), 'px big char')}<div><div class="npc-name">Mumble, the shopkeeper</div>${talk(say)}</div></section>
  ${heroBar()}
  <section class="card">
    <div id="detail" class="detail"></div>
    <div class="row-head"><h2>Items</h2><div class="purse">${img(coinSprite(), 'px sm')}<b>${run.gold}</b> gold</div></div>
    <div class="tiles">${run.day.shop.items.map((m, i) => tile(m, i)).join('')}</div>
    <div class="row-head"><h2>Skills</h2><div class="purse">${img(starSprite(), 'px sm')}<b>${run.xp}</b> xp</div></div>
    <div class="tiles">${run.day.shop.skills.map((m, i) => tile(m, i + 10)).join('')}</div>
    ${legend()}
  </section>
  <section class="cols">
    <div class="card"><h2>Build</h2>${myStats()}<div class="chips"><span class="chip cls-chip" data-tip="${h(abilityTip(run.day.cls))}">${h(run.day.cls.ability)}</span>${extras(s, run)}</div>${rotationHtml()}</div>
    ${inVs() ? vsNextCard() : `<div class="card next ${boss ? 'boss' : ''}">
      <h2>${next > DAILY_ROOMS ? `Room ${next} (infinite)` : `Room ${next} of ${DAILY_ROOMS}`}</h2>
      ${foeList(nf)}
      ${run.room === 0 ? '<p class="mute small">This shop closes for good once you enter. Between rooms you will meet traders, teachers, healers and stranger folk instead.</p>' : ''}
      <button class="primary" data-act="fight">${boss ? `Fight ${h(run.day.bossName)}` : run.room === 0 ? 'Enter room 1' : `Fight room ${next}`}</button>
    </div>`}
  </section>`;
}
/** Light up the carried things that combo with the hovered item/skill. */
function markCombos(id: string) {
  const m = id ? modById(id) : null;
  ui.querySelectorAll<HTMLElement>('.kit-i[data-id]').forEach(k => k.classList.toggle('combo', !!m && k.dataset.id !== id && !!synergy(m, modById(k.dataset.id!))));
}
function showDetail(id: string) {
  const el = document.getElementById('detail'); if (!el) return;
  const m = shopMods().find(x => x.id === id); if (!m) return;
  const pc = price(m), dv = Math.round((pc / m.cost - 1) * 100), item = isItem(m);
  const worth = item ? pc * SCORE.gold : 0;
  const status = owned(m) ? (boughtNow(m) ? 'Owned. Click again to sell it back.' : 'Owned.')
    : afford(m) ? `Click to buy.${item ? ` Keeping the gold instead is worth ${worth.toLocaleString()} points (a kill is ${SCORE.kill.toLocaleString()}).` : ''}` : `Not enough ${item ? 'gold' : 'xp'}.`;
  const mine = ownedMods().filter(o => o.id !== m.id).map(o => [o, synergy(m, o)] as const).filter(([, w]) => w);
  const shop = shopMods().filter(o => !owned(o) && o.id !== m.id).map(o => [o, synergy(m, o)] as const).filter(([, w]) => w);
  const combos = [...mine.map(([o, w]) => `<span class="cb own">${h(o.name)} <i>${h(w)}</i></span>`), ...shop.slice(0, 4).map(([o, w]) => `<span class="cb">${h(o.name)} <i>${h(w)}</i></span>`)];
  el.innerHTML = `${img(spriteOf(m), 'px big')}<div><div class="d-name">${h(m.name)} <span class="tag kind-${kindOf(m)}">${kindOf(m)}</span>${elemTag(m)}</div>
    <div class="d-desc">${paintText(m.desc)}</div>${combos.length ? `<div class="combos">✦ Combos: ${combos.join('')}</div>` : ''}<div class="mute small">${h(status)}</div></div>
    <div class="d-price"><b class="${item ? 'g' : 'x'}">${pc} ${item ? 'gold' : 'xp'}</b>
    <span class="${dv > 0 ? 'up' : dv < 0 ? 'down' : 'mute'}">${dv === 0 ? 'standard price' : `${dv > 0 ? '+' : ''}${dv}% today`}</span></div>`;
}

// ---------- NPC between rooms ----------
function offerIcon(o: Offer) {
  const [k, id] = o.icon.split(':');
  if (k === 'i') return itemSprite(id);
  if (k === 's') return skillSprite(id);
  if (k === 'b') return shapeSprite(boonIcon(modById(id)), id);
  return o.icon === 'coin' ? coinSprite() : starSprite();
}
function htmlNpc() {
  const npc = npcOf(run);
  const next = run.room + 1, boss = next % DAILY_ROOMS === 0;
  const { stats: s } = heroStats(run.day, run.owned);
  const cost = (o: Offer) => [o.gold ? `${o.gold} gold` : '', o.xp ? `${o.xp} xp` : ''].filter(Boolean).join(' + ') || 'free';
  const offers = run.offers.map(o => {
    const m = o.key.startsWith('item:') || o.key.startsWith('skill:') ? modById(o.key.split(':')[1]) : null;
    const have = !!m && (run.owned.items.includes(m.id) || run.owned.skills.includes(m.id));
    const used = run.used.includes(o.key) || have, ok = run.gold >= o.gold && run.xp >= o.xp;
    const syn = m && ownedMods().some(x => synergy(m, x));
    return `<div class="offer ${used ? 'used' : ok ? '' : 'poor'}" data-tip="${h(m ? modTip(m) : `${o.name}\n${bullets(o.desc)}\nCosts ${cost(o)}.`)}"${m ? ` data-mod="${m.id}"` : ''}>${img(offerIcon(o))}
      <div><b>${h(o.name)}</b>${m ? elemTag(m) : ''}${o.markup ? ' <span class="tag up" data-tip="Cornered market: +50%.">+50%</span>' : ''}${syn ? ' <i class="spk">✦ combos</i>' : ''}<div class="small">${paintText(o.desc)}</div></div>
      <button class="${used ? '' : 'buy'}" data-act="npc:${o.key}" ${used || !ok ? 'disabled' : ''}>${have ? 'Owned' : used ? 'Done' : o.gain ? `${o.gold || o.xp ? cost(o) + ' → ' : ''}+${o.gain.gold ? o.gain.gold + ' gold' : o.gain.xp + ' xp'}` : cost(o)}</button></div>`;
  }).join('');
  return `
  ${heroBar()}
  <section class="card npc">
    <div class="npc-head">${img(kNpc(npc.id, npc.look[0], npc.look[1]), 'px big char npc-spr')}
      <div>${lvFlash ? `<div class="lvlup">LEVEL UP! Level ${levelOf(run)} kicks in next room.</div>` : ''}<h2 class="npc-role">${h(npc.role)}</h2><div class="npc-name">${h(npc.name)}</div>${talk(say || npc.line, 'left', npc.name)}</div>
      <div class="purse col">${img(coinSprite(), 'px sm')}<b>${run.gold}</b> gold<span class="sep"></span>${img(starSprite(), 'px sm')}<b>${run.xp}</b> xp</div></div>
    <div class="offers">${offers || '<p class="mute">Nothing for you here today. Maybe next time.</p>'}</div>
    <p class="mute small">Each offer once. Unspent gold breaks score ties; unspent xp scores nothing.</p>
  </section>
  <section class="cols">
    <div class="card"><h2>Build</h2>${myStats()}<div class="chips"><span class="chip cls-chip" data-tip="${h(abilityTip(run.day.cls))}">${h(run.day.cls.ability)}</span>${extras(s, run)}</div>${rotationHtml()}</div>
    ${inVs() ? vsNextCard() : `<div class="card next ${boss ? 'boss' : ''}">
      <h2>${next > DAILY_ROOMS ? `Room ${next} (infinite)` : `Room ${next} of ${DAILY_ROOMS}`}</h2>
      ${foeList(roomFoes(run.day, next))}
      <button class="primary" data-act="fight">${boss ? `Fight ${h(next === DAILY_ROOMS ? run.day.bossName : roomFoes(run.day, next)[0].name)}` : `Fight room ${next}`}</button>
      ${infinite && !watching ? `<button class="retire" data-act="fin" data-tip="${h(`Leave the dungeon now and bank your score: ${run.room} rooms cleared.`)}">Retire</button>` : ''}
    </div>`}
  </section>
  ${!inVs() && (next === DAILY_ROOMS - 1 || next === DAILY_ROOMS) ? `<section class="card boss intel"><h2>Scouting report: ${h(run.day.bossName)}</h2>
    <p class="mute small">What the ${h(run.day.boss.name)} waiting in room ${DAILY_ROOMS} does, and when.</p>
    <ul class="abil full">${bossTraits(run.day.boss).map(([n, how]) => `<li><b>${h(n)}</b> <span>${h(how)}</span></li>`).join('')}</ul></section>` : ''}`;
}

// ---------- reward choice ----------
const CHOICES: Choice[] = ['loot', 'purse', 'heal'];
/** Level badge + level-up button next to the hero. Live runs only; replays show the badge. */
const lvTag = (r: Run) => {
  const L = levelOf(r), c = nextLevelCost(r);
  if (r !== run || watching || mode === 'battle') return `<span class="lv">LV ${L}</span>`;
  if (L >= MAX_LEVEL) return `<span class="lv">LV ${L} · max</span>`;
  if (!canLevel(r)) return `<span class="lv">LV ${L}</span><button class="lvbtn" disabled data-tip="${h('Levels unlock inside the dungeon: room 1 is fought at level 1.')}">LV ${L + 1}: after room 1</button>`;
  const ok = r.xp >= c;
  return `<span class="lv">LV ${L}</span><button class="lvbtn ${ok ? 'ready' : ''}" data-act="lvl" ${ok ? '' : 'disabled'} data-tip="${h(`Level up: ${levelText(L + 1, r.day.cls)}. From the next room.`)}">${ok ? `▲ Level up · ${c} xp` : `LV ${L + 1}: ${c} xp`}</button>`;
};
let lvFlash = false;
function htmlChoice() {
  const n = run.room, loot = lootFor(run), p = purse(n), maxHp = heroStats(run.day, run.owned).stats.maxHp;
  const card = (c: Choice, i: number, pic: string, title: string, body: string, note: string, tip = `${title}\n${body}\n${note}`) =>
    `<button class="choice ${cursor === i ? 'cursor' : ''}" data-act="choose:${c}" data-tip="${h(tip)}"><span class="key">${i + 1}</span>${pic}<h3>${title}</h3><p>${body}</p><small>${note}</small></button>`;
  if (n % DAILY_ROOMS === 0) return htmlBossReward(loot, p, maxHp);
  return `
  ${heroBar()}
  ${inVs() ? vsChoiceBand(n) : `<section class="hero-band"><h1>Room ${n} cleared</h1><p class="lede">Pick one reward. Then someone is waiting down the corridor.</p>`}${lvFlash ? `<div class="lvlup">LEVEL UP! Level ${levelOf(run)} kicks in next room.</div>` : ''}</section>
  <section class="choices">
    ${lootOwned(run) ? card('loot', 0, img(skillSprite(loot.id), 'px big'), h(loot.name), `You already own one. Take its value instead: +${loot.cost} xp.`, `+${loot.cost} xp`, `${loot.name}\nYou already own this, so it pays out its value: +${loot.cost} xp.`)
      : card('loot', 0, img(skillSprite(loot.id), 'px big'), h(loot.name), paintText(loot.desc), `free · usually ${loot.cost} xp`, modTip(loot))}
    ${card('purse', 1, img(coinSprite(), 'px big'), `+${p.gold} gold, +${p.xp} xp`, 'Spend it with the folk between rooms, or keep it.', `${(p.gold * SCORE.gold).toLocaleString()} pts if unspent`)}
    ${card('heal', 2, img(itemSprite('potion'), 'px big'), 'Heal to full + barrier', `${hpOf(run) >= maxHp ? 'Already at full HP, but' : `Recover all ${maxHp - hpOf(run)} missing HP, and`} start the next fight with ${Math.round(maxHp / 2)} barrier.`, `HP ${hpOf(run)}/${maxHp} → ${maxHp}/${maxHp} · barrier ${Math.round(maxHp / 2)}`)}
  </section>
  <p class="mute small center">Rest restores ${heroStats(run.day, run.owned).stats.rest} HP after each room; MP refills fully.</p>
  <section class="card"><h2>Your stats</h2>${myStats()}<div class="chips"><span class="chip cls-chip" data-tip="${h(abilityTip(run.day.cls))}">${h(run.day.cls.ability)}</span>${extras(heroStats(run.day, run.owned).stats, run)}</div>${rotationHtml()}</section>`;
}
function htmlBossReward(loot: Mod, p: { gold: number; xp: number }, maxHp: number) {
  const tile = (pic: string, title: string, body: string, tip: string) => `<div class="choice all" data-tip="${h(tip)}">${pic}<h3>${title}</h3><p>${body}</p></div>`;
  return `
  ${heroBar()}
  <section class="hero-band win"><h1>Boss slain</h1><p class="lede">The boss drops everything: take all three rewards.</p>${lvFlash ? `<div class="lvlup">LEVEL UP! Level ${levelOf(run)} kicks in next room.</div>` : ''}</section>
  <section class="choices">
    ${lootOwned(run) ? tile(img(skillSprite(loot.id), 'px big'), h(loot.name), `Already owned: +${loot.cost} xp.`, `${loot.name}\nYou already own this, so it pays out its value: +${loot.cost} xp.`) : tile(img(skillSprite(loot.id), 'px big'), h(loot.name), paintText(loot.desc), modTip(loot))}
    ${tile(img(coinSprite(), 'px big'), `+${p.gold} gold, +${p.xp} xp`, 'Spend it, or keep it for points.', `+${p.gold} gold, +${p.xp} xp\nWorth ${(p.gold * SCORE.gold).toLocaleString()} points if unspent.`)}
    ${tile(img(itemSprite('potion'), 'px big'), 'Heal to full + barrier', `HP ${hpOf(run)} → ${maxHp}, barrier ${Math.round(maxHp / 2)} next fight`, `Heal to full\nHP ${hpOf(run)}/${maxHp} → ${maxHp}/${maxHp}, and ${Math.round(maxHp / 2)} barrier at the start of the next fight.`)}
  </section>
  <section class="btns center"><button class="primary" data-act="choose:all">Take all three</button></section>
  <section class="card"><h2>Your stats</h2>${myStats()}<div class="chips"><span class="chip cls-chip" data-tip="${h(abilityTip(run.day.cls))}">${h(run.day.cls.ability)}</span>${extras(heroStats(run.day, run.owned).stats, run)}</div>${rotationHtml()}</section>`;
}
function foeList(nf: ReturnType<typeof roomFoes>) {
  return `<ul class="foes">${nf.map(f => `<li data-tip="${h(`${f.hp} HP, ${f.atk} ATK, ${f.def} DEF${f.mag ? `, ${f.mag} MAG` : ''}, ${f.spd} SPD. ` + (f.abil.map(a => (a === 'bolt' && f.spell ? spellWords(f.spell)[1] : ABILITY_TIP[a])).join(' ') || (f.elite ? '' : 'No special abilities.')) + (f.elite ? ` Elite: hits leave you ${eliteWord(f.elite)}.` : ''))}"><span class="fi">${img(monsterSprite(f.kind), 'px sm char')}<b>${h(f.name)}</b></span><span>${f.hp} hp · ${f.atk} atk · ${f.def} def${f.mag ? ` · ${f.mag} mag` : ''} · ${f.spd} spd${f.abil.length ? ` · ${f.abil.map(a => (a === 'bolt' && f.spell ? spellWords(f.spell)[0] : ABILITY_DESC[a])).join(', ')}` : ''}${f.elite ? ` · <span class="kw" style="--kc:${STATUS_INFO[f.elite[0]].color}">elite: ${eliteWord(f.elite)}</span>` : ''}</span></li>`).join('')}</ul>`;
}
function pick(c: Choice) {
  choose(run, c); sfx(c === 'purse' ? 'gold' : c === 'heal' ? 'heal' : 'buy');
  cursor = 0; hover = '';
  mode = run.room === DAILY_ROOMS && !infinite ? 'victory' : 'npc'; say = '';
  writeSave(); render(); if (inVs()) vsSend();
}

const eliteWord = ([k, n]: [string, number]) => `${k === 'mark' ? 'Marked' : STATUS_INFO[k as Status].name} ${n}`;

// ---------- battle ----------
interface Pop { i: number; text: string; c: string; col?: string; big?: boolean }
interface Frame { refl?: boolean; intro?: boolean; aim?: number; lunge?: number; flash?: number[]; pops?: Pop[]; banner?: [string, string]; dying?: number; heroDead?: boolean; cast?: boolean; by?: number } // by: who casts or reflects, -1 you (default) or 0 the other hero (vs)
let gone = new Set<number>();
let shownKills = 0;
let bFoes: Foe[] = [];
/** vs: the other hero's run, whose pets and skeletons stand on their side. Null in the dungeon. */
let rival: Run | null = null;
const byId = (id: string) => document.getElementById(id);

function controls() {
  return `<div class="ctl">${[1, 2, 4, 8].map((v, i) => `<button data-bact="speed:${v}" class="${speed === v ? 'on' : ''}" title="key ${i + 1}">${v}x</button>`).join('')}
    <span class="sp"></span><button class="pbtn" data-bact="pause" title="Space">${paused ? '▶ Play' : '❚❚ Pause'}</button><button data-bact="skip" title="Enter">Skip ▸▸</button>${watching ? '<button data-bact="stop">Stop replay</button>' : ''}</div>`;
}
function refreshCtl() { screen.querySelectorAll<HTMLElement>('[data-bact^="speed:"]').forEach(b => b.classList.toggle('on', b.dataset.bact === `speed:${speed}`)); screen.style.setProperty('--t', `${Math.round(160 / speed)}ms`); }
/** The one foe is another player's hero: they cast, heal and fall exactly as you do. */
const isDuel = () => !!bFoes[0]?.kind.startsWith('hero:');
function setupArena(foes: Foe[], ev: Ev) {
  bFoes = [...foes]; hudBase = null;
  const duel = isDuel(), boss = foes[0].boss && !duel; // a vs opponent is hero-sized
  const tag = duel ? `Round ${ev.room} of ${VS_ROUNDS}` : (watching ? 'Replay · ' : '') + (ev.room > DAILY_ROOMS ? `Room ${ev.room} · infinite` : `Room ${ev.room} of ${DAILY_ROOMS}`);
  screen.className = 'arena' + (boss ? ' bossfight' : '');
  screen.innerHTML = `
  <div class="a-top"><span class="a-tag">${h(tag)}</span>${duel ? '' : `<span class="a-kills">kills <b id="a-k">${shownKills}</b></span>`}</div>
  <div class="stage" id="a-stage" data-bact="pause"><div class="pausemark">❚❚ Paused</div>
    <div class="torch l"></div><div class="torch r"></div>
    <div class="side h"><div class="unit" id="u-1"><img class="spr" src="${heroImg()}" alt=""><i class="shadow"></i>${director ? '<div class="nm"><div class="bar"><i id="a-hbar"></i></div></div>' : ''}</div><div class="allies" id="a-al"></div><div class="pets" id="a-pets">${petsHtml(view.run)}</div></div>
    <div class="side f n${foes.length}${duel ? ' duel' : ''}">${foes.map((fo, i) => `<div class="unit foe${boss ? ' big' : ''}${fo.elite ? ' elite' : ''}" id="u${i}">
      <div class="nm"><span>${h(fo.name)}</span><div class="bar"><i></i></div><div class="badges" id="bd${i}"></div></div><img class="spr${fo.kind.startsWith('hero:') ? ' champ' : ''}" src="${foeSprite(fo)}" alt=""><i class="shadow"></i></div>`).join('')}${duel ? `<div class="allies" id="f-al"></div><div class="pets" id="f-pets">${rival ? petsHtml(rival) : ''}</div>` : ''}</div>
    <div class="banner" id="a-ban"></div>
  </div>
  <div class="hud"><div class="who">${img(heroImg(), 'px sm char')}<b>${h(view.name)}</b><span class="mute small">${h(view.run.day.cls.name)}</span>${lvTag(view.run)}</div>
    <div id="a-hp" class="m"></div><div id="a-mp" class="m"></div><div class="badges hb" id="a-hs" aria-label="Conditions on you"></div><div class="hstats" id="a-st"></div>${kitHtml(view.run)}</div>
  ${watching ? '' : '<div class="log" id="a-log"></div>'}
  ${controls()}`; // replays: no mini log (the replay log beside the arena has every line), controls right under the stats
  refreshCtl();
  fitArena();
}
/** A foe's sprite: a vs champion is the other hero, facing you. */
const foeSprite = (fo: Foe) => { if (!fo.kind.startsWith('hero:')) return monsterSprite(fo.kind); const c = CLASSES.find(x => x.id === fo.kind.slice(5)); return classSprite(c?.id ?? 'knight', c?.color ?? '#ccc'); };
/** A summoned foe walks into the room. */
function addUnit(fo: Foe) {
  const side = screen.querySelector<HTMLElement>('.side.f'); if (!side) return;
  const i = bFoes.length; bFoes.push(fo);
  side.insertAdjacentHTML('beforeend', `<div class="unit foe" id="u${i}"><div class="nm"><span>${h(fo.name)}</span><div class="bar"><i></i></div><div class="badges" id="bd${i}"></div></div><img class="spr" src="${foeSprite(fo)}" alt=""><i class="shadow"></i></div>`);
  side.className = `side f n${bFoes.length}`;
  fitArena(true);
}
/** Too many foes for the room? Keep their size and overlap them like a crowd, staggered so names stay readable. */
function fitArena(reset = false) {
  const stage = byId('a-stage'), side = stage?.querySelector<HTMLElement>('.side.f'); if (!stage || !side) return;
  const units = [...side.querySelectorAll<HTMLElement>('.unit.foe')];
  if (reset) { side.classList.remove('crowd'); units.forEach(u => (u.style.marginLeft = '')); }
  // checked before any measuring: reading a box forces a layout, and this runs on every battle step
  if (side.classList.contains('crowd') || units.length < 2) return;
  const box = stage.getBoundingClientRect(); if (!box.width) return;
  const out = () => units.some(u => { if (u.classList.contains('gone')) return false; const r = u.getBoundingClientRect(); return r.top < box.top + 2 || r.bottom > box.bottom + 1 || r.left < box.left - 1 || r.right > box.right + 1; });
  if (!out()) return;
  side.classList.add('crowd');
  const avail = side.getBoundingClientRect().width, widths = units.map(u => u.getBoundingClientRect().width);
  const total = widths.reduce((a, b) => a + b, 0);
  if (total <= avail) return;
  const ov = Math.ceil((total - avail) / (units.length - 1));
  units.forEach((u, k) => { if (k) u.style.marginLeft = `-${ov}px`; });
}
addEventListener('resize', () => { if (mode === 'battle') fitArena(true); });
/** The hero's side unit an event is about: one of your skeletons when it acts or is hit, else the hero. */
let curAlly: number | undefined, curFoeAlly: number | undefined; // curFoeAlly: the other hero's (vs)
const heroUnit = () => (curAlly !== undefined && byId('al' + curAlly)) || byId('u-1');
const unitOf = (i: number) => (i === -1 ? heroUnit() : (i === 0 && curFoeAlly !== undefined && byId('fal' + curFoeAlly)) || byId('u' + i));
/** Pets stand beside you in the arena. They act on their own and can't be targeted. [id, sprite, name] */
function petsOf(r: Run): [string, string, string][] {
  const out: [string, string, string][] = [...r.owned.items, ...r.owned.skills].filter(id => PETS.has(id)).map(id => { const m = modById(id); return [id, isItem(m) ? itemSprite(id) : skillSprite(id), m.name]; });
  if (r.day.cls.fx?.some(f => f.say)) out.unshift([`cls:${r.day.cls.id}`, r.day.cls.id === 'druid' ? itemSprite('wolf') : itemSprite('fireflask'), r.day.cls.id === 'druid' ? 'Wolf' : 'Flask']);
  return out;
}
const petsHtml = (r: Run) => petsOf(r).map(([id, src, nm]) => `<div class="pet" data-pet="${h(id)}" data-tip="${h(nm)} (pet)"><img class="spr" src="${src}" alt=""></div>`).join('');
/** The pet acting in this event hops. */
function drawPets(pet?: string, box = 'a-pets') {
  document.querySelectorAll<HTMLElement>(`#${box} .pet`).forEach(p => p.classList.toggle('act', !!pet && p.dataset.pet === pet));
}
/** Your skeletons stand in front of you (Necromancer): one unit each, with an HP bar; crumbled ones fade out. */
function drawAllies(al?: string, side: 'a' | 'f' = 'a') {
  const box = byId(side + '-al'), id = side === 'a' ? 'al' : 'fal'; if (!box) return;
  const list = (al ?? '').split(' ').filter(Boolean).map(x => x.split('/').map(Number));
  list.forEach(([hp, max], k) => {
    let u = byId(id + k);
    if (!u) {
      box.insertAdjacentHTML('beforeend', `<div class="unit ally" id="${id}${k}"><div class="nm"><span>Skeleton</span><div class="bar"><i></i></div></div><img class="spr" src="${monsterSprite('skeleton')}" alt=""><i class="shadow"></i></div>`);
      u = byId(id + k)!;
    }
    (u.querySelector('.bar i') as HTMLElement).style.width = `${Math.max(0, (hp / Math.max(1, max)) * 100)}%`;
    u.classList.toggle('gone', hp <= 0);
  });
}
function popAt(p: Pop) {
  if (skip) return;
  const u = unitOf(p.i); if (!u) return;
  const el = document.createElement('span'); el.className = 'pop ' + p.c + (p.big ? ' big' : ''); el.textContent = p.text;
  if (p.col) el.style.color = p.col;
  const ms = Math.max(260, 900 / speed);
  el.style.animationDuration = `${ms}ms`;
  u.appendChild(el); setTimeout(() => el.remove(), ms + 30);
  // keep the text inside the arena
  const box = (u.closest('.stage') ?? screen).getBoundingClientRect(), r = el.getBoundingClientRect();
  if (r.right > box.right - 4) el.style.marginLeft = `${box.right - 4 - r.right}px`;
  else if (r.left < box.left + 4) el.style.marginLeft = `${box.left + 4 - r.left}px`;
}
function drawBattle(ev: Ev, f: Frame, log: string[]) {
  const stage = byId('a-stage'); if (!stage) return;
  stage.classList.toggle('intro', !!f.intro);
  const hero = byId('u-1')!;
  drawAllies(ev.al);
  drawPets(ev.pet);
  curAlly = ev.ally !== undefined && ev.al ? ev.ally : undefined;
  drawAllies(ev.foe?.al, 'f'); drawPets(ev.foe?.pet, 'f-pets');
  curFoeAlly = ev.foe?.ally;
  const hu = heroUnit()!, allyOn = hu !== hero, duel = isDuel(), by = f.by ?? -1;
  hero.className = ['unit', f.cast && by === -1 && !allyOn ? 'cast' : '', f.refl && by === -1 ? 'refl' : '', f.flash?.includes(-1) && !allyOn ? 'hit' : '', f.heroDead ? 'dead' : '', f.aim === -1 && f.lunge !== undefined && !allyOn ? 'aimed' : ''].join(' ');
  document.querySelectorAll<HTMLElement>('.unit.ally').forEach(u => { u.style.transform = ''; u.classList.remove('hit', 'aimed'); });
  if (allyOn) { if (f.flash?.includes(-1)) hu.classList.add('hit'); if (f.aim === -1 && f.lunge !== undefined) hu.classList.add('aimed'); }
  bFoes.forEach((fo, i) => {
    const u = byId('u' + i); if (!u) return;
    const acts = duel && by === i; // the other hero casts as you do, and falls as you do
    u.className = ['unit foe', fo.boss && !duel ? 'big' : '', duel ? (gone.has(i) || f.dying === i ? 'dead' : '') : gone.has(i) ? 'gone' : f.dying === i ? 'dying' : '',
      f.cast && acts && curFoeAlly === undefined ? 'cast' : '', f.refl && acts ? 'refl' : '', f.flash?.includes(i) ? 'hit' : '', f.aim === i && f.lunge !== undefined ? 'aimed' : ''].join(' ');
    (u.querySelector('.bar i') as HTMLElement).style.width = `${Math.max(0, (ev.foes[i] / fo.maxHp) * 100)}%`;
    const bd = byId('bd' + i); if (bd) bd.innerHTML = badgeHtml(ev.fs?.[i] ?? '') + (ev.foe ? heroBadgeHtml(ev.foe.hs, bFoes[0].name) : '');
  });
  // the attacker leaps most of the way to its target, so it's obvious who is hit
  [-1, ...bFoes.map((_, i) => i)].forEach(i => { const u = byId(i === -1 ? 'u-1' : 'u' + i); if (u) u.style.transform = ''; });
  fitArena();
  if (f.lunge !== undefined && f.aim !== undefined && f.aim !== f.lunge) {
    const a = unitOf(f.lunge), t = unitOf(f.aim);
    if (a && t) {
      const ra = a.querySelector('.spr')!.getBoundingClientRect(), rt = t.querySelector('.spr')!.getBoundingClientRect();
      const dx = (rt.left + rt.width / 2) - (ra.left + ra.width / 2), dy = (rt.bottom - ra.bottom);
      a.style.transform = `translate(${Math.round(dx * 0.62)}px, ${Math.round(dy * 0.62)}px)`;
      if (!skip) { const sl = document.createElement('span'); sl.className = 'slash'; t.appendChild(sl); setTimeout(() => sl.remove(), Math.max(200, 450 / speed)); }
    }
  }
  byId('a-hp')!.innerHTML = meter('HP', ev.hp, ev.maxHp, 'hp' + (ev.hp < ev.maxHp * 0.3 ? ' low' : ''));
  { const b = byId('a-hbar'); if (b) b.style.width = `${Math.max(0, (ev.hp / Math.max(1, ev.maxHp)) * 100)}%`; }
  byId('a-mp')!.innerHTML = meter('MP', ev.mp, ev.maxMp, 'mp');
  const toks = (ev.hs ?? '').split(' ').filter(Boolean), isStat = (t: string) => /^(atk|def|mag|res|spd)[+-]/.test(t);
  byId('a-hs')!.innerHTML = heroBadgeHtml(toks.filter(t => !isStat(t)).join(' ')) + (ev.foe ? badgeHtml(ev.foe.on, true) : '');
  byId('a-st')!.innerHTML = hudStats(toks.filter(isStat));
  { const k = byId('a-k'); if (k) k.textContent = String(shownKills); }
  const ban = byId('a-ban')!;
  ban.textContent = f.banner?.[0] ?? ''; ban.className = 'banner ' + (f.banner ? 'on ' + f.banner[1] : '');
  const lg = byId('a-log'); if (lg) lg.innerHTML = log.slice(-3).map((l, i, a) => `<div class="${i === a.length - 1 ? '' : 'old'}">${h(l)}</div>`).join('');
  f.pops?.forEach(popAt);
}

const elCol = (el?: string) => (el && el in STATUS_INFO ? STATUS_INFO[el as Status].color : el === 'react' ? '#ff9ad4' : el === 'gold' ? '#ffd84a' : el === 'buff' ? '#3ee8c8' : el === 'debuff' ? '#ff9a5a' : undefined);
/** One-line condition text for badges and boxes; the almanac keeps the full rules. */
const STATUS_SHORT: Partial<Record<Status, string>> = {
  burn: '2x stacks as damage each turn, then halves.', chill: '-1 SPD per stack. 5: Frozen.', shock: 'Next hit +15% per stack.', poison: '1x stacks as damage each turn. Never fades.',
  bleed: 'Damage when it attacks, then -1.', wet: 'Soaked. Repels Oil.', oil: '+1 Evade per stack (max +5). You get it too. Halves each turn.',
  mark: '+10% damage taken per stack.', confuse: 'Next attack hits another foe.', tracked: "Can't evade. +20% damage taken.",
};
const HERO_BADGE: Record<string, [string, string, string]> = {
  barrier: ['🛡', '#7ad4ff', 'Barrier: soaks damage before HP.'], poison: ['☠', '#8ae05a', 'Poisoned: lose this much HP each turn.'],
  atk: ['⚔', '#ff8a5a', 'ATK changed this room.'], def: ['⛨', '#c8c8b0', 'DEF changed this room.'], mag: ['✦', '#c8a0ff', 'MAG changed this room.'],
  spd: ['»', '#6ee87a', 'SPD changed this room.'],
  hbleed: ['🩸', '#ff5a7a', 'Bleeding: lose this much HP each turn, then one less.'], hmark: ['◎', '#ff5ad0', 'Marked: you take +10% damage per stack.'],
  hburn: ['🔥', '#ff8a3c', 'Burning: lose this much HP each turn, then it halves.'], hchill: ['❄', '#8ae0ff', 'Chilled: -1 SPD per stack, one fades each turn.'], hoil: ['🛢', '#c0a060', 'Oiled: +1 Evade per stack (max +5), halves each turn.'],
  hshock: ['ϟ', '#fee761', 'Shocked: lose 2 HP per stack each turn, then one less.'],
  htracked: ['🎯', '#ff706d', "Tracked: you can't evade, you take +20% damage, and your Bleed won't fade."],
  stand: ['✚', '#ffd84a', 'Last Stand ready: survive one killing blow.'], wind: ['❦', '#6ee87a', 'Second Wind ready: heal 50% once below 25%.'],
};
/** Your stats in battle, live: what you walked in with plus this fight's changes. */
let hudBase: Stats | null = null;
function hudStats(changes: string[]) {
  const b = hudBase ?? (hudBase = heroStats(view.run.day, view.run.owned).stats);
  const d: Record<string, number> = {}; changes.forEach(t => { const m = /^([a-z]+)([+-]\d+)$/.exec(t); if (m) d[m[1]] = +m[2]; });
  const cell = (k: string, label: string, v: number, sign = false) => { const x = d[k] ?? 0, n = v + x; return `<span class="${x > 0 ? 'up' : x < 0 ? 'dn' : ''}"><i>${label}</i>${sign && n > 0 ? '+' : ''}${n}</span>`; };
  return cell('atk', 'ATK', b.atk) + cell('def', 'DEF', b.def) + cell('mag', 'MAG', b.mag) + cell('spd', 'SPD', b.spd) + cell('crit', 'Crit', b.crit, true) + cell('evade', 'Evade', b.evade, true);
}
/** who: whose badges, when they aren't yours (vs). */
function heroBadgeHtml(hs: string, who = '') {
  return hs.split(' ').filter(Boolean).map(t => {
    const k = t.match(/^[a-z]+/)![0], n = t.slice(k.length), b = HERO_BADGE[k];
    return b ? `<b class="bdg" style="--bc:${b[1]}" data-tip="${h((who ? `On ${who}. ` : '') + b[2])}">${b[0]}${n}</b>` : '';
  }).join('');
}
/** Tiny icons of everything the hero carries: items, skills, spells. */
function kitHtml(r: Run) {
  if (director) { // a clip lists the build by name, the class ability first
    const row = (src: string, name: string) => `<div class="clip-row">${img(src, 'px')}<span>${h(name)}</span></div>`;
    const own = (ids: string[]) => ids.map(id => { const m = modById(id); return row(spriteOf(m), m.name); }).join('');
    const boons = (r.owned.boons ?? []).filter(id => !/^lv\d+$/.test(id)).map(id => { const m = modById(id); return row(shapeSprite(boonIcon(m), id), m.name); }).join('');
    return `<div class="kit">${row(classSprite(r.day.cls.id, r.day.cls.color), r.day.cls.ability)}${own(r.owned.items)}${own(r.owned.skills)}${boons}</div>`;
  }
  const list = (ids: string[], cls: string) => ids.map(id => { const m = modById(id); return `<span class="kit-i ${cls}" data-id="${id}" data-tip="${h(modTip(m, { kit: true }))}">${img(spriteOf(m), 'px')}</span>`; }).join('');
  const skills = r.owned.skills.filter(id => !spellOf(id)), spells = r.owned.skills.filter(id => spellOf(id));
  // the class ability first, then every NPC boon (levels show in the LV badge instead)
  const c = r.day.cls;
  const ability = `<span class="kit-i cl" data-tip="${h(`${c.ability} (${c.name} ability)\n${bullets(c.desc)}`)}">${img(classSprite(c.id, c.color), 'px')}</span>`;
  const boons = (r.owned.boons ?? []).filter(id => !/^lv\d+$/.test(id)).map(id => { const m = modById(id); return `<span class="kit-i bn" data-tip="${h(`${m.name} (from a stranger)\n${bullets(m.desc)}`)}">${img(shapeSprite(boonIcon(m), id), 'px')}</span>`; }).join('');
  const any = r.owned.items.length + r.owned.skills.length;
  return `<div class="kit">${ability}${boons}${any ? list(r.owned.items, 'it') + list(skills, 'sk') + list(spells, 'sp') : boons ? '' : '<span class="mute small">empty-handed</span>'}</div>`;
}
/** Conditions on a foe, or (you, vs only) the ones the other hero put on you. */
function badgeHtml(fs: string, you = false) {
  return fs.split(' ').filter(Boolean).map(t => {
    if (t === 'frozen') return `<b class="bdg" style="--bc:#8ae0ff" data-tip="${you ? 'Frozen: you skip your next turn; the next hit on you deals crit damage.' : 'Frozen: skips its next turn; your next hit deals crit damage.'}">🧊</b>`;
    const w = /^(atk|def|mag|res|spd)-(\d+)$/.exec(t);
    if (w) return `<b class="bdg" style="--bc:#ff9a5a" data-tip="${h(`${w[1].toUpperCase()} lowered by ${w[2]} this battle.`)}">▼${w[1].toUpperCase()}${w[2]}</b>`;
    if (t === 'blind') return `<b class="bdg" style="--bc:#c6addf" data-tip="Blinded by steam: ${you ? 'your' : 'its'} next attack misses.">💨</b>`;
    const k = t.replace(/\d+$/, '') as Status, n = t.slice(k.length);
    const info = STATUS_INFO[k]; return info ? `<b class="bdg" style="--bc:${info.color}" data-tip="${info.name} ${n}: ${h(STATUS_SHORT[k] ?? info.desc)}">${info.icon}${n}</b>` : '';
  }).join('');
}
const sleep = async (ms: number) => {
  setGrid(speed);
  await new Promise(r => setTimeout(r, skip ? 0 : gridDelay(ms / speed)));
  while (paused && !skip) await new Promise(r => setTimeout(r, 80));
};
function setPaused(p: boolean) {
  paused = p;
  screen.classList.toggle('paused', p);
  const b = screen.querySelector('[data-bact="pause"].pbtn'); if (b) b.textContent = p ? '▶ Play' : '❚❚ Pause';
}

/** Spell and reflect effects over the arena (src/fx.ts); nothing while skipping. */
function fxBeam(sp: string, targets: number[], by = -1) {
  const st = byId('a-stage'), hero = byId('u' + by); if (skip || !st || !hero) return;
  spellBeam(st, hero, targets.map(i => byId('u' + i)).filter((u): u is HTMLElement => !!u), sp, Math.max(240, 620 / speed));
}
function fxRefl(target: number, all: number[] = [], by = -1) {
  const st = byId('a-stage'), hero = byId('u' + by); if (skip || !st || !hero) return;
  const ms = Math.max(240, 560 / speed);
  if (target === -2) { all.forEach(i => retaliate(st, hero, byId('u' + i), ms)); return; }
  retaliate(st, hero, byId('u' + target), ms);
}
function castGlow(sp?: string, by = -1) { byId('u' + by)?.style.setProperty('--cc', sp ? spellRamp(sp)[2] : '#b49bff'); }

/** Animate one battle. Returns false if interrupted. */
async function animate(my: number, events: Ev[], foes: Foe[]): Promise<boolean> {
  skip = false; gone = new Set(); screen.classList.toggle('paused', paused);
  if (speed > 2) { speed = 2; refreshCtl(); } // each fight starts at 2x at most
  cue('fight', events[0].room);
  if (director) return cinematic(my, events, foes);
  shownKills = view.run.kills - events.filter(e => e.kind === 'kill').length;
  const log: string[] = [];
  const show = (ev: Ev, f: Frame = {}) => { if (my === token) drawBattle(ev, f, log); };
  for (const ev of events) {
    if (my !== token) return false;
    if (ev.msg) { log.push(ev.msg); if (watching && ev.kind !== 'room') rlAdd(ev.msg); }
    // by: the hero behind this event. In vs the other hero (0) gets every animation you (-1) do; in the dungeon only you cast.
    const duel = isDuel(), by = duel && ev.actor === 0 ? 0 : -1, hero = ev.actor === by;
    const ally = by === 0 ? ev.foe?.ally : ev.ally;
    const everyone = () => (by === 0 ? [-1] : ev.foes.map((_, i) => i).filter(i => !gone.has(i)));
    switch (ev.kind) {
      case 'room':
        if (watching) { rlAdd(ev.room > DAILY_ROOMS ? `Room ${ev.room} · infinite` : `Room ${ev.room} of ${DAILY_ROOMS}`, 'rh'); if (ev.msg) rlAdd(ev.msg); }
        setupArena(foes, ev); sfx(foes[0].boss ? 'boss' : 'room');
        show(ev, { intro: true, banner: [foes[0].boss ? foes[0].name : `Room ${ev.room}`, foes[0].boss ? 'bs' : 'y'] });
        await sleep(900); show(ev); await sleep(300); break;
      case 'cast':
        if (duel ? ev.target === by : ev.target < 0) { castGlow(ev.sp, by); show(ev, { cast: true, by }); await sleep(260); break; }
      // fall through
      case 'hit': case 'crit': {
        if (ev.refl && hero && ev.target !== by) { // thorns, mirror, spikes, martyr: the blow bounces back
          sfx('block'); fxRefl(ev.target, [], by);
          show(ev, { refl: true, by, flash: [ev.target], pops: [{ i: ev.target, text: `↩${ev.amt}`, c: 'rf' }] }); await sleep(360); show(ev); await sleep(100); break;
        }
        if (ev.sp && hero && ev.target !== by) { // a spell: the beam flies first, then it lands
          sfx('spell'); castGlow(ev.sp, by); fxBeam(ev.sp, [ev.target], by);
          show(ev, { cast: true, by }); await sleep(170);
          show(ev, { cast: true, by, flash: [ev.target], pops: [{ i: ev.target, text: `${ev.amt}`, c: 'p', col: spellRamp(ev.sp)[2] }] }); await sleep(300);
          show(ev); await sleep(120); break;
        }
        const crit = ev.kind === 'crit', spell = ev.kind === 'cast';
        const pop: Pop = { i: ev.target, text: `${ev.amt}${crit ? '!' : ''}`, c: crit ? 'y' : ev.magic ? 'p' : 'r' };
        const self = ev.actor === ev.target;
        sfx(crit ? 'crit' : spell ? 'spell' : ev.target === -1 ? 'hurt' : 'hit');
        const melee = ally !== undefined || !(self || (spell && hero)); // a skeleton walks up and slashes
        show(ev, { lunge: melee ? ev.actor : undefined, aim: ev.target, cast: spell && hero && ally === undefined, by, flash: [ev.target], pops: [pop] });
        await sleep(crit || spell ? 380 : 270);
        show(ev); await sleep(140); break;
      }
      case 'spell': {
        const idx = everyone();
        sfx(ev.el === 'react' ? 'react' : 'spell');
        if (ev.refl) fxRefl(-2, idx, by);
        else if (ev.sp) { castGlow(ev.sp, by); fxBeam(ev.sp, idx, by); show(ev, { cast: true, by }); await sleep(200); }
        show(ev, { cast: !ev.refl && ev.el !== 'react' && ev.el !== 'shock', by, refl: ev.refl, flash: idx, pops: idx.map(i => ({ i, text: `${ev.amt}`, c: ev.magic ? 'p' : 'c', col: elCol(ev.el) })) }); await sleep(480); show(ev); await sleep(120); break;
      }
      case 'status': {
        if (ev.add) addUnit(ev.add);
        const idx = ev.target === -2 ? everyone() : [ev.target];
        sfx('status');
        const icon = ev.el && ev.el in STATUS_INFO ? STATUS_INFO[ev.el as Status].icon : ev.el === 'gold' ? '🪙' : ev.el === 'debuff' ? '▼' : '↑';
        show(ev, { pops: idx.map(i => ({ i, text: `${icon}${ev.amt || ''}`, c: 'st', col: elCol(ev.el) })) }); await sleep(230); break;
      }
      case 'dot':
        sfx('dot'); show(ev, { flash: [ev.target], pops: [{ i: ev.target, text: `${ev.amt}`, c: 'st', col: elCol(ev.el) }] }); await sleep(240); show(ev); await sleep(60); break;
      case 'react':
        sfx('react'); show(ev, { flash: ev.amt ? [ev.target] : [], pops: [{ i: ev.target, text: ev.msg.split('!')[0].split(' on ')[0] + (ev.amt ? ` ${ev.amt}` : ''), c: 'st', col: elCol(ev.el), big: true }] }); await sleep(520); show(ev); await sleep(80); break;
      case 'gold':
        sfx('gold'); show(ev, { pops: [{ i: by, text: `+${ev.amt} gold`, c: 'st', col: '#ffd84a' }] }); await sleep(260); break;
      case 'fheal':
        sfx('heal'); show(ev, { pops: [{ i: ev.target, text: `+${ev.amt}`, c: 'g' }] }); await sleep(ev.magic ? 380 : 200); break;
      case 'shield':
        sfx('shield'); show(ev, { cast: true, by, pops: [{ i: by, text: `+${ev.amt} shield`, c: 'c' }] }); await sleep(420); break;
      case 'miss': case 'block':
        if (ev.ally !== undefined && ev.actor >= 0) { // a foe's blow lands on one of your skeletons
          sfx('hit'); show(ev, { lunge: ev.actor, aim: -1, flash: [-1], pops: [{ i: -1, text: `${ev.amt}`, c: ev.magic ? 'p' : 'r' }] }); await sleep(270); show(ev); await sleep(100); break;
        }
        if (duel && ev.actor === ev.target) { // frozen or blinded: the turn is lost
          sfx('miss'); show(ev, { pops: [{ i: ev.target, text: ev.el === 'chill' ? 'frozen' : 'miss', c: 'c' }] }); await sleep(370); break;
        }
        if (ev.foe?.how && !['hit', 'crit'].includes(ev.foe.how) && ally === undefined) { // stopped short, but not a weapon blow: nobody leaps
          sfx(ev.sp ? 'spell' : ev.kind); if (ev.sp) { castGlow(ev.sp, by); fxBeam(ev.sp, [ev.target], by); } else if (ev.refl) fxRefl(ev.target, [], by);
          show(ev, { cast: !ev.refl, refl: ev.refl, by }); await sleep(170);
          show(ev, { cast: !ev.refl, refl: ev.refl, by, pops: [{ i: ev.target, text: ev.kind, c: 'c' }] }); await sleep(300); show(ev); await sleep(100); break;
        }
        sfx(ev.kind); show(ev, { lunge: ev.actor === ev.target ? undefined : ev.actor, aim: ev.target, pops: [{ i: ev.actor === -1 ? ev.target : -1, text: ev.kind === 'miss' ? 'miss' : 'block', c: 'c' }] }); await sleep(270); show(ev); await sleep(100); break;
      case 'heal':
        if (!ev.msg) { show(ev); break; }
        sfx('heal'); show(ev, { pops: [{ i: by, text: `+${ev.amt}`, c: 'g' }] }); await sleep(350); break;
      case 'revive':
        sfx('revive'); show(ev, { banner: [by === 0 ? `${foes[0].name} revives` : 'Revived', by === 0 ? 'r' : 'y'], pops: [{ i: by, text: `+${ev.amt}`, c: 'g' }] }); await sleep(800); break;
      case 'kill':
        shownKills++; sfx('kill');
        show(ev, { dying: ev.target }); await sleep(260); gone.add(ev.target); show(ev); await sleep(120); break;
      case 'clear':
        if (duel && ev.foes[0] <= 0) gone.add(0);
        sfx('clear'); show(ev, { banner: [duelBanner?.[0] ?? 'Victory', 'g'] }); await sleep(1000); break;
      case 'death':
        if (duel && ev.foes[0] <= 0) gone.add(0);
        sfx('death'); show(ev, { heroDead: !duel || ev.hp <= 0, banner: [duelBanner?.[1] ?? 'You died', 'r'] }); await sleep(1600); break;
    }
  }
  return my === token;
}

async function playRoom() {
  if (mode !== 'shop' && mode !== 'npc') return;
  if (inVs()) { vsLock(); return; }
  const my = ++token;
  mode = 'battle'; hover = ''; view = { run, name }; render(); window.scrollTo(0, 0);
  const { events, foes } = fight(run);
  if (!(await animate(my, events, foes))) return;
  if (run.dead) { if (canRise(run)) { mode = 'rise'; render(); window.scrollTo(0, 0); } else finish(); }
  else { mode = 'choice'; cursor = 0; writeSave(); render(); }
  if (inVs()) { vsSend(); vsAdvance(); }
}

// ---------- replay log: every line of the run, beside the arena ----------
const rlog = document.getElementById('rlog')!, rlBody = document.getElementById('rl-body')!, rlJump = document.getElementById('rl-jump')!;
let rlFollow = true, rlNow: HTMLElement | null = null;
const rlAtEnd = () => rlBody.scrollHeight - rlBody.scrollTop - rlBody.clientHeight < 6;
rlBody.addEventListener('scroll', () => { rlFollow = rlAtEnd(); rlog.classList.toggle('away', !rlFollow); }, { passive: true });
rlJump.addEventListener('click', () => { rlFollow = true; rlog.classList.remove('away'); rlBody.scrollTop = rlBody.scrollHeight; });
function rlOpen(on: boolean) {
  rlog.hidden = !on; document.body.classList.toggle('replaying', on);
  if (on) { rlBody.innerHTML = ''; rlNow = null; rlFollow = true; rlog.classList.remove('away'); }
}
function rlAdd(text: string, cls = '') {
  if (rlog.hidden) return;
  const d = document.createElement('div'); d.className = cls ? `${cls} now` : 'now'; d.innerHTML = cls === 'rh' ? h(text) : paintText(text);
  rlNow?.classList.remove('now'); rlNow = d;
  rlBody.appendChild(d);
  if (rlFollow) rlBody.scrollTop = rlBody.scrollHeight;
}

// ---------- watch a recorded run ----------
function interlude(lines: [string, string][]) {
  lines.forEach(([t, c]) => rlAdd(t, c ? `r${c}` : ''));
  screen.className = 'arena';
  screen.innerHTML = `<div class="a-top"><span class="a-tag">Replay · ${h(watching?.name ?? '')} · ${(watching?.score ?? 0).toLocaleString()} pts</span></div>
    <div class="stage inter" data-bact="pause"><div class="pausemark">❚❚ Paused</div><div class="torch l"></div><div class="torch r"></div>${lines.map(([t, c]) => `<p class="${c}">${h(t)}</p>`).join('')}</div>${controls()}`;
  refreshCtl();
}
/** The replay's stat block: the same HUD as in battle, for the run as it stands. */
function replayHud(r: Run) {
  hudBase = null;
  const s = heroStats(r.day, r.owned).stats;
  return `<div class="who">${img(heroImg(), 'px sm char')}<b>${h(view.name)}</b><span class="mute small">${h(r.day.cls.name)}</span>${lvTag(r)}</div>
    <div class="m">${meter('HP', hpOf(r), s.maxHp, 'hp')}</div><div class="m">${meter('MP', mpOf(r), s.maxMp, 'mp')}</div>
    <div class="purse">${img(coinSprite(), 'px sm')}<b>${r.gold}</b> gold ${img(starSprite(), 'px sm')}<b>${r.xp}</b> xp</div>
    <div class="hstats" id="a-st">${hudStats([])}</div>${kitHtml(r)}`;
}
/** A shop or NPC visit in a replay: what they take pops up as icons with names, then each warps into the stat block. */
async function visit(my: number, r: Run, title: string, picks: { name: string; src: string; take: () => void; give?: boolean }[], none: string, after: () => string[], keeper = '') {
  if (director && !picks.length) { // a clip only stops for something taken
    const got = after(); if (!got.length) return true;
    after = () => got;
  }
  screen.className = 'arena';
  screen.innerHTML = `<div class="a-top"><span class="a-tag">Replay · ${h(watching?.name ?? '')} · ${(watching?.score ?? 0).toLocaleString()} pts</span></div>
    <div class="stage inter visit" data-bact="pause"><div class="pausemark">❚❚ Paused</div><div class="torch l"></div><div class="torch r"></div>
      <p class="b">${h(title)}</p>
      ${picks.length ? `<div class="picks">${picks.map((p, i) => `<div class="pick" data-at="${Math.round(i * 160 / speed)}ms" style="animation-delay:${Math.round(i * 160 / speed)}ms">${img(p.src, 'px')}<span>${h(p.name)}</span></div>`).join('')}</div>` : `<p class="w">${h(none)}</p>`}
      <div class="after"></div>${director ? `<img class="px shopper" src="${heroImg()}" alt="">${keeper ? `<img class="px keep" src="${keeper}" alt="">` : ''}` : ''}
    </div>
    <div class="hud" id="r-hud">${replayHud(r)}</div>${controls()}`;
  refreshCtl(); if (director) clipOffer(picks.map(p => !!p.give));
  rlAdd(title, 'rb'); rlAdd(picks.length ? picks.map(p => p.name).join(', ') : none, 'rw');
  await sleep(700 + picks.length * 160); if (my !== token) return false;
  const hud = byId('r-hud');
  const cards = [...screen.querySelectorAll<HTMLElement>('.pick')];
  const land = () => { if (!hud) return; hud.innerHTML = replayHud(r); hud.classList.remove('pulse'); void hud.offsetWidth; hud.classList.add('pulse'); };
  for (let k = 0; k < picks.length; k++) {
    const c = cards[k];
    if (director) { // a clip hands it over: the same time per item, but from one to the other
      if (skip) { picks[k].take(); continue; }
      const gold = r.gold, xp = r.xp, give = !!picks[k].give; // something sold goes the other way, and so does the money
      picks[k].take(); sfx('buy'); clipHand(c, give ? '.keep' : '.shopper');
      const paid = r.gold !== gold ? coinSprite() : r.xp !== xp ? starSprite() : '';
      if (paid && keeper) clipPay(paid, give);
      await sleep(150); if (my !== token) return false;
      land(); continue;
    }
    if (c && hud && !skip) {
      const a = c.getBoundingClientRect(), kit = hud.querySelector('.kit') ?? hud, b = kit.getBoundingClientRect();
      const tx = Math.min(b.right - 20, b.left + 24 + 30 * k); // each one lands in its own slot of the kit row
      c.style.transform = `translate(${tx - (a.left + a.width / 2)}px, ${b.top + b.height / 2 - (a.top + a.height / 2)}px) scale(.3)`;
      c.classList.add('warp'); sfx('buy');
      await sleep(420); if (my !== token) return false;
    }
    picks[k].take(); land();
  }
  const extra = after();
  if (extra.length) land();
  const box = screen.querySelector('.after');
  if (box) box.innerHTML = extra.map(t => `<p class="y">${h(t)}</p>`).join('');
  extra.forEach(t => rlAdd(t, 'ry'));
  if (extra.some(t => t.startsWith('Levels'))) sfx('level');
  await sleep(director ? (extra.length ? 700 : 350) : 1100);
  return my === token;
}
/** Where one thing on a clip's stage is from another, middle to middle. */
function clipWay(a: Element, b: Element): [number, number] {
  const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
  return [Math.round(q.left + q.width / 2 - p.left - p.width / 2), Math.round(q.top + q.height / 2 - p.top - p.height / 2)];
}
/** A clip's wares come out of the shopkeeper's hands, or the hero's if they are selling (loot comes up off the floor). */
function clipOffer(gives: boolean[]) {
  screen.querySelectorAll<HTMLElement>('.pick').forEach((c, k) => { const from = screen.querySelector(gives[k] ? '.shopper' : '.keep'); if (!from) return; c.style.animation = 'none'; const [x, y] = clipWay(c, from); c.style.animation = ''; c.style.animationDelay = c.dataset.at ?? ''; c.style.setProperty('--fx', `${x}px`); c.style.setProperty('--fy', `${y}px`); });
}
/** One of them flies in an arc to whoever gets it, who hops to catch it. */
function clipHand(c: HTMLElement | undefined, to: '.shopper' | '.keep') {
  const t = screen.querySelector<HTMLElement>(to) ?? screen.querySelector<HTMLElement>('.shopper'); if (!c || !t) return;
  const [x, y] = clipWay(c, t), ms = 380 / speed;
  c.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${x * 0.45}px, ${Math.min(0, y * 0.45) - 26}px) scale(.8)`, opacity: 1, offset: 0.45 }, { transform: `translate(${x}px, ${y}px) scale(.3)`, opacity: 1, offset: 0.95 }, { transform: `translate(${x}px, ${y}px) scale(.2)`, opacity: 0 }], { duration: ms, easing: 'ease-in', fill: 'forwards' });
  t.animate([{ translate: '0 0' }, { translate: '0 -12px' }, { translate: '0 0' }], { duration: 200 / speed, delay: ms * 0.7 });
}
/** The other half of the trade, a coin or a star of experience, crosses back: from the hero, or to them for something sold. */
function clipPay(src: string, back: boolean) {
  const a = screen.querySelector(back ? '.keep' : '.shopper'), b = screen.querySelector(back ? '.shopper' : '.keep'), st = screen.querySelector('.stage'); if (!a || !b || !st) return;
  const el = document.createElement('img'), ms = 380 / speed; el.src = src; el.className = 'px paid'; st.appendChild(el);
  const [x, y] = clipWay(el, a), [x2, y2] = clipWay(el, b);
  el.animate([{ transform: `translate(${x}px, ${y}px)` }, { transform: `translate(${(x + x2) / 2}px, ${y - 60}px)`, easing: 'ease-in' }, { transform: `translate(${x2}px, ${y2}px)` }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
  setTimeout(() => el.remove(), ms);
}
/** A clip opens on its final fight, and the blow that decides it lands on the music's drop. */
let clipOpening = false;
const real = (ms: number) => new Promise(ok => setTimeout(ok, Math.max(0, ms)));
/** A clip's caption: one line for the whole video, by how its final fight went. */
function clipCaption(events: Ev[], foes: Foe[], date: string) {
  const el = document.querySelector<HTMLElement>('.clip-cap'); if (!el) return;
  const acts = exchanges(events, foes), all = [...foes, ...acts.flatMap(x => x.adds)];
  const text = captionFor(moodOf(acts, events[0].maxHp, all.reduce((n, f) => n + f.maxHp, 0)), date);
  const wide = [...text].reduce((n, c) => n + (/\p{Extended_Pictographic}/u.test(c) ? 2.6 : 1), 0); // an emoji is as wide as 2 or 3 letters
  el.textContent = text; el.style.fontSize = `${Math.min(52, Math.floor(470 / (wide * 0.4)))}px`;
}
/** A clip's score card: who it was, how it ended, the score and the build, and where to play. */
let clipTag = ''; // where the run placed, when it came off the board
function clipCard(e: Entry, r: Run, total: number) {
  const won = !r.dead, date = new Date(r.day.date + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const how = r.dead ? `Fell in room ${r.room + 1}` : r.room === DAILY_ROOMS ? `Beat ${r.day.bossName}!` : `Retired after room ${r.room}`;
  const stat = (k: string, v: string | number) => `<div><span>${k}</span><b>${v}</b></div>`;
  const build = [...r.owned.items, ...r.owned.skills].map(id => img(spriteOf(modById(id)), 'px')).join('');
  document.body.classList.add('finished');
  screen.className = 'arena';
  screen.innerHTML = `<section class="fin ${won ? 'won' : 'lost'}">
    <p class="f-tag">${h(clipTag || 'Daily run')}</p><p class="f-date">${h(date)}</p>
    <img class="px f-hero" src="${heroImg()}" alt="">
    <h1>${h(e.name)}</h1><p class="f-cls">${h(r.day.cls.name)}</p><p class="f-how">${h(how)}</p>
    <div class="f-score"><span>Score</span><b>${total.toLocaleString('en-US')}</b></div>
    <div class="f-stats">${stat('Rooms', r.room <= DAILY_ROOMS ? `${r.room}/${DAILY_ROOMS}` : r.room)}${stat('Kills', r.kills)}${stat('Level', levelOf(r))}</div>
    <div class="f-build">${build}</div>
    <p class="f-play"><b>Play now!</b> at dunge.io</p></section>`;
  rawSfx('clear');
}
/** The run as it stands when stage n's fight begins. */
function upTo(e: Entry, n: number): Run {
  const r = newRun(e.date || DATE, e.cls);
  for (let i = 0; i <= n; i++) {
    const s = e.stages[i];
    if (r.room === 0) [...s.items, ...s.skills].forEach(id => buy(r, id)); else { npcOf(r); (s.npc ?? []).forEach(k => npcBuy(r, k)); }
    for (let k = 0; k < (s.lv ?? 0); k++) levelUp(r);
    if (i === n) break;
    fight(r, false);
    if (r.dead) rise(r); else choose(r, e.choices[i]);
  }
  return r;
}
/** A clip's damage number: one huge total over the side that took it. */
function clipNum(side: 'h' | 'f', text: string, col: string, big = false) {
  const st = byId('a-stage')?.parentElement; if (skip || !st) return;
  const el = document.createElement('span'); el.className = `clip-num ${side}${text.length > 5 ? ' long' : big ? ' big' : ''}`; st.querySelectorAll(`.clip-num.${side}`).forEach(x => x.remove()); el.textContent = text; el.style.color = col;
  st.appendChild(el); setTimeout(() => el.remove(), 1100 / speed);
}
/** The spells a clip's hero casts, by icon and name above their head: the strongest nearest the head, two at most. */
function clipSpells(sps: string[]) {
  const st = byId('a-stage')?.parentElement; st?.querySelector('.clip-spells')?.remove(); if (skip || !st || !sps.length) return;
  const el = document.createElement('div'); el.className = 'clip-spells';
  el.innerHTML = sps.slice(0, 2).reverse().map(sp => {
    const sk = SKILLS.find(s => spellOf(s.id) === sp);
    return `<div style="--c:${spellRamp(sp)[2]}">${sk ? img(skillSprite(sk.id), 'px') : ''}<span>${h(SPELLS[sp as keyof typeof SPELLS].name)}</span></div>`;
  }).join('');
  st.appendChild(el); setTimeout(() => el.remove(), 1500 / speed);
}
// ---------- a clip's fights: one exchange per foe (src/exchanges.ts), staged with a moving camera ----------
/** Move the clip's camera: close in on a unit, or back out to the whole room. The stage moves inside its own frame. */
function clipCam(on: HTMLElement | null, zoom: number, ms: number) {
  const st = byId('a-stage'), cam = st?.parentElement; if (skip || !st || !cam) return;
  const s = st.getBoundingClientRect(), k = s.width / st.offsetWidth, w = cam.clientWidth, ht = cam.clientHeight;
  let x = 0, y = 0;
  if (on) {
    const r = (on.querySelector('.spr') ?? on).getBoundingClientRect(), keep = (v: number, room: number) => Math.min(0, Math.max(room * (1 - zoom), v));
    x = keep(w / 2 - ((r.left + r.width / 2 - s.left) / k) * zoom, w); y = keep(ht * 0.6 - ((r.top + r.height / 2 - s.top) / k) * zoom, ht);
  }
  st.style.transition = `transform ${Math.round(ms / speed)}ms cubic-bezier(.2, .7, .3, 1)`;
  st.style.transform = on ? `translate(${x}px, ${y}px) scale(${zoom})` : 'none';
}
/** The arena jolts, and at the heaviest blows whites out for a moment. */
function clipJolt(px: number, flash = 0) {
  const st = byId('a-stage'), cam = st?.parentElement; if (skip || !st || !cam) return;
  st.animate([[0, 0], [-px, px / 2], [px, -px / 2], [-px / 2, -px / 3], [px / 3, px / 4], [0, 0]].map(([x, y]) => ({ translate: `${x}px ${y}px` })), { duration: 260 / speed });
  if (!flash) return;
  const el = document.createElement('i'); el.className = 'clip-flash'; cam.appendChild(el);
  el.animate([{ opacity: flash }, { opacity: 0 }], { duration: 240 / speed, fill: 'forwards' }); setTimeout(() => el.remove(), 240 / speed);
}
/** Send a unit most of the way to another, measured from where they both stand. */
function clipLeap(a: HTMLElement | null, t: HTMLElement | null, reach = 0.62) {
  if (skip || !a || !t) return;
  const st = byId('a-stage')!, k = st.getBoundingClientRect().width / st.offsetWidth, was = a.style.transform;
  a.style.transition = 'none'; a.style.transform = 'none';
  const ra = a.querySelector('.spr')!.getBoundingClientRect(), rt = t.querySelector('.spr')!.getBoundingClientRect();
  a.style.transform = was; void a.offsetWidth; a.style.transition = '';
  a.style.transform = `translate(${Math.round(((rt.left + rt.width / 2 - ra.left - ra.width / 2) / k) * reach)}px, ${Math.round(((rt.bottom - ra.bottom) / k) * reach)}px)`;
}
/** A clip's version of a fight: one exchange per foe, the last one of the room in slow motion. All the numbers are the real fight's. */
async function cinematic(my: number, events: Ev[], foes: Foe[]): Promise<boolean> {
  if (skip) return my === token; // a room cut for time
  gone = new Set();
  const acts = exchanges(events, foes), boss = foes[0].boss, first = events[0], max = first.maxHp, u = (i: number) => byId('u' + i);
  let now: Ev = { ...first, foes: foes.map((_, i) => first.foes[i]) }, warned = false;
  const show = (f: Frame = {}) => { if (my === token) drawBattle(now, f, []); };
  const say = (text: string, col: string) => { byId('a-ban')!.textContent = text; byId('a-ban')!.className = `banner on ${col}`; };
  const hush = () => { byId('a-ban')!.className = 'banner'; };
  const bars = () => {
    byId('a-hbar')!.style.width = `${Math.max(0, (now.hp / Math.max(1, max)) * 100)}%`;
    bFoes.forEach((fo, i) => { const b = u(i)?.querySelector<HTMLElement>('.bar i'); if (b) b.style.width = `${Math.max(0, (now.foes[i] / fo.maxHp) * 100)}%`; });
    byId('a-stage')!.parentElement!.classList.toggle('danger', now.hp > 0 && now.hp <= max * 0.3);
  };
  const slash = (t: HTMLElement | null) => { if (!t || skip) return; const sl = document.createElement('span'); sl.className = 'slash'; t.appendChild(sl); setTimeout(() => sl.remove(), 400 / speed); };
  /** A foe is struck down: thrown off its feet, or for a boss, brought to its knees. */
  const fell = (i: number, k: number) => {
    gone.add(i); const s = u(i)?.querySelector<HTMLElement>('.spr'); if (!s || skip) return;
    setTimeout(() => u(i)?.classList.remove('hit'), 160 / speed);
    const big = foes[i]?.boss, ms = (big ? 900 : 420) / speed;
    s.animate(big ? [{ transform: 'none', opacity: 1 }, { transform: 'translate(8px, 0) rotate(6deg)', opacity: 1, offset: 0.3 }, { transform: 'translate(30px, 50px) rotate(80deg)', opacity: 0 }]
      : [{ transform: 'none', opacity: 1 }, { transform: `translate(${60 + k * 14}px, -70px) rotate(150deg)`, opacity: 1, offset: 0.5 }, { transform: `translate(${110 + k * 20}px, 20px) rotate(300deg)`, opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
  };

  // the deciding blow of the opening fight takes `ms` to wind up: hold back first so that it lands on a half-bar line, then wait for the line itself
  let line = 0, dropped = false;
  const windUp = async (ms: number) => { if (!clipOpening) return; const to = reelLine(2, ms * 1.25); line = performance.now() + to; reelDropIn(to); dropped = true; await real(to - ms * 1.25 - 12); };
  const land = async () => { if (line) await real(line - performance.now() - 12); line = 0; };

  setupArena(foes, first); sfx(boss ? 'boss' : 'room');
  { const st = byId('a-stage')!, ban = byId('a-ban')!, cam = document.createElement('div'); cam.className = 'clip-cam'; st.replaceWith(cam); cam.append(st, ban); }
  show({ intro: true, banner: [boss ? foes[0].name : `Room ${first.room}`, boss ? 'bs' : 'y'] }); bars();
  if (boss) { await sleep(900); show(); clipCam(u(0), 1.35, 900); await sleep(900); clipCam(null, 1, 400); show(); await sleep(350); }
  else { await sleep(500); show(); await sleep(300); }

  for (const [n, x] of acts.entries()) {
    if (my !== token) return false;
    const last = n === acts.length - 1, finish = last && !x.lost, slow = finish ? (boss ? 2 : 1.5) : 1;
    x.adds.forEach(fo => addUnit(fo)); now = { ...now, al: x.end.al, foes: [...now.foes, ...x.adds.map(f => f.maxHp)] };
    if (x.adds.length) { show(); sfx('status'); await sleep(250); }
    const hero = byId('u-1')!, prey = x.kills[0] ?? bFoes.findIndex((_, i) => !gone.has(i));

    // their blow: the health it cost is all the hero lost before this foe fell
    const theirs = async () => {
      if (x.foe < 0 && !x.down) return;
      const foe = x.foe >= 0 && !gone.has(x.foe) ? u(x.foe) : null, heavy = x.down >= max * 0.2 || x.lost;
      if (x.lost) await windUp(560);
      if (heavy) { clipCam(hero, x.lost ? 1.6 : 1.3, 300); await sleep(x.lost ? 450 : 150); }
      clipLeap(foe, hero, foe?.classList.contains('big') ? 0.4 : 0.7); await sleep(110); await land();
      const low = x.lost ? 0 : x.low; now = { ...now, hp: low }; bars();
      if (x.down) { sfx(heavy ? 'crit' : 'hurt'); hero.classList.add('hit'); slash(hero); clipNum('h', `-${x.down.toLocaleString('en-US')}`, '#ff5a5a'); clipJolt(heavy ? 9 : 4, x.lost ? 0.8 : 0); }
      else { sfx(x.parry === 'Dodged' ? 'miss' : 'block'); clipNum('h', x.parry, '#75e3ff'); if (x.parry === 'Dodged') hero.style.transform = 'translate(-26px, 0)'; }
      await sleep(heavy ? 330 : 200);
      if (x.lost) return;
      if (x.revived) { clipCam(hero, 1.5, 200); hero.classList.add('dead'); sfx('death'); await sleep(600); show(); say('Gets back up!', 'y'); sfx('revive'); await sleep(650); hush(); }
      else if (!warned && low > 0 && low <= max * 0.2) { // a close call
        warned = true; show(); clipCam(hero, 1.5, 250); sfx('tock'); say(`${low} HP left!`, 'r'); await sleep(420); sfx('tock'); await sleep(420); hush();
      }
      show(); if (heavy || x.revived) clipCam(null, 1, 300); await sleep(heavy ? 200 : 80);
    };
    // the hero's side answers with the blow that decided it
    const ours = async () => {
      if (!x.by && !x.kills.length) return;
      const targets = x.kills.length ? x.kills : [prey], spell = x.by === 'spell', ally = x.by === 'ally' ? byId('al' + x.ally) : null, col = spell ? spellRamp(x.sp)[2] : elCol(x.by === 'status' ? x.el : '') ?? '#fee761';
      const who = ally ?? hero, frame = byId('a-stage')!.parentElement!;
      if (finish) { frame.classList.add('slow'); clipCam(hero, boss ? 1.6 : 1.35, 350 * slow);
        await windUp((x.spells.length ? 260 * slow : 0) + x.shots.filter(([sp]) => sp !== x.sp).length * 150 + (spell ? 170 : x.by === 'thorns' ? 100 : x.by === 'pet' ? 120 : x.by === 'status' ? 0 : 110 * slow + 100)); }
      if (x.spells.length) { sfx('spell'); castGlow(x.spells[0]); clipSpells(x.spells); hero.classList.add('cast'); await sleep(260 * slow); }
      for (const [sp, all] of x.shots) if (sp !== x.sp) { castGlow(sp); fxBeam(sp, all ? bFoes.map((_, i) => i).filter(i => !gone.has(i)) : targets); sfx('spell'); await sleep(150); } // the others that hit it fly first
      if (spell) { fxBeam(x.sp, targets); if (finish) clipCam(u(prey), boss ? 1.5 : 1.35, 260); await sleep(170); }
      else if (x.by === 'thorns') { fxRefl(prey); await sleep(100); }
      else if (x.by === 'pet') { drawPets(x.pet); await sleep(120); }
      else if (x.by !== 'status') { // a step back, then the dash
        who.style.transform = `translate(-${finish ? 34 : 18}px, 0)`; await sleep(110 * slow);
        clipLeap(who, u(prey)); if (finish) clipCam(u(prey), boss ? 1.5 : 1.35, 200); await sleep(100);
      }
      await land();
      now = { ...now, foes: x.end.foes.map((v, i) => (gone.has(i) ? 0 : Math.max(0, v))) }; bars();
      sfx(finish || x.crit ? 'crit' : spell ? 'react' : 'hit'); if (finish) sfx('react');
      targets.forEach(i => { u(i)?.classList.add('hit'); if (!spell) slash(u(i)); });
      clipNum('f', x.dealt.toLocaleString('en-US'), col, finish); clipJolt(finish ? 12 : x.crit || spell ? 7 : 4, finish ? 0.85 : 0);
      await sleep(finish ? 260 : 90); // the blow hangs for a moment before the foe gives way
      if (x.kills.length) sfx('kill');
      for (const [k, i] of x.kills.entries()) { fell(i, k); if (k < x.kills.length - 1) await sleep(90); }
      if (x.up && !x.lost) { now = { ...now, hp: x.end.hp }; bars(); sfx('heal'); clipNum('h', `+${x.up.toLocaleString('en-US')}`, '#43e1b3'); }
      await sleep(finish ? (boss ? 900 : 380) : x.up ? 330 : 200);
      now = { ...now, hp: x.lost ? now.hp : x.end.hp }; hero.classList.remove('cast'); show(); bars();
      if (finish) { frame.classList.remove('slow'); clipCam(null, 1, 350); }
      await sleep(finish ? 150 : 70);
    };
    if (x.lost) { await ours(); await theirs(); } else { await theirs(); await ours(); }
  }
  if (my !== token) return false;
  if (events.some(e => e.kind === 'death')) { if (!dropped) { await windUp(0); await land(); } sfx('death'); show({ heroDead: true, banner: [`Fell in room ${first.room}`, 'r'] }); clipCam(byId('u-1'), 1.25, 1200); await sleep(1500); }
  else { sfx('clear'); show({ banner: [boss ? 'Boss slain!' : 'Cleared!', 'g'] }); await sleep(boss ? 1000 : 600); }
  return my === token;
}
async function watch(e: Entry) {
  const my = ++token;
  if (mode !== 'battle') backTo = mode === 'board' ? 'board' : 'end'; paused = false;
  speed = 1; watching = e; mode = 'battle'; rlOpen(true); render(); window.scrollTo(0, 0);
  rlAdd(`${e.name} · ${CLASSES.find(c => c.id === e.cls)?.name ?? ''} · ${e.score.toLocaleString()} pts`, 'rh');
  const r = newRun(e.date || DATE, e.cls);
  view = { run: r, name: e.name };
  const last = director ? Math.min(e.stages.length, e.choices.length + (e.dead ? 1 : 0)) - 1 : -1; // a clip's final fight
  if (director) {
    // it opens on that fight, the music building to the blow that decides it; then the score card; then the run from the start, up to the moment that fight begins,
    // so the video loops into its own opening
    view = { run: upTo(e, last), name: e.name };
    const { events, foes } = fight(view.run);
    if (__CLIP__) clipCaption(events, foes, r.day.date);
    clipOpening = true;
    if (!(await animate(my, events, foes))) return;
    clipOpening = false;
    const end = replay(r.day.date, e.cls, e.stages, e.choices, !e.dead);
    view = { run: r, name: e.name };
    if (typeof end !== 'string') { cue('card', 0); view.run = end; clipCard(e, end, e.score); view.run = r; await real(reelLine(1, 2900)); } // cut on the beat
    reelRestart();
    document.body.classList.remove('finished');
  }
  for (let i = 0; i < e.stages.length; i++) {
    const lv = e.stages[i].lv ?? 0;
    const levels = () => { for (let k = 0; k < lv; k++) levelUp(r); return lv ? [`Levels up to ${levelOf(r)}!`] : []; };
    if (i === e.choices.length && !e.dead) { // retired here: settle the last visit without showing it
      if (r.room === 0) [...e.stages[i].items, ...e.stages[i].skills].forEach(id => buy(r, id)); else { npcOf(r); (e.stages[i].npc ?? []).forEach(k => npcBuy(r, k)); }
      levels(); break;
    }
    skip = false; cue(r.room === 0 ? 'shop' : 'meet', r.room + 1);
    let ok: boolean;
    if (r.room === 0) {
      const bought = [...e.stages[i].items, ...e.stages[i].skills];
      ok = await visit(my, r, i ? `${e.name} rises from the phylactery and goes shopping again` : `${e.name} the ${r.day.cls.name} goes shopping`, bought.map(id => { const m = modById(id); return { name: m.name, src: spriteOf(m), take: () => { buy(r, id); } }; }), 'Buys nothing', levels, kNpc('mumble', 'rogue', '#ffb84a'));
    } else {
      const npc = npcOf(r);
      const keys = e.stages[i].npc ?? [];
      const picks = keys.map(k => { const o = r.offers.find(x => x.key === k); return { name: o?.name ?? k, src: o ? offerIcon(o) : starSprite(), take: () => { npcBuy(r, k); }, give: /^(pawn|sac|unlearn):/.test(k) }; });
      ok = await visit(my, r, `Meets ${npc.name} the ${npc.role}`, picks, 'Walks on by', levels, kNpc(npc.id, npc.look[0], npc.look[1]));
    }
    if (!ok) return;
    if (i === last) return void await real(reelLine(1)); // the loop comes round on the beat
    const { events, foes } = fight(r);
    if (!(await animate(my, events, foes))) return;
    if (r.dead) { if (e.choices[i] === 'rise' && rise(r)) { rlAdd(`${e.name} rises again!`, 'ry'); continue; } break; }
    const c = e.choices[i];
    const loot = c === 'loot' ? lootFor(r) : null;
    const what = c === 'purse' ? `Takes the purse: +${purse(r.room).gold} gold, +${purse(r.room).xp} xp` : c === 'heal' ? `Heals to full, with a barrier for the next fight` : c === 'all' ? 'Takes all three rewards' : `Skips the reward`;
    skip = false; cue('reward', r.room);
    if (!(await visit(my, r, `Room ${r.room} cleared${loot ? ': takes the loot' : ''}`, loot ? [{ name: loot.name, src: spriteOf(loot), take: () => choose(r, c) }] : [], what, () => { if (!loot) choose(r, c); return []; }))) return;
  }
  const f = finalScore(r);
  skip = false;
  interlude([[r.dead ? `${e.name} fell in room ${r.room + 1}.` : `${e.name} retired after room ${r.room}.`, r.dead ? 'r' : 'g'],
    [`Final score ${f.total.toLocaleString()}`, 'y']]);
  // the replay stays on its last screen until you leave it
  const ctl = screen.querySelector('.ctl');
  if (ctl) ctl.innerHTML = '<button data-bact="again">Watch again</button><button data-bact="dl">Share replay</button><span class="sp"></span><button class="primary" data-bact="stop">Back</button>';
}
function stopWatching() {
  speed = 1; rlOpen(false); token++; watching = null; paused = false; view = { run, name }; mode = backTo; render(); }

// ---------- victory / end ----------
function htmlVictory() {
  return `
  <section class="hero-band win"><h1>${h(run.day.bossName)} is slain</h1>
  <p class="lede">${h(name)} conquered today's dungeon. Score so far: <b>${finalScore(run).total.toLocaleString()}</b></p></section>
  <section class="card center">
    <p>Finish now to bank your score, or push on into infinite mode. Rooms keep getting harder and the shop stays open.
    Death ends the run, but cleared rooms still count. Every point of HP you lose costs 10 points, so a clean fight scores more.</p>
    <div class="btns"><button class="primary" data-act="inf">Continue: infinite mode</button><button data-act="fin">Finish run</button></div>
  </section>`;
}

function htmlRise() {
  return `
  <section class="hero-band lose"><h1>Slain by ${h(run.killer)}</h1>
  <p class="lede">${h(name)} fell in room ${run.room + 1}. The phylactery still pulses.</p></section>
  <section class="card center">
    <p>Rise again at Mumble's shop with everything you carry: ${run.owned.items.length + run.owned.skills.length} items and skills, level ${levelOf(run)}, <b>${run.gold}</b> gold and <b>${run.xp}</b> xp (no new gold or xp). Rooms start over from room 1, and only the new life scores.</p>
    <p>Stay dead and you bank <b>${finalScore(run).total.toLocaleString()}</b>.</p>
    <div class="btns"><button class="primary" data-act="rise">Rise again</button><button data-act="fin">Stay dead</button></div>
  </section>`;
}

function finish() {
  if (inVs()) { vsSend(); mode = 'vswait'; render(); window.scrollTo(0, 0); vsAdvance(); return; }
  if (!isRandom()) clearSave();
  if (isRandom()) { lastAt = Date.now(); lastFinal = finalScore(run); mode = 'end'; render(); return; }
  const ranked = !store.board().some(e => e.ranked);
  lastAt = Date.now();
  lastFinal = finalScore(run);
  const e: Entry = { name: cleanName(name), date: DATE, cls: run.cls, score: lastFinal.total, rooms: run.room, dead: run.dead, killer: run.killer, stages: run.stages, choices: run.choices, at: lastAt, ranked };
  store.save(e);
  if (ranked) submitShared(e);
  mode = 'end'; render();
}

function htmlEnd() {
  const p = run.pts, f = lastFinal;
  const rows: [string, number][] = [
    ['Rooms cleared', p.rooms], ['Bosses', p.boss], ['Foes defeated', p.kills], ['Gold left', f.gold], ['Damage taken', p.hurt ?? 0],
  ];
  const board = boardEntries();
  const top = board[0];
  const build = [...run.owned.items, ...run.owned.skills].map(id => modById(id));
  return `
  <section class="hero-band ${run.dead ? 'lose' : 'win'}">
    <h1>${run.dead ? `Slain by ${h(run.killer)}` : `${h(name)} retired victorious`}</h1>
    <p class="lede">${run.dead ? `Fell in room ${run.room + 1}.` : `Cleared ${run.room} rooms.`} Final score <b>${f.total.toLocaleString()}</b></p>
  </section>
  <section class="cols">
    <div class="card"><h2>Score</h2>
      <table class="score-table">${rows.map(([k, v]) => `<tr class="${v ? '' : 'zero'}"><td>${k}</td><td>${v.toLocaleString()}</td></tr>`).join('')}
      <tr class="total"><td>Total</td><td>${f.total.toLocaleString()}</td></tr></table>
      <h3>Build</h3><div class="build">${build.length ? build.map(m => `<span title="${h(m.name)}">${img(spriteOf(m))}</span>`).join('') : '<span class="mute">bare hands</span>'}</div>
    </div>
    ${isRandom() ? `<div class="card"><h2>Random delve</h2><p>Random delves are practice: they are not ranked and stay off the board.</p>
      <p class="mute small">This dungeon: ${h(run.day.cls.name)} hero, ${h(run.day.bossName)} (${h(run.day.boss.name)}) in room ${DAILY_ROOMS}.</p>
      <button class="primary" data-act="random">Another random delve</button>` : `<div class="card"><h2>${sharedState === 'ok' ? "Today's board" : "Today's runs (this browser)"}${sharedState === 'loading' ? ' <span class="mute small">loading…</span>' : ''}</h2>
      ${boardToggles()}
      ${boardRows(board, 12)}
      ${top ? `<button class="primary" data-act="watch">Watch top run (${h(top.name)})</button>` : ''}
    `}</div>
  </section>
  <section class="btns center"><button class="primary" data-act="menu">Menu</button><button data-act="new">${isRandom() ? "Back to today's delve" : 'New run'}</button>${isRandom() ? '' : '<button data-act="random">Random delve</button>'}<button data-act="copy">Copy result</button><button data-act="dlrun">Share replay</button><span id="copied" class="mute small"></span></section>`;
}
function shareText() {
  const b = lifeStart(run.choices), ch = run.choices.slice(b);
  const path = (b ? '⚱️' : '') + Array.from({ length: Math.max(run.room + (run.dead ? 1 : 0), DAILY_ROOMS) }, (_, i) =>
    i < run.room ? (i + 1) % DAILY_ROOMS === 0 ? '👑' : ch[i] === 'loot' ? '📜' : ch[i] === 'purse' ? '🪙' : ch[i] === 'heal' ? '❤️' : '⭐' : i === run.room && run.dead ? '💀' : '⬛').join('');
  const link = location.protocol.startsWith('http') ? location.origin + location.pathname + (isRandom() ? `?date=${run.day.date}` : '') : 'dunge.io';
  const cleared = Math.max(0, run.room);
  return `dunge.io · ${isRandom() ? `random delve (${run.day.date})` : DATE}\n${cleanName(name)} the ${run.day.cls.name}: ${cleared} room${cleared === 1 ? '' : 's'} cleared · ${lastFinal.total.toLocaleString()} pts\n${path}\n${link}`;
}
/** The finished run as a board entry, for sharing its replay (random delves aren't on the board). */
function runEntry(): Entry {
  return { name: cleanName(name), date: run.day.date, cls: run.cls, score: lastFinal.total, rooms: run.room, dead: run.dead, killer: run.killer, stages: run.stages, choices: run.choices, at: lastAt, ranked: false };
}
function copyShare() {
  const out = document.getElementById('copied');
  const done = (ok: boolean) => { if (out) out.textContent = ok ? 'Copied.' : shareText(); };
  try { navigator.clipboard.writeText(shareText()).then(() => done(true), () => done(false)); } catch { done(false); }
}

// ---------- vs: a live match against one other player (src/vsnet.ts relays, src/duel.ts plays the rounds) ----------
interface VsMatch {
  link: VsLink; code: string; st: VsState | null; up: boolean;
  started: boolean;      // both players are in: the shared dungeon is open
  run: Run | null;       // this player's run in the match (kept while they look at other screens)
  play: VsMatchPlay | null; err: string;
  seen: number;          // rounds this player has watched (or skipped past after a reload)
  locked: number;        // rounds this player has locked in
  saved: Save | null;    // the run to rebuild once the match state arrives (after a reload)
  back?: Mode;           // where to return from the menu
}
let vs: VsMatch | null = null;
let vsMsg = '', vsBusy = false;
let duelBanner: [string, string] | null = null;
const VS_KEY = 'dungeio:vs';
const VS_BAR: Mode[] = ['title', 'shop', 'npc', 'choice', 'vswait'];
/** The current run is this match's run (not a daily or random one started from the menu meanwhile). */
function inVs() { return !!vs?.started && !!vs.st && runDate === vs.st.date; }
const vsMe = () => vs!.st!.you;
const NO_OPP: VsPlayer = { name: 'your opponent', cls: '', ready: 0, done: false, online: false, stages: [], choices: [] };
const vsOpp = () => vs!.st!.players[1 - vsMe()] ?? NO_OPP;
const clsName = (id: string) => CLASSES.find(c => c.id === id)?.name ?? '';
/** Rounds both players have locked in: those have been fought. */
const vsFought = () => (vs?.st ? Math.min(...[0, 1].map(i => vs!.st!.players[i]?.ready ?? 0)) : 0);
/** Wins so far, as [mine, theirs]. */
const vsScore = (upto = vs?.seen ?? 0): [number, number] => {
  const p = vs?.play, me = vs?.st ? vsMe() : 0, w: [number, number] = [0, 0];
  p?.rounds.slice(0, upto).forEach(r => { if (r.winner === -1) { w[0]++; w[1]++; } else w[r.winner === me ? 0 : 1]++; }); // a draw is a win for both
  return w;
};
/** The match code and this player's moves, so a reload rejoins with the run intact. */
function vsPersist() {
  if (!vs) return;
  const sv = !vs.run || !vs.st ? vs.saved : { v: 1, date: vs.st.date, cls: vs.run.cls, name, stages: vs.run.stages, choices: vs.run.choices, pending: vs.run.pending || undefined, lvPending: vs.run.lvPending || undefined };
  try { sessionStorage.setItem(VS_KEY, JSON.stringify({ code: vs.code, sv })); } catch {}
}
function vsForget() { try { sessionStorage.removeItem(VS_KEY); } catch {} }

function vsConnect(code: string, sv: Save | null = null) {
  keepName();
  const link = new VsLink(code, boardUid(), cleanName(name), {
    state: st => vsOnState(st),
    error: (msg) => { const was = vs; vs = null; vsForget(); was?.link.leave(); vsMsg = msg; if (mode !== 'battle') { mode = 'vs'; render(); } },
    link: up => { if (vs) { vs.up = up; vsBarRefresh(); } },
  });
  vs = { link, code, st: null, up: false, started: false, run: null, play: null, err: '', seen: 0, locked: 0, saved: sv };
  vsPersist();
  mode = 'vs'; render(); window.scrollTo(0, 0);
}
async function vsHost() {
  if (vsBusy || vs) return;
  vsBusy = true; vsMsg = ''; keepName(); render();
  try { const { code } = await hostMatch(boardUid(), cleanName(name)); vsConnect(code); }
  catch (e) { vsMsg = e instanceof Error ? e.message : 'Could not open a match.'; render(); }
  finally { vsBusy = false; }
}
function vsJoin() {
  const el = document.getElementById('vscode') as HTMLInputElement | null;
  const code = (el?.value ?? '').replace(/\D/g, '');
  if (code.length !== 6) { vsMsg = 'Codes are 6 digits.'; render(); return; }
  vsMsg = ''; vsConnect(code);
}
function vsLeave() {
  if (vs) { vs.link.leave(); if (inVs()) runDate = DATE; }
  vs = null; vsForget(); token++; duelBanner = null;
  run = newRun(DATE); view = { run, name }; mode = 'vs'; render(); window.scrollTo(0, 0);
}
/** Back to the match from the menu. */
function vsResume() {
  if (!vs) { vsMsg = ''; mode = 'vs'; render(); window.scrollTo(0, 0); return; }
  if (vs.started && vs.st) { runDate = vs.st.date; if (vs.run) run = vs.run; else run = newRun(runDate); view = { run, name }; }
  mode = vs.back ?? 'vs'; if (mode === 'menu' || mode === 'board' || mode === 'end' || mode === 'victory' || mode === 'rise') mode = 'vs';
  render(); window.scrollTo(0, 0); vsAdvance();
}
/** Both players' moves as the match sees them: the opponent's as the server relays them, yours as you made them. */
function vsSides(mine: Save | null): [VsSide, VsSide] {
  const st = vs!.st!, me = vsMe(), o = vsOpp();
  const my: VsSide = mine ? { name, cls: mine.cls, stages: mine.stages, choices: mine.choices } : { name, cls: st.players[me].cls, stages: st.players[me].stages, choices: st.players[me].choices };
  const them: VsSide = { name: o.name, cls: o.cls, stages: o.stages, choices: o.choices };
  return me === 0 ? [my, them] : [them, my];
}
function vsOnState(st: VsState) {
  if (!vs) return;
  vs.st = st;
  if (st.phase !== 'lobby' && !vs.started) {
    vs.started = true; runDate = st.date;
    const sv = vs.saved && vs.saved.date === st.date && vs.saved.cls ? vs.saved : null;
    run = newRun(runDate); vs.run = null; mode = 'title';
    if (sv) { // a reload: replay the rounds already fought, then this player's own moves since
      const f = Math.min(vsFought(), sv.stages.length);
      const p = vsPlay(st.date, ...vsSides(sv), f);
      if (typeof p !== 'string') {
        const r = vsMe() === 0 ? p.ra : p.rb;
        for (let k = 0; k < (sv.lvPending ?? 0); k++) levelUp(r);
        run = r; vs.run = r; vs.play = p; vs.seen = f;
        vs.locked = st.players[vsMe()]?.ready ?? 0;
        mode = p.over ? 'vsend' : vs.locked > r.room ? 'vswait' : r.pending ? 'choice' : r.room === 0 ? 'shop' : 'npc';
      }
    }
    view = { run, name }; cursor = 0; hover = ''; say = ''; vsPersist();
    sfx('boss'); render(); window.scrollTo(0, 0);
  }
  if (mode === 'vs' || mode === 'vswait' || (mode === 'vsend' && st.phase === 'over')) render(); else vsBarRefresh();
  vsAdvance();
}
function vsSend() {
  if (!vs || !inVs()) return;
  vs.run = run;
  const ready = vs.locked;
  vs.link.progress({ cls: run.cls, ready, done: !!vs.play?.over && vs.seen >= vs.play.rounds.length, stages: run.stages.slice(0, ready), choices: run.choices.slice(0, Math.max(0, ready - 1)) });
  vsPersist();
}
/** Lock in the build for the next round and wait for the opponent. */
function vsLock() {
  vs!.locked = run.room + 1;
  vsSend(); mode = 'vswait'; render(); window.scrollTo(0, 0); vsAdvance();
}
/** Move the match on when it is ready: fight the next round once both are locked in, or show a forfeit.
 *  Never in the middle of a battle. */
function vsAdvance() {
  if (!vs || !vs.st || mode === 'battle') return;
  if (vs.st.phase === 'over' && vs.st.forfeit !== undefined && !vs.play?.over) {
    if (VS_BAR.includes(mode) || mode === 'vs') { mode = 'vsend'; vsForget(); render(); window.scrollTo(0, 0); }
    return;
  }
  if (mode !== 'vswait') return;
  const f = vsFought();
  if (f <= vs.seen) return;
  const p = vsPlay(vs.st.date, ...vsSides(null), f);
  if (typeof p === 'string') { vs.err = p; mode = 'vsend'; render(); return; }
  vs.play = p;
  vsRound(f);
}
const vsBanner = (r: PvpResult, me: number): [string, string] =>
  r.winner === me ? ['Round won', ''] : r.winner === -1 ? [r.timeout ? 'Draw' : '', 'You fall together'] : ['', 'Round lost'];
/** Play round k in the arena, then go on to the reward (or the result). */
async function vsRound(k: number) {
  const p = vs!.play!, me = vsMe(), r = p.rounds[k - 1];
  const my = ++token;
  duelBanner = vsBanner(r, me);
  view = { run: me === 0 ? p.ra : p.rb, name }; rival = me === 0 ? p.rb : p.ra;
  mode = 'battle'; hover = ''; render(); window.scrollTo(0, 0);
  const v = me === 0 ? r.a : r.b;
  const done = await animate(my, v.events, v.foes);
  duelBanner = null;
  if (!vs || !done) return;
  vs.seen = k;
  run = me === 0 ? p.ra : p.rb; vs.run = run; view = { run, name };
  if (p.over && k >= p.rounds.length) { mode = 'vsend'; vsSend(); vsForget(); }
  else { mode = 'choice'; cursor = 0; vsSend(); }
  render(); window.scrollTo(0, 0);
}
/** Watch a finished round again. */
async function vsWatch(k: number) {
  const p = vs?.play; if (!p || !p.rounds[k - 1]) return;
  const me = vsMe(), r = p.rounds[k - 1], my = ++token;
  duelBanner = vsBanner(r, me);
  mode = 'battle'; view = { run: me === 0 ? p.ra : p.rb, name }; rival = me === 0 ? p.rb : p.ra; render(); window.scrollTo(0, 0);
  const v = me === 0 ? r.a : r.b;
  await animate(my, v.events, v.foes);
  duelBanner = null;
  if (my === token && mode === 'battle') { mode = 'vsend'; render(); window.scrollTo(0, 0); }
}

function vsBarHtml() {
  if (!vs?.st) return '';
  const o = vsOpp(), [a, b] = vsScore();
  const round = Math.min(VS_ROUNDS, vs.seen + 1);
  const where = !o.cls ? 'picking a class' : o.ready > vs.seen ? `locked in for round ${round}` : `getting ready for round ${round}`;
  const off = !o.online && vs.st.phase === 'play' && !o.done ? ' · <span class="vs-off">offline: forfeits in 90s unless back</span>' : '';
  return `<div class="vsbar" id="vsbar"><b>Vs ${h(o.name)}</b>${o.cls ? ` · ${h(clsName(o.cls))}` : ''} · you ${a}–${b} · ${where}${off}${vs.up ? '' : ' · <span class="vs-off">reconnecting…</span>'}</div>`;
}
function vsBarRefresh() { const el = document.getElementById('vsbar'); if (el) el.outerHTML = vsBarHtml(); }
/** The reward screen's header after round n. */
function vsChoiceBand(n: number) {
  const r = vs?.play?.rounds[n - 1], me = vsMe(), o = vsOpp(), [a, b] = vsScore(n);
  const head = !r ? `Round ${n}` : r.winner === me ? `Round ${n} won` : r.winner === -1 ? `Round ${n} drawn` : `Round ${n} lost`;
  const fell = r && r.left[me] <= 0;
  return `<section class="hero-band ${r && r.winner === me ? 'win' : r && r.winner !== -1 ? 'lose' : ''}"><h1>${head}</h1>
    <p class="lede vs-keep">You ${a}–${b} ${h(o.name)}. ${fell ? 'You get back up at full HP. ' : ''}Pick one reward, then get ready for round ${n + 1}.</p>`;
}
/** How this match is won, from this player's side. */
function vsRule(oppCls: string) {
  const mine = vsNeed(oppCls), theirs = vsNeed(run.cls);
  const lich = oppCls === 'lich' ? "Their phylactery is an extra life: you need 4 wins. " : '';
  const me = run.cls === 'lich' ? "Your phylactery is an extra life: they need 4 wins. " : '';
  return `${lich}${me}${mine === theirs ? `First to ${mine} wins.` : `You need ${mine}, they need ${theirs}.`} A drawn round counts as a win for both.`;
}
/** The next-round card on the shop and stranger screens. */
function vsNextCard(btn = true) {
  const o = vsOpp(), n = run.room + 1, [a, b] = vsScore();
  return `<div class="card next boss"><h2>Round ${n} of ${VS_ROUNDS}: ${h(o.name)}</h2>
    <div class="boss-row">${o.cls ? img(classSprite(o.cls, CLASSES.find(c => c.id === o.cls)?.color ?? '#ccc'), 'px big char boss-spr champ') : '<div class="vs-q">?</div>'}
      <div><div class="boss-name">${h(o.name)}</div><div class="mute">${o.cls ? `the ${h(clsName(o.cls))}` : 'still choosing a class'} · you ${a}–${b}</div></div></div>
    <p class="mute small vs-keep">You fight ${h(o.name)} with everything you both carry. Your build locks in when you step forward; the round starts once you're both there. ${vsRule(o.cls)}</p>
    ${btn ? `<button class="primary" data-act="fight">Face ${h(o.name)}</button>` : ''}</div>`;
}

function htmlVs() {
  if (!vs) return `
  <section class="hero-band"><h1>Vs</h1><p class="lede vs-keep">Play the same dungeon as a friend, live. You both get the same three classes, the same shop and the same strangers, and every room is each other: ${VS_ROUNDS} rounds, first to ${VS_WINS} wins. A drawn round counts as a win for both.</p></section>
  <section class="cols">
    <div class="card"><h2>Host</h2><p>Get a 6-digit code and send it to a friend.</p>
      <label class="field"><span>Your name</span><input id="name" maxlength="16" autocomplete="off" spellcheck="false" value="${h(name)}"></label>
      <div class="btns"><button class="primary" data-act="vshost" ${vsBusy ? 'disabled' : ''}>${vsBusy ? 'Opening…' : 'Host a match'}</button></div></div>
    <div class="card"><h2>Challenge</h2><p>Got a code? Enter it to start the match.</p>
      <label class="field"><span>Code</span><input id="vscode" inputmode="numeric" maxlength="6" autocomplete="off" placeholder="000000" class="vs-code-in"></label>
      <div class="btns"><button class="primary" data-act="vsjoin">Challenge</button></div></div>
  </section>
  ${vsMsg ? `<p class="center vs-err vs-keep">${h(vsMsg)}</p>` : ''}
  <section class="btns center"><button data-act="menu">Back to menu</button></section>`;
  if (!vs.st) return `<section class="hero-band"><h1>Vs</h1><p class="lede vs-keep">Connecting to match ${h(vs.code)}…</p></section><section class="btns center"><button data-act="vsleave">Cancel</button></section>`;
  if (vs.st.phase === 'lobby') {
    const at = vs.st.expires ? new Date(vs.st.expires).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '';
    return `<section class="hero-band"><h1>Your code</h1><div class="vs-code">${h(vs.code)}</div>
      <p class="lede vs-keep">Send this code to a friend. They open Vs and enter it under Challenge. The match starts as soon as they join.</p>
      <p class="mute vs-keep">Waiting for a challenger…${at ? ` The code expires at ${at}.` : ''}</p>
      <div class="btns center"><button class="primary" data-act="vscopy">Copy code</button><button data-act="vsleave">Cancel</button><span id="vscopied" class="mute small"></span></div></section>`;
  }
  return `<section class="hero-band"><h1>Vs ${h(vsOpp().name)}</h1></section><section class="btns center"><button class="primary" data-act="vs">Back to the match</button></section>`;
}
function htmlVsWait() {
  const o = vsOpp(), n = run.room + 1;
  return `<section class="hero-band"><h1>Waiting for ${h(o.name)}</h1><p class="lede vs-keep">Your build for round ${n} is locked in. The round starts when ${h(o.name)} steps forward too.</p></section>
  <section class="cols">
    <div class="card"><h2>${h(name)}</h2><p class="mute">${h(run.day.cls.name)} · level ${levelOf(run)}</p>${myStats()}</div>
    ${vsNextCard(false)}
  </section>
  <section class="btns center"><button data-act="menu">Menu</button><button data-act="vsleave">Leave match</button></section>`;
}
function htmlVsEnd() {
  if (!vs?.st) return htmlVs();
  const me = vsMe(), o = vsOpp(), p = vs.play;
  const forfeit = vs.st.forfeit !== undefined && !p?.over;
  let head = '', why = '', cls = '';
  if (forfeit) { const won = vs.st.forfeit !== me; head = won ? 'You win' : 'You forfeited'; cls = won ? 'win' : 'lose'; why = won ? `${o.name} left the match.` : 'You left the match.'; }
  else if (!p) { head = 'Something went wrong'; why = `The match could not be rebuilt: ${vs.err}`; }
  else {
    const [a, b] = vsScore(p.rounds.length);
    head = p.winner === -1 ? 'A draw' : p.winner === me ? 'You win' : `${o.name} wins`; cls = p.winner === -1 ? '' : p.winner === me ? 'win' : 'lose';
    why = `${a}–${b} after ${p.rounds.length} round${p.rounds.length > 1 ? 's' : ''}.`;
  }
  const rows = (p?.rounds ?? []).slice(0, vs.seen).map((r, i) => {
    const res = r.winner === me ? 'You won' : r.winner === -1 ? (r.timeout ? 'Draw on time' : 'You fell together') : `${h(o.name)} won`;
    return `<li><b>Round ${i + 1}</b> <span>${res}${r.timeout ? '' : ` in ${r.rounds} round${r.rounds > 1 ? 's' : ''} of blows`}</span> <button data-act="vswatch:${i + 1}">Watch</button></li>`;
  }).join('');
  return `<section class="hero-band ${cls}"><h1>${h(head)}</h1><p class="lede vs-keep">${h(why)}</p></section>
  ${rows ? `<section class="card"><h2>Rounds</h2><ul class="abil full vs-rounds">${rows}</ul></section>` : ''}
  <section class="btns center"><button class="primary" data-act="vsnew">New match</button><button data-act="menu">Menu</button></section>`;
}
// A reload mid-match rejoins it with the run rebuilt from its moves.
setTimeout(() => {
  let saved: { code: string; sv: Save | null } | null = null;
  try { saved = JSON.parse(sessionStorage.getItem(VS_KEY) ?? 'null'); } catch {}
  if (!saved?.code || !vsOnline()) return;
  // straight back into the match: no home field
  paintBackdrops(); homeEl.hidden = true; homeEl.innerHTML = ''; document.body.classList.remove('at-home');
  vsConnect(saved.code, saved.sv);
}, 0);

// Opened from a short link (dunge.io/<code>): play that replay.
setTimeout(() => { const code = openedCode(); if (code) openShared(code); }, 0);

// The clip generator's handle on the page (scripts/clip.ts builds its own copy with __CLIP__ on; the site's build drops this).
declare const __CLIP__: boolean;
if (__CLIP__) {
  (window as any).clip = {
    /** Play a replay's decisions from start to end; resolves on its last screen. */
    async play(o: any, plan: (part: Part, room: number) => number) {
      const e = replayEntry(o); if (typeof e === 'string') throw new Error(e);
      paintBackdrops(); await backdropsReady;
      homeEl.hidden = true; homeEl.innerHTML = ''; document.body.classList.remove('at-home');
      clipTag = String(o.tag ?? ''); director = plan; startReel(e.date); await watch(e);
    },
    sound: renderReel,
  };
}

// ---------- input ----------
/** The element whose click is being handled by act(), for actions that report back beside their button. */
let actEl: HTMLElement | null = null;
function act(a: string) {
  const [k, v] = a.split(':');
  if (k === 'start') { if (!inVs() && readSave() && !store.board().some(e => e.ranked)) warnOverride(); else startRun(); }
  else if (k === 'warnno') document.getElementById('warn')?.remove();
  else if (k === 'warnyes') { document.getElementById('warn')?.remove(); startRun(); }
  else if (k === 'cls') preview(runDate, v);
  else if (k === 'npc') { const ok = npcBuy(run, a.slice(4)); if (ok) writeSave(); sfx(ok ? 'buy' : 'click'); say = ok ? (npcOf(run).id === 'lastshop' ? oneOf(SHOP_BUY) : oneOf(NPC_BUY)) : oneOf(SHOP_POOR); render(); }
  else if (k === 'buy') { const m = shopMods().find(x => x.id === v); if (m) { cursor = shopMods().indexOf(m); toggleMod(m); } }
  else if (k === 'lvl') { if (levelUp(run)) { writeSave(); sfx('level'); lvFlash = true; say = say && mode === 'shop' ? 'Ooh, stronger already!' : say; render(); lvFlash = false; } }
  else if (k === 'fight') playRoom();
  else if (k === 'choose') pick(v as Choice);
  else if (k === 'inf') { infinite = true; mode = 'npc'; say = ''; cursor = 0; writeSave(); render(); }
  else if (k === 'fin') finish();
  else if (k === 'rise') { if (mode === 'rise' && rise(run)) { sfx('level'); mode = 'shop'; say = 'Back already? I kept your seat warm.'; cursor = 0; hover = ''; writeSave(); render(); window.scrollTo(0, 0); if (inVs()) vsSend(); } }
  else if (k === 'vs') vsResume();
  else if (k === 'vshost') vsHost();
  else if (k === 'vsjoin') vsJoin();
  else if (k === 'vsleave') vsLeave();
  else if (k === 'vsnew') { vsLeave(); }
  else if (k === 'vscopy') { try { navigator.clipboard.writeText(vs?.code ?? ''); } catch {} const c = document.getElementById('vscopied'); if (c) c.textContent = 'Copied.'; }
  else if (k === 'vswatch') vsWatch(+v);
  else if (k === 'resume') resumeSave();
  else if (k === 'infboard') { showInfinite = !showInfinite; render(); }
  else if (k === 'hideprac') { hidePractice = !hidePractice; render(); }
  else if (k === 'others') { showOthers = !showOthers; render(); }
  else if (k === 'new') preview(DATE);
  else if (k === 'home') goHome();
  else if (k === 'menu') { if (vs && mode !== 'battle') vs.back = mode; token++; watching = null; rlOpen(false); infinite = false; mode = 'menu'; render(); window.scrollTo(0, 0); }
  else if (k === 'daily') { if (!resumeSave()) preview(DATE); window.scrollTo(0, 0); }
  else if (k === 'random') preview(randomDate());
  else if (k === 'copy') copyShare();
  else if (k === 'watch') { const top = boardEntries()[0]; if (top) watch(top); }
  else if (k === 'watchi') { const e = boardEntries()[+v]; if (e) watch(e); }
  else if (k === 'watchme') { const e = myDaily(); if (e) watch(e); }
  else if (k === 'sel') { const e = boardEntries()[+v]; if (e) { picked = e; const was = mode; mode = 'board'; render(); if (was !== 'board') window.scrollTo(0, 0); } }
  else if (k === 'watchsel') { const b = boardEntries(); const e = (picked && b.find(x => x.at === picked!.at && x.score === picked!.score)) || myDaily() || b[0]; if (e) watch(e); }
  else if (k === 'board') { replayMsg = ''; mode = 'board'; render(); window.scrollTo(0, 0); }
  else if (k === 'upload') replayPicker.click();
  else if (k === 'dlsel' || k === 'savesel') { const b = boardEntries(); const e = (picked && b.find(x => x.at === picked!.at && x.score === picked!.score)) || myDaily() || b[0];
    if (e) { if (k === 'dlsel') shareReplay(e, actEl); else { library.add(encodeReplay(e)); replayMsg = `Saved ${e.name}'s run in this browser.`; render(); } } }
  else if (k === 'libw') { const e = library.entries()[+v]; if (e) watch(e); }
  else if (k === 'libd') { const e = library.entries()[+v]; if (e) shareReplay(e, actEl); }
  else if (k === 'libx') { library.drop(+v); render(); }
  else if (k === 'dlrun') shareReplay(runEntry(), actEl);
}
/** Tooltip modes, cycled by the header button: 0 full (text in boxes, keywords link to the almanac), 1 the same text
 *  without links, 2 names only (no descriptions, no hover tips). */
/** Settings live in a cookie; where cookies are blocked (sandboxed frames) localStorage stands in. */
function getCookie(k: string): string | null { try { const m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)')); if (m) return decodeURIComponent(m[1]); } catch { /* blocked */ } return ls.get('cookie:' + k); }
function setCookie(k: string, v: string) { try { document.cookie = `${k}=${encodeURIComponent(v)}; max-age=${60 * 60 * 24 * 400}; path=/; SameSite=Lax`; } catch { /* blocked */ } ls.set('cookie:' + k, v); }
function setInfo(m: number) {
  tipMode = m;
  const cl = document.body.classList;
  cl.add('lite'); cl.toggle('notips', m === 2); cl.toggle('nolinks', m >= 1); cl.toggle('names', m === 2);
  if (booted) setCookie('dunge_tips', String(m)); // only a choice the player made is remembered
  const b = document.getElementById('nav-info');
  if (b) { b.classList.toggle('on', m < 2); b.textContent = ['Tooltips: full', 'Tooltips: no links', 'Tooltips: names'][m]; }
  if (m === 2) cl.remove('tipsin');
  ui.querySelectorAll('.tipin').forEach(e => e.remove()); // rewritten by the next render, with or without links
  if (mode !== 'battle' && booted) render();
}
setInfo((() => { const v = getCookie('dunge_tips'); return v === null ? 1 : Math.min(2, Math.max(0, +v || 0)); })()); // default: text without links

// ---------- almanac: definitions of conditions, reactions, combos and terms ----------
function almanacHtml(page = almPage) {
  const row = (name: string, body: string, pre = '', ac = '') => `<div class="alm-row" id="alm-${almSlug(name)}"${ac ? ` style="--ac:${ac}"` : ''}><b>${pre}${h(name)}</b><span>${paintText(body)}</span></div>`;
  const chip = (k: string) => { const s = STATUS_INFO[k as Status]; return s ? `<i class="chip" style="--c:${s.color}">${s.icon} ${s.name}</i>` : ''; };
  const conds = (Object.keys(STATUS_INFO) as Status[]).map(k => { const s = STATUS_INFO[k]; return row(s.name, s.desc, `<i>${s.icon}</i> `, s.color); }).join('')
    + row('Frozen', 'Skips its next turn. Next hit deals crit damage (4x if it crits) and breaks the ice. Crit counter doesn\'t move.', '<i style="color:#8ae0ff">✱</i> ', '#8ae0ff')
    + row('Blind', 'Its next attack misses.', '<i style="color:#4ab0ff">◌</i> ', '#4ab0ff')
    + row('Guarded', 'After Frozen, Blind or Confusion: immune to them for 2 turns (bosses 3). Stacks that would set one off wait instead of being used.', '<i>⛨</i> ', '#aab7cc');
  const reacts = `<div class="rx-grid">${REACTIONS.map(r => {
    const col = REACT_COLOR[r[0]] ?? '#feae34';
    const ins = r[3] ? `${chip(r[3])}<em>+</em>${chip(r[4])}` : `<i class="chip" style="--c:#d8f4ff">⚔ Hit</i><em>on</em><i class="chip" style="--c:#8ae0ff">✱ Frozen</i>`;
    return `<div class="rx" id="alm-${almSlug(r[0])}" style="--rc:${col}"><b>${h(r[0])}</b><span class="rx-in">${ins}</span><p>${h(r[2])}</p></div>`;
  }).join('')}</div>`;
  const keys = [...ITEMS, ...SKILLS].filter(m => m.spec?.length).sort((a, b) => a.name.localeCompare(b.name));
  const keyRows = keys.map(m => row(`${m.name}${ITEMS.includes(m) ? '' : ' (skill)'}`, m.desc, '', ELEM_COLOR[MOD_ELEM[m.id] ?? ''] ?? elemOfMod(m))).join('');
  const terms: [string, string][] = [
    ['HP', 'Health. Carries between rooms. Rest, healing and Heal rewards restore it.'],
    ['MP', 'Pays for spells. Magic damage drains 1 MP per point before HP. Refills each room.'],
    ['Gold', `Buys items, offers and upgrades. Unspent: ${SCORE.gold} score each.`],
    ['XP', 'Buys skills, spells and levels. Worth nothing unspent.'],
    ['ATK / DEF', 'Weapon damage / physical damage ignored per hit.'],
    ['MAG', 'Spell power. Magic ignores DEF.'],
    ['SPD', 'Each full 10 SPD over a foe: one extra action per round. Each full 10 under: it gets the extra. Faster acts first.'],
    ['Crit', 'A counter, not a chance: +1 crits every 6th hit, +5 every 2nd. Above +5, extra crits.'],
    ['Crit damage', '2x. "+50% crit damage" makes it 2.5x.'],
    ['Evade', 'Counter for blows at you, like Crit. Magic can\'t be evaded. Oil: +1 per stack (max +5), for you and oiled foes.'],
    ['Rest', 'HP healed after each room.'],
    ['Spell rotation', 'Each turn: cast your next spell (if MP allows), then attack. Loops. First pass costs half MP.'],
    ['Splash', 'A share of each weapon hit lands on other foes.'],
    ['Overkill', 'Leftover damage from a kill carries to the next foe.'],
    ['Execute', 'Foes below this share of HP die instantly.'],
    ['Reflect', 'Returns a share of damage taken (max 6% of attacker HP per blow).'],
    ['Lifesteal', 'Heal a share of weapon damage dealt.'],
    ['Pets', 'Marked (pet). Act on their own, stand beside you, can\'t be targeted.'],
    ['Barrier', 'Soaks damage before HP. Lasts the battle.'],
    ['Block', 'A blow fully stopped by a ward, barrier or MP. Triggers "On block", not "On defence". Edge conditions still land.'],
    ['Triggers', 'Battle start: before anyone acts (buffs last 5 turns). Each turn: start of your action. On attack: your weapon hit lands. On defence: a blow takes HP. On block / evade / crit / cast / kill / reaction: as named. On Burn, Chill...: hitting a foe with it. Every Nth: counts that trigger. (pet): done by a pet. No keyword: always on.'],
    ['Enemy edges', 'Each foe type has one: harder hits, thicker hide, more speed, or a condition on hit.'],
    ['Armour', 'DEF gear costs SPD: -1, or -2 at 10+ DEF.'],
    ['Battered', 'Each hit from a fast foe: -10% DEF until your turn.'],
    ['Potion / Revive', 'Potion: heal 50% below 30% HP. Revive: return at 50%. Single use.'],
    ['Level', 'Bought with XP between fights. Raises every stat.'],
    ['Score', `${SCORE.kill.toLocaleString()} per kill (bosses 4x), ${SCORE.room.toLocaleString()} per room, ${SCORE.boss.toLocaleString()} per boss room, ${SCORE.gold} per unspent gold, -${SCORE.hurt} per HP lost.`],
  ];
  const foes = Object.entries(ABILITY_TIP).filter(([, v]) => v).map(([k, v]) => row(ABILITY_DESC[k as keyof typeof ABILITY_DESC] ?? k, v)).join('');
  const PAGES: [string, string, string, string][] = [
    ['cond', 'Conditions', 'Stacks add up.', conds],
    ['react', 'Reactions', 'One stack of the first sets off all of the second. Needs two sources.', reacts],
    ['combo', 'Combos', '"✦ combos" marks a pick that works with your gear.', [
      row('Reaction pair', 'Gear applying both halves of a reaction.', '', '#feae34'),
      row('Keystone fuel', 'Gear applying a condition your keystone boosts.', '', '#d176d0'),
      row('Reaction booster', 'Reaction boosts plus gear that starts reactions.', '', '#ff706d'),
      row('Pets', 'Pets with Pack Whistle or Beast Bond.', '', '#e07ab0'),
      row('Spells', 'Spells with Spellweave, Prism, Ouroboros or Hemomancer Ring.', '', '#9b6cff'),
    ].join('') + `<h4>Keystones</h4>` + keyRows],
    ['terms', 'Terms', '', terms.map(([n, d]) => row(n, d)).join('')],
    ['foes', 'Foe traits', '', foes],
  ];
  const cur = PAGES.find(x => x[0] === page) ?? PAGES[0];
  return `<div class="alm-card" role="dialog" aria-label="Almanac">
    <div class="alm-head"><h2>Almanac</h2><nav>${PAGES.map(([id, t]) => `<a href="#" data-alm="${id}" class="${id === cur[0] ? 'on' : ''}">${t}</a>`).join('')}</nav><button class="alm-x" data-nav="almanac" aria-label="Close">✕</button></div>
    <div class="alm-body"><section><h3>${cur[1]}</h3>${cur[2] ? `<p class="alm-intro">${h(cur[2])}</p>` : ''}${cur[3]}</section></div></div>`;
}
let almPage = 'cond';
/** Open the almanac at one entry (a clicked keyword) and flash it. */
function openAlmanacAt(page: string, slug: string) {
  almPage = page; toggleAlmanac(true);
  const row = document.getElementById('alm-' + slug); if (!row) return;
  row.scrollIntoView({ block: 'center' });
  row.classList.remove('flash'); void row.offsetWidth; row.classList.add('flash');
}
// highlighted keywords anywhere (boxes, tooltips, the almanac itself) open their almanac entry
const kwOpen = (e: Event) => {
  if (tipMode !== 0) return;
  const k = (e.target as HTMLElement).closest?.('.kw[data-k]') as HTMLElement | null; if (!k) return;
  if (e instanceof KeyboardEvent && e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault(); e.stopPropagation();
  const [page, slug] = k.dataset.k!.split(':'); openAlmanacAt(page, slug);
};
document.addEventListener('click', kwOpen, true);
document.addEventListener('keydown', kwOpen, true);
function toggleAlmanac(open?: boolean) {
  let el = document.getElementById('almanac');
  if (!el) { el = document.createElement('div'); el.id = 'almanac'; el.className = 'alm'; el.hidden = true; document.body.appendChild(el);
    el.addEventListener('click', e => {
      const t = e.target as HTMLElement;
      if (t === el || t.closest('.alm-x')) { toggleAlmanac(false); return; }
      const a = t.closest('[data-alm]') as HTMLElement | null;
      if (a) { e.preventDefault(); almPage = a.dataset.alm!; el!.innerHTML = almanacHtml(); }
    }); }
  const show = open ?? !!el.hidden;
  if (show) { el.innerHTML = almanacHtml(); }
  el.hidden = !show;
  document.getElementById('nav-alm')?.classList.toggle('on', show);
}
// ---------- sound controls ----------
{
  const mb = document.getElementById('snd-mute') as HTMLButtonElement, vs = document.getElementById('snd-vol') as HTMLInputElement;
  const paint = () => { const a = audioState(); mb.textContent = a.muted ? '♪ Off' : '♪ On'; mb.classList.toggle('off', a.muted); vs.value = String(Math.round(a.vol * 100)); };
  paint();
  mb.addEventListener('click', () => { unlock(); setMuted(!audioState().muted); paint(); });
  vs.addEventListener('input', () => { unlock(); setVolume(+vs.value / 100); paint(); });
  const first = (e: Event) => {
    unlock();
    // a soft, bassy tock for UI presses (buying, levelling and rewards have their own sounds)
    const t = (e.target as HTMLElement).closest?.('button, [data-act], [data-alm], [data-nav], [data-bact], input[type=checkbox], a') as HTMLElement | null;
    if (e.type === 'pointerdown' && t && !/^(buy|npc|lvl|choose):?/.test(t.dataset.act ?? '')) rawSfx('tock');
  };
  document.addEventListener('pointerdown', first, { capture: true });
  document.addEventListener('keydown', first, { capture: true });
}
document.querySelector('header')!.addEventListener('click', e => {
  if ((e.target as HTMLElement).closest('.logo')) { e.preventDefault(); goHome(); return; }
  const t = (e.target as HTMLElement).closest('[data-nav]') as HTMLElement | null;
  if (!t) return;
  if (t.dataset.nav === 'info') { setInfo((tipMode + 1) % 3); return; }
  if (t.dataset.nav === 'almanac') toggleAlmanac();
});
ui.addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
  if (t) { actEl = t; act(t.dataset.act!); actEl = null; }
});
ui.addEventListener('mouseover', e => {
  const t = (e.target as HTMLElement).closest('[data-hover]') as HTMLElement | null;
  if (t && mode === 'shop' && t.dataset.hover !== hover) { hover = t.dataset.hover!; showDetail(hover); }
  const o = (e.target as HTMLElement).closest('[data-hover],[data-mod]') as HTMLElement | null;
  markCombos(o ? (o.dataset.hover ?? o.dataset.mod!) : '');
});
ui.addEventListener('input', e => { if ((e.target as HTMLElement).id === 'name') { name = (e.target as HTMLInputElement).value; const w = document.getElementById('namewarn'); if (w) w.hidden = !badName(name); const t = name.trim().slice(0, 16); if (t) store.name = t; } });

document.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  const tag = (e.target as HTMLElement).tagName;
  const alm = document.getElementById('almanac');
  if (alm && !alm.hidden) { if (k === 'Escape') toggleAlmanac(false); return; }
  if (mode === 'title') { if (k === 'Enter' && tag !== 'BUTTON') startRun(); return; }
  if (tag === 'INPUT' || (tag === 'BUTTON' && (k === 'Enter' || k === ' '))) return; // let the focused button click itself
  if (mode === 'npc') { if (k === 'f') playRoom(); return; }
  if (mode === 'shop') {
    const n = shopMods().length;
    if (k === 'ArrowRight') cursor = (cursor + 1) % n;
    else if (k === 'ArrowLeft') cursor = (cursor + n - 1) % n;
    else if (k === 'ArrowDown' || k === 'ArrowUp') cursor = (cursor + 10) % n;
    else if (k === 'Enter' || k === ' ') { toggleMod(shopMods()[cursor]); e.preventDefault(); return; }
    else if (k === 'f') { playRoom(); return; }
    else return;
    e.preventDefault(); hover = ''; render();
  } else if (mode === 'choice') {
    if (run.room % DAILY_ROOMS === 0) { if (k === 'Enter' || k === ' ') pick('all'); return; }
    if (k >= '1' && k <= '3') pick(CHOICES[+k - 1]);
    else if (k === 'ArrowRight') { cursor = (cursor + 1) % 3; render(); }
    else if (k === 'ArrowLeft') { cursor = (cursor + 2) % 3; render(); }
    else if (k === 'Enter') pick(CHOICES[cursor]);
  } else if (mode === 'battle') {
    if (k >= '1' && k <= '4') { speed = [1, 2, 4, 8][+k - 1]; refreshCtl(); }
    if (k === ' ') { setPaused(!paused); e.preventDefault(); }
    if (k === 'Enter') { skip = true; setPaused(false); e.preventDefault(); }
    if (k === 'Escape' && watching) stopWatching();
  } else if (mode === 'rise') {
    if (k === 'r' || k === 'Enter') act('rise');
    if (k === 'f') finish();
  } else if (mode === 'victory') {
    if (k === 'c') act('inf');
    if (k === 'f') finish();
  }
});
screen.addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest('[data-bact]') as HTMLElement | null;
  if (!t || mode !== 'battle') return;
  const [k, v] = t.dataset.bact!.split(':');
  if (k === 'speed') { speed = +v; refreshCtl(); } else if (k === 'pause') setPaused(!paused); else if (k === 'skip') { skip = true; setPaused(false); } else if (k === 'stop') stopWatching();
  else if (k === 'again' && watching) watch(watching); else if (k === 'dl' && watching) shareReplay(watching, t);
});

// ---------- tooltips: one floating box, kept inside the screen ----------
const tipBox = document.createElement('div'); tipBox.id = 'tip'; document.body.appendChild(tipBox);
let tipFor: HTMLElement | null = null, tipTimer = 0;
function showTip(el: HTMLElement) {
  if (document.body.classList.contains('notips')) return;
  const text = el.dataset.tip; if (!text) return;
  tipFor = el;
  const [head, ...rest] = text.split('\n');
  const ec = /\((?:item|skill|spell), (\w+)\)$/.exec(head)?.[1];
  const col = ec ? ELEM_COLOR[Object.keys(ELEM_NAME).find(k => ELEM_NAME[k] === ec) ?? ''] : undefined;
  tipBox.innerHTML = `<b${col ? ` class="kw" style="--kc:${col}"` : ''}>${h(head)}</b>${rest.map(l => `<p>${paintText(l)}</p>`).join('')}`;
  tipBox.className = 'on';
  const r = el.getBoundingClientRect(), b = tipBox.getBoundingClientRect(), pad = 8;
  let x = r.left + r.width / 2 - b.width / 2, y = r.top - b.height - 8;
  if (y < pad) y = r.bottom + 8;
  x = Math.max(pad, Math.min(window.innerWidth - b.width - pad, x));
  y = Math.max(pad, Math.min(window.innerHeight - b.height - pad, y));
  tipBox.style.left = `${x}px`; tipBox.style.top = `${y}px`;
}
function hideTip() { tipFor = null; tipBox.className = ''; }
document.addEventListener('mouseover', e => {
  const el = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null;
  if (el === tipFor) return;
  if (el && !el.dataset.inline) showTip(el); else hideTip(); // baked-in tips never float
});
document.addEventListener('scroll', hideTip, true);
// touch: a tap shows the tip for a moment (the tap still does its normal job)
document.addEventListener('touchstart', e => {
  const el = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null;
  clearTimeout(tipTimer);
  if (el && el.dataset.inline) { hideTip(); return; } // its text is already in the box
  if (el) { showTip(el); tipTimer = window.setTimeout(hideTip, 3500); } else hideTip();
}, { passive: true });

document.getElementById('date')!.textContent = DATE;
// The game below the home field is drawn when you leave it (Delve, Menu), not at boot behind the field.
booted = true;
homeEl.hidden = false; document.body.classList.add("at-home"); drawHome();
requestAnimationFrame(() => setTimeout(paintBackdrops, 0));
setTimeout(connect, 0);
