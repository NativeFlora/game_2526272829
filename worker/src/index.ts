// dunge.io daily board. GET /runs?date=YYYY-MM-DD lists the day's runs; POST /runs {player, run} adds one.
// One run per player per day; runs are re-simulated by every client before they're shown.
// Names with slurs or profanity are stored as "Anonymous" (src/names.ts, shared with the game).
import { DurableObject } from 'cloudflare:workers';
import { cleanName } from '../../src/names';

interface Env { DAY: DurableObjectNamespace<Day> }

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_RUN = 20_000;      // bytes of JSON per run
const MAX_PER_IP = 10;       // runs per IP per day (shared IPs: schools, cafes)
const MAX_PER_DAY = 5_000;   // runs per day before the board stops taking more

const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...CORS, ...extra } });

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

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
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
