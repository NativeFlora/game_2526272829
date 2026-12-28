// Turn a replay into a video: the site's own replay, filmed frame by frame in headless Chromium with its own sound.
//   npm run clip -- top                      yesterday's best daily run (a day's board closes at 00:00 UTC)
//   npm run clip -- top 2026-12-25           that day's best run; --infinite ranks and shows infinite-mode runs
//   npm run clip -- https://dunge.io/abc234  a shared replay, by link or code
//   npm run clip -- <packed> --name Mossy    the packed form (src/replaycode.ts), which needs no server
// Beside each clip.mp4 it saves clip.txt: a title, then a description ending in a link that plays that very replay.
// Films 1080x1920. Options: --seconds 60 (the longest it may run), --fps 30, --out clips/name.mp4. Needs ffmpeg, and Chromium once: npx playwright install chromium
import { spawn, spawnSync } from 'child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'fs';
import { availableParallelism, tmpdir } from 'os';
import { dirname, join } from 'path';
import { parseArgs } from 'util';
import { chromium, Browser, Page } from 'playwright';
import { replay, finalScore, dailyCut, modById, Run } from '../src/sim';
import { CLASSES, DAILY_ROOMS } from '../src/data';
import { cleanName } from '../src/names';
import { packReplay, unpackReplay, Decisions } from '../src/replaycode';
import { SHARE_CODE } from '../src/board';
import { buildPage, BOARD_API } from './page.mjs';

const shape = { width: 540, height: 960, scale: 2 };
const MAX_SPEED = 2;    // faster than this and a room is over before it's read
type Clip = Decisions & { n: string; tag?: string; code?: string }; // tag: where it placed, for the score card; code: its short link, if it came from one
interface Beat { part: 'card' | 'shop' | 'meet' | 'fight' | 'reward'; room: number; at: number }

const die = (msg: string): never => { console.error(msg); process.exit(1); };
const { values: opt, positionals } = parseArgs({ allowPositionals: true, options: {
  seconds: { type: 'string', default: '60' }, fps: { type: 'string', default: '30' },
  name: { type: 'string' }, out: { type: 'string' }, infinite: { type: 'boolean', default: false },
} });
if (!positionals.length) die('Usage: npm run clip -- <top [date] | replay link or code | packed replay> [--seconds 60] [--out file.mp4]');
const fps = +opt.fps!, seconds = +opt.seconds!;
if (!(fps >= 1 && fps <= 60)) die('--fps is a number from 1 to 60');
if (!(seconds >= 15)) die('--seconds is a number, 15 or more');

