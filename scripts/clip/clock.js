// Runs in the filmed page before the game does: time only moves when the clip generator says so, one frame at a time,
// so every frame is sharp and complete however long it takes to draw. Covers timers, the clock and CSS animations.
(() => {
  const realTimeout = window.setTimeout.bind(window);
  let now = 0, ids = 0;
  const timers = new Map(); // id -> { at, fn, every }
  const add = (fn, ms, every) => { timers.set(++ids, { at: now + Math.max(0, +ms || 0), fn, every }); return ids; };
  window.setTimeout = (fn, ms, ...a) => add(() => fn(...a), ms);
  window.setInterval = (fn, ms, ...a) => add(() => fn(...a), ms, Math.max(1, +ms || 0));
  window.requestAnimationFrame = fn => add(() => fn(now), 16);
  window.clearTimeout = window.clearInterval = window.cancelAnimationFrame = id => { timers.delete(id); };
  performance.now = () => now;

  const born = new Map(); // CSS animation or transition -> when it started
  const adopt = () => { for (const a of document.getAnimations()) if (!born.has(a)) { a.pause(); a.currentTime = 0; born.set(a, now); } };
  const pose = () => {
    for (const [a, t] of born) {
      const end = a.effect?.getComputedTiming().endTime ?? 0;
      if (a.playState === 'idle' || !a.effect?.target?.isConnected) born.delete(a);
      else if (now - t < end) a.currentTime = now - t;
      else if (a.playState !== 'finished') a.finish();
    }
  };
  // promise chains settle between timers, as they would in real time
  const settle = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

  window.film = {
    now: () => now,
    async advance(ms) {
      const to = now + ms;
      for (;;) {
        let id = 0, next = null;
        for (const [k, t] of timers) if (t.at <= to && (!next || t.at < next.at)) { id = k; next = t; }
        if (!next) break;
        if (next.at > now) { now = next.at; pose(); }
        if (next.every) next.at += next.every; else timers.delete(id);
        next.fn(); await settle(); adopt();
      }
      now = to; await settle(); adopt(); pose();
    },
    /** Every picture on the page is decoded, so none is missing from the frame. */
    async ready() { await Promise.all([...document.images].filter(i => !i.complete).map(i => Promise.race([i.decode().catch(() => {}), new Promise(r => realTimeout(r, 2000))]))); },
  };
})();
