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
