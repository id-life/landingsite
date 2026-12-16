// In-page instrumentation installed with page.addInitScript before any site script runs.

/** Records every attempt to start audio: media.play(), AudioBufferSourceNode.start(), AudioContext.resume(). */
export const AUDIO_SPY = () => {
  window.__audioCalls = [];
  const log = (kind, extra = '') => window.__audioCalls.push({ kind, t: Math.round(performance.now()), extra: String(extra).slice(0, 120) });
  const play = HTMLMediaElement.prototype.play;
  // Each call is logged, then marked 'started' or 'refused' when the browser settles it (autoplay
  // policy refuses play() without a user gesture, exactly as for a visitor).
  window.__audioEls = [];
  HTMLMediaElement.prototype.play = function patchedPlay(...a) {
    if (!window.__audioEls.includes(this)) window.__audioEls.push(this); // detached new Audio() too
    log('media.play', this.currentSrc || this.src);
    const entry = window.__audioCalls[window.__audioCalls.length - 1];
    entry.muted = this.muted; entry.volume = this.volume; entry.webAudio = Boolean(this.__routedToWebAudio);
    const p = play.apply(this, a);
    if (p && p.then) p.then(() => { entry.outcome = 'started'; entry.mutedAtStart = this.muted; entry.volumeAtStart = this.volume; }, (e) => { entry.outcome = `refused: ${e && e.name}`; });
    return p;
  };
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    // Remember media elements routed through Web Audio: they are audible only while the context runs.
    const mes = AC.prototype.createMediaElementSource;
    AC.prototype.createMediaElementSource = function patchedMes(el, ...a) { try { el.__routedToWebAudio = this; } catch {} return mes.call(this, el, ...a); };
    const resume = AC.prototype.resume;
    AC.prototype.resume = function patchedResume(...a) { log('audioContext.resume'); return resume.apply(this, a); };
  }
  if (window.AudioBufferSourceNode) {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function patchedStart(...a) { log('bufferSource.start'); return start.apply(this, a); };
  }
};

/** In-page: media elements that are audible right now (playing, unmuted, volume > 0, and if routed
 * through Web Audio, that context is running). */
export const AUDIBLE = () => [...document.querySelectorAll('audio, video')].concat(window.__audioEls || []).filter((m, i, all) => all.indexOf(m) === i)
  .filter((m) => !m.paused && !m.muted && m.volume > 0 && (!m.__routedToWebAudio || m.__routedToWebAudio.state === 'running'))
  .map((m) => ({ src: (m.currentSrc || '').slice(-40), t: +m.currentTime.toFixed(2), webAudio: Boolean(m.__routedToWebAudio) }));

/** Records every GA4 / gtag / GTM dataLayer push (event name + params) with a timestamp. */
export const DATALAYER_SPY = () => {
  window.__dl = [];
  // Each array is wrapped once: gtag.js reassigns window.dataLayer (often to the same array), and a second wrap
  // would record every push twice.
  const wrapped = new WeakSet();
  const wrap = (arr) => {
    if (!Array.isArray(arr) || wrapped.has(arr)) return arr;
    wrapped.add(arr);
    const push = arr.push.bind(arr);
    arr.push = (...items) => {
      for (const it of items) {
        try {
          const a = it && typeof it === 'object' && 'length' in it ? Array.from(it) : it;
          window.__dl.push({ t: Math.round(performance.now()), path: location.pathname, item: JSON.parse(JSON.stringify(a, (k, v) => (typeof v === 'function' || v instanceof Node ? undefined : v))) });
        } catch { window.__dl.push({ t: Math.round(performance.now()), item: 'unserialisable' }); }
      }
      return push(...items);
    };
    return arr;
  };
  let dl = wrap(window.dataLayer || []);
  Object.defineProperty(window, 'dataLayer', { configurable: true, get: () => dl, set: (v) => { dl = wrap(v); } });
};

/** Makes getContext('webgl*') return null: a visitor whose browser or GPU has no WebGL. */
export const NO_WEBGL = () => {
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function noGl(type, ...a) { return /webgl/i.test(type) ? null : get.call(this, type, ...a); };
};

/**
 * WebGL spy: every WebGL context with its canvas, draw calls per canvas, texture bytes uploaded and
 * multisampled renderbuffer sample counts. Read it with GL_READ. Wraps each context instance (not the
 * prototype), so it sees exactly what the page asks the GPU to do.
 */