// ---------- which run ----------
async function getJson(path: string): Promise<any> {
  const r = await fetch(BOARD_API + path).catch(e => die(`Can't reach the board (${BOARD_API}): ${e.cause?.message ?? e.message}`));
  if (r.status === 404) return null;
  if (!r.ok) die(`The board answered ${r.status} for ${path}`);
  return r.json();
}
/** The day's best run whose claimed score is real, ranked as the site ranks it: by daily score, or by total with --infinite. */
async function topRun(date: string): Promise<Clip> {
  let best: Clip | null = null, top = -1, count = 0;
  for (const e of await getJson(`/runs?date=${date}`) ?? []) {
    try {
      if (e.date !== date || !Array.isArray(e.stages) || !Array.isArray(e.choices)) continue;
      const full = replay(date, String(e.cls), e.stages, e.choices, !e.dead);
      if (typeof full === 'string' || full.dead !== !!e.dead || finalScore(full).total !== e.score) continue;
      const wentOn = full.room > DAILY_ROOMS || (full.room === DAILY_ROOMS && full.dead);
      if (opt.infinite && !wentOn) continue;
      let c: Clip = { d: date, c: e.cls, n: e.name, s: e.stages, ch: e.choices, x: e.dead ? 1 : 0 }, score = e.score;
      if (wentOn && !opt.infinite) { // the daily score stops at the boss, so the clip does too
        const cut = dailyCut(e.choices), r = replay(date, e.cls, e.stages.slice(0, cut), e.choices.slice(0, cut), true);
        if (typeof r === 'string') continue;
        c = { ...c, s: e.stages.slice(0, cut), ch: e.choices.slice(0, cut), x: 0 }; score = finalScore(r).total;
      }
      count++;
      if (score > top) { top = score; best = c; }
    } catch { /* a malformed entry never makes a clip */ }
  }
  if (best) return { ...best, tag: count > 1 ? `Best of ${count} runs` : 'Top run' };
  console.error(`No ${opt.infinite ? 'infinite ' : ''}runs on the board for ${date}.`); process.exit(3); // not a fault: the daily job skips the day
}
async function pickRun(): Promise<Clip> {
  const [what, day] = positionals;
  if (what === 'top') {
    const date = day ?? new Date(Date.now() - 864e5).toISOString().slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) die(`Not a date: ${date}`);
    return topRun(date);
  }
  const last = what.replace(/[?#].*$/, '').split('/').filter(Boolean).pop() ?? '', code = (/[?&]r=(\w+)/.exec(what)?.[1] ?? last).toLowerCase();
  if (SHARE_CODE.test(code)) {
    const o = await getJson(`/r/${code}`) ?? die(`No shared replay has the code ${code}.`);
    return { ...unpackReplay(o.r), n: o.n, code };
  }
  try { return { ...unpackReplay(what), n: opt.name ?? '' }; } catch { return die(`Not a replay: ${what}`); }
}

// ---------- its link ----------
/** The run's short link, as the site's own Share button makes it: the packed replay is stored on the board's server (never
 *  on the board), and the same run always gets the same link. Read back before it's trusted. Null, with a warning, if it can't be had. */
async function replayLink(run: Clip): Promise<string | null> {
  if (run.code) return `https://dunge.io/${run.code}`;
  try {
    const s = !run.x && run.s.length === run.ch.length ? [...run.s, { items: [], skills: [] }] : run.s; // stopped on a reward: it retires at the next stranger
    const r = packReplay({ d: run.d, c: run.c, s, ch: run.ch, x: run.x });
    const res = await fetch(`${BOARD_API}/r`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ run: { r, n: run.n } }) });
    if (!res.ok) throw new Error(res.status === 429 ? 'too many links today' : `the board answered ${res.status}`);
    const { code } = await res.json() as { code: string };
    const back = SHARE_CODE.test(code) ? await (await fetch(`${BOARD_API}/r/${code}`)).json() as { r: string } : null;
    if (back?.r !== r) throw new Error('the link came back as another run');
    return `https://dunge.io/${code}`;
  } catch (e: any) { console.error(`No replay link for this clip: ${e.cause?.message ?? e.message}`); return null; }
}
/** A post's title and description. */
function post(run: Clip, end: Run, score: number, link: string | null): string {
  const cls = CLASSES.find(c => c.id === run.c)!.name, pts = score.toLocaleString('en-US');
  const date = new Date(run.d + 'T00:00:00Z').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const how = end.dead ? `fell in room ${end.room + 1}` : end.room === DAILY_ROOMS ? `beat ${end.day.bossName}` : `retired after room ${end.room}`;
  const build = [...end.owned.items, ...end.owned.skills].map(id => modById(id).name).join(', ');
  return [`${run.n} the ${cls}: ${pts} points | dunge.io, ${date}`, '',
    `${run.n} the ${cls} ${how} and scored ${pts} points${run.tag ? ` (${run.tag.toLowerCase()} that day)` : ''}.`, ...(build ? [`Build: ${build}`] : []), '',
    ...(link ? [`Watch the full replay: ${link}`] : []), 'Play today\'s dungeon: https://dunge.io', ''].join('\n');
}

