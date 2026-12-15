// dunge.io daily board. GET /runs?date=YYYY-MM-DD lists the day's runs; POST /runs {player, run} adds one.
// One run per player per day; runs are re-simulated by every client before they're shown.
// Shared replays: POST /r {run} stores a replay (never on the board) and returns its short code; GET /r/<code> reads it.
// Names with slurs or profanity are stored as "Anonymous" (src/names.ts, shared with the game).
import { DurableObject } from 'cloudflare:workers';
import { cleanName } from '../../src/names';
import { Match } from './match';
export { Match };

interface Env { DAY: DurableObjectNamespace<Day>; MATCH: DurableObjectNamespace<Match>; SHARES: DurableObjectNamespace<Shares> }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RUN = 20_000;      // bytes of JSON per run
const MAX_PER_IP = 10;       // runs per IP per day (shared IPs: schools, cafes)
const MAX_PER_DAY = 5_000;   // runs per day before the board stops taking more
const MAX_SHARES_PER_IP = 60; // shared replays per IP per day
/** Short replay codes: 6 characters with no look-alikes (0/o, 1/l/i), ~887 million of them. Kept in step with src/board.ts. */
const CODE_ABC = '23456789abcdefghjkmnpqrstuvwxyz';
const CODE = /^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/;

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS, ...extra } });

/** A vs match's dungeon: a random past day (2020 onwards), so nobody has a daily-board head start on it. */
function vsDate() {
  const days = Math.floor((Date.now() - Date.UTC(2020, 0, 1)) / 864e5) - 1;
  return new Date(Date.UTC(2020, 0, 1) + (crypto.getRandomValues(new Uint32Array(1))[0] % days) * 864e5).toISOString().slice(0, 10);
}
function today(offset = 0) { return new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10); }
async function sha(s: string) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('');
}