export const GL_SPY = () => {
  const w = window;
  if (w.__gl) return;
  w.__gl = { contexts: [], texBytes: 0, msaa: [] };
  const BPP = 4;
  const sizeOf = (src) => (src ? [src.naturalWidth || src.videoWidth || src.displayWidth || src.width || 0, src.naturalHeight || src.videoHeight || src.displayHeight || src.height || 0] : [0, 0]);
  const instrument = (ctx, canvas) => {
    if (ctx.__spied) return;
    ctx.__spied = true;
    const rec = { canvas, draws: 0, lost: false, type: typeof WebGL2RenderingContext !== 'undefined' && ctx instanceof WebGL2RenderingContext ? 'webgl2' : 'webgl' };
    w.__gl.contexts.push(rec);
    canvas.addEventListener('webglcontextlost', () => { rec.lost = true; });
    for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
      const f = ctx[name];
      if (typeof f === 'function') ctx[name] = function spiedDraw(...a) { rec.draws += 1; return f.apply(this, a); };
    }
    const tex = ctx.texImage2D;
    ctx.texImage2D = function spiedTex(...a) {
      if (a.length >= 9) w.__gl.texBytes += (a[3] || 0) * (a[4] || 0) * BPP;
      else { const [ww, hh] = sizeOf(a[5]); w.__gl.texBytes += ww * hh * BPP; }
      return tex.apply(this, a);
    };
    if (ctx.texStorage2D) {
      const st = ctx.texStorage2D;
      ctx.texStorage2D = function spiedStorage(target, levels, fmt, ww, hh) { w.__gl.texBytes += ww * hh * BPP * (levels > 1 ? 4 / 3 : 1); return st.call(this, target, levels, fmt, ww, hh); };
    }
    const comp = ctx.compressedTexImage2D;
    if (comp) ctx.compressedTexImage2D = function spiedComp(...a) { const d = a[a.length - 1]; w.__gl.texBytes += d && d.byteLength ? d.byteLength : 0; return comp.apply(this, a); };
    if (ctx.renderbufferStorageMultisample) {
      const ms = ctx.renderbufferStorageMultisample;
      ctx.renderbufferStorageMultisample = function spiedMs(target, samples, ...rest) { w.__gl.msaa.push(samples); return ms.call(this, target, samples, ...rest); };
    }
  };
  const get = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function spiedGet(type, ...a) {
    const ctx = get.call(this, type, ...a);
    if (ctx && /webgl/i.test(type)) { try { instrument(ctx, this); } catch { /* frozen context */ } }
    return ctx;
  };
};

/** Reads GL_SPY: per context, whether its canvas is on screen, plus draw counts. */
export const GL_READ = () => {
  const g = window.__gl || { contexts: [], texBytes: 0, msaa: [] };
  const shown = (el) => {
    if (!el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
    let q = el; while (q) { const c = getComputedStyle(q); if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.02) return false; q = q.parentElement; }
    return true;
  };
  return {
    contexts: g.contexts.map((c) => ({ draws: c.draws, lost: c.lost, type: c.type, connected: c.canvas.isConnected, shown: shown(c.canvas), size: `${c.canvas.width}x${c.canvas.height}`, id: c.canvas.id || c.canvas.parentElement?.id || '' })),
    texBytes: g.texBytes,
    msaa: g.msaa.slice(),
  };
};

/** Records every call made to window.clarity (consent, set, identify, ...). */
export const CLARITY_SPY = () => {
  window.__clarityCalls = [];
  let real;
  const wrap = (fn) => (typeof fn !== 'function' ? fn : function spiedClarity(...a) { try { window.__clarityCalls.push(JSON.parse(JSON.stringify(a))); } catch { window.__clarityCalls.push(['unserialisable']); } return fn.apply(this, a); });
  Object.defineProperty(window, 'clarity', { configurable: true, get: () => real, set: (v) => { real = wrap(v); } });
};

/**
 * Hides navigator.webdriver, so a site that skips analytics or consent for automation (a common
 * pattern) is judged as a visitor sees it. Without it a consent target could go green only because
 * the site noticed the test browser (a false green).
 */
export const WEBDRIVER_MASK = () => {
  try { Object.defineProperty(Navigator.prototype, 'webdriver', { configurable: true, get: () => false }); } catch { /* already defined */ }
  // Headless Chrome also says so in its user agent ("HeadlessChrome"), which a site may read the same way (DATA-15
  // refuses tracking for it, by design). The visitor's browser is plain Chrome.
  try {
    const ua = navigator.userAgent.replace(/HeadlessChrome/g, 'Chrome');
    const av = navigator.appVersion.replace(/HeadlessChrome/g, 'Chrome');
    Object.defineProperty(Navigator.prototype, 'userAgent', { configurable: true, get: () => ua });
    Object.defineProperty(Navigator.prototype, 'appVersion', { configurable: true, get: () => av });
  } catch { /* already defined */ }
};
