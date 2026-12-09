/**
 * Init script injected before the game loads. It puts the page on a virtual clock that only the
 * Director advances: requestAnimationFrame, performance.now, Date.now, setTimeout/setInterval and
 * Math.random are all replaced. The same shot therefore renders the same frames on every run
 * (Phase 0 measured 0.72% pixel drift without the in-game bridge; the bridge removes the rest).
 *
 * `window.__vt.step(n, dtMs)` advances n frames: timers due by then fire, then the bridge's
 * `beforeFrame` hook runs (scripted input and camera), then every queued rAF callback.
 */
export const VIRTUAL_TIME_SCRIPT = String.raw`(() => {
  if (window.__vt) return;
  const nativeRaf = window.requestAnimationFrame.bind(window);
  const st = window.__vt = { t: 1000, base: Date.UTC(2026, 11, 10, 12, 0, 0), queue: [], timers: [], seed: 0x2545f491, calls: 0 };
  let id = 0, tid = 1e6;
  window.requestAnimationFrame = (cb) => { const i = ++id; st.queue.push([i, cb]); return i; };
  window.cancelAnimationFrame = (i) => { st.queue = st.queue.filter((q) => q[0] !== i); };
  performance.now = () => st.t;
  const NativeDate = Date;
  Date.now = () => st.base + st.t;
  window.setTimeout = (fn, ms = 0, ...a) => { const i = ++tid; st.timers.push({ i, at: st.t + Math.max(0, +ms || 0), fn, a, every: 0 }); return i; };
  window.setInterval = (fn, ms = 0, ...a) => { const i = ++tid; const e = Math.max(1, +ms || 0); st.timers.push({ i, at: st.t + e, fn, a, every: e }); return i; };
  window.clearTimeout = window.clearInterval = (i) => { st.timers = st.timers.filter((x) => x.i !== i); };
  const runTimers = () => {
    for (let guard = 0; guard < 2000; guard++) {
      st.timers.sort((x, y) => x.at - y.at || x.i - y.i);
      const t = st.timers[0];
      if (!t || t.at > st.t) return;
      if (t.every) t.at += t.every; else st.timers.shift();
      try { typeof t.fn === 'function' ? t.fn(...t.a) : 0; } catch (e) { console.error(e); }
    }
  };
  const rand = () => {
    st.seed = (st.seed + 0x6d2b79f5) >>> 0;
    let t = st.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  Math.random = () => { st.calls++; return rand(); };
  st.reseed = (s) => { st.seed = s >>> 0; st.calls = 0; };
  st.step = (n, dtMs) => {
    for (let k = 0; k < n; k++) {
      st.t += dtMs;
      runTimers();
      try { window.__capture && window.__capture.beforeFrame(dtMs / 1000); } catch (e) { console.error(e); }
      const q = st.queue; st.queue = [];
      for (const [, cb] of q) { try { cb(st.t); } catch (e) { console.error(e); } }
    }
    return st.calls;
  };
  // let the page breathe while loading: a native frame pump that only runs until the Director takes over
  st.pump = true;
  const pump = () => { if (!st.pump) return; st.step(1, 1000 / 60); nativeRaf(pump); };
  nativeRaf(pump);
  void NativeDate;
})();`;
