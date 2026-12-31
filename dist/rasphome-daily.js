// RaspHome Alltag – drei Karten: Hinweise, Termine und Fernseher
// 1) custom:rasphome-hints    Was gerade wichtig ist. Ohne Hinweise ist die Karte unsichtbar.
//    look: note (Meldung), line (Statuszeile), card (Kachel); swipe: zur Seite wischen blendet aus, bis sich etwas ändert
//    windows: [binary_sensor…], batteries: true, washer, washer_progress, washer_end, timers: [{entity,name,icon,color}], alarm, presence, custom: [{entity,state,title,text,icon,color,link}]
// 2) custom:rasphome-events   Countdown bis zum nächsten Termin, Geburtstag oder zu den Ferien
//    calendars: [{entity, kind: event|birthday|holiday, name, color}], show_seconds, show_next
// 3) custom:rasphome-tv       Fernseher über eine Harmony-Fernbedienung: Aktivität wählen, Laufzeit heute und Verlauf
//    entity: remote.x, name, default_activity, days
const VERSION = '1.1.1';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (x, d = 0) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const bad = (s) => !s || ['unavailable', 'unknown', ''].includes(s.state);
const fire = (el, type, detail) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
const info = (el, id) => fire(el, 'hass-more-info', { entityId: id });
const go = (to) => { window.history.pushState(null, '', to); window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true, detail: { replace: false } })); };
const press = (root, fn) => { root.addEventListener('click', (e) => { const b = e.target.closest?.('[data-a]'); if (b) fn(b, e); }); root.addEventListener('keydown', (e) => { if (!['Enter', ' '].includes(e.key) || e.target.localName === 'button') return; const b = e.target.closest?.('[data-a]'); if (b) { e.preventDefault(); fn(b, e); } }); };
const clock = (d) => new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const BASE = `
  :host { display: block; } :host([hidden]) { display: none; } * { box-sizing: border-box; }
  ha-card { position: relative; overflow: hidden; padding: 16px; border-radius: 26px; color: var(--primary-text-color); background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); }
  ha-icon { display: flex; } button { font: inherit; color: inherit; border: none; background: none; padding: 0; text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; } [data-a] { cursor: pointer; -webkit-tap-highlight-color: transparent; }
  button:focus-visible, [data-a]:focus-visible { outline: 2px solid var(--a, #7C9CFF); outline-offset: 2px; }
  .still *, .still *::before, .still *::after { animation: none !important; transition: none !important; }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }`;
// Gemeinsame Teile jeder Karte und jedes Editors. Eigene Methoden statt Vererbung, damit rhDefine neuere Fassungen einspielen kann.
const CARD = {
  setConfig(c) { this._config = { ...this._def(c), ...c }; this._check?.(this._config); if (!this.shadowRoot) { this.attachShadow({ mode: 'open' }); press(this.shadowRoot, (b, e) => this._tap(b, e)); } this._html = {}; this._build(); if (this._hass) this._update(); },
  connectedCallback() { this._on?.(); }, disconnectedCallback() { this._off?.(); },
  _q(s) { return this.shadowRoot.querySelector(s); },
  _put(k, html) { if (this._html[k] === html) return false; this._html[k] = html; this._q(`[data-s=${k}]`).innerHTML = html; return true; },
  _shell(css, body) { this.shadowRoot.innerHTML = `<style>${BASE}${css}</style><ha-card class="${this._config.animate === false ? 'still' : ''}">${body}</ha-card>`; },
  getCardSize() { return 4; }, getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; },
};
const EDIT = {
  setConfig(c) { this._config = c; this._sync(); },
  async _load() {
    if (this._loading) return; this._loading = true;
    if (!customElements.get('ha-form')) { const card = (await window.loadCardHelpers()).createCardElement({ type: 'button' }); await card.constructor.getConfigElement?.(); await customElements.whenDefined('ha-form'); }
    const all = {}; const walk = (l) => l.forEach((x) => { all[x.name] = x; if (x.schema) walk(x.schema); }); const schema = this._schema(); walk(schema);
    const f = document.createElement('ha-form'); f.computeLabel = (s) => all[s.name]?.label || s.title || s.name; f.computeHelper = (s) => all[s.name]?.help; f.schema = schema;
    f.addEventListener('value-changed', (e) => { e.stopPropagation(); this._changed(e.detail.value); }); this._form = f; this.replaceChildren(f); this._sync();
  },
  _sync() { if (!this._hass || !this._config) return; if (!this._form) { this._load(); return; } this._form.hass = this._hass; if (this._shown !== this._config) { this._shown = this._config; this._form.data = { ...this._def(), ...this._config }; } },
  _changed(value) { const v = { ...value }; const def = this._def(); Object.keys(v).forEach((k) => { if (v[k] === '' || v[k] == null || JSON.stringify(v[k]) === JSON.stringify(def[k])) delete v[k]; }); this._config = v; fire(this, 'config-changed', { config: v }); this._sync(); },
};
const sel = { bool: { boolean: {} }, text: { text: {} }, icon: { icon: {} }, ent: (domain, more) => ({ entity: { filter: { ...(domain && { domain }), ...more } } }), num: (min, max, step, unit) => ({ number: { min, max, step, mode: 'slider', ...(unit && { unit_of_measurement: unit }) } }), color: { select: { mode: 'dropdown', custom_value: true, options: [['#FF5A5F', 'Rot'], ['#FF9F43', 'Orange'], ['#FFB547', 'Gelb'], ['#4ADE80', 'Grün'], ['#30D5C8', 'Türkis'], ['#7FD4FF', 'Hellblau'], ['#7C9CFF', 'Blau'], ['#A78BFA', 'Lila'], ['#FF7AB6', 'Rosa']].map(([value, label]) => ({ value, label })) } }, list: (fields, label_field, description_field) => ({ object: { multiple: true, label_field, description_field, fields } }) };
const more = (schema, title = 'Weitere Einstellungen', name = 'mehr') => ({ type: 'expandable', name, title, icon: 'mdi:cog-outline', flatten: true, schema });
const hassProp = (cls, set) => Object.defineProperty(cls.prototype, 'hass', { configurable: true, get() { return this._hass; }, set });
// Baut Karte und Editor aus zwei einfachen Objekten
const make = (tag, card, schema, stub) => {
  const C = class extends HTMLElement { static getConfigElement() { return document.createElement(`${tag}-editor`); } static getStubConfig(h) { return stub(h); } };
  const E = class extends HTMLElement {};
  Object.entries({ ...CARD, ...card }).forEach(([k, value]) => Object.defineProperty(C.prototype, k, { configurable: true, writable: true, value }));
  Object.entries({ ...EDIT, _def: card._def, _schema: schema }).forEach(([k, value]) => Object.defineProperty(E.prototype, k, { configurable: true, writable: true, value }));
  hassProp(C, function set(h) { this._hass = h; if (this._config) this._update(); }); hassProp(E, function set(h) { this._hass = h; this._sync(); });
  return [C, E];
};
// Die neueste Version gewinnt, egal in welcher Reihenfolge der Browser alte und neue Dateien lädt.
const rhDefine = (tag, cls, version) => {
  const all = window.__rhCards = window.__rhCards || {};
  const own = (o) => Object.getOwnPropertyNames(o).filter((k) => !['constructor', 'prototype', 'length', 'name'].includes(k)).map((k) => [k, Object.getOwnPropertyDescriptor(o, k)]);
  const parts = [own(cls.prototype), own(cls)];
  if (!customElements.get(tag)) customElements.define(tag, cls);
  const reg = all[tag] = all[tag] || { version: '0', impl: [{}, {}] };
  if (reg.version.localeCompare(version, undefined, { numeric: true }) >= 0) return;
  reg.version = version;
  const target = customElements.get(tag);
  [target.prototype, target].forEach((to, i) => parts[i].forEach(([k, d]) => {
    const impl = reg.impl[i];
    impl[k] = d;
    if (Object.getOwnPropertyDescriptor(to, k)?.configurable === false) return;
    Object.defineProperty(to, k, 'value' in d
      ? { configurable: false, writable: true, value(...a) { return impl[k].value.apply(this, a); } }
      : { configurable: false, get() { return impl[k].get?.call(this); }, set(v) { impl[k].set?.call(this, v); } });
  }));
};
const register = (tag, name, description, [C, E], version) => {
  rhDefine(tag, C, version); rhDefine(`${tag}-editor`, E, version); window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === tag)) window.customCards.push({ type: tag, name, description, preview: true });
};

