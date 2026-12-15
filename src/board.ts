// Shared daily board off-Claude: a Cloudflare Worker (worker/) over plain fetch.
// Mimics the tiny slice of the artifact db API that main.ts uses:
//   db.collection('runs').where('date', '==', DATE).get()  -> { docs: [{ data() }] }
//   db.collection('runs').doc(uid).get()                   -> { exists, data() }
//   db.collection('runs').doc(uid).set(entry)              -> one run per player per day (server enforced)
// The API base comes from the build (BOARD_API). Without it the board stays local to the browser.

declare const __BOARD_API__: string;
export const API = (typeof __BOARD_API__ !== 'undefined' ? __BOARD_API__ : '').replace(/\/$/, '');
const KEY = 'dungeio:player';

/** Random per-browser player id, the board's notion of "one player". */
export function boardUid(): string {
  let id: string | null = null;
  try { id = localStorage.getItem(KEY); } catch {}
  if (!id) {
    id = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
    try { localStorage.setItem(KEY, id); } catch {}
  }
  return id;
}

export function boardDb() {
  if (!API) return null;
  return {
    collection(_name: 'runs') {
      return {
        where(_f: 'date', _op: '==', date: string) {
          return {
            async get() {
              const r = await fetch(`${API}/runs?date=${encodeURIComponent(date)}`);
              if (!r.ok) throw new Error(String(r.status));
              const runs: any[] = await r.json();
              return { docs: runs.map(d => ({ data: () => d })) };
            },
          };
        },
        doc(uid: string) {
          return {
            // The server rejects a second run that day, so there's nothing to look up first.
            async get() { return { exists: false, data: () => undefined }; },
            async set(e: { date: string }) {
              const r = await fetch(`${API}/runs`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ player: uid, run: e }),
              });
              if (!r.ok && r.status !== 409) throw new Error(String(r.status));
            },
          };
        },
      };
    },
  };
}

// ---------- shared replays: short links ----------
/** A replay as stored on the server: day, class, name, purchases, choices, and 1 if the hero died. */
export interface SharedReplay { d: string; c: string; n: string; s: unknown[]; ch: unknown[]; x: 0 | 1 }
/** Short codes: 6 characters with no look-alikes. Kept in step with worker/src/index.ts. */
export const SHARE_CODE = /^[23456789abcdefghjkmnpqrstuvwxyz]{6}$/;

/** Upload a replay (kept off the board) and get its short code back. */
export async function uploadReplay(run: SharedReplay): Promise<string> {
  if (!API) throw new Error('offline');
  const r = await fetch(`${API}/r`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ run }) });
  if (!r.ok) throw new Error(r.status === 429 ? 'limit' : String(r.status));
  const { code } = await r.json();
  if (typeof code !== 'string' || !SHARE_CODE.test(code)) throw new Error('bad code');
  return code;
}
export async function fetchReplay(code: string): Promise<SharedReplay | null> {
  if (!API) return null;
  const r = await fetch(`${API}/r/${code}`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

/** The short code this page was opened with: dunge.io/<code> (GitHub Pages serves 404.html, a copy of the game,
 *  for any path it doesn't have) or ?r=<code>. */
export function openedCode(): string | null {
  const q = new URLSearchParams(location.search).get('r')?.toLowerCase();
  if (q && SHARE_CODE.test(q)) return q;
  const last = location.pathname.split('/').pop()?.toLowerCase() ?? '';
  return SHARE_CODE.test(last) ? last : null;
}
/** Where short links point: this site's own folder when the game is its own page on the web, else dunge.io. */
export function shareBase(): string {
  let top = true;
  try { top = window.top === window; } catch { top = false; }
  if (!location.protocol.startsWith('http') || !top) return 'https://dunge.io/';
  const dir = location.pathname.replace(/[^/]*$/, '');
  return location.origin + dir;
}
