// The clips' music (scripts/clip.ts): five hype tracks, one a day in turn. Written as patterns and synthesised like the rest of
// the game's sound, so there is nothing to license and nothing for Content ID to match. Only the clip page uses this.
// A pattern is one bar of sixteenths: x hits, X accents, r rolls, . rests. Notes are semitones above the track's root.

type Notes = (number | null)[];
type C = BaseAudioContext;
interface Drums { kick: string; clap: string; hat: string; open?: string }
interface Track {
  name: string; bpm: number;
  root: number;         // Hz, around 40 to 55: the sub bass
  roots: number[];      // the bass note of each bar, looped
  drums: Drums[];       // looped
  hard: number;         // how driven the kick is
  lead: number;         // the tuned parts' level
  parts: ((s: Synth, t: number, n: number, lift: boolean) => void)[]; // everything tuned; lift: the second half, where the lead opens up
}
const notes = (s: string): Notes => s.trim().split(/\s+/).map(x => (x === '.' ? null : +x));

const BASS = 0.27;
class Synth {
  drums: GainNode; bass: GainNode; lead: GainNode; noise: AudioBuffer; s16: number; root: number;
  constructor(readonly c: C, out: AudioNode, readonly k: Track) {
    this.s16 = 15 / k.bpm; this.root = k.root;
    const glue = c.createDynamicsCompressor(); glue.threshold.value = -14; glue.ratio.value = 5; glue.attack.value = 0.004; glue.release.value = 0.12;
    const air = c.createBiquadFilter(), low = c.createBiquadFilter(); // phones have no low end, so the top carries the track
    air.type = 'highshelf'; air.frequency.value = 3500; air.gain.value = 6; low.type = 'highpass'; low.frequency.value = 32; glue.connect(low); low.connect(air);
    const trim = c.createGain(), clip = this.drive(2); trim.gain.value = 0.6; air.connect(trim); trim.connect(clip); clip.connect(out); // loud, with its peaks rounded off
    const bus = (v: number) => { const g = c.createGain(); g.gain.value = v; g.connect(glue); return g; };
    this.drums = bus(0.8); this.bass = bus(BASS); this.lead = bus(k.lead);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const d = this.noise.getChannelData(0);
    let n = 1; for (let i = 0; i < d.length; i++) { n = (Math.imul(n, 1664525) + 1013904223) >>> 0; d[i] = n / 2147483648 - 1; }
    // a short echo behind the lead
    const e = c.createDelay(1), fb = c.createGain(), wet = c.createGain(), hp = c.createBiquadFilter();
    e.delayTime.value = this.s16 * 3; fb.gain.value = 0.3; wet.gain.value = 0.22; hp.type = 'highpass'; hp.frequency.value = 500;
    this.lead.connect(hp); hp.connect(e); e.connect(fb); fb.connect(e); e.connect(wet); wet.connect(glue);
  }
  hz(semi: number, oct = 0) { return this.root * 2 ** (oct + semi / 12); }
  drive(k: number) { const w = this.c.createWaveShaper(), v = new Float32Array(1025); for (let i = 0; i < 1025; i++) v[i] = Math.tanh((i / 512 - 1) * k) / Math.tanh(k); w.curve = v; w.oversample = '2x'; return w; }
  filter(type: BiquadFilterType, f: number, q = 0.7) { const b = this.c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; }
  /** A gain that snaps open, holds, and closes. */
  amp(t: number, peak: number, hold: number, rel: number, att = 0.003) {
    const g = this.c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + att); g.gain.setValueAtTime(peak, t + Math.max(att, hold)); g.gain.exponentialRampToValueAtTime(0.0008, t + Math.max(att, hold) + rel); g.gain.linearRampToValueAtTime(0, t + Math.max(att, hold) + rel + 0.005); return g;
  }
  osc(type: OscillatorType, f: number, t: number, end: number, to: AudioNode, det = 0) { const o = this.c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = det; o.connect(to); o.start(t); o.stop(end); return o; }
  hiss(t: number, dur: number, peak: number, type: BiquadFilterType, f: number, q = 0.7) {
    const b = this.c.createBufferSource(), fl = this.filter(type, f, q), g = this.amp(t, peak, 0.002, dur, 0.001); b.buffer = this.noise; b.loop = true; b.connect(fl); fl.connect(g); g.connect(this.drums); b.start(t, (t * 7.3) % 0.9); b.stop(t + dur + 0.02);
  }
  kick(t: number, v: number) {
    const g = this.amp(t, v, 0.06, 0.2), w = this.drive(1 + this.k.hard * 5), o = this.osc('sine', 190, t, t + 0.3, w);
    o.frequency.exponentialRampToValueAtTime(52, t + 0.055); o.frequency.exponentialRampToValueAtTime(40, t + 0.25); w.connect(g); g.connect(this.drums); this.hiss(t, 0.012, v * 0.35, 'highpass', 2500);
    // the bass steps out of the kick's way
    this.bass.gain.setValueAtTime(BASS / 4, t); this.bass.gain.linearRampToValueAtTime(BASS, t + 0.13);
  }
  clap(t: number, v: number) { [0, 0.011, 0.022].forEach(d => this.hiss(t + d, d ? 0.16 : 0.02, v * 1.3, 'bandpass', 1700, 0.8)); this.hiss(t, 0.1, v * 0.6, 'highpass', 4500); const g = this.amp(t, v * 0.45, 0.01, 0.1), o = this.osc('triangle', 230, t, t + 0.15, g); o.frequency.exponentialRampToValueAtTime(150, t + 0.08); g.connect(this.drums); }
  hat(t: number, v: number, open = false) { this.hiss(t, open ? 0.16 : 0.035, v * 0.55, 'highpass', 7500); }
  crash(t: number) { this.hiss(t, 1.3, 0.5, 'highpass', 5000); this.hiss(t, 0.5, 0.2, 'bandpass', 3000, 0.5); }
  /** A long driven sub that can slide into the next note. */
  sub(t: number, semi: number, len: number, v = 1, slide?: number, grit = 3) {
    const g = this.amp(t, v * 0.8, len * 0.8, len * 0.3 + 0.03, 0.006), w = this.drive(grit), lp = this.filter('lowpass', 2600), o = this.osc('sine', this.hz(semi), t, t + len * 1.2 + 0.1, w);
    if (slide !== undefined) { o.frequency.setValueAtTime(this.hz(semi), t + len * 0.55); o.frequency.exponentialRampToValueAtTime(this.hz(slide), t + len * 0.85); }
    w.connect(lp); lp.connect(g); g.connect(this.bass);
  }
  /** A wide, moving saw bass. */
  reese(t: number, semi: number, len: number, v = 1) {
    const g = this.amp(t, v * 0.3, len * 0.9, 0.05, 0.01), lp = this.filter('lowpass', 300, 3); lp.frequency.setValueAtTime(260, t); lp.frequency.linearRampToValueAtTime(1100, t + len * 0.5); lp.frequency.linearRampToValueAtTime(260, t + len);
    for (const d of [-16, 0, 16]) this.osc('sawtooth', this.hz(semi, 1), t, t + len + 0.1, lp, d); this.osc('sine', this.hz(semi), t, t + len + 0.1, g); lp.connect(g); g.connect(this.bass);
  }
  /** The phonk cowbell: two clashing squares through a narrow band. */
  bell(t: number, semi: number, v = 1) {
    const f = this.hz(semi, 3), g = this.amp(t, v * 0.5, 0.03, 0.2, 0.001), bp = this.filter('bandpass', f * 1.7, 0.9), w = this.drive(2.5);
    this.osc('square', f, t, t + 0.3, bp); this.osc('square', f * 1.48, t, t + 0.3, bp); bp.connect(w); w.connect(g); g.connect(this.lead);
  }
  /** Stacked detuned saws: a lead on one note, a stab on a chord. */
  saws(t: number, semis: number[], len: number, v = 1, oct = 2, bright = 3800) {
    const g = this.amp(t, (v * 0.2) / Math.sqrt(semis.length), len * 0.8, 0.09, 0.005), lp = this.filter('lowpass', bright, 1); lp.frequency.setValueAtTime(bright, t); lp.frequency.exponentialRampToValueAtTime(bright * 0.35, t + len + 0.08);
    for (const s of semis) for (const d of [-18, -7, 7, 18]) this.osc('sawtooth', this.hz(s, oct), t, t + len + 0.15, lp, d); lp.connect(g); g.connect(this.lead);
  }
  pluck(t: number, semi: number, v = 1, oct = 3, type: OscillatorType = 'square', rel = 0.13) {
    const g = this.amp(t, v * 0.22, 0.02, rel, 0.002), lp = this.filter('lowpass', 5000); lp.frequency.setValueAtTime(5000, t); lp.frequency.exponentialRampToValueAtTime(900, t + rel); this.osc(type, this.hz(semi, oct), t, t + rel + 0.1, lp); lp.connect(g); g.connect(this.lead);
  }
  each(p: Notes, t: number, f: (t: number, semi: number, len: number) => void) { p.forEach((x, i) => { if (x === null) return; let j = i + 1; while (j < p.length && p[j] === null) j++; f(t + i * this.s16, x, (j - i) * this.s16); }); }
  /** One bar. A build of half a bar leads up to `drop`, if the bar reaches it. */
  bar(t: number, n: number, drop = Infinity) {
    const build = drop - this.s16 * 8 - 0.001; // from here the groove gives way to the roll
    const d = this.k.drums[n % this.k.drums.length], turn = n % 8 === 7 && build > t + this.s16 * 16, hits = (p: string | undefined, f: (t: number, v: number) => void) => [...(p ?? '')].forEach((x, i) => {
      if (x === '.' || (turn && i >= 8)) return; const at = t + i * this.s16; // the last half bar of eight is the fill
      if (at >= build) return;
      if (x === 'r') [0, 1, 2].forEach(j => f(at + (j * this.s16) / 3, 0.6 + j * 0.15)); else f(at, x === 'X' ? 1 : 0.78);
    });
    if (n % 8 === 0) this.crash(t);
    hits(d.kick, (at, v) => this.kick(at, v)); hits(d.clap, (at, v) => this.clap(at, v)); hits(d.hat, (at, v) => this.hat(at, v)); hits(d.open, (at, v) => this.hat(at, v, true));
    if (turn) for (let i = 8; i < 16; i++) { this.clap(t + i * this.s16, 0.3 + (i - 8) * 0.07); if (i >= 12) this.clap(t + (i + 0.5) * this.s16, 0.3 + (i - 8) * 0.06); }
    for (let i = 0; i < 12; i++) { const a = drop - this.s16 * (8 - i / 2); if (a >= t && a < t + this.s16 * 16) this.clap(a, 0.35 + i * 0.05); } // then two sixteenths of nothing (playHype), then the drop
    for (const p of this.k.parts) p(this, t, n, n % 16 >= 8);
  }
}

