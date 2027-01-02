/**
 * All sound is synthesised live with WebAudio: no samples, so nothing to license.
 * Music: a slow, low dungeon loop (pad, bass, sparse plucks; a soft kick joins in battle).
 * Effects: short, bassy thumps and swells, rate-limited so 8x speed stays calm.
 */
import { playHype, trackFor } from './hype';
declare const __CLIP__: boolean;

const KEY_VOL = 'dunge.vol', KEY_MUTE = 'dunge.mute';
const get = (k: string) => { try { return localStorage.getItem(k); } catch { return null; } };
const set = (k: string, v: string) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } };

let vol = (() => { const v = parseFloat(get(KEY_VOL) ?? ''); return isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5; })();
let muted = get(KEY_MUTE) === '1';
let ctx: AudioContext | null = null, master: GainNode, musicBus: GainNode, sfxBus: GainNode, noiseBuf: AudioBuffer;
let battle = false, started = false;

export const audioState = () => ({ vol, muted });

function boot() {
  if (ctx) return ctx;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  wire(ctx);
  applyVol();
  return ctx;
}
/** The mixer: music and effects through one compressor into the master volume. */
function wire(ctx: BaseAudioContext) {
  master = ctx.createGain(); master.connect(ctx.destination);
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4; comp.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = 0.32; musicBus.connect(comp);
  sfxBus = ctx.createGain(); sfxBus.gain.value = 0.75; sfxBus.connect(comp);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
/** Phones and tablets get a mute button only: the device's own volume buttons do the rest. */
const touch = (() => { try { return matchMedia('(hover: none) and (pointer: coarse)').matches; } catch { return false; } })();
function applyVol() { if (ctx) master.gain.setTargetAtTime(muted ? 0 : touch ? 0.8 : vol * vol, ctx.currentTime, 0.05); }

/** Call on the first click or key press: browsers only allow audio after a gesture. */
export function unlock() {
  const c = boot(); if (!c) return;
  if (c.state !== 'running' && !away()) c.resume();
  if (!started) { started = true; startMusic(); }
}
/** Sound plays only while the page is visible and focused: switching tab or app, locking the phone or
 *  clicking into another window pauses everything (the audio clock stops, so music picks up where it left off). */
const away = () => document.hidden || !document.hasFocus();
function syncFocus() {
  if (!ctx) return;
  if (away()) { if (ctx.state === 'running') ctx.suspend(); }
  else if (started && ctx.state !== 'running') ctx.resume();
}
for (const ev of ['blur', 'focus', 'pagehide', 'pageshow']) window.addEventListener(ev, syncFocus);
document.addEventListener('visibilitychange', syncFocus);
export function setVolume(v: number) { vol = Math.min(1, Math.max(0, v)); set(KEY_VOL, String(vol)); if (vol > 0 && muted) setMuted(false); applyVol(); }
export function setMuted(m: boolean) { muted = m; set(KEY_MUTE, m ? '1' : '0'); applyVol(); }
export function setBattle(on: boolean) { battle = on; }

// ---------- building blocks ----------
function env(g: GainNode, t: number, a: number, peak: number, dec: number) {
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec);
}
/** A sine (or other) tone that slides from f0 to f1. */
function tone(out: AudioNode, t: number, f0: number, f1: number, dur: number, peak: number, type: OscillatorType = 'sine', a = 0.005) {
  const c = ctx!, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, a, peak, dur); o.connect(g); g.connect(out); o.start(t); o.stop(t + a + dur + 0.05);
}
/** Filtered noise burst; the filter can sweep. */
function noise(out: AudioNode, t: number, dur: number, peak: number, type: BiquadFilterType, f0: number, f1 = f0, q = 0.8, a = 0.004) {
  const c = ctx!, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noiseBuf; s.loop = true; f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  env(g, t, a, peak, dur); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 0.5); s.stop(t + a + dur + 0.05);
}