// ---------- the page ----------
const errors: string[] = [];
let html = '';
let built: Run | null = null; // the run as it ends
/** A fresh page playing the run from its first moment. speeds: one per beat (0 cuts it); beats without one play at 1x. */
async function open(browser: Browser, run: Clip, speeds: number[]): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: shape.width, height: shape.height }, deviceScaleFactor: shape.scale, reducedMotion: 'no-preference' });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('https://dunge.io/', r => r.fulfill({ contentType: 'text/html', body: html }));
  await page.addInitScript({ path: 'scripts/clip/clock.js' });
  await page.goto('https://dunge.io/', { waitUntil: 'load' });
  await page.addStyleTag({ path: 'scripts/clip/clip.css' });
  const fonts = await page.evaluate(async () => (await Promise.all(['16px Silkscreen', '16px VT323'].map(f => document.fonts.load(f).catch(() => [])))).every(l => l.length > 0));
  if (!fonts) die("The game's fonts didn't load from fonts.googleapis.com, so the clip would be in the wrong type.");
  // the list is laid out for the finished build from the start, so rows don't move as it fills
  const own = built!.owned, rows = 1 + own.items.length + own.skills.length + (own.boons ?? []).filter(id => !/^lv\d+$/.test(id)).length, cols = rows > 7 ? 2 : 1;
  await page.evaluate(({ run, speeds, name, cls, rows, cols }) => {
    const w = window as any, bar = document.createElement('div'), em = document.createElement('em');
    bar.className = 'clip-name'; bar.textContent = name; em.textContent = cls; bar.appendChild(em); document.body.appendChild(bar);
    // long names shrink to fit; one that would get too small beside its class has the bar to itself
    const fit = (room: number, max: number) => Math.min(max, Math.floor(room / (name.length * 0.95))), beside = fit(460 - cls.length * 18, 36);
    if (beside < 24) em.remove();
    bar.style.fontSize = `${beside < 24 ? fit(470, 36) : beside}px`; document.body.style.setProperty('--name', `${fit(450, 46)}px`);
    document.body.style.setProperty('--rows', String(rows)); document.body.style.setProperty('--cols', String(cols));
    w.beats = []; w.over = null;
    w.clip.play(run, (part: string, room: number) => { w.beats.push({ part, room, at: w.film.now() / 1000 }); return speeds[w.beats.length - 1] ?? 1; })
      .then(() => { w.over = w.film.now() / 1000; }, (e: Error) => { w.failed = e.message; });
  }, { run, speeds, name: run.n, cls: CLASSES.find(c => c.id === run.c)?.name ?? '', rows: Math.max(4, Math.ceil(rows / cols)), cols });
  return page;
}
/** Play it through without filming: when each beat starts, and when the run is over. */
async function rehearse(browser: Browser, run: Clip, speeds: number[]) {
  const page = await open(browser, run, speeds);
  const out = await page.evaluate(async fps => {
    const w = window as any;
    while (w.over === null && !w.failed && w.film.now() < 36e5) await w.film.advance(1000 / fps);
    return { beats: w.beats as Beat[], over: w.over as number | null, failed: w.failed as string | undefined };
  }, fps);
  await page.close();
  if (out.failed || out.over === null) die(`The replay didn't play: ${out.failed ?? 'it never ended'}`);
  return { beats: out.beats, over: out.over! };
}

// ---------- pacing ----------
/** Speeds that keep the clip within `want` seconds. Fights are already cut to one exchange per foe, so most runs play at 1x
 *  (the shopping a little faster, the opening fight and score card always at 1x); a long one is sped up, and then loses its early rooms. */
function pace(beats: Beat[], over: number, want: number): number[] {
  const long = beats.map((b, i) => (beats[i + 1]?.at ?? over) - b.at);
  const at = (s: number, cut: number) => beats.map((b, i) => (i === 0 || b.part === 'card' ? 1 : b.part === 'shop' ? 1.5 : i < cut ? 0 : s));
  const fits = (v: number[]) => v.reduce((t, s, i) => t + (s ? long[i] / s : 0), 0) <= want;
  const cuts = [0, ...beats.map((b, i) => (b.part === 'meet' ? i : 0)).filter(i => i > 0)];
  for (const cut of cuts) for (let s = 1; s <= MAX_SPEED; s += 0.05) if (fits(at(s, cut))) return at(s, cut);
  return at(MAX_SPEED, cuts[cuts.length - 1]);
}

// ---------- filming ----------
function ffmpeg(args: string[], input?: true) {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
  const done = new Promise<void>((ok, no) => { p.on('error', no); p.on('close', c => (c ? no(new Error(`ffmpeg failed (${c})`)) : ok())); });
  p.stdin?.on('error', () => {}); // a dead ffmpeg is reported by its exit code
  return { stdin: p.stdin, done };
}
/** Film frames [from, to) into one silent file. Every camera plays the run from the start; time before `from` just isn't shot. */
async function shoot(browser: Browser, run: Clip, speeds: number[], from: number, to: number, file: string, tick: () => void) {
  const page = await open(browser, run, speeds), cdp = await page.context().newCDPSession(page);
  // without this, a raw capture comes out at 1x
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: shape.width, height: shape.height, deviceScaleFactor: shape.scale, mobile: false });
  const enc = ffmpeg(['-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-an', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', file], true);
  await page.evaluate(async ({ n, ms }) => { for (let i = 0; i < n; i++) await (window as any).film.advance(ms); }, { n: from, ms: 1000 / fps });
  for (let f = from; f < to; f++) {
    await page.evaluate(() => (window as any).film.ready());
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true });
    if (!enc.stdin!.write(Buffer.from(data, 'base64'))) await Promise.race([new Promise(r => enc.stdin!.once('drain', r)), enc.done]);
    tick();
    await page.evaluate(ms => (window as any).film.advance(ms), 1000 / fps);
  }
  enc.stdin!.end(); await enc.done; await page.close();
}