const at = <T,>(l: T[], n: number) => l[n % l.length];
const minor = (r: number) => [r, r + 3, r + 7], major = (r: number) => [r, r + 4, r + 7];

// phonk: cowbell riff over a slamming four-to-the-floor
const COWBELL = ['0 . . 0 . . 3 . 0 . . 5 . 3 . .', '0 . . 0 . . 3 . 7 . 5 . 3 . -2 .', '0 . . 0 . . 3 . 0 . . 5 . 3 . .', '8 . 7 . 5 . 3 . 5 . 3 . 0 . -2 .'].map(notes);
// trap: bells in harmonic minor over half-time drums and a sliding 808
const BELLS = ['0 . 3 . 7 . 8 . 7 . 3 . 0 . -1 .', '0 . 3 . 7 . 8 . 11 . 8 . 7 . 3 .', '-4 . 0 . 3 . 7 . 8 . 7 . 3 . 0 .', '-1 . 2 . 7 . 8 . 7 . 5 . 2 . -1 .'].map(notes);
// hardstyle: a big saw melody
const ANTHEM = ['0 . . 0 . . 3 . 7 . . . 5 . 3 .', '8 . . 8 . . 7 . 3 . . . 0 . 2 .', '3 . . 3 . . 7 . 10 . . . 7 . 5 .', '2 . . 2 . . 5 . 7 . 5 . 2 . -2 .'].map(notes);
// chiptune: a quick square lead
const ARCADE = ['12 . 12 7 . 10 . 12 . 15 . 12 10 . 7 .', '8 . 8 12 . 15 . 12 . 8 . 12 15 . 17 .', '15 . 15 10 . 14 . 15 . 19 . 15 14 . 10 .', '14 . 14 10 . 12 . 14 . 17 . 14 12 . 10 .'].map(notes);