// ---------- filming (scripts/clip.ts) ----------
/** While a clip is filmed nothing plays: effects are noted with their time, then the soundtrack is rendered in one go. */
let reel: [Sfx, number][] | null = null;
let reelStart = 0, reelDrop = 0, reelAgain = 0; // when the opening fight is decided, and when the run starts
let reelTrack: ReturnType<typeof trackFor> | null = null;
/** A clip begins: its day picks the track, and steps land on that track's beat. */
export function startReel(date: string) { reel = []; reelStart = performance.now(); origin = reelDrop = reelAgain = 0; if (__CLIP__) { reelTrack = trackFor(date); beat = 60 / reelTrack.bpm; setGrid(1); } }
/** The music starts over from its first beat. */
export function reelRestart() { if (reel) origin = reelAgain = clock()!; }
/** Milliseconds until the track's next `beats`-beat line that is at least `ms` away. */
export function reelLine(beats: number, ms = 0) { const now = clock()!, len = beat * beats; return (origin + Math.ceil((now + ms / 1000 - origin) / len - 1e-6) * len - now) * 1000; }
/** The blow that decides the opening fight lands in `ms`: the track drops on it. */
export function reelDropIn(ms: number) { if (reel) reelDrop = clock()! + ms / 1000; }
/** Seconds on the clock sounds are timed by, or null while there is no sound. */
const clock = () => (reel ? (performance.now() - reelStart) / 1000 : ctx?.state === 'running' ? ctx.currentTime : null);
const BIG: Sfx[] = ['crit', 'react', 'death', 'boss', 'revive'];
/** The filmed run's soundtrack: the day's track plus every noted effect, as stereo 16-bit samples. */
export async function renderReel(seconds: number, rate = 48000): Promise<Int16Array> {
  const off = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
  ctx = off as unknown as AudioContext; wire(off); sfxBus.gain.value = 1;
  const music = off.createGain(); music.gain.value = 0.5; music.connect(master);
  if (__CLIP__ && reelTrack) { // over the opening fight, from the blow that decides it, and again from the top for the run
    const hits = (reel ?? []).filter(([k]) => BIG.includes(k)).map(([, t]) => t), again = reelAgain || seconds;
    if (reelDrop) playHype(off, music, reelTrack, 0, reelDrop, hits, 'build');
    playHype(off, music, reelTrack, reelDrop, again, hits, reelDrop ? 'drop' : '');
    if (reelAgain) playHype(off, music, reelTrack, reelAgain, seconds, hits);
  }
  for (const [k, t] of reel ?? []) if (t < seconds) playSfx(k, t);
  const buf = await off.startRendering(), l = buf.getChannelData(0), r = buf.getChannelData(1), out = new Int16Array(l.length * 2);
  let peak = 0.01; for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
  for (let i = 0; i < l.length; i++) { out[i * 2] = (l[i] / peak) * 32000; out[i * 2 + 1] = (r[i] / peak) * 32000; }
  return out;
}

// ---------- sound effects ----------
export type Sfx = 'hit' | 'crit' | 'hurt' | 'spell' | 'react' | 'kill' | 'miss' | 'block' | 'heal' | 'shield' | 'gold' | 'status' | 'dot'
  | 'death' | 'clear' | 'room' | 'boss' | 'buy' | 'sell' | 'click' | 'tock' | 'level' | 'revive';
const lastAt: Partial<Record<Sfx, number>> = {};
const GAP: Partial<Record<Sfx, number>> = { tock: 0.02, hit: 0.05, hurt: 0.05, dot: 0.08, status: 0.08, miss: 0.08, gold: 0.08, spell: 0.08 };