async function main() {
  if (spawnSync('ffmpeg', ['-version']).error) die('ffmpeg is needed to make clips: https://ffmpeg.org/download.html');
  const picked = await pickRun(), run: Clip = { ...picked, n: cleanName(opt.name ?? picked.n) };
  const checked = replay(run.d, run.c, run.s, run.ch, !run.x);
  if (typeof checked === 'string') return die(`That replay doesn't check out (${checked}).`);
  built = checked;
  const score = finalScore(checked).total, link = await replayLink(run);
  html = (await buildPage({ clip: true })).page;

  const proxy = process.env.HTTPS_PROXY ?? process.env.https_proxy;
  const launch = () => chromium.launch({ proxy: proxy ? { server: proxy } : undefined });
  const browsers = [await launch().catch(e => die(e.message))];
  const tmp = mkdtempSync(join(tmpdir(), 'dungeio-clip-'));
  try {
    // plan the pace on a full-speed read of the run, then correct for what doesn't scale (steps land on the music's beat)
    const real = await rehearse(browsers[0], run, []), want = seconds;
    let aim = want, speeds: number[] = [], cut = real;
    for (let k = 0; k < 4; k++) {
      speeds = pace(real.beats, real.over, aim);
      cut = await rehearse(browsers[0], run, speeds);
      if (cut.over <= want) break;
      aim *= want / cut.over * 0.99;
    }
    const length = cut.over, frames = Math.floor(length * fps), gone = speeds.filter((s, i) => !s && real.beats[i].part === 'fight').length;
    console.log(`${run.n} the ${CLASSES.find(c => c.id === run.c)!.name}, ${run.d}, ${score.toLocaleString('en-US')} pts: ${real.over.toFixed(0)}s at 1x, clip ${length.toFixed(1)}s at up to ${Math.max(...speeds).toFixed(1)}x${gone ? `, first ${gone} rooms cut` : ''}`);
    if (cut.over > want + 1) console.log(`(longer than --seconds ${seconds}: there is nothing left to cut)`);

    const cams = Math.max(1, Math.min(4, availableParallelism() - 1, Math.ceil(frames / 100))), files = Array.from({ length: cams }, (_, k) => join(tmp, `${k}.mp4`));
    while (browsers.length < cams) browsers.push(await launch());
    let shot = 0;
    const tick = () => { if (++shot % Math.ceil(frames / 10) === 0) console.log(`filmed ${shot}/${frames} frames`); };
    const edge = (k: number) => Math.round((frames * k) / cams);
    const sound = async () => {
      const page = await open(browsers[0], run, speeds);
      const b64: string = await page.evaluate(async ({ n, ms, length }) => {
        const w = window as any; for (let i = 0; i < n; i++) await w.film.advance(ms);
        const pcm: Int16Array = await w.clip.sound(length), blob = new Blob([pcm as any]);
        return new Promise(r => { const f = new FileReader(); f.onload = () => r((f.result as string).split(',')[1]); f.readAsDataURL(blob); });
      }, { n: frames, ms: 1000 / fps, length: frames / fps });
      writeFileSync(join(tmp, 'sound.pcm'), Buffer.from(b64, 'base64')); await page.close();
    };
    await sound();
    await Promise.all(files.map((f, k) => shoot(browsers[k], run, speeds, edge(k), edge(k + 1), f, tick)));
    if (errors.length) die(`The page hit an error while filming: ${errors[0]}`);

    const out = opt.out ?? `clips/${run.d}-${run.n.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'run'}.mp4`;
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(join(tmp, 'list.txt'), files.map(f => `file '${f}'`).join('\n'));
    // -14 LUFS is the loudness YouTube and X play at
    await ffmpeg(['-f', 'concat', '-safe', '0', '-i', join(tmp, 'list.txt'), '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', join(tmp, 'sound.pcm'), '-map', '0:v', '-map', '1:a',
      '-c:v', 'copy', '-af', `loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=out:st=${(frames / fps - 0.25).toFixed(2)}:d=0.25`, '-ar', '48000', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out]).done;
    const size = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0:s=x', out]).stdout?.toString().match(/\d+x\d+/)?.[0]; // some versions end the line with another x
    if (size && size !== `${shape.width * shape.scale}x${shape.height * shape.scale}`) die(`The clip came out at ${size}`);
    console.log(`${out}  ${size}, ${(frames / fps).toFixed(1)}s, ${(statSync(out).size / 1e6).toFixed(1)} MB`);
    const words = out.replace(/(\.\w+)?$/, '.txt'); writeFileSync(words, post(run, checked, score, link));
    console.log(`${words}  ${link ?? 'NO REPLAY LINK'}`);
  } finally {
    await Promise.all(browsers.map(b => b.close())); rmSync(tmp, { recursive: true, force: true });
  }
}
main().catch(e => die(e.stack ?? String(e)));