export const TRACKS: Track[] = [
  { name: 'Cowbell Crypt', bpm: 132, root: 43.65, hard: 1, lead: 1.5, roots: [0, 0, -4, -2], drums: [{ kick: 'X...X...X...X...', clap: '....X.......X...', hat: '..x...x...x...x.', open: '..............x.' }, { kick: 'X...X...X..XX...', clap: '....X.......X..x', hat: '..x.x.x...x.x.x.' }],
    parts: [(s, t, n) => s.each(notes('0 . . 0 . . 0 . . 0 . . 0 . 0 .'), t, (a, _, l) => s.sub(a, at(s.k.roots, n), l, 1, undefined, 5)),
      (s, t, n, lift) => s.each(at(COWBELL, n), t, (a, x) => { s.bell(a, x); if (lift) s.bell(a, x + 12, 0.4); }),
      (s, t, n, lift) => { if (lift) [0, 6, 12].forEach(i => s.saws(t + i * s.s16, minor(at(s.k.roots, n)), s.s16 * 1.5, 0.7, 2, 2400)); }] },
  { name: 'Final Floor', bpm: 142, root: 49, hard: 0.5, lead: 2.1, roots: [0, 0, -4, -1], drums: [{ kick: 'X.....x...X.....', clap: '........X.......', hat: 'x.x.x.x.x.x.xrx.' }, { kick: 'X..x......X..x..', clap: '........X.......', hat: 'x.xrx.x.x.xxx.rr', open: '......x.........' }],
    parts: [(s, t, n) => { const r = at(s.k.roots, n); s.sub(t, r, s.s16 * 5); s.sub(t + 6 * s.s16, r, s.s16 * 3.5); s.sub(t + 10 * s.s16, r, s.s16 * 6, 1, n % 2 ? r + 12 : at(s.k.roots, n + 1)); },
      (s, t, n, lift) => s.each(at(BELLS, n), t, (a, x) => { s.pluck(a, x, 1.1, 3, 'triangle', 0.3); if (lift) s.pluck(a, x + 12, 0.45, 3, 'square', 0.12); }),
      (s, t, n) => [0, 3, 6].forEach(i => s.saws(t + i * s.s16, n % 4 === 3 ? major(-5) : n % 4 === 2 ? major(-4) : minor(0), s.s16 * (i === 6 ? 3 : 1.3), 1, 2, 3000))] },
  { name: 'Speedrun', bpm: 174, root: 46.25, hard: 0.4, lead: 1.5, roots: [0, -4, 3, -2], drums: [{ kick: 'X.........X.....', clap: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' }, { kick: 'X.....x...X.....', clap: '....X..x.x..X...', hat: 'x.xxx.x.x.xxx.x.', open: '..............x.' }],
    parts: [(s, t, n) => { const r = at(s.k.roots, n); s.reese(t, r, s.s16 * 6); s.reese(t + 6 * s.s16, r, s.s16 * 4); s.reese(t + 10 * s.s16, r + (n % 2 ? 7 : 0), s.s16 * 6); },
      (s, t, n) => { const r = at(s.k.roots, n), c = r === 0 ? [0, 7, 12, 15] : [r, r + 7, r + 12, r + 16]; [0, 3, 1, 2, 3, 1, 2, 3, 0, 3, 1, 2, 3, 2, 1, 2].forEach((k, i) => s.pluck(t + i * s.s16, c[k], i % 4 ? 0.7 : 1, 3, 'sawtooth', 0.1)); },
      (s, t, n, lift) => { if (lift) s.each(at(ANTHEM, n), t, (a, x, l) => s.saws(a, [x], l, 0.7, 3)); else if (n % 2 === 0) s.saws(t, at(s.k.roots, n) === 0 ? minor(0) : major(at(s.k.roots, n)), s.s16 * 3, 0.9); }] },
  { name: 'Boss Rush', bpm: 150, root: 43.65, hard: 1.6, lead: 1.1, roots: [0, -4, 3, -2], drums: [{ kick: 'X...X...X...X...', clap: '....x.......x...', hat: '..x...x...x...x.', open: '..x...x...x...x.' }],
    parts: [(s, t, n) => [2, 3, 6, 7, 10, 11, 14, 15].forEach(i => s.sub(t + i * s.s16, at(s.k.roots, n) + (i % 2 ? 12 : 0), s.s16 * 0.9, 1, undefined, 6)),
      (s, t, n, lift) => s.each(at(ANTHEM, n), t, (a, x, l) => { s.saws(a, [x], l, 1.3, 3, 5200); if (lift) s.saws(a, [x + 12], l, 0.6, 3, 6000); }),
      (s, t, n) => s.saws(t, at(s.k.roots, n) === 0 ? minor(0) : major(at(s.k.roots, n)), s.s16 * 15, 0.45, 2, 1800)] },
  { name: 'Insert Coin', bpm: 156, root: 49, hard: 0.6, lead: 2.1, roots: [0, -4, 3, -2], drums: [{ kick: 'X..x..x.X..x..x.', clap: '....X.......X...', hat: 'x.x.x.x.x.x.x.x.' }, { kick: 'X..x..x.X.x...x.', clap: '....X.......X.xx', hat: 'x.xxx.x.x.xxx.x.' }],
    parts: [(s, t, n) => { for (let i = 0; i < 16; i += 2) s.sub(t + i * s.s16, at(s.k.roots, n) + (i % 4 ? 12 : 0), s.s16 * 1.7, 0.95, undefined, 4); },
      (s, t, n, lift) => s.each(at(ARCADE, n), t, (a, x, l) => { s.pluck(a, x, 1.3, 2, 'square', Math.min(0.22, l)); if (lift) s.pluck(a, x + 12, 0.5, 2, 'square', 0.1); }),
      (s, t, n) => { const r = at(s.k.roots, n), c = r === 0 ? minor(0) : major(r); for (let i = 0; i < 16; i++) s.pluck(t + i * s.s16, c[i % 3] + 12, 0.35, 3, 'square', 0.05); }] },
];
/** The day's track: each in turn. */
export const trackFor = (date: string) => TRACKS[Math.floor(Date.parse(`${date}T00:00:00Z`) / 864e5) % TRACKS.length];
/** Play a track into an offline mix from `from` to `to`, then cut it dead. It leans back for a moment at each time in `hits` so
 *  the big blows land. As a build it rolls up to `to` and leaves a breath of silence there; as a drop it comes in at its fullest. */
export function playHype(c: C, out: AudioNode, k: Track, from: number, to: number, hits: number[], as: 'build' | 'drop' | '' = '') {
  const duck = c.createGain(), gate = c.createGain(); duck.connect(gate); gate.connect(out); duck.gain.setValueAtTime(1, 0);
  let last = -1; for (const h of hits) if (h > from + 0.1 && h < to - 0.1 && h - last > 0.35) { duck.gain.setValueAtTime(0.4, h); duck.gain.linearRampToValueAtTime(1, h + 0.3); last = h; }
  const s = new Synth(c, duck, k), bar = s.s16 * 16, end = as === 'build' ? to - s.s16 * 2 : to;
  gate.gain.setValueAtTime(1, 0); gate.gain.setValueAtTime(1, end - 0.01); gate.gain.linearRampToValueAtTime(0, end);
  for (let n = 0; from + n * bar < to - 0.01; n++) s.bar(from + n * bar, as === 'drop' ? n + 8 : n, as === 'build' ? to : undefined);
}
