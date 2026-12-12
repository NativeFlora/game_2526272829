// dunge.io vs matches: one Durable Object per 6-digit code, holding both players' WebSockets (hibernation API).
// The server only relays: each player's class, progress and build. Both browsers run the same seeded day and,
// once both are done with rooms 1-4, the same deterministic duel (src/duel.ts), so they see the same result.
import { DurableObject } from 'cloudflare:workers';
import { cleanName } from '../../src/names';

export const LOBBY_MS = 15 * 60_000;   // an unanswered code expires
export const GRACE_MS = 90_000;        // a player who drops mid-match has this long to come back, or forfeits
export const MATCH_MS = 3 * 3600_000;  // every match is wiped after this
const MAX_MSG = 24_000;

type Phase = 'lobby' | 'play' | 'duel' | 'over';
interface Player {
  pid: string; name: string; cls: string; room: number; dead: boolean; done: boolean;
  stages: unknown[]; choices: unknown[]; offAt: number; // 0 while connected
}
interface Meta { code: string; date: string; created: number; phase: Phase; players: Player[]; forfeit?: number }

const blank = (pid: string, name: string): Player => ({ pid, name, cls: '', room: 0, dead: false, done: false, stages: [], choices: [], offAt: 0 });

export class Match extends DurableObject {
  meta: Meta | null = null;
  async load() { return (this.meta ??= (await this.ctx.storage.get<Meta>('m')) ?? null); }
  async save() { await this.ctx.storage.put('m', this.meta!); }