/** Play an effect. With onBeat, it lands on the next tick of the music's grid (see gridDelay). */
export function sfx(k: Sfx, onBeat = false) {
  const c = clock(); if (c === null || muted) return;
  const now = c + 0.005, t = onBeat ? nextTick(now) : now;
  if (t - (lastAt[k] ?? -1) < (GAP[k] ?? 0.03)) return;
  lastAt[k] = t;
  if (reel) reel.push([k, t]); else playSfx(k, t);
}
function playSfx(k: Sfx, t: number) {
  const o = sfxBus;
  switch (k) {
    case 'hit': tone(o, t, 140, 52, 0.13, 0.55); noise(o, t, 0.06, 0.18, 'lowpass', 900, 300); break;
    case 'hurt': tone(o, t, 105, 40, 0.16, 0.5, 'triangle'); noise(o, t, 0.08, 0.14, 'lowpass', 600, 200); break;
    case 'crit': tone(o, t, 170, 38, 0.24, 0.8); tone(o, t, 85, 30, 0.3, 0.35, 'triangle'); noise(o, t, 0.1, 0.22, 'lowpass', 1400, 250); break;
    case 'spell': noise(o, t, 0.32, 0.16, 'bandpass', 300, 1500, 2.5, 0.06); tone(o, t, 70, 110, 0.3, 0.3, 'sine', 0.05); break;
    case 'react': tone(o, t, 95, 34, 0.5, 0.85); noise(o, t, 0.4, 0.3, 'lowpass', 700, 90, 1, 0.01); tone(o, t + 0.02, 190, 60, 0.25, 0.15, 'triangle'); break;
    case 'kill': tone(o, t, 120, 45, 0.28, 0.5, 'triangle'); noise(o, t + 0.03, 0.2, 0.12, 'lowpass', 500, 120); break;
    case 'miss': noise(o, t, 0.14, 0.08, 'bandpass', 500, 220, 1.5, 0.02); break;
    case 'block': tone(o, t, 220, 160, 0.09, 0.22, 'triangle'); tone(o, t, 80, 60, 0.12, 0.35); break;
    case 'heal': tone(o, t, 196, 196, 0.3, 0.2, 'sine', 0.03); tone(o, t + 0.09, 294, 294, 0.35, 0.16, 'sine', 0.03); break;
    case 'shield': tone(o, t, 110, 165, 0.35, 0.28, 'triangle', 0.04); noise(o, t, 0.3, 0.06, 'lowpass', 400, 900, 1, 0.08); break;
    case 'gold': tone(o, t, 392, 392, 0.12, 0.1, 'triangle'); tone(o, t + 0.05, 523, 523, 0.16, 0.08, 'triangle'); break;
    case 'status': tone(o, t, 160, 120, 0.12, 0.18, 'triangle', 0.01); break;
    case 'dot': tone(o, t, 90, 60, 0.12, 0.25); break;
    case 'death': tone(o, t, 110, 30, 1.3, 0.6, 'triangle', 0.02); tone(o, t, 55, 27, 1.5, 0.5); noise(o, t, 0.9, 0.12, 'lowpass', 400, 60, 1, 0.05); break;
    case 'clear': [0, 0.13, 0.26].forEach((d, i) => tone(o, t + d, [131, 165, 196][i], [131, 165, 196][i], 0.5, 0.26, 'triangle', 0.01)); tone(o, t, 65, 65, 0.9, 0.3); break;
    case 'room': noise(o, t, 0.7, 0.1, 'lowpass', 200, 600, 1, 0.3); tone(o, t, 49, 49, 0.8, 0.3, 'sine', 0.2); break;
    case 'boss': tone(o, t, 41, 41, 1.4, 0.6, 'sawtooth', 0.15); tone(o, t, 62, 58, 1.4, 0.3, 'triangle', 0.15); noise(o, t, 1.2, 0.12, 'lowpass', 120, 400, 1, 0.3); break;
    case 'buy': tone(o, t, 147, 147, 0.1, 0.3, 'triangle'); tone(o, t + 0.06, 220, 220, 0.14, 0.22, 'triangle'); break;
    case 'sell': tone(o, t, 220, 220, 0.1, 0.25, 'triangle'); tone(o, t + 0.06, 147, 147, 0.14, 0.2, 'triangle'); break;
    case 'click': tone(o, t, 180, 120, 0.05, 0.15, 'triangle'); break;
    case 'tock': tone(o, t, 210, 95, 0.07, 0.42); tone(o, t, 105, 60, 0.09, 0.3, 'triangle'); noise(o, t, 0.025, 0.1, 'bandpass', 900, 600, 3, 0.001); break;
    case 'level': [0, 0.1, 0.2, 0.3].forEach((d, i) => tone(o, t + d, [110, 139, 165, 220][i], [110, 139, 165, 220][i], 0.35, 0.22, 'triangle', 0.01)); break;
    case 'revive': tone(o, t, 82, 165, 0.9, 0.4, 'triangle', 0.1); tone(o, t + 0.3, 247, 247, 0.6, 0.15, 'sine', 0.05); break;
  }
}

// ---------- music ----------
// A minor, slow: Am - F - C - G / Am - Dm - E - Am. Notes as semitones from A2 (110 Hz).
const BPM = 96, BEAT = 60 / BPM, BAR = BEAT * 4;
const PROG: number[][] = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5], [0, 3, 7], [5, 8, 12], [7, 11, 14], [0, 3, 7]];
const ARP = [0, 2, 1, 2, 0, 1, 2, 1]; // eighth-note order within the chord, sparse
const hz = (semi: number) => 110 * Math.pow(2, semi / 12);
let nextBar = 0, bar = 0, origin = 0;
/** The beat grid: sixteenth notes, split further at higher game speeds. */
let beat = BEAT, step = BEAT / 4;
export function setGrid(speed: number) { step = beat / 4 / Math.max(1, speed); }
function nextTick(t: number) { return origin + Math.ceil((t - origin) / step - 1e-6) * step; }
const LEAD = 0.02;
/**
 * How long to wait (ms) so the game's next step lands on the music's grid: at least ~85% of the asked delay,
 * then up to the next tick, minus a small lead so on-beat effects can be scheduled exactly on it.
 */
