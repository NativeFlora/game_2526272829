// Vs mode networking: a match is a WebSocket to the board Worker's Match object (worker/src/match.ts), keyed by a
// 6-digit code. It relays each player's class, progress and build; the duel itself is computed in each browser.
import { API } from './board';
import type { VsSide } from './duel';

export interface VsPlayer { name: string; cls: string; room: number; dead: boolean; done: boolean; online: boolean }
export interface VsState {
  t: 'state'; you: number; code: string; phase: 'lobby' | 'play' | 'duel' | 'over'; date: string;
  players: VsPlayer[]; forfeit?: number; expires?: number;
}
export interface VsDuelMsg { t: 'duel'; date: string; a: VsSide; b: VsSide }
export interface VsProgress { cls: string; room: number; dead: boolean; done: boolean; stages: unknown[]; choices: unknown[] }

export const vsOnline = () => !!API;

/** Open a match. Returns its code and the day both players will delve. */
export async function hostMatch(pid: string, name: string): Promise<{ code: string; date: string }> {
  const r = await fetch(`${API}/vs`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pid, name }) });
  if (!r.ok) throw new Error(r.status === 503 ? 'The server is busy. Try again in a moment.' : `Could not open a match (${r.status}).`);
  return r.json();
}

/** One player's live link to a match. Reconnects by itself after a dropped connection (the server keeps the seat
 *  for 90 seconds); messages sent while it is down are resent as the latest progress once it is back. */
export class VsLink {
  ws: WebSocket | null = null;
  closed = false;
  tries = 0;
  last: VsProgress | null = null;
  ping = 0;
  online = false;
  constructor(public code: string, public pid: string, public name: string,
    public on: { state: (s: VsState) => void; duel: (d: VsDuelMsg) => void; error: (msg: string, fatal: boolean) => void; link: (up: boolean) => void }) {
    this.open();
  }
  open() {
    if (this.closed) return;
    const ws = new WebSocket(`${API.replace(/^http/, 'ws')}/vs/${this.code}/ws`);
    this.ws = ws;
    ws.onopen = () => {
      this.tries = 0; this.online = true; this.on.link(true);
      ws.send(JSON.stringify({ t: 'hello', pid: this.pid, name: this.name }));
      if (this.last) ws.send(JSON.stringify({ t: 'prog', ...this.last }));
      clearInterval(this.ping); this.ping = window.setInterval(() => { try { ws.send('{"t":"ping"}'); } catch {} }, 20_000);
    };
    ws.onmessage = e => {
      let m: any; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'state') this.on.state(m);
      else if (m.t === 'duel') this.on.duel(m);
      else if (m.t === 'err') { this.closed = true; this.on.error(m.msg, true); }
    };
    ws.onclose = () => {
      clearInterval(this.ping);
      if (this.ws !== ws) return;
      this.online = false; this.on.link(false);
      if (this.closed) return;
      // back off: 1s, 2s, 4s... up to 10s; the seat is held for 90s
      const wait = Math.min(10_000, 1000 * 2 ** this.tries++);
      setTimeout(() => this.open(), wait);
    };
  }
  progress(p: VsProgress) {
    this.last = p;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: 'prog', ...p }));
  }
  /** Leave for good: before the duel this forfeits. */
  leave() {
    this.closed = true;
    try { if (this.ws?.readyState === WebSocket.OPEN) this.ws.send('{"t":"leave"}'); } catch {}
    setTimeout(() => { try { this.ws?.close(); } catch {} }, 200);
  }
}