  /** Claim this code for a new match. False if it is taken. */
  async create(code: string, date: string, hostPid: string, name: string): Promise<boolean> {
    const m = await this.load();
    if (m && Date.now() - m.created < MATCH_MS) return false;
    this.meta = { code, date, created: Date.now(), phase: 'lobby', players: [{ ...blank(hostPid, cleanName(name)), offAt: Date.now() }] };
    await this.save();
    await this.ctx.storage.setAlarm(Date.now() + LOBBY_MS);
    return true;
  }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('expected websocket', { status: 426 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  slotOf(ws: WebSocket): number { const a = ws.deserializeAttachment() as { slot: number } | null; return a ? a.slot : -1; }
  socketsOf(slot: number) { return this.ctx.getWebSockets().filter(w => this.slotOf(w) === slot); }
  send(ws: WebSocket, msg: unknown) { try { ws.send(JSON.stringify(msg)); } catch { /* closed */ } }
  fail(ws: WebSocket, msg: string) { this.send(ws, { t: 'err', msg }); try { ws.close(4000, msg); } catch {} }

  state(slot: number) {
    const m = this.meta!;
    return {
      t: 'state', you: slot, code: m.code, phase: m.phase, date: m.date, forfeit: m.forfeit,
      expires: m.phase === 'lobby' ? m.created + LOBBY_MS : undefined,
      players: m.players.map(p => ({ name: p.name, cls: p.cls, room: p.room, dead: p.dead, done: p.done, online: !p.offAt })),
    };
  }
  broadcast() {
    for (const ws of this.ctx.getWebSockets()) { const s = this.slotOf(ws); if (s >= 0) this.send(ws, this.state(s)); }
    if (this.meta!.phase === 'duel') for (const ws of this.ctx.getWebSockets()) if (this.slotOf(ws) >= 0) this.sendDuel(ws);
  }
  sendDuel(ws: WebSocket) {
    const side = (p: Player) => ({ name: p.name, cls: p.cls, stages: p.stages, choices: p.choices });
    this.send(ws, { t: 'duel', date: this.meta!.date, a: side(this.meta!.players[0]), b: side(this.meta!.players[1]) });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const m = await this.load();
    if (!m) return this.fail(ws, 'No match with that code.');
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return this.fail(ws, 'Bad message.');
    let msg: any; try { msg = JSON.parse(raw); } catch { return this.fail(ws, 'Bad message.'); }

    if (msg.t === 'hello') {
      if (typeof msg.pid !== 'string' || !/^[0-9a-f]{16,64}$/.test(msg.pid)) return this.fail(ws, 'Bad player.');
      let slot = m.players.findIndex(p => p.pid === msg.pid);
      if (slot < 0) {
        if (m.players.length >= 2) return this.fail(ws, 'That match is full.');
        if (m.phase !== 'lobby') return this.fail(ws, 'That match has ended.');
        m.players.push(blank(msg.pid, cleanName(String(msg.name ?? '')))); slot = 1;
      }
      for (const old of this.socketsOf(slot)) if (old !== ws) this.fail(old, 'Opened in another tab.');
      ws.serializeAttachment({ slot });
      const p = m.players[slot];
      p.offAt = 0;
      if (typeof msg.name === 'string' && msg.name.trim()) p.name = cleanName(msg.name);
      if (m.phase === 'lobby' && m.players.length === 2) { m.phase = 'play'; await this.ctx.storage.setAlarm(m.created + MATCH_MS); }
      await this.save();
      this.broadcast();
      return;
    }

    const slot = this.slotOf(ws);
    if (slot < 0) return this.fail(ws, 'Say hello first.');
    if (msg.t === 'prog' && m.phase === 'play') {
      const p = m.players[slot];
      if (p.done) return; // a finished build is locked
      if (typeof msg.cls === 'string' && msg.cls.length < 24) p.cls = msg.cls;
      if (Number.isInteger(msg.room) && msg.room >= 0 && msg.room < 10) p.room = msg.room;
      p.dead = !!msg.dead;
      if (Array.isArray(msg.stages) && Array.isArray(msg.choices) && msg.stages.length <= 12 && msg.choices.length <= 12) { p.stages = msg.stages; p.choices = msg.choices; }
      p.done = !!msg.done || p.dead;
      if (m.players.every(x => x.done)) m.phase = 'duel';
      await this.save();
      this.broadcast();
    } else if (msg.t === 'leave') {
      // leaving before the duel forfeits; afterwards it just closes
      if (m.phase === 'play' && !m.players[slot].done) { m.phase = 'over'; m.forfeit = slot; await this.save(); this.broadcast(); }
      else if (m.phase === 'lobby') { await this.wipe(); }
      try { ws.close(1000, 'left'); } catch {}
    }
  }

  async webSocketClose(ws: WebSocket) { await this.dropped(ws); }
  async webSocketError(ws: WebSocket) { await this.dropped(ws); }
  async dropped(ws: WebSocket) {
    const m = await this.load(); const slot = this.slotOf(ws);
    if (!m || slot < 0 || this.socketsOf(slot).some(w => w !== ws && w.readyState === WebSocket.OPEN)) return;
    m.players[slot].offAt = Date.now();
    await this.save();
    if (m.phase === 'play') await this.ctx.storage.setAlarm(Date.now() + GRACE_MS);
    this.broadcast();
  }

  async alarm() {
    const m = await this.load(); if (!m) return;
    const now = Date.now();
    if (now - m.created >= MATCH_MS || (m.phase === 'lobby' && now - m.created >= LOBBY_MS)) {
      for (const ws of this.ctx.getWebSockets()) this.fail(ws, m.phase === 'lobby' ? 'Nobody took the challenge. The code has expired.' : 'The match has expired.');
      return this.wipe();
    }
    if (m.phase === 'play') {
      const gone = m.players.findIndex(p => p.offAt && !p.done && now - p.offAt >= GRACE_MS);
      if (gone >= 0) { m.phase = 'over'; m.forfeit = gone; await this.save(); this.broadcast(); }
      else { const next = Math.min(...m.players.filter(p => p.offAt && !p.done).map(p => p.offAt + GRACE_MS)); if (isFinite(next)) { await this.ctx.storage.setAlarm(next); return; } }
    }
    await this.ctx.storage.setAlarm(m.created + MATCH_MS);
  }
  async wipe() { this.meta = null; await this.ctx.storage.deleteAll(); }
}