export function gridDelay(ms: number): number {
  const now = clock(); if (now === null || !(started || reel)) return ms;
  const tick = nextTick(now + (ms / 1000) * 0.85 + LEAD);
  return Math.max(0, (tick - now - LEAD) * 1000);
}

function startMusic() {
  if (!ctx) return;
  nextBar = origin = ctx.currentTime + 0.1;
  setInterval(schedule, 250);
  schedule();
}
function schedule() {
  if (!ctx || ctx.state !== 'running') return;
  // muted (or at zero volume): keep the bar count moving so the music picks up in step, but build no notes
  const silent = muted || (!touch && vol === 0);
  while (nextBar < ctx.currentTime + 1.2) { if (!silent) playBar(nextBar, bar); bar++; nextBar += BAR; }
}
function playBar(t: number, n: number) {
  const ch = PROG[n % PROG.length], o = musicBus, c = ctx!;
  // pad: detuned triangles through a soft low-pass
  const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700; lp.Q.value = 0.4; lp.connect(o);
  for (const s of ch) for (const det of [-6, 6]) {
    const os = c.createOscillator(), g = c.createGain();
    os.type = 'triangle'; os.frequency.value = hz(s + 12); os.detune.value = det;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05, t + 0.8); g.gain.setValueAtTime(0.05, t + BAR - 0.6); g.gain.linearRampToValueAtTime(0.0001, t + BAR + 0.3);
    os.connect(g); g.connect(lp); os.start(t); os.stop(t + BAR + 0.4);
  }
  // bass: root on 1, fifth on 3
  tone(o, t, hz(ch[0] - 12), hz(ch[0] - 12), BEAT * 1.8, 0.32, 'sine', 0.03);
  tone(o, t + BEAT * 2, hz(ch[0] - 5), hz(ch[0] - 5), BEAT * 1.6, 0.22, 'sine', 0.03);
  // plucks: a quiet arpeggio, thinned out on alternate bars
  ARP.forEach((k, i) => {
    if (n % 2 && i % 2) return;
    const pt = t + i * BEAT / 2, f = hz(ch[k] + 12);
    const pl = c.createBiquadFilter(); pl.type = 'lowpass'; pl.frequency.setValueAtTime(1600, pt); pl.frequency.exponentialRampToValueAtTime(300, pt + 0.4); pl.connect(o);
    tone(pl, pt, f, f, 0.5, 0.07, 'square', 0.004);
  });
  // battle: a soft, low kick on the beat
  if (battle) for (let b = 0; b < 4; b++) { tone(o, t + b * BEAT, 90, 38, 0.22, b % 2 ? 0.2 : 0.32); if (b % 2) noise(o, t + b * BEAT + BEAT / 2, 0.05, 0.03, 'highpass', 5000); }
}

/** Banjo-Kazooie-style gibberish: one short, buzzy syllable per letter group. pitch is the speaker's base (Hz);
 *  the letter picks the vowel and nudges the pitch, so the same line always "sounds" the same. */
export function mumble(pitch: number, ch: string) {
  if (!ctx || muted || ctx.state !== 'running') return;
  const c = ctx, t = c.currentTime + 0.005, code = ch.toLowerCase().charCodeAt(0);
  const f = pitch * (0.82 + ((code * 37) % 9) * 0.05) * (/[?!]/.test(ch) ? 1.25 : 1);
  const formants = [[730, 1090], [530, 1840], [270, 2290], [570, 840], [300, 870]][code % 5];
  const dur = 0.055 + ((code * 13) % 3) * 0.012;
  const g = c.createGain(); g.connect(sfxBus);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  for (const fq of formants) {
    const o = c.createOscillator(), bp = c.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f * 1.06, t); o.frequency.exponentialRampToValueAtTime(f * 0.94, t + dur);
    bp.type = 'bandpass'; bp.frequency.value = fq; bp.Q.value = 6;
    o.connect(bp); bp.connect(g); o.start(t); o.stop(t + dur + 0.02);
  }
}