export class Day extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS runs (player TEXT PRIMARY KEY, ip TEXT NOT NULL, run TEXT NOT NULL, at INTEGER NOT NULL)`);
  }
  list(): string {
    const rows = this.ctx.storage.sql.exec<{ run: string }>(`SELECT run FROM runs ORDER BY at`).toArray();
    return '[' + rows.map(r => r.run).join(',') + ']';
  }
  add(player: string, ip: string, run: string): 'ok' | 'dupe' | 'limit' {
    const sql = this.ctx.storage.sql;
    if (sql.exec(`SELECT 1 FROM runs WHERE player = ?`, player).toArray().length) return 'dupe';
    if (sql.exec(`SELECT COUNT(*) AS n FROM runs WHERE ip = ?`, ip).one().n as number >= MAX_PER_IP) return 'limit';
    if (sql.exec(`SELECT COUNT(*) AS n FROM runs`).one().n as number >= MAX_PER_DAY) return 'limit';
    sql.exec(`INSERT INTO runs (player, ip, run, at) VALUES (?, ?, ?, ?)`, player, ip, run, Date.now());
    return 'ok';
  }
}

/** Shared replays, one table in one SQLite Durable Object. Kept apart from the Day boards, so a shared replay
 *  never shows up on a leaderboard. The same replay shared twice gets the same code back. */
export class Shares extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(`CREATE TABLE IF NOT EXISTS shares (code TEXT PRIMARY KEY, hash TEXT NOT NULL UNIQUE, ip TEXT NOT NULL, day TEXT NOT NULL, run TEXT NOT NULL, at INTEGER NOT NULL)`);
    ctx.storage.sql.exec(`CREATE INDEX IF NOT EXISTS shares_ip ON shares (ip, day)`);
  }
  get(code: string): string | null {
    return this.ctx.storage.sql.exec<{ run: string }>(`SELECT run FROM shares WHERE code = ?`, code).toArray()[0]?.run ?? null;
  }
  add(hash: string, ip: string, run: string): string | 'limit' {
    const sql = this.ctx.storage.sql, day = today();
    const old = sql.exec<{ code: string }>(`SELECT code FROM shares WHERE hash = ?`, hash).toArray()[0];
    if (old) return old.code;
    if (sql.exec(`SELECT COUNT(*) AS n FROM shares WHERE ip = ? AND day = ?`, ip, day).one().n as number >= MAX_SHARES_PER_IP) return 'limit';
    for (;;) {
      const code = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => CODE_ABC[b % CODE_ABC.length]).join('');
      if (sql.exec(`SELECT 1 FROM shares WHERE code = ?`, code).toArray().length) continue;
      sql.exec(`INSERT INTO shares (code, hash, ip, day, run, at) VALUES (?, ?, ?, ?, ?, ?)`, code, hash, ip, day, run, Date.now());
      return code;
    }
  }
}
const shares = (env: Env) => env.SHARES.get(env.SHARES.idFromName('replays'));

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    // Vs: POST /vs {pid, name} opens a match and returns its 6-digit code; GET /vs/<code>/ws joins it (WebSocket).
    if (url.pathname === '/vs' && req.method === 'POST') {
      let pid: unknown, name: unknown;
      try { ({ pid, name } = JSON.parse(await req.text())); } catch { return json({ error: 'bad json' }, 400); }
      if (typeof pid !== 'string' || !/^[0-9a-f]{16,64}$/.test(pid)) return json({ error: 'bad player' }, 400);
      const date = vsDate();
      for (let k = 0; k < 8; k++) {
        const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
        if (await env.MATCH.get(env.MATCH.idFromName(code)).create(code, date, pid, String(name ?? ''))) return json({ code, date }, 201);
      }
      return json({ error: 'busy' }, 503);
    }
    const vs = url.pathname.match(/^\/vs\/(\d{6})\/ws$/);
    if (vs) {
      if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected websocket' }, 426);
      return env.MATCH.get(env.MATCH.idFromName(vs[1])).fetch(req);
    }
    // Shared replays: any day (random delves too), checked for shape here and re-simulated by whoever opens them.
    if (url.pathname === '/r' && req.method === 'POST') {
      const text = await req.text();
      if (text.length > MAX_RUN + 200) return json({ error: 'too big' }, 413);
      let run: any;
      try { ({ run } = JSON.parse(text)); } catch { return json({ error: 'bad json' }, 400); }
      if (!run || typeof run !== 'object' || typeof run.d !== 'string' || !DATE.test(run.d) || run.d > today(1)
        || typeof run.c !== 'string' || run.c.length > 40 || !Array.isArray(run.s) || !Array.isArray(run.ch)) return json({ error: 'bad run' }, 400);
      const clean = JSON.stringify({ d: run.d, c: run.c, n: cleanName(String(run.n ?? '')), s: run.s, ch: run.ch, x: run.x ? 1 : 0 });
      const ip = await sha((req.headers.get('CF-Connecting-IP') ?? '') + today());
      const code = await shares(env).add(await sha(clean), ip, clean);
      return code === 'limit' ? json({ error: 'limit' }, 429) : json({ code }, 201);
    }
    const r = url.pathname.match(/^\/r\/([a-z0-9]+)$/i);
    if (r && req.method === 'GET') {
      const code = r[1].toLowerCase();
      const run = CODE.test(code) ? await shares(env).get(code) : null;
      if (!run) return json({ error: 'not found' }, 404);
      return new Response(run, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=86400, immutable', ...CORS } });
    }
    if (url.pathname !== '/runs') return json({ error: 'not found' }, 404);

    if (req.method === 'GET') {
      const date = url.searchParams.get('date') ?? '';
      if (!DATE.test(date)) return json({ error: 'bad date' }, 400);
      const body = await env.DAY.get(env.DAY.idFromName(date)).list();
      return new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=15', ...CORS } });
    }

    if (req.method === 'POST') {
      const text = await req.text();
      if (text.length > MAX_RUN + 200) return json({ error: 'too big' }, 413);
      let player: unknown, run: any;
      try { ({ player, run } = JSON.parse(text)); } catch { return json({ error: 'bad json' }, 400); }
      if (typeof player !== 'string' || !/^[0-9a-f]{16,64}$/.test(player)) return json({ error: 'bad player' }, 400);
      if (!run || typeof run !== 'object' || typeof run.date !== 'string' || !DATE.test(run.date)) return json({ error: 'bad run' }, 400);
      // Only the current UTC day (with a day of slack either side for clocks and midnight).
      if (![today(-1), today(), today(1)].includes(run.date)) return json({ error: 'not today' }, 400);
      if (typeof run.score !== 'number' || !Array.isArray(run.stages) || !Array.isArray(run.choices)) return json({ error: 'bad run' }, 400);
      run.name = cleanName(run.name); // slurs and profanity are stored as "Anonymous"
      const ip = await sha((req.headers.get('CF-Connecting-IP') ?? '') + run.date);
      const r = await env.DAY.get(env.DAY.idFromName(run.date)).add(player, ip, JSON.stringify(run));
      return r === 'ok' ? json({ ok: true }, 201) : r === 'dupe' ? json({ error: 'already played' }, 409) : json({ error: 'limit' }, 429);
    }
    return json({ error: 'method' }, 405);
  },
};