// ==================================================================== 1) Hinweise
const ART = {
  window: '<svg viewBox="0 0 40 40"><rect class="sky" x="6" y="6" width="28" height="28" rx="3"></rect><path class="wd" d="M10 15 H24"></path><path class="wd w2" d="M14 25 H28"></path><rect class="fr" x="6" y="6" width="28" height="28" rx="3"></rect><g class="sash"><path d="M6 6 L17 10 V30 L6 34 Z"></path></g></svg>',
  battery: '<svg viewBox="0 0 40 40"><rect class="ln" x="11" y="8" width="18" height="26" rx="4"></rect><path class="ln" d="M17 5 H23"></path><rect class="lv" x="14" y="25" width="12" height="6" rx="1.5"></rect></svg>',
  door: '<svg viewBox="0 0 40 40"><rect class="sky" x="10" y="5" width="20" height="30"></rect><path class="fr" d="M5 35 H35 M10 35 V5 H30 V35"></path><g class="sash" style="transform-origin:10px 20px"><path d="M10 5 L23 9 V37 L10 35 Z"></path><path d="M19 22 V24"></path></g></svg>',
  wash: '<svg viewBox="0 0 40 40"><rect class="ln" x="7" y="5" width="26" height="30" rx="4"></rect><circle class="ln" cx="20" cy="22" r="8"></circle><path class="ln" d="M12 10 H15"></path><g class="dr"><path class="wa" d="M13 23 Q16.5 20 20 23 T27 23 A7 7 0 0 1 13 23 Z"></path></g></svg>',
  done: '<svg viewBox="0 0 40 40"><rect class="ln" x="7" y="5" width="26" height="30" rx="4"></rect><circle class="ln" cx="20" cy="22" r="8"></circle><path class="ln" d="M12 10 H15"></path><path class="ck" pathLength="10" d="M16 22 L19 25 L24.5 19"></path></svg>',
};
const hintOff = { get() { try { return JSON.parse(localStorage.getItem('rh-hints-off')) || {}; } catch (e) { return {}; } }, set(v) { try { localStorage.setItem('rh-hints-off', JSON.stringify(v)); } catch (e) { /* Speicher gesperrt */ } } };
const hintAgo = (t) => { const m = Math.floor((Date.now() - new Date(t)) / 60000); return m < 1 ? 'gerade eben' : m < 60 ? `seit ${m} Min.` : m < 1440 ? `seit ${Math.floor(m / 60)} Std.` : ''; };
const HINTS = {
  _def: () => ({ look: 'note', swipe: true, windows: [], batteries: true, timers: [], custom: [], window_link: '', battery_link: '', washer_link: '', animate: true }),
  _check(c) { ['windows', 'timers', 'custom'].forEach((k) => { if (c[k] && !Array.isArray(c[k])) throw new Error(`"${k}" muss eine Liste sein`); }); },
  _on() { clearInterval(this._t); this._t = setInterval(() => { if (this._ticks && this._hass) this._update(); }, 1000); },
  _off() { clearInterval(this._t); },
  _build() {
    this._rows = new Map();
    this._shell(`
      ha-card { padding: 0; background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; overflow: visible; }
      .list { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 290px), 1fr)); gap: 10px; }
      .r { --a: #7C9CFF; position: relative; min-height: 66px; padding: 10px 14px 10px 11px; border-radius: 22px; overflow: hidden; display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; align-items: center; column-gap: 12px; background: linear-gradient(110deg, color-mix(in srgb, var(--a) 17%, transparent), rgba(255,255,255,0.06) 70%); border: 1px solid color-mix(in srgb, var(--a) 28%, transparent); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); transition: transform .15s; }
      .r[data-a]:active { transform: scale(0.985); }
      .art { width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--a); background: color-mix(in srgb, var(--a) 16%, transparent); --mdc-icon-size: 23px; } .art svg { width: 28px; height: 28px; overflow: visible; }
      .h { font-size: 15px; font-weight: 600; line-height: 1.3; } .d { font-size: 12.5px; line-height: 1.35; opacity: 0.72; } .h, .d { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .v { font-size: 17px; font-weight: 650; font-variant-numeric: tabular-nums; } .v:empty { display: none; }
      .p { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(255,255,255,0.07); } .p i { display: block; height: 100%; border-radius: 0 3px 3px 0; background: var(--a); transform-origin: 0 0; transition: transform 1s linear; } .p[hidden] { display: none; }
      .chips { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; } .list:not(:empty) + .chips:not(:empty) { margin-top: 10px; }
      .c { display: flex; align-items: center; gap: 7px; min-height: 34px; padding: 5px 14px 5px 10px; border-radius: 17px; font-size: 13px; font-weight: 500; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.09); } .c ha-icon { --mdc-icon-size: 17px; color: var(--a); } .c .dot { position: relative; width: 8px; height: 8px; margin: 0 2px 0 3px; border-radius: 50%; background: var(--a); } .c .dot::after { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 1.5px solid var(--a); animation: ping 2.8s ease-out infinite; }
      svg path, svg rect, svg circle { fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; } svg .sky { stroke: none; fill: currentColor; opacity: 0.16; } svg .wd { stroke-width: 1.8; animation: wind 2.6s ease-in-out infinite; } svg .w2 { animation-delay: .8s; } .sash path { fill: color-mix(in srgb, currentColor 35%, #14161c); stroke-width: 2; } .sash { transform-origin: 6px 20px; animation: sash 4s ease-in-out infinite; }
      svg .lv { fill: currentColor; stroke: none; animation: low 1.8s ease-in-out infinite; } svg .wa { fill: currentColor; stroke: none; } .dr { transform-origin: 20px 22px; animation: rock 2.2s ease-in-out infinite; } svg .ck { stroke-width: 2.8; stroke-dasharray: 10; animation: ck 5s ease-in-out infinite; }
      /* Meldung: schwebt mittig unter der Begrüßung und ist nur so breit wie ihr Text */
      .note, .line { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; } .r { touch-action: pan-y; } .r .tx { min-width: 0; }
      .note .r { max-width: 100%; min-height: 46px; padding: 6px 17px 6px 8px; border-radius: 23px; display: flex; align-items: center; gap: 10px; background: var(--rh-nav-bg, rgba(34,37,47,0.82)); border: 1px solid rgba(var(--rh-ink, 255,255,255), 0.07); box-shadow: 0 8px 22px rgba(0,0,0,0.28); }
      .note .art { position: relative; flex: none; width: 32px; height: 32px; background: none; --mdc-icon-size: 20px; } .note .art svg { width: 23px; height: 23px; }
      .note .art::before { content: ''; position: absolute; inset: 0; border-radius: 50%; background: color-mix(in srgb, var(--a) 18%, transparent); animation: glow 2.6s ease-in-out infinite; } .note .art > * { position: relative; }
      .note .part .art::after { content: ''; position: absolute; inset: -1px; border-radius: 50%; background: conic-gradient(var(--a) calc(var(--p) * 1%), transparent 0); -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px)); mask: radial-gradient(closest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px)); }
      .note .tx, .line .tx { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 7px; } .note .h, .line .h { max-width: 100%; font-size: 14px; line-height: 18px; } .note .d, .line .d { max-width: 100%; font-size: 13px; line-height: 17px; } .note .d:empty, .line .d:empty { display: none; } .note .v, .line .v { font-size: 14px; color: color-mix(in srgb, var(--a) var(--rh-accent-mix, 85%), rgb(var(--rh-ink, 255,255,255))); } .note .p, .line .p { display: none; }
      /* Statuszeile: nur Text, ganz ohne Kasten */
      .line { flex-direction: column; align-items: center; gap: 2px; } .line .r { max-width: 100%; min-height: 36px; padding: 2px 8px; display: flex; align-items: center; gap: 9px; background: none; border: none; border-radius: 12px; backdrop-filter: none; -webkit-backdrop-filter: none; } .line .art { flex: none; width: 24px; height: 24px; background: none; --mdc-icon-size: 19px; } .line .art svg { width: 22px; height: 22px; }
      .two .tx { flex-direction: column; flex-wrap: nowrap; }
      .undo .d { text-decoration: underline; text-underline-offset: 3px; opacity: 0.9; }
      @keyframes glow { 50% { transform: scale(1.16); opacity: 0.55; } }
      .last .v { color: var(--a); animation: beat 1s ease-in-out infinite; }
      @keyframes wind { 0% { transform: translateX(-5px); opacity: 0; } 50% { opacity: 0.9; } 100% { transform: translateX(7px); opacity: 0; } } @keyframes sash { 0%, 100% { transform: scaleX(1); } 50% { transform: scaleX(0.72); } }
      @keyframes low { 50% { opacity: 0.25; } } @keyframes rock { 0%, 100% { transform: rotate(-24deg); } 50% { transform: rotate(24deg); } } @keyframes ck { 0% { stroke-dashoffset: 10; } 14%, 94% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
      @keyframes ping { 0% { transform: scale(1); opacity: 0.8; } 70%, 100% { transform: scale(2.6); opacity: 0; } } @keyframes beat { 20% { transform: scale(1.09); } 40% { transform: none; } }`, `<div class="list ${['note', 'line'].includes(this._config.look) ? this._config.look : ''}"></div><div class="chips" data-s="chips"></div>`);
    this._q('.list').addEventListener('pointerdown', (e) => this._drag(e)); this._ro?.disconnect(); let w = 0; this._ro = new ResizeObserver(([x]) => { if (x.contentRect.width !== w) { w = x.contentRect.width; this._fit(); } }); this._ro.observe(this._q('.list'));
  },
  _fit() { if (this._config.look !== 'card') this._rows.forEach((e) => { e.classList.remove('two'); const d = e.querySelector('.d'); if (d.textContent && d.offsetTop > e.querySelector('.h').offsetTop + 8) e.classList.add('two'); }); },
  // Zur Seite wischen blendet einen Hinweis aus, bis sich an ihm etwas ändert
  _drag(e) {
    const el = e.target.closest('.r'); if (!el || this._config.swipe === false || !el._sig || e.button) return; const x0 = e.clientX; const y0 = e.clientY; const t0 = Date.now(); let on = false; let dx = 0; this._moved = false;
    const move = (m) => { if (m.pointerId !== e.pointerId) return; dx = m.clientX - x0; if (!on) { if (Math.abs(m.clientY - y0) > 12) { end(m); return; } if (Math.abs(dx) < 10) return; on = true; this._moved = true; el.setPointerCapture?.(e.pointerId); el.style.transition = 'none'; } el.style.transform = `translateX(${dx}px)`; el.style.opacity = Math.max(0.15, 1 - Math.abs(dx) / 260); };
    const end = (m) => {
      if (m.pointerId !== e.pointerId) return; ['pointermove', 'pointerup', 'pointercancel'].forEach((t) => window.removeEventListener(t, t === 'pointermove' ? move : end, true)); if (!on) return; setTimeout(() => { this._moved = false; }, 60);
      const go2 = m.type === 'pointerup' && (Math.abs(dx) > 90 || (Math.abs(dx) > 35 && Math.abs(dx) / (Date.now() - t0) > 0.5)); const from = { transform: el.style.transform, opacity: el.style.opacity }; el.style.transition = ''; el.style.transform = ''; el.style.opacity = '';
      if (!go2) { el.animate([from, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.9,.3,1.2)' }); return; }
      fire(this, 'haptic', 'light'); const a = el.animate([from, { transform: `translateX(${Math.sign(dx) * 420}px)`, opacity: 0 }], { duration: 200, easing: 'ease-in', fill: 'forwards' }); const id = el._id; const sig = el._sig;
      a.onfinish = () => { hintOff.set({ ...hintOff.get(), [id]: sig }); this._undo = id; clearTimeout(this._undoT); this._undoT = setTimeout(() => { this._undo = null; this._update(); }, 5000); this._update(); };
    };
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
  },
  _hidden(rows) {
    if (this.preview || this._config.swipe === false) return rows; const off = hintOff.get(); let n = 0;
    Object.keys(off).forEach((k) => { if (k !== 'bat' && !rows.some((r) => r.id === k)) { delete off[k]; n += 1; } }); if (n) hintOff.set(off); // vorbei, beim nächsten Mal wieder zeigen
    return rows.flatMap((r) => (off[r.id] !== r.sig ? [r] : this._undo === r.id ? [{ id: 'undo', icon: 'mdi:eye-off-outline', title: 'Ausgeblendet', text: 'Rückgängig', color: '#9AA3B8' }] : []));
  },
  _tap(b) {
    if (this._moved) return; if (b.dataset.e === 'undo') { const off = hintOff.get(); delete off[this._undo]; hintOff.set(off); this._undo = null; fire(this, 'haptic', 'light'); this._update(); return; }
    const { l, e } = b.dataset; fire(this, 'haptic', 'light'); if (l) go(l); else if (e) info(this, e);
  },
  // Sammelt alles, was gerade zutrifft: Wichtiges als Zeile, Nebensächliches als Chip
  _collect() {
    const c = this._config; const s = this._hass.states; const rows = []; const chips = []; this._ticks = false;
    const pick = (x) => (typeof x === 'string' ? { entity: x } : x); const name = (id, cut) => String(s[id]?.attributes.friendly_name || id).replace(cut, '').trim();
    const place = (id) => { const e = this._hass.entities?.[id]; const a = e?.area_id || this._hass.devices?.[e?.device_id]?.area_id; return this._hass.areas?.[a]?.name || name(id, /Kontakt|Contact|Tür$/i); };
    (c.timers || []).forEach((t) => {
      const st = s[t.entity]; if (st?.state !== 'active' || !st.attributes.finishes_at) return; const left = Math.ceil((new Date(st.attributes.finishes_at) - Date.now()) / 1000); if (left <= 0) return; this._ticks = true;
      const total = String(st.attributes.duration || '').split(':').reduce((a, x) => a * 60 + Number(x), 0) || left; const H = Math.floor(left / 3600); const M = Math.floor(left / 60) % 60; const S = String(left % 60).padStart(2, '0');
      rows.push({ id: t.entity, icon: t.icon || st.attributes.icon || 'mdi:timer-sand', title: t.name || name(t.entity), text: `Um ${clock(st.attributes.finishes_at)} Uhr`, value: H ? `${H}:${String(M).padStart(2, '0')}:${S}` : `${M}:${S}`, part: left / total, color: t.color || '#FFB547', last: left <= 10, sig: st.attributes.finishes_at });
    });
    const open = (c.windows || []).map(pick).filter((w) => s[w.entity]?.state === 'on');
const isDoor = (w) => ['door', 'garage_door', 'opening'].includes(s[w.entity].attributes.device_class);
    [['win', 'window', 'Fenster', 'Fenster', open.filter((w) => !isDoor(w))], ['door', 'door', 'Tür', 'Türen', open.filter(isDoor)]].forEach(([id, art, one, many, l]) => {
      if (l.length) rows.push({ id, art, title: l.length === 1 ? `${one} offen` : `${l.length} ${many} offen`, text: [...l.map((w) => w.name || place(w.entity)), l.length === 1 && hintAgo(s[l[0].entity].last_changed)].filter(Boolean).join(' · '), sig: l.map((w) => w.entity).join(), color: '#FF9F43', link: c.window_link, entity: l[0].entity });
    });
    const wa = s[c.washer]; const ws = wa?.state;
    if (ws === 'finished') rows.push({ id: 'wash', art: 'done', title: 'Wäsche ist fertig', text: 'Waschmaschine ausräumen', color: '#4ADE80', link: c.washer_link, entity: c.washer, sig: ws });
    else if (['actionrequired', 'error'].includes(ws)) rows.push({ id: 'wash', art: 'wash', title: 'Waschmaschine wartet', text: ws === 'error' ? 'Sie meldet einen Fehler' : 'Sie braucht deine Hilfe', color: '#FF5A5F', link: c.washer_link, entity: c.washer, sig: ws });
    else if (['run', 'pause'].includes(ws)) {
      const p = parseFloat(s[c.washer_progress]?.state); const end = s[c.washer_end]; const ok = !bad(end) && !Number.isNaN(Date.parse(end.state));
      rows.push({ id: 'wash', art: 'wash', title: ws === 'pause' ? 'Wäsche pausiert' : 'Wäsche läuft', text: ok ? `Fertig um ${clock(end.state)} Uhr` : 'Waschmaschine', value: p >= 0 ? `${Math.round(p)} %` : '', part: p >= 0 ? p / 100 : null, color: '#7FD4FF', link: c.washer_link, entity: c.washer, sig: ws });
    }
    if (c.batteries) {
      const low = Object.keys(s).filter((id) => /^binary_sensor\..*_battery_plus_low$/.test(id) && s[id].state === 'on');
      if (low.length) rows.push({ id: 'bat', art: 'battery', title: low.length === 1 ? 'Batterie fast leer' : `${low.length} Batterien fast leer`, text: low.map((id) => name(id, /(Batterie fast leer|Battery\+? low)$/i)).join(' · '), color: '#FF5A5F', link: c.battery_link, entity: low[0], sig: low.join() });
    }
    (c.custom || []).forEach((x, i) => { const st = s[x.entity]; if (!st || st.state !== String(x.state || 'on')) return; rows.push({ id: `c${i}`, icon: x.icon || st.attributes.icon || 'mdi:information-outline', title: x.title || name(x.entity), text: x.text || '', color: x.color || '#7C9CFF', link: x.link, entity: x.entity, sig: st.state }); });
    const al = s[c.alarm]; if (!bad(al) && new Date(al.state) > Date.now()) { const d = new Date(al.state); const near = d - Date.now() < 864e5; chips.push({ icon: 'mdi:alarm', text: `Wecker ${near ? '' : `${d.toLocaleDateString('de-DE', { weekday: 'short' })} `}${clock(d)}`, color: '#FF7AB6', entity: c.alarm }); }
    if (s[c.presence]?.state === 'on') chips.push({ dot: true, text: c.presence_text || 'Jemand im Zimmer', color: '#4ADE80', entity: c.presence });
    if (!rows.length && !chips.length && this.preview) rows.push({ id: 'win', art: 'window', title: 'Beispiel: Fenster offen', text: 'Ohne Hinweise ist die Karte unsichtbar', color: '#FF9F43' });
    return { rows, chips };
  },
  _update() {
    if (!this._hass || !this._rows) return; const all = this._collect(); const { chips } = all; const rows = this._hidden(all.rows); const none = !rows.length && !chips.length;
    if (this.hidden !== none) { this.hidden = none; fire(this, 'card-visibility-changed', { value: !none }); }
    const list = this._q('.list'); const anim = this._config.animate !== false && !matchMedia('(prefers-reduced-motion: reduce)').matches && list.children.length;
    const old = anim && new Map([...this._rows].map(([k, e]) => [k, e.getBoundingClientRect()]));
    const ids = rows.map((r) => r.id); let moved = false;
    this._rows.forEach((e, k) => { if (!ids.includes(k)) { e.remove(); this._rows.delete(k); moved = true; } });
    rows.forEach((r, i) => {
      let e = this._rows.get(r.id);
      if (!e) { e = document.createElement('div'); e.className = 'r'; e.setAttribute('role', 'button'); e.tabIndex = 0; e.innerHTML = '<div class="art" aria-hidden="true"></div><div class="tx"><div class="h"></div><div class="d"></div></div><div class="v"></div><div class="p"><i></i></div>'; this._rows.set(r.id, e); moved = true; }
      if (list.children[i] !== e) list.insertBefore(e, list.children[i] || null);
      const set = (q, v) => { const n = e.querySelector(q); if (n.textContent !== v) n.textContent = v; }; e.dataset.a = 'row'; e.dataset.l = r.link || ''; e.dataset.e = r.entity || r.id;
      e._id = r.id; e._sig = r.sig; e.classList.toggle('undo', r.id === 'undo'); e.classList.toggle('part', r.part != null); if (r.part != null) e.style.setProperty('--p', Math.max(0, Math.min(1, r.part)) * 100); e.style.setProperty('--a', r.color); const art = r.art || r.icon; if (e._art !== art) { e._art = art; e.querySelector('.art').innerHTML = r.art ? ART[r.art] : `<ha-icon icon="${esc(r.icon)}"></ha-icon>`; }
      set('.h', r.title); set('.d', r.text || ''); set('.v', r.value || ''); e.classList.toggle('last', !!r.last); const p = e.querySelector('.p'); p.hidden = r.part == null; if (r.part != null) p.firstChild.style.transform = `scaleX(${Math.max(0, Math.min(1, r.part)).toFixed(4)})`;
    });
    // Passt es nicht in eine Zeile, stehen die Texte untereinander und die Meldung bleibt schmal
    this._fit();
    if (anim && moved) this._rows.forEach((e, k) => { const a = old.get(k); const b = e.getBoundingClientRect(); if (!a) e.animate([{ opacity: 0, transform: this._config.look === 'card' ? 'translateY(8px)' : 'translateY(-16px) scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.3,1)' }); else if (a.top !== b.top || a.left !== b.left) e.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2,.8,.3,1)' }); });
    this._put('chips', chips.map((x) => `<button class="c" data-a="chip" data-e="${esc(x.entity)}" style="--a:${esc(x.color)}">${x.dot ? '<span class="dot"></span>' : `<ha-icon icon="${esc(x.icon)}"></ha-icon>`}${esc(x.text)}</button>`).join(''));
  },
  getCardSize() { return 2; },
};
const hintSchema = () => [
  { name: 'look', label: 'Aussehen', selector: { select: { mode: 'dropdown', options: [{ value: 'note', label: 'Meldung (schwebt, so breit wie der Text)' }, { value: 'line', label: 'Statuszeile (nur Text)' }, { value: 'card', label: 'Karte (volle Breite)' }] } } },
  { name: 'swipe', label: 'Zur Seite wischen blendet aus', help: 'Der Hinweis kommt wieder, sobald sich etwas ändert.', selector: sel.bool },
  { name: 'windows', label: 'Fenster und Türen', help: 'Offene erscheinen mit dem Namen ihres Raums. Eigener Text: im YAML als {entity, name}.', selector: { entity: { multiple: true, filter: { domain: 'binary_sensor' } } } },
  { name: 'batteries', label: 'Fast leere Batterien zeigen', help: 'Findet alle Geräte aus Battery Notes selbst.', selector: sel.bool },
  { name: 'timers', label: 'Laufende Timer', selector: sel.list({ entity: { label: 'Timer', required: true, selector: sel.ent('timer') }, name: { label: 'Text, z. B. Licht geht aus', selector: sel.text }, icon: { label: 'Icon', selector: sel.icon }, color: { label: 'Farbe', selector: sel.color } }, 'entity', 'name') },
  more([{ name: 'washer', label: 'Betriebszustand', selector: sel.ent('sensor') }, { name: 'washer_progress', label: 'Fortschritt in Prozent', selector: sel.ent('sensor') }, { name: 'washer_end', label: 'Endzeit', selector: sel.ent('sensor') }], 'Waschmaschine', 'w'),
  more([{ name: 'alarm', label: 'Nächster Wecker', selector: sel.ent('sensor', { device_class: 'timestamp' }) }, { name: 'presence', label: 'Anwesenheit', selector: sel.ent('binary_sensor') }, { name: 'presence_text', label: 'Text bei Anwesenheit', selector: sel.text }], 'Kleine Infos darunter', 'i'),
  { name: 'custom', label: 'Eigene Hinweise', selector: sel.list({ entity: { label: 'Entität', required: true, selector: { entity: {} } }, state: { label: 'Zeigen bei Zustand (Standard: on)', selector: sel.text }, title: { label: 'Überschrift', selector: sel.text }, text: { label: 'Text darunter', selector: sel.text }, icon: { label: 'Icon', selector: sel.icon }, color: { label: 'Farbe', selector: sel.color }, link: { label: 'Antippen öffnet, z. B. #update', selector: sel.text } }, 'title', 'entity') },
  more([{ name: 'window_link', label: 'Fenster antippen öffnet', selector: sel.text }, { name: 'battery_link', label: 'Batterie antippen öffnet', selector: sel.text }, { name: 'washer_link', label: 'Wäsche antippen öffnet', selector: sel.text }, { name: 'animate', label: 'Animationen', selector: sel.bool }]),
  { type: 'constant', name: 'hinweis', label: 'Die Karte ist nur sichtbar, wenn es etwas zu zeigen gibt.' },
];
register('rasphome-hints', 'RaspHome Hinweise', 'Zeigt nur, was gerade wichtig ist: Fenster, Batterien, Wäsche, Timer und Wecker.', make('rasphome-hints', HINTS, hintSchema, (h) => ({ windows: Object.keys(h?.states || {}).filter((x) => x.startsWith('binary_sensor.') && h.states[x].attributes.device_class === 'window').slice(0, 5) })), VERSION);

// ==================================================================== 2) Termine
const KINDS = {
  event: { label: 'Termine', color: '#30D5C8', art: '<svg viewBox="0 0 84 84"><rect class="pp" x="14" y="16" width="56" height="54" rx="9"></rect><path class="hd" d="M14 32 V25 Q14 16 23 16 H61 Q70 16 70 25 V32 Z"></path><path class="rg" d="M28 11 V21 M56 11 V21"></path><text x="42" y="60" class="dy"></text><g class="lf"><path d="M14 32 H70 V61 Q70 70 61 70 H23 Q14 70 14 61 Z"></path></g></svg>' },
  birthday: { label: 'Geburtstage', color: '#FF7AB6', art: '<svg viewBox="0 0 84 84"><g class="fl"><path d="M27 27 q-4 -6 0 -11 q4 5 0 11"></path><path d="M42 23 q-4 -6 0 -11 q4 5 0 11"></path><path d="M57 27 q-4 -6 0 -11 q4 5 0 11"></path></g><path class="cd" d="M27 41 V30 M42 41 V26 M57 41 V30"></path><path class="ck1" d="M17 49 Q17 40 26 40 H58 Q67 40 67 49 V70 H17 Z"></path><path class="ck2" d="M17 49 Q17 40 26 40 H58 Q67 40 67 49 V52 q-4 7 -8.3 0 q-4 7 -8.3 0 q-4 7 -8.4 0 q-4 7 -8.4 0 q-4 7 -8.3 0 q-4 7 -8.3 0 Z"></path><path class="pl" d="M11 72 H73"></path></svg>' },
  holiday: { label: 'Ferien', color: '#FFB547', art: '<svg viewBox="0 0 84 84"><circle class="sun" cx="58" cy="25" r="10"></circle><g class="ry"><path d="M58 8 V11 M58 39 V42 M41 25 H44 M72 25 H75 M46 13 L48 15 M70 13 L68 15 M46 37 L48 35 M70 37 L68 35"></path></g><g class="pa"><path class="tr" d="M33 70 Q29 50 37 34"></path><path class="le" d="M37 34 Q24 24 13 33 Q26 31 37 34 Q46 25 57 34 Q46 32 37 34 Q28 34 21 47 Q31 38 37 34 Q46 39 48 50 Q43 39 37 34"></path></g><path class="se" d="M4 73 q6 -5 12 0 t12 0 t12 0 t12 0 t12 0 t12 0"></path></svg>' },
};
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const EVENTS = {
  _def: () => ({ show_seconds: true, show_next: true, animate: true }),
  _check(c) { if (!Array.isArray(c.calendars) || !c.calendars.length) throw new Error('Bitte mindestens einen Kalender auswählen'); },
  _on() { clearInterval(this._t); this._t = setInterval(() => this._tick(), 1000); if (this._hass) this._fetch(); }, _off() { clearInterval(this._t); },
  _cals() { return this._config.calendars.map((x) => (typeof x === 'string' ? { entity: x } : x)); },
  _build() {
    this._ev = this._ev || {}; this._key = null;
    this._shell(`
      ha-card { padding: 0; background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; overflow: visible; display: grid; gap: 14px; }
      .e { position: relative; overflow: hidden; min-height: 148px; padding: 18px 18px 16px; border-radius: 26px; background: linear-gradient(120deg, color-mix(in srgb, var(--a) 24%, transparent), rgba(255,255,255,0.06) 75%); border: 1px solid color-mix(in srgb, var(--a) 28%, transparent); }
      .art { position: absolute; right: 12px; top: 12px; width: 84px; height: 84px; color: var(--a); } .art svg { width: 100%; height: 100%; overflow: visible; }
      .k { font-size: 12px; font-weight: 500; opacity: 0.7; } .n { margin: 2px 92px 0 0; font-size: 19px; line-height: 1.25; font-weight: 650; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; } .w { font-size: 13px; opacity: 0.7; margin: 3px 92px 0 0; }
      .cnt { display: flex; gap: 18px; margin-top: 14px; } .cnt[hidden] { display: none; } .u { min-width: 38px; } .u b { display: block; height: 36px; overflow: hidden; font-size: 32px; line-height: 36px; font-weight: 700; letter-spacing: -0.5px; font-variant-numeric: tabular-nums; } .u span { font-size: 11.5px; opacity: 0.65; } .u b i { display: inline-block; font-style: normal; }
      .now { margin-top: 12px; font-size: 26px; font-weight: 700; } .now[hidden] { display: none; } .bar { height: 5px; margin-top: 12px; border-radius: 5px; background: rgba(255,255,255,0.12); overflow: hidden; } .bar[hidden] { display: none; } .bar i { display: block; height: 100%; border-radius: 5px; background: var(--a); transform-origin: 0 0; }
      .nx { margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.09); font-size: 12.5px; opacity: 0.75; } .nx:empty { display: none; }
      svg path, svg rect, svg circle { fill: none; stroke: currentColor; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round; } svg .pp { fill: rgba(255,255,255,0.10); stroke: none; } svg .hd { fill: currentColor; stroke: none; } svg .rg { stroke: #fff; stroke-width: 3.4; } .dy { fill: #fff; font: 700 24px Roboto, sans-serif; text-anchor: middle; } .lf path { fill: color-mix(in srgb, currentColor 30%, #232734); stroke: none; }   .lf { opacity: 0; transform-origin: 42px 32px; animation: leaf 7s ease-in infinite; }
      svg .ck1 { fill: color-mix(in srgb, currentColor 45%, #232734); stroke: none; } svg .ck2 { fill: #fff; stroke: none; opacity: 0.92; } svg .cd { stroke: #fff; stroke-width: 4.4; opacity: 0.85; } svg .pl { stroke: rgba(255,255,255,0.5); } .fl path { fill: #ffcf5c; stroke: none; transform-box: fill-box; transform-origin: 50% 100%; animation: flame 1.3s ease-in-out infinite alternate; } .fl path:nth-child(2) { animation-delay: -.5s; } .fl path:nth-child(3) { animation-delay: -.9s; }
      svg .sun { fill: currentColor; stroke: none; } .ry { transform-origin: 58px 25px; animation: spin 36s linear infinite; } svg .tr { stroke: #c89a6a; stroke-width: 4.5; } svg .le { fill: #4ADE80; stroke: #4ADE80; stroke-width: 1.4; } .pa { transform-origin: 33px 70px; animation: sway 5s ease-in-out infinite; } svg .se { stroke: #7FD4FF; animation: sea 3.6s ease-in-out infinite; }
      @keyframes leaf { 0%, 80% { transform: none; opacity: 0; } 84% { transform: none; opacity: 1; } 96% { transform: scaleY(-0.35); opacity: 0.9; } 100% { transform: scaleY(-0.4); opacity: 0; } } @keyframes flame { from { transform: scale(0.86, 0.82) rotate(-4deg); } to { transform: scale(1.05, 1.12) rotate(4deg); } } @keyframes spin { to { transform: rotate(360deg); } } @keyframes sway { 50% { transform: rotate(4deg); } } @keyframes sea { 50% { transform: translateX(6px); } }`,
    this._cals().map((x, i) => { const k = KINDS[x.kind] || KINDS.event; return `<div class="e" data-a="open" data-e="${esc(x.entity)}" role="button" tabindex="0" style="--a:${esc(x.color || k.color)}"><div class="art" aria-hidden="true">${k.art}</div><div class="k">${esc(x.name || k.label)}</div><div class="n"></div><div class="w"></div><div class="cnt" data-i="${i}">${['Tage', 'Std.', 'Min.', ...(this._config.show_seconds ? ['Sek.'] : [])].map((u) => `<div class="u"><b></b><span>${u}</span></div>`).join('')}</div><div class="now" hidden></div><div class="bar" hidden><i></i></div><div class="nx"></div></div>`; }).join(''));
  },
  _tap(b) { info(this, b.dataset.e); },
  _update() { const k = this._cals().map((x) => { const s = this._hass.states[x.entity]; return `${s?.state}${s?.attributes.message}${s?.attributes.start_time}`; }).join('|'); if (k !== this._key) { this._key = k; this._fetch(); this._tick(); } else if (Date.now() - (this._at || 0) > 36e5) this._fetch(); },
  // Alle Termine des nächsten Jahres holen, damit nach einem laufenden Termin auch der nächste bekannt ist
  async _fetch() {
    if (!this._hass?.callApi || this._busy) return; this._busy = true; this._at = Date.now(); const a = new Date(); const b = new Date(Date.now() + 370 * 864e5); const day = (x) => (x?.dateTime ? new Date(x.dateTime) : x?.date ? new Date(`${x.date}T00:00:00`) : new Date(x));
    await Promise.all(this._cals().map(async (x) => { try { const l = await this._hass.callApi('GET', `calendars/${x.entity}?start=${encodeURIComponent(a.toISOString())}&end=${encodeURIComponent(b.toISOString())}`); this._ev[x.entity] = l.map((e) => ({ t: e.summary, s: day(e.start), e: day(e.end), d: !e.start?.dateTime })).sort((p, q) => p.s - q.s); } catch (err) { /* dann zählt der Stand der Entität */ } }));
    this._busy = false; this._tick();
  },
  _tick() {
    if (!this._hass || !this.shadowRoot || this.hasAttribute('rh-idle')) return; const now = Date.now(); const today = midnight(new Date());
    this.shadowRoot.querySelectorAll('.e').forEach((el, i) => {
      const x = this._cals()[i]; const st = this._hass.states[x.entity]; const A = st?.attributes || {}; const q = (s) => el.querySelector(s); const set = (s, v) => { const n = q(s); if (n.textContent !== v) n.textContent = v; };
      const p = (v) => new Date(String(v).replace(' ', 'T')); let l = this._ev[x.entity]; if (!l?.length && A.start_time) l = [{ t: A.message, s: p(A.start_time), e: p(A.end_time), d: A.all_day }]; l = (l || []).filter((e) => e.e > now); const ev = l[0];
      const days = (d) => Math.round((midnight(d) - today) / 864e5); const inD = (d) => { const n = days(d); return n <= 0 ? 'heute' : n === 1 ? 'morgen' : `in ${n} Tagen`; };
      const when = (e) => `${e.s.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })}${e.d ? '' : `, ${clock(e.s)} Uhr`}`;
      if (!ev) { set('.n', st ? 'Nichts geplant' : 'Kalender nicht erreichbar'); set('.w', ''); q('.cnt').hidden = true; q('.now').hidden = true; q('.bar').hidden = true; set('.nx', ''); return; }
      const run = ev.s <= now; set('.n', ev.t || 'Termin'); const lastDay = ev.d ? new Date(ev.e - 1) : ev.e; const long = ev.e - ev.s > 864e5 * 1.5;
      set('.w', run && long ? `Bis ${lastDay.toLocaleDateString('de-DE', { weekday: 'short', day: 'numeric', month: 'long' })}` : when(ev)); const dy = q('.dy'); if (dy) { const v = String(ev.s.getDate()); if (dy.textContent !== v) dy.textContent = v; }
      q('.cnt').hidden = run; q('.now').hidden = !run; q('.bar').hidden = !(run && long);
      if (run) { const n = days(lastDay); set('.now', !long ? (x.kind === 'birthday' ? 'Heute!' : ev.d ? 'Heute' : `Läuft bis ${clock(ev.e)}`) : n <= 0 ? 'Letzter Tag' : n === 1 ? 'Noch bis morgen' : `Noch ${n} Tage`); q('.bar i').style.transform = `scaleX(${Math.min(1, (now - ev.s) / (ev.e - ev.s)).toFixed(4)})`; } else {
        const s = Math.max(0, Math.floor((ev.s - now) / 1000)); const v = [Math.floor(s / 86400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60];
        el.querySelectorAll('.u b').forEach((b, j) => this._roll(b, j ? String(v[j]).padStart(2, '0') : String(v[j])));
      }
      const nx = this._config.show_next && l.find((e) => e !== ev && e.t !== ev.t && e.s > now); set('.nx', nx ? `Danach: ${nx.t}, ${inD(nx.s)}` : '');
    });
  },
  // Nur Ziffern, die sich ändern, rollen nach oben
  _roll(b, t) {
    if (b._t === t) return; const old = b._t; b._t = t; if (b.children.length !== t.length) { b.innerHTML = [...t].map((c) => `<i>${c}</i>`).join(''); return; } const calm = !old || this._config.animate === false || this.hasAttribute('rh-idle') || matchMedia('(prefers-reduced-motion: reduce)').matches;
    [...t].forEach((c, i) => { if (old && old[i] === c) return; const e = b.children[i]; e.textContent = c; if (!calm) e.animate([{ transform: 'translateY(55%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.8,.3,1)' }); });
  },
};
const eventSchema = () => [
  { name: 'calendars', label: 'Kalender', required: true, selector: sel.list({ entity: { label: 'Kalender', required: true, selector: sel.ent('calendar') }, kind: { label: 'Darstellung', selector: { select: { mode: 'dropdown', options: Object.entries(KINDS).map(([value, k]) => ({ value, label: k.label })) } } }, name: { label: 'Text darüber (optional)', selector: sel.text }, color: { label: 'Farbe', selector: sel.color } }, 'entity', 'kind') },
  { name: 'show_seconds', label: 'Sekunden zeigen', selector: sel.bool }, { name: 'show_next', label: 'Zeigen, was danach kommt', selector: sel.bool }, { name: 'animate', label: 'Animationen', selector: sel.bool },
];
register('rasphome-events', 'RaspHome Termine', 'Countdown bis zum nächsten Termin, Geburtstag oder zu den Ferien.', make('rasphome-events', EVENTS, eventSchema, (h) => ({ calendars: [{ entity: Object.keys(h?.states || {}).find((x) => x.startsWith('calendar.')) || 'calendar.beispiel', kind: 'event' }] })), VERSION);

// ==================================================================== 3) Fernseher
const hm = (ms) => { const m = Math.round(ms / 60000); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
const actIcon = (n) => (/dvd|blu/i.test(n) ? 'mdi:disc-player' : /server|media/i.test(n) ? 'mdi:server-network' : /sat/i.test(n) ? 'mdi:satellite-uplink' : /musik|music|radio/i.test(n) ? 'mdi:music' : /spiel|game|play/i.test(n) ? 'mdi:gamepad-variant' : 'mdi:television-classic');
const TV = {
  _def: () => ({ days: 7, show_activities: true, show_history: true, animate: true }), _check(c) { if (!c.entity) throw new Error('Bitte eine Fernbedienung auswählen'); },
  _on() { clearInterval(this._t); this._t = setInterval(() => { this._load(); }, 300000); if (this._hass) this._load(); }, _off() { clearInterval(this._t); clearTimeout(this._w); },
  _build() {
    this._shell(`
      ha-card { padding: 4px; background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; --a: #A78BFA; }
      .tv { position: relative; display: block; width: min(100%, 330px); margin: 0 auto; padding: 6px 6px 22px; } .set { position: relative; aspect-ratio: 16 / 9; border-radius: 14px; padding: 7px; background: #20232c; box-shadow: 0 0 0 1px rgba(255,255,255,0.14), 0 14px 30px rgba(0,0,0,0.35); }
      .scr { position: relative; height: 100%; border-radius: 8px; overflow: hidden; background: #0c0d12; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 3px; } .pic { position: absolute; inset: -30%; opacity: 0; transition: opacity .9s; background: radial-gradient(40% 50% at 30% 35%, #5b6cff, transparent), radial-gradient(42% 48% at 72% 40%, #c05bd8, transparent), radial-gradient(50% 45% at 50% 78%, #1f9fc4, transparent); animation: drift 16s ease-in-out infinite alternate; } .on .pic { opacity: 0.7; }
      .line { position: absolute; left: 6%; right: 6%; top: 50%; height: 2px; border-radius: 2px; background: #fff; opacity: 0; } .boot .line { animation: boot .6s ease-out; }
      .scr ha-icon { position: relative; --mdc-icon-size: 34px; opacity: 0.35; transition: opacity .6s; } .on .scr ha-icon { opacity: 1; } .scr b { position: relative; font-size: 17px; font-weight: 650; } .scr span { position: relative; font-size: 12.5px; opacity: 0.7; }
      .led { position: absolute; left: 50%; bottom: 1.5px; width: 4px; height: 4px; margin-left: -2px; border-radius: 50%; background: #FF5A5F; } .on .led { background: #4ADE80; } .foot { position: absolute; left: 32%; right: 32%; bottom: 12px; height: 4px; border-radius: 0 0 6px 6px; background: #343946; } .wall { position: absolute; left: 4%; right: 4%; bottom: 0; height: 12px; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--a) 60%, transparent), transparent); opacity: 0; transition: opacity 1s; } .on .wall { opacity: 1; }
      .pw { width: 100%; min-height: 50px; margin-top: 14px; border-radius: 22px; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 15px; font-weight: 600; background: rgba(255,255,255,0.10); transition: background .3s, transform .12s; } .pw:active, .ac:active { transform: scale(0.98); } .pw.go { background: var(--a); color: #1b1b1f; } .pw ha-icon { --mdc-icon-size: 21px; }
      .acs { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; margin-top: 14px; } .ac { display: flex; align-items: center; gap: 10px; min-height: 50px; padding: 7px 12px 7px 8px; border-radius: 18px; background: rgba(255,255,255,0.08); font-size: 13.5px; font-weight: 500; transition: background .3s, transform .12s; } .ac span { width: 34px; height: 34px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); --mdc-icon-size: 19px; transition: background .3s, color .3s; } .ac.is { background: color-mix(in srgb, var(--a) 20%, transparent); } .ac.is span { background: var(--a); color: #1b1b1f; } .ac.wait span { animation: blink 1s ease-in-out infinite; }
      .hd { display: flex; justify-content: space-between; align-items: baseline; margin: 20px 4px 8px; font-size: 13px; } .hd b { font-size: 16px; font-weight: 650; } .hd span { opacity: 0.65; } .cols { display: flex; gap: 8px; height: 92px; } .col { flex: 1; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 5px; font-size: 11px; } .col u { text-decoration: none; opacity: 0.6; } .col i { display: block; width: 100%; max-width: 34px; border-radius: 7px; background: rgba(255,255,255,0.20); transform-origin: 50% 100%; } .col.td i { background: var(--a); } .col.td u { opacity: 1; font-weight: 600; } .new .col i { animation: grow .7s cubic-bezier(.2,.8,.3,1) both; animation-delay: calc(var(--n) * 45ms); }
      @keyframes drift { from { transform: translate(-6%, -4%) rotate(0); } to { transform: translate(6%, 5%) rotate(14deg); } } @keyframes boot { 0% { transform: scaleX(0); opacity: 1; } 50% { transform: scaleX(1); opacity: 1; } 100% { transform: scaleX(1); opacity: 0; } } @keyframes blink { 50% { opacity: 0.35; } } @keyframes grow { from { transform: scaleY(0); } }`,
    '<div class="tv" aria-hidden="true"><div class="wall"></div><div class="foot"></div><div class="set"><div class="scr"><div class="pic"></div><i class="line"></i><ha-icon></ha-icon><b></b><span></span></div><i class="led"></i></div></div><div data-s="btn"></div><div class="acs" data-s="acts"></div><div data-s="hist"></div>');
    if (this._hass) this._load();
  },
  _tap(b) {
    fire(this, 'haptic', 'light'); const c = this._config; const st = this._hass.states[c.entity]; const { a, v } = b.dataset; if (bad(st)) return; const on = st.state === 'on'; const call = (s, d) => this._hass.callService('remote', s, { entity_id: c.entity, ...d });
    if (a === 'pw') { if (on) call('turn_off'); else { const act = c.default_activity || st.attributes.last_activity; this._wait(act || '…'); call('turn_on', act ? { activity: act } : {}); } }
    if (a === 'act' && !(on && st.attributes.current_activity === v)) { this._wait(v); call('turn_on', { activity: v }); }
  },
  _wait(v) { this._goal = v; clearTimeout(this._w); this._w = setTimeout(() => { this._goal = null; this._update(); }, 25000); this._update(); },
  _update() {
    if (!this._hass || !this._q('.scr')) return; const c = this._config; const st = this._hass.states[c.entity]; const A = st?.attributes || {}; const gone = bad(st); const on = st?.state === 'on'; const card = this._q('ha-card'); const cur = on ? A.current_activity : null;
    if (this._goal && on && cur === this._goal) { this._goal = null; clearTimeout(this._w); } const wait = this._goal || A.activity_starting || null;
    if (this._was === false && on) { card.classList.add('boot'); setTimeout(() => card.classList.remove('boot'), 700); } if (this._was != null && this._was !== on) this._load(true); this._was = on;
    card.classList.toggle('on', on); const T = (q, v) => { const n = this._q(q); if (n.textContent !== v) n.textContent = v; }; const ic = this._q('.scr ha-icon'); const I = on ? actIcon(cur || '') : 'mdi:television'; if (ic.getAttribute('icon') !== I) ic.setAttribute('icon', I);
    T('.scr b', gone ? 'Nicht erreichbar' : wait ? 'Startet …' : on ? cur || 'An' : 'Aus'); T('.scr span', wait && !gone ? wait : on ? `Seit ${clock(st.last_changed)} Uhr` : gone ? '' : c.name || '');
    const def = c.default_activity || A.last_activity; this._put('btn', gone ? '' : `<button class="pw ${on ? '' : 'go'}" data-a="pw"><ha-icon icon="mdi:power"></ha-icon>${on ? 'Ausschalten' : `Einschalten${def ? ` mit ${esc(def)}` : ''}`}</button>`);
    this._put('acts', !gone && c.show_activities ? (A.activity_list || []).map((x) => `<button class="ac ${x === cur && !wait ? 'is' : ''} ${x === wait ? 'wait' : ''}" data-a="act" data-v="${esc(x)}" aria-pressed="${x === cur}"><span><ha-icon icon="${actIcon(x)}"></ha-icon></span>${esc(x)}</button>`).join('') : ''); if (!this._asked) this._load();
  },
  async _load(force) {
    const c = this._config; if (!c?.show_history || !this._hass?.callWS || (!force && Date.now() - (this._asked || 0) < 240000)) return; this._asked = Date.now(); const n = Math.max(2, Number(c.days) || 7); const from = midnight(new Date()); from.setDate(from.getDate() - n + 1);
    try {
      const r = await this._hass.callWS({ type: 'history/history_during_period', start_time: from.toISOString(), entity_ids: [c.entity], minimal_response: true, no_attributes: true, significant_changes_only: false }); const l = r[c.entity] || []; if (!l.length) return;
      const D = Array.from({ length: n }, (_, i) => { const a = new Date(from); a.setDate(a.getDate() + i); const b = new Date(a); b.setDate(b.getDate() + 1); return { a, b, on: 0, known: 0 }; }); const now = Date.now();
      l.forEach((x, i) => { const s = Math.max(+from, (x.lc ?? x.lu) * 1000); const e = l[i + 1] ? (l[i + 1].lc ?? l[i + 1].lu) * 1000 : now; D.forEach((d) => { const t = Math.min(e, +d.b, now) - Math.max(s, +d.a); if (t > 0) { if (x.s === 'on') d.on += t; d.known += t; } }); });
      const full = D.slice(0, -1).filter((d) => d.known > 432e5); const avg = full.length ? full.reduce((a, d) => a + d.on, 0) / full.length : null; const max = Math.max(36e5, ...D.map((d) => d.on));
      const first = !this._html.hist; this._put('hist', `<div class="hd"><b>Heute ${hm(D[n - 1].on)}</b><span>${avg == null ? '' : `Ø ${hm(avg)} am Tag`}</span></div><div class="cols ${first ? 'new' : ''}">${D.map((d, i) => `<div class="col ${i === n - 1 ? 'td' : ''}" style="--n:${i}"><u>${d.on >= 36e5 ? `${Math.round(d.on / 36e5)} h` : d.on > 6e4 ? `${Math.round(d.on / 6e4)} m` : ''}</u><i style="height:${Math.max(3, (d.on / max) * 58).toFixed(1)}px"></i><u>${d.a.toLocaleDateString('de-DE', { weekday: 'short' }).replace('.', '')}</u></div>`).join('')}</div>`);
    } catch (e) { /* ohne Verlauf bleibt der Rest nutzbar */ }
  },
};
const tvSchema = () => [
  { name: 'entity', label: 'Fernbedienung', help: 'Eine Harmony-Fernbedienung mit Aktivitäten.', required: true, selector: sel.ent('remote') }, { name: 'name', label: 'Name (optional)', selector: sel.text },
  { name: 'default_activity', label: 'Einschalten startet', help: 'Name der Aktivität. Leer lassen für die zuletzt benutzte.', selector: sel.text },
  { name: 'show_activities', label: 'Aktivitäten zeigen', selector: sel.bool }, { name: 'show_history', label: 'Laufzeit zeigen', selector: sel.bool }, more([{ name: 'days', label: 'Tage im Verlauf', selector: sel.num(3, 10, 1) }, { name: 'animate', label: 'Animationen', selector: sel.bool }]),
];
register('rasphome-tv', 'RaspHome Fernseher', 'Fernseher über eine Harmony-Fernbedienung mit Aktivitäten und Laufzeit.', make('rasphome-tv', TV, tvSchema, (h) => ({ entity: Object.keys(h?.states || {}).find((x) => x.startsWith('remote.')) || 'remote.beispiel' })), VERSION);
console.info(`%c RASPHOME-ALLTAG %c ${VERSION} `, 'background:#FFB547;color:#14161c', '');
