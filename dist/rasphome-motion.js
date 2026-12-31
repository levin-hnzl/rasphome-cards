// RaspHome Bewegung – gilt für alle RaspHome-Karten, nichts einzustellen
//   1) Karten außerhalb des Bildes oder in geschlossenen Pop-ups ruhen: Animationen stehen, neue Messwerte werden erst beim Anzeigen eingetragen
//   2) Beim Öffnen einer Ansicht blenden die sichtbaren Karten einmal kurz nacheinander ein
//   3) Zahlen zählen weich zum neuen Wert
// Wer „Animationen“ in einer Karte ausschaltet oder im System reduzierte Bewegung eingestellt hat, sieht 2) und 3) nicht.
(() => {
  const VERSION = '1.0.3';
  if ((window.__rhMotion || '0').localeCompare(VERSION, undefined, { numeric: true }) >= 0) return;
  window.__rhMotion = VERSION;
  const NUM = '.st, .big, .tiles b, .tv, .hv, .pv, .v, .w, .pc, .cv, .gl + b';
  const all = ['battery', 'price', 'duo', 'power', 'rack', 'sensor', 'server', 'forecast', 'outdoor', 'reolink', 'updates', 'presets', 'app-launcher', 'dpad', 'countdown', 'light', 'climate', 'washer', 'socket', 'hints', 'events', 'tv', 'pollen', 'lightning', 'dns', 'claude', 'calendar'].map((x) => `rasphome-${x}`).concat('rh-bahn-weather', 'rh-bahn-departures', 'rh-bahn-occupancy');
  // Diese blenden sich selbst ein und aus oder rechnen im Hintergrund weiter und brauchen deshalb jeden Messwert sofort
  const LIVE = new Set(['rasphome-hints', 'rasphome-countdown', 'rasphome-lightning', 'rasphome-reolink', 'rasphome-updates']);
  // Zählen schon selbst
  const SKIP = { 'rasphome-power': '.w, .v', 'rasphome-hints': '.v', 'rasphome-events': '.v', 'rasphome-battery': '.pc', 'rasphome-calendar': '*' };
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const sheet = new CSSStyleSheet(); sheet.replaceSync(':host([rh-idle]) *, :host([rh-idle]) *::before, :host([rh-idle]) *::after { animation-play-state: paused !important; }');

  // ------------------------------------------------ 1) Ruhen
  const wake = (el) => { el.removeAttribute('rh-idle'); const h = el._rhWait; el._rhWait = null; if (h) el.hass = h; el._tick?.(); };
  // Kommen für eine Karte mehrere Meldungen auf einmal (Pop-up gleitet herein), zählt nur die letzte. Sonst könnte sie sichtbar sein und trotzdem ruhen.
  const newest = (list) => { const m = new Map(); list.forEach((x) => { const o = m.get(x.target); if (!o || x.time >= o.time) m.set(x.target, x); }); return [...m.values()]; };
  const io = new IntersectionObserver((list) => newest(list).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top || a.boundingClientRect.left - b.boundingClientRect.left).forEach((x) => {
    const el = x.target; if (x.isIntersecting) { if (el.hasAttribute('rh-idle')) wake(el); } else if (!el.hidden) el.setAttribute('rh-idle', '');
  }), { rootMargin: '250px 60px' });

  // Zur Sicherheit: nach jedem Seitenwechsel, Pop-up und Zurückkehren in die App alle ruhenden Karten neu prüfen
  const seen = new Set(); const watch = (el) => { seen.add(new WeakRef(el)); io.observe(el); };
  const again = () => seen.forEach((w) => { const el = w.deref(); if (!el) seen.delete(w); else if (el.isConnected && el.hasAttribute('rh-idle')) { io.unobserve(el); io.observe(el); } });
  let due = []; const soon = () => { due.forEach(clearTimeout); due = [700, 2000].map((t) => setTimeout(again, t)); };
  ['hashchange', 'popstate', 'location-changed', 'pointerup'].forEach((n) => window.addEventListener(n, soon, { passive: true })); document.addEventListener('visibilitychange', soon);

  // ------------------------------------------------ 2) Einblenden
  // Nur Karten, die beim Öffnen der Ansicht im Bild sind. In Pop-ups nicht: Die gleiten schon selbst herein und sollen sofort da sein.
  let wave = 0; let waveAt = 0;
  const popup = (el) => { for (let n = el; n; n = n.parentNode || n.host) if (n.localName === 'bubble-card' || n.localName?.includes('dialog') || n.classList?.contains('bubble-pop-up')) return true; return false; };
  const enter = (el) => {
    if (calm.matches || el._config?.animate === false || el.preview) return;
    const a = el.animate([{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 380, easing: 'cubic-bezier(.2,.8,.3,1)', fill: 'backwards' }); a.pause();
    const t0 = performance.now(); const look = () => { // läuft vor dem Zeichnen, die Karte ist also nie unnötig unsichtbar
      const now = performance.now(); if (!el.isConnected && now - t0 < 400) { requestAnimationFrame(look); return; }
      if (!el.isConnected || popup(el) || el.getBoundingClientRect().top >= innerHeight) { a.cancel(); return; }
      if (now - waveAt > 500) wave = 0; waveAt = now; a.effect.updateTiming({ delay: Math.min(9, wave) * 40 }); wave += 1; a.play();
    }; requestAnimationFrame(look);
  };

  // ------------------------------------------------ 3) Zahlen zählen
  const RE = /[-−]?\d[\d.]*(?:,\d+)?/g; const TIME = /\d:\d|Uhr|seit|Seit|vor |Min\.|Std\./;
  const val = (t) => Number(t.replace('−', '-').replace(/\./g, '').replace(',', '.'));
  const run = new Map(); let raf = 0;
  const frame = (t) => { raf = 0; run.forEach((r, key) => { const k = Math.min(1, (t - r.t0) / 650); const e = 1 - (1 - k) ** 3; const s = k >= 1 ? r.goal : r.goal.replace(RE, (x) => { const i = r.i++; const v = r.a[i] + (r.b[i] - r.a[i]) * e; return v.toLocaleString('de-DE', { minimumFractionDigits: r.d[i], maximumFractionDigits: r.d[i], useGrouping: x.includes('.') || Math.abs(r.b[i]) >= 1e4 }); }); r.i = 0; r.shown = s; if (r.node.data !== s) r.node.data = s; if (k >= 1) run.delete(key); }); if (run.size) raf = requestAnimationFrame(frame); };
  const count = (el) => {
    if (!el.shadowRoot) return; const tag = el.localName; const mem = el._rhNum ||= {}; const off = calm.matches || el._config?.animate === false; const skip = SKIP[tag];
    let i = 0; el.shadowRoot.querySelectorAll(NUM).forEach((n) => {
      if (skip && n.matches(skip)) return; const node = [...n.childNodes].find((x) => x.nodeType === 3 && /\d/.test(x.data)); const key = `${n.className}|${i++}`; const old = mem[key]; if (!node) { mem[key] = null; return; }
      const now = node.data; const r = old && run.get(old); if (r && now === r.shown && r.node === node) return; if (r && now === r.goal) { r.node = node; node.data = r.shown; return; }
      const goal = now; const from = r ? r.shown : old?.goal; const m = mem[key] = { goal }; if (r) run.delete(old); if (from == null || from === goal || off || TIME.test(goal) || from.replace(RE, '#') !== goal.replace(RE, '#')) return;
      const a = from.match(RE).map(val); const g = goal.match(RE); m.a = a; m.b = g.map(val); m.d = g.map((x) => (x.split(',')[1] || '').length); m.t0 = performance.now(); m.i = 0; m.node = node; m.shown = from; node.data = from; run.set(m, m);
    });
    if (run.size && !raf) raf = requestAnimationFrame(frame);
  };

  // ------------------------------------------------ An die Karten hängen
  const first = (el) => { if (el._rhM) return; el._rhM = true; if (el.shadowRoot && !el.shadowRoot.adoptedStyleSheets.includes(sheet)) el.shadowRoot.adoptedStyleSheets = [...el.shadowRoot.adoptedStyleSheets, sheet]; enter(el); watch(el); };
  window.__rhMoNow = { first, count, live: LIVE }; const M = () => window.__rhMoNow;
  const wrapSet = (d) => { const inner = d.set; const set = function rhMoSet(h) { const o = M(); if (this.hasAttribute('rh-idle') && !this.preview && this._hass && !o.live.has(this.localName)) { this._rhWait = h; return; } inner.call(this, h); if (!this.hidden && !this.hasAttribute('rh-idle')) o.count(this); }; set._rh2 = true; set._rhM = true; return { ...d, configurable: true, set }; };
  const wrapCfg = (f) => { const v = function rhMoCfg(c) { const r = f.call(this, c); if (this._rhWait) { const h = this._rhWait; this._rhWait = null; this.hass = h; } M().first(this); return r; }; v._rh2 = true; v._rhM = true; return v; };
  const attach = (last) => all.forEach((tag) => customElements.whenDefined(tag).then(() => {
    const P = customElements.get(tag).prototype; const reg = window.__rhCards?.[tag]; const ready = (f) => f && !f._rhM && (f._rh2 || last); // erst nach rasphome-background, sonst würde es noch einmal dahinter eingehängt
    if (reg) { const I = reg.impl[0]; if (ready(I.setConfig?.value)) I.setConfig = { ...I.setConfig, value: wrapCfg(I.setConfig.value) }; if (ready(I.hass?.set)) I.hass = wrapSet(I.hass); } else {
      if (ready(P.setConfig)) P.setConfig = wrapCfg(P.setConfig); let o = P; let h; while (o && !(h = Object.getOwnPropertyDescriptor(o, 'hass'))) o = Object.getPrototypeOf(o); if (ready(h?.set)) Object.defineProperty(P, 'hass', wrapSet(h));
    }
  }));
  attach(false); [120, 300, 700, 1600, 4600].forEach((t) => setTimeout(() => attach(false), t)); setTimeout(() => attach(true), 9500);
  // Karten, die schon vor dieser Datei auf der Seite waren
  const walk = (r) => r.querySelectorAll('*').forEach((e) => { if (e._config && all.includes(e.localName) && !e._rhM) { e._rhM = true; if (e.shadowRoot) e.shadowRoot.adoptedStyleSheets = [...e.shadowRoot.adoptedStyleSheets, sheet]; watch(e); } if (e.shadowRoot) walk(e.shadowRoot); });
  [2500, 7000].forEach((t) => setTimeout(() => walk(document), t));
  console.info(`%c RASPHOME-BEWEGUNG %c ${VERSION} `, 'background:#A78BFA;color:#14161c', '');
})();
