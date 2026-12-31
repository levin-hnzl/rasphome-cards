// RaspHome Umgebung – drei Karten: Pollen, Blitze und DNS-Schutz
// 1) custom:rasphome-pollen      Pollenflug (DWD): entities: [sensor.pollenflug_…] oder leer für alle, min, show_all, name
// 2) custom:rasphome-lightning   Blitz-Radar: counter, distance, azimuth, zone, radius (km), period (Minuten), name, hide_empty,
//                                show_radar, show_map (Landkarte, nur wenn es Blitze gab), map_position: bottom | top, map_height (Pixel), map_theme: auto | dark | light
// 3) custom:rasphome-dns         AdGuard Home: device (oder leer), show_switches, name
const VERSION = '1.1.0';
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
const HEAD = '.hd { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; } .hd b { font-size: 16px; font-weight: 650; } .hd span { font-size: 12.5px; opacity: 0.65; }';

// ==================================================================== 1) Pollen
const PNAME = { graeser: 'Gräser', beifuss: 'Beifuß' };
const PLEVEL = (v) => (v <= 0 ? 'keine' : v <= 0.5 ? 'keine bis gering' : v <= 1 ? 'gering' : v <= 1.5 ? 'gering bis mittel' : v <= 2 ? 'mittel' : v <= 2.5 ? 'mittel bis hoch' : 'hoch');
const PCOL = (v) => (v <= 0 ? '#7f8796' : v <= 1 ? '#4ADE80' : v <= 1.5 ? '#FFE55A' : v <= 2 ? '#FFB547' : v <= 2.5 ? '#FF7A45' : '#FF5A5F');
const FLOWER = (x, h, c, k) => `<g class="fw" style="animation-delay:-${k * 1.3}s;transform-origin:${x}px 86px"><path class="st" d="M${x} 86 Q${x - 3} ${86 - h / 2} ${x} ${86 - h}"></path><path class="bl" d="M${x} ${86 - h * 0.35} q9 -2 11 -9 q-9 0 -11 9"></path>${[0, 60, 120, 180, 240, 300].map((r) => `<ellipse cx="${x}" cy="${86 - h - 5}" rx="3" ry="5" fill="${c}" transform="rotate(${r} ${x} ${86 - h})"></ellipse>`).join('')}<circle cx="${x}" cy="${86 - h}" r="3.2" fill="#FFD45E"></circle></g>`;
const POLLEN = {
  _def: () => ({ min: 0.5, show_all: false, animate: true }),
  _ids() { const c = this._config; return c.entities?.length ? c.entities : Object.keys(this._hass.states).filter((x) => /^sensor\.pollenflug_/.test(x)); },
  _build() {
    this._day = this._day || 0; this._bars = {};
    this._shell(`${HEAD}
      .sc { position: relative; height: 92px; margin: 10px -16px 0; overflow: hidden; } .sc svg { position: absolute; left: 0; bottom: 0; width: 100%; height: 92px; } .fw { animation: sway 5.5s ease-in-out infinite; } .fw .st { fill: none; stroke: #55b06f; stroke-width: 2.4; stroke-linecap: round; } .fw .bl { fill: #55b06f; } .gr { fill: rgba(74,222,128,0.16); }
      .dust { position: absolute; left: -4%; width: 5px; height: 5px; border-radius: 50%; background: var(--c); opacity: 0; animation: fly 9s linear infinite; } .big { position: absolute; left: 16px; top: 0; font-size: 21px; font-weight: 700; max-width: 62%; line-height: 1.2; } .big small { display: block; font-size: 12.5px; font-weight: 400; opacity: 0.7; margin-top: 3px; }
      .tabs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; margin-top: 14px; padding: 4px; border-radius: 18px; background: rgba(0,0,0,0.18); } .tabs button { min-height: 36px; border-radius: 14px; font-size: 13px; text-align: center; opacity: 0.7; transition: background .25s, opacity .25s; } .tabs .is { background: rgba(255,255,255,0.14); opacity: 1; font-weight: 600; } .tabs button:disabled { opacity: 0.3; cursor: default; }
      .ls { display: grid; gap: 11px; margin-top: 14px; } .ls:empty { display: none; } .p { display: grid; grid-template-columns: 78px 1fr 118px; align-items: center; gap: 10px; font-size: 14px; } .p b { font-weight: 600; } .p span { font-size: 12.5px; opacity: 0.75; text-align: right; } .m { position: relative; height: 9px; border-radius: 9px; overflow: hidden; background: rgba(255,255,255,0.10); } .m i { position: absolute; inset: 0; border-radius: 9px; background: var(--c); transform-origin: 0 0; transform: scaleX(var(--v)); transition: transform .7s cubic-bezier(.2,.8,.3,1), background .4s; } .m::after { content: ''; position: absolute; inset: 0; background: linear-gradient(90deg, transparent 33%, rgba(20,22,28,.75) 33% 33.8%, transparent 33.8% 66.2%, rgba(20,22,28,.75) 66.2% 67%, transparent 67%); }
      @keyframes sway { 0%, 100% { transform: rotate(-3deg); } 50% { transform: rotate(4deg); } } @keyframes fly { 0% { transform: translate(0, 0); opacity: 0; } 12% { opacity: 0.85; } 45% { transform: translate(190px, -14px); } 88% { opacity: 0.7; } 100% { transform: translate(430px, 8px); opacity: 0; } }`,
    `<div class="hd"><b>${esc(this._config.name || 'Pollenflug')}</b><span data-s="when"></span></div><div class="sc" aria-hidden="true"><div data-s="dust"></div><svg viewBox="0 0 360 92" preserveAspectRatio="xMaxYMax slice"><path class="gr" d="M0 92 V84 Q90 74 180 82 T360 78 V92 Z"></path>${FLOWER(226, 28, '#A78BFA', 1)}${FLOWER(258, 46, '#FF7AB6', 0)}${FLOWER(292, 33, '#7FD4FF', 2)}${FLOWER(326, 52, '#FFF3D6', 3)}</svg><div class="big" data-s="big"></div></div><div class="tabs" data-s="tabs"></div><div class="ls"></div>`);
  },
  _tap(b) { if (b.dataset.a === 'day') { this._day = Number(b.dataset.v); this._update(); } else info(this, b.dataset.e); },
  _update() {
    if (!this._hass || !this._q('.ls')) return; const S = this._hass.states; const ids = this._ids(); const key = ['', 'state_tomorrow', 'state_in_2_days']; const val = (id, d) => { const x = parseFloat(d ? S[id]?.attributes[key[d]] : S[id]?.state); return x >= 0 ? x : null; };
    const has = [0, 1, 2].map((d) => ids.some((id) => val(id, d) != null)); if (!has[this._day]) this._day = 0; const D = this._day;
    const all = ids.map((id) => ({ id, v: val(id, D), n: ((k) => PNAME[k] || k.charAt(0).toUpperCase() + k.slice(1))(id.replace(/^sensor\.(pollenflug_)?/, '').replace(/_\d+$/, '')) })).filter((x) => x.v != null).sort((a, b) => b.v - a.v || a.n.localeCompare(b.n, 'de')); const top = all[0]?.v || 0; const list = this._config.show_all ? all : all.filter((x) => x.v >= this._config.min);
    this._put('tabs', ['Heute', 'Morgen', 'Übermorgen'].map((t, i) => `<button data-a="day" data-v="${i}" class="${i === D ? 'is' : ''}" ${has[i] ? '' : 'disabled'} aria-pressed="${i === D}">${t}</button>`).join(''));
    const names = all.filter((x) => x.v === top).map((x) => x.n); this._put('big', !all.length ? 'Keine Daten<small>Der Pollenflug-Dienst antwortet gerade nicht</small>' : top <= 0 ? 'Alles frei<small>Keine Pollen unterwegs</small>' : `Belastung ${PLEVEL(top)}<small>Am stärksten: ${esc(names.slice(0, 2).join(', '))}${names.length > 2 ? ` und ${names.length - 2} weitere` : ''}</small>`);
    const n = top <= 0 ? 0 : Math.round(3 + top * 5); this._put('dust', Array.from({ length: n }, (_, i) => `<i class="dust" style="--c:${PCOL(top)};top:${18 + ((i * 29) % 58)}px;animation-delay:-${(i * 1.37).toFixed(1)}s;animation-duration:${8 + (i % 4) * 1.5}s"></i>`).join(''));
    const box = this._q('.ls'); const keep = new Set(list.map((x) => x.id)); Object.keys(this._bars).forEach((k) => { if (!keep.has(k)) { this._bars[k].remove(); delete this._bars[k]; } });
    list.forEach((x, i) => { let e = this._bars[x.id]; if (!e) { e = document.createElement('div'); e.className = 'p'; e.dataset.a = 'info'; e.dataset.e = x.id; e.tabIndex = 0; e.setAttribute('role', 'button'); e.innerHTML = '<b></b><div class="m" style="--v:0"><i></i></div><span></span>'; this._bars[x.id] = e; } if (box.children[i] !== e) box.insertBefore(e, box.children[i] || null); e.offsetWidth; // eslint-disable-line no-unused-expressions
      e.querySelector('b').textContent = x.n; e.querySelector('span').textContent = PLEVEL(x.v); e.style.setProperty('--c', PCOL(x.v)); e.querySelector('.m').style.setProperty('--v', Math.min(1, x.v / 3).toFixed(3)); });
  },
};
const pollenSchema = () => [
  { name: 'entities', label: 'Pollen-Sensoren', help: 'Leer lassen, dann findet die Karte alle vom DWD-Pollenflug.', selector: { entity: { multiple: true, filter: { domain: 'sensor' } } } }, { name: 'name', label: 'Überschrift (optional)', selector: sel.text },
  { name: 'show_all', label: 'Auch Pollen ohne Belastung zeigen', selector: sel.bool }, more([{ name: 'min', label: 'Zeigen ab Stufe', help: '0,5 = keine bis gering, 3 = hoch', selector: sel.num(0.5, 3, 0.5) }, { name: 'animate', label: 'Animationen', selector: sel.bool }]),
];
register('rasphome-pollen', 'RaspHome Pollen', 'Pollenflug des DWD für heute, morgen und übermorgen.', make('rasphome-pollen', POLLEN, pollenSchema, () => ({})), VERSION);

// ==================================================================== 2) Blitze
const DIRS = ['Norden', 'Nordosten', 'Osten', 'Südosten', 'Süden', 'Südwesten', 'Westen', 'Nordwesten'];
const geo = (a, b, c, d) => { const r = Math.PI / 180; const p = (c - a) * r; const q = (d - b) * r; const h = Math.sin(p / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(q / 2) ** 2; return { km: 12742 * Math.asin(Math.sqrt(h)), dir: ((Math.atan2(Math.sin(q) * Math.cos(c * r), Math.cos(a * r) * Math.sin(c * r) - Math.sin(a * r) * Math.cos(c * r) * Math.cos(q)) / r) + 360) % 360 }; };
// Umgekehrt: der Punkt, der km weit in Richtung dir liegt
const spot = (a, b, km, dir) => { const r = Math.PI / 180; const d = km / 6371; const w = dir * r; const p = Math.asin(Math.sin(a * r) * Math.cos(d) + Math.cos(a * r) * Math.sin(d) * Math.cos(w)); return [p / r, b + Math.atan2(Math.sin(w) * Math.sin(d) * Math.cos(a * r), Math.cos(d) - Math.sin(a * r) * Math.sin(p)) / r]; };
// Farbe nach Alter: 0 = gerade eben (gelb), 1 = am Ende des Zeitraums (dunkelrot)
const heat = (k) => { const C = [[255, 226, 94], [255, 138, 60], [176, 52, 84]]; const x = Math.min(1, Math.max(0, k)) * 2; const i = x < 1 ? 0 : 1; return `rgb(${C[i].map((v, j) => Math.round(v + (C[i + 1][j] - v) * (x - i))).join(',')})`; };
// Markierungen liegen in der Landkarte, dort gelten die Regeln der Karte nicht. Deshalb steht alles in der Zeichnung selbst.
const markDot = (c) => `<svg viewBox="0 0 24 24" width="24" height="24" style="display:block"><circle cx="12" cy="12" r="5" fill="${c}" stroke="rgba(20,22,28,.75)" stroke-width="1.5"/></svg>`;
const markBolt = (still, flash) => `<svg viewBox="0 0 56 56" width="56" height="56" style="display:block;overflow:visible">${still ? '' : `<circle cx="28" cy="28" r="12" fill="none" stroke="#FFB020" stroke-width="2.5"><animate attributeName="r" values="12;27" dur="2s" repeatCount="indefinite"/><animate attributeName="opacity" values=".95;0" dur="2s" repeatCount="indefinite"/></circle>`}${flash && !still ? '<circle cx="28" cy="28" r="12" fill="#fff" opacity="0"><animate attributeName="r" values="8;60" dur=".7s" begin="indefinite" class="fl"/><animate attributeName="opacity" values=".95;.3;.8;0" dur=".7s" begin="indefinite" class="fl"/></circle>' : ''}<circle cx="28" cy="28" r="13" fill="#FFE25E" stroke="rgba(20,22,28,.8)" stroke-width="2"/><path d="M30.5 18 L22 30 H27.5 L25.5 38.5 L34 26 H28.5 Z" fill="#20242e"/></svg>`;
const MARK_ME = '<svg viewBox="0 0 24 24" width="24" height="24" style="display:block"><circle cx="12" cy="12" r="11" fill="#2F9BE6" stroke="#fff" stroke-width="2"/><path d="M12 6 L6.5 11 H8 V16.5 H11 V13 H13 V16.5 H16 V11 H17.5 Z" fill="#fff"/></svg>';
const MAPBOX = (c) => `<div class="mp" style="--map-h:${Math.min(700, Math.max(160, Number(c.map_height) || 280))}px" hidden><div class="mb"><div class="ma">Landkarte wird geladen …</div></div><div class="ml" data-s="ml" aria-live="polite"></div><div class="lg"><span>vor ${c.period} Min.</span><i></i><span>jetzt</span></div></div>`;
const BOLT = {
  _def: () => ({ radius: 50, period: 60, show_history: true, hide_empty: false, animate: true, show_radar: true, show_map: true, map_position: 'bottom', map_height: 280, map_theme: 'auto' }), _check(c) { if (!c.distance || !c.azimuth) throw new Error('Bitte die Sensoren für Entfernung und Richtung auswählen'); },
  _on() { clearInterval(this._t); this._t = setInterval(() => { if (Date.now() - (this._at || 0) > 240000) this._load(); else this._update(true); }, 30000); if (this._hass) this._load(); }, _off() { clearInterval(this._t); },
  _build() {
    this._hist = this._hist || []; this._seen = null; this._map = null; this._marks = new Map(); this._pick = null;
    this._shell(`${HEAD} ha-card { --a: #FFD45E; }
      .ra[hidden] { display: none; } .ra { position: relative; width: min(100%, 300px); aspect-ratio: 1; margin: 14px auto 0; } .ra svg { width: 100%; height: 100%; overflow: visible; } .g { fill: none; stroke: rgba(255,255,255,0.13); } .bg { fill: rgba(127,212,255,0.05); stroke: rgba(255,255,255,0.18); } text { fill: currentColor; font: 500 11px Roboto, sans-serif; opacity: 0.6; text-anchor: middle; } .km { font-size: 9px; opacity: 0.45; } .me { fill: #7FD4FF; }
      .sw { transform-origin: 150px 150px; animation: spin 7s linear infinite; } .sw path { fill: rgba(127,212,255,0.09); } .s { fill: var(--a); } .way { stroke: var(--a); stroke-width: 1.6; stroke-dasharray: 3 5; opacity: 0.65; } .last { fill: #fff; stroke: var(--a); stroke-width: 1.5; } .pg { fill: none; stroke: var(--a); stroke-width: 2; transform-box: fill-box; transform-origin: center; animation: ping 2.2s ease-out infinite; } .hit { animation: hit .5s ease-out; }
      .tx { text-align: center; margin-top: 10px; } .tx b { font-size: 20px; font-weight: 700; } .tx div { font-size: 13px; opacity: 0.72; margin-top: 2px; } .tr { display: inline-flex; align-items: center; gap: 6px; margin-top: 9px; padding: 5px 12px; border-radius: 14px; font-size: 12.5px; font-weight: 500; background: rgba(255,255,255,0.09); --mdc-icon-size: 16px; } .tr.near { background: rgba(255,90,95,0.26); }
      .hi { display: flex; align-items: flex-end; gap: 5px; height: 46px; margin-top: 16px; } .hi i { flex: 1; min-height: 3px; border-radius: 5px; background: color-mix(in srgb, var(--a) 55%, transparent); transition: height .5s; } .hi i.z { background: rgba(255,255,255,0.10); } .ax { display: flex; justify-content: space-between; font-size: 11px; opacity: 0.55; margin-top: 5px; } .calm .sw path { fill: rgba(255,255,255,0.05); }
      .mp { margin-top: 14px; } .mp[hidden] { display: none; } .mb { position: relative; height: var(--map-h); border-radius: 20px; overflow: hidden; background: rgba(127,127,140,0.14); isolation: isolate; } .mb ha-map { display: block; width: 100%; height: 100%; } .ma { display: flex; align-items: center; justify-content: center; height: 100%; font-size: 13px; opacity: 0.7; }
      .ml { min-height: 20px; margin-top: 9px; text-align: center; font-size: 13.5px; } .lg { display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 11px; } .lg span { opacity: 0.6; } .lg i { flex: 1; height: 5px; border-radius: 5px; background: linear-gradient(90deg, ${heat(1)}, ${heat(0.5)}, ${heat(0)}); }
      @keyframes spin { to { transform: rotate(360deg); } } @keyframes ping { from { transform: scale(0.5); opacity: 0.9; } to { transform: scale(3.2); opacity: 0; } } @keyframes hit { 0% { opacity: 0; } 25% { opacity: 1; } 45% { opacity: 0.3; } 60% { opacity: 1; } }`,
    `<div class="hd"><b data-s="name"></b><span data-s="cnt"></span></div>${this._config.map_position === 'top' ? MAPBOX(this._config) : ''}<div class="ra" ${this._config.show_radar === false ? 'hidden' : ''}><svg viewBox="0 0 300 300" aria-hidden="true"><circle class="bg" cx="150" cy="150" r="128"></circle><circle class="g" cx="150" cy="150" r="85"></circle><circle class="g" cx="150" cy="150" r="43"></circle><path class="g" d="M150 22 V278 M22 150 H278"></path><text x="150" y="14">N</text><text x="290" y="154">O</text><text x="150" y="295">S</text><text x="10" y="154">W</text><g class="sw"><path d="M150 150 L150 22 A128 128 0 0 1 240.5 59.5 Z"></path></g><g data-s="km"></g><g data-s="dots"></g><circle class="me" cx="150" cy="150" r="4.5"></circle></svg></div><div class="tx" data-s="tx"></div>${this._config.map_position === 'top' ? '' : MAPBOX(this._config)}<div data-s="hi"></div>`);
    this._put('km', [1, 2, 3].map((i) => `<text class="km" x="154" y="${150 - i * 42.7 + 11}" style="text-anchor:start">${Math.round(this._config.radius * i / 3)} km</text>`).join('')); if (this._hass) this._load();
  },
  _tap(b) { info(this, b.dataset.e); },
  _home() { const h = this._hass; const z = h.states[this._config.zone]?.attributes; return [z?.latitude ?? h.config?.latitude, z?.longitude ?? h.config?.longitude]; },
  _strikes() {
    const c = this._config; const h = this._hass; const from = Date.now() - c.period * 60000; const [la, lo] = this._home(); let l = [];
    if (la != null) l = Object.keys(h.states).filter((x) => x.startsWith('geo_location.') && h.states[x].attributes.source === 'blitzortung').map((x) => { const A = h.states[x].attributes; const t = +new Date(A.publication_date || h.states[x].last_changed); return { t, at: [A.latitude, A.longitude], ...geo(la, lo, A.latitude, A.longitude) }; });
    l = l.filter((x) => x.t > from && x.km <= c.radius * 1.02); if (!l.length) l = this._hist.filter((x) => x.t > from); return l.sort((a, b) => a.t - b.t);
  },
  // Landkarte: das Kartenelement von Home Assistant, die Blitze sind eigene Markierungen darin
  async _mapEl() {
    if (this._map || this._wait) return; this._wait = true;
    try {
      if (!customElements.get('ha-map')) { (await window.loadCardHelpers()).createCardElement({ type: 'map', entities: ['zone.home'] }); await Promise.race([customElements.whenDefined('ha-map'), new Promise((_, no) => { setTimeout(() => no(new Error('ha-map fehlt')), 15000); })]); }
      const box = this._q('.mb'); if (!box) return; const m = document.createElement('ha-map'); m.themeMode = this._config.map_theme; m.autoFit = true; m.zoom = 11; m.hass = this._hass;
      m.addEventListener('editable-location-clicked', (e) => { e.stopPropagation(); this._pick = e.detail.id; this._draw(); }); this._map = m; this._draw(); box.replaceChildren(m);
    } catch (e) { const x = this._q('.ma'); if (x) x.textContent = 'Die Landkarte konnte nicht geladen werden'; } finally { this._wait = false; }
  },
  _draw(l = this._strikes(), fresh = false) {
    const c = this._config; const box = this._q('.mp'); if (!box) return; const [la, lo] = this._home(); const on = c.show_map !== false && la != null && (l.length > 0 || !!this.preview); if (box.hidden !== !on) box.hidden = !on; if (!on) return;
    if (!this._map) { this._mapEl(); return; } const m = this._map; const now = Date.now(); const still = c.animate === false || matchMedia('(prefers-reduced-motion: reduce)').matches; const span = c.period * 60000; const list = l.slice(-150); const keep = new Set(); const out = []; const last = list[list.length - 1];
    const mark = (id, look, html, size, title, location, extra) => { keep.add(id); let e = this._marks.get(id); if (!e || e.look !== look) { const element = document.createElement('div'); element.innerHTML = html(); if (size > 30) element.style.zIndex = '2'; e = { look, element }; this._marks.set(id, e); } const n = { id, location, element: e.element, elementSize: [size, size], title, ...extra }; out.push(n); return e; };
    out.push({ id: `kreis|${la}|${lo}`, location: [la, lo], radius: c.radius * 1000, color: 'rgba(127,170,255,0.45)', element: this._ring = this._ring || document.createElement('div'), elementSize: [1, 1], title: '', fit: !list.length });
    mark(`ich|${la}|${lo}`, 'ich', () => MARK_ME, 24, this._hass.states[c.zone]?.attributes.friendly_name || 'Zuhause', [la, lo], {});
    const say = (x) => { const min = Math.floor((now - x.t) / 60000); return `${clock(x.t)} Uhr, ${num(x.km)} km im ${DIRS[Math.round(x.dir / 45) % 8]}${min < 1 ? ' (gerade eben)' : ` (vor ${min} Min.)`}`; };
    let hit = null; let picked = null;
    list.forEach((x) => { const id = `b|${x.t}|${Math.round(x.km * 10)}|${Math.round(x.dir * 10)}`; if (id === this._pick) picked = x; const isLast = x === last; const k = Math.round(((now - x.t) / span) * 8) / 8; const e = mark(id, isLast ? 'neu' : `k${k}`, () => (isLast ? markBolt(still, fresh) : markDot(heat(k))), isLast ? 56 : 24, `Blitz um ${clock(x.t)} Uhr`, x.at || spot(la, lo, x.km, x.dir), { activatable: true }); if (isLast) hit = e; });
    [...this._marks.keys()].forEach((k) => { if (!keep.has(k)) this._marks.delete(k); }); m.hass = this._hass; m.editableLocations = out; // die jüngsten zuletzt, damit sie oben liegen
    if (fresh && hit) setTimeout(() => hit.element.querySelectorAll('.fl').forEach((a) => a.beginElement?.()), 60);
    this._put('ml', !list.length ? 'Hier erscheinen die Einschläge, sobald es blitzt' : picked ? `<b>${say(picked)}</b>` : '<span style="opacity:.65">Tippe auf einen Blitz für Uhrzeit und Entfernung</span>');
  },
  _update(age) {
    if (!this._hass || !this._q('.ra')) return; if (!this._q('.mp')) { this._config = { ...this._def(), ...this._config }; this._html = {}; this._build(); return; } // von einer älteren Fassung gezeichnet
    const c = this._config; const S = this._hass.states; const n = parseFloat(S[c.counter]?.state) || 0; const d = S[c.distance]; const a = S[c.azimuth]; const sig = `${n}|${d?.state}|${a?.state}|${d?.last_changed}`; if (sig === this._seen && age !== true) return;
    const fresh = this._seen != null && sig !== this._seen && age !== true; this._seen = sig; const km = parseFloat(d?.state); const dir = parseFloat(a?.state);
    if (fresh && km >= 0 && dir >= 0) this._hist.push({ t: Date.now(), km, dir }); if (this._hist.length > 400) this._hist.splice(0, 100);
    const l = this._strikes(); const none = !l.length && !n; const hide = c.hide_empty && none && !this.preview; if (this.hidden !== hide) { this.hidden = hide; fire(this, 'card-visibility-changed', { value: !hide }); }
    const last = l[l.length - 1]; const now = Date.now(); const pos = (x) => { const r = Math.min(1, x.km / c.radius) * 128; const w = (x.dir * Math.PI) / 180; return [(150 + Math.sin(w) * r).toFixed(1), (150 - Math.cos(w) * r).toFixed(1)]; };
    this._q('ha-card').classList.toggle('calm', none); this._put('name', esc(c.name || String(S[c.counter]?.attributes.friendly_name || 'Blitze').replace(/ ?Lightning counter/i, ''))); this._put('cnt', n ? `${num(n)} ${n === 1 ? 'Blitz' : 'Blitze'} gezählt` : '');
    let dots = l.slice(-120, -1).map((x) => { const [X, Y] = pos(x); const o = Math.max(0.18, 1 - (now - x.t) / (c.period * 60000)); return `<circle class="s" cx="${X}" cy="${Y}" r="3" opacity="${o.toFixed(1)}"></circle>`; }).join('');
    if (last) { const [X, Y] = pos(last); dots += `<path class="way" d="M150 150 L${X} ${Y}"></path><circle class="pg" cx="${X}" cy="${Y}" r="6"></circle><circle class="last ${fresh ? 'hit' : ''}" cx="${X}" cy="${Y}" r="5"></circle>`; } this._put('dots', dots); if (fresh) this._pick = null; this._draw(l, fresh);
    if (!last) this._put('tx', n ? '<b>Kein Blitz in der letzten Zeit</b><div>Das Gewitter ist weitergezogen</div>' : '<b>Kein Gewitter</b><div>Im Umkreis ist alles ruhig</div>'); else {
      const m = Math.max(0, Math.round((now - last.t) / 60000)); const mean = (x) => x.reduce((s, y) => s + y.km, 0) / x.length; const k = Math.floor(l.length / 3); const diff = l.length >= 6 ? mean(l.slice(-k)) - mean(l.slice(0, k)) : null; const near = diff != null && diff < -3; const tr = diff == null ? null : near ? ['mdi:arrow-down-right', 'Kommt näher'] : diff > 3 ? ['mdi:arrow-up-right', 'Zieht ab'] : ['mdi:arrow-left-right', 'Bleibt etwa gleich weit weg'];
      this._put('tx', `<b>${num(last.km)} km im ${DIRS[Math.round(last.dir / 45) % 8]}</b><div>Letzter Blitz ${m < 1 ? 'gerade eben' : `vor ${m} Min.`}${last.km <= 20 && m < 2 ? `, Donner nach etwa ${Math.round(last.km / 0.343)} s` : ''}</div>${tr ? `<span class="tr ${near ? 'near' : ''}"><ha-icon icon="${tr[0]}"></ha-icon>${tr[1]}</span>` : ''}`);
    }
    if (c.show_history && l.length) { const N = 12; const w = (c.period * 60000) / N; const b = Array(N).fill(0); l.forEach((x) => { b[Math.min(N - 1, Math.max(0, N - 1 - Math.floor((now - x.t) / w)))] += 1; }); const M = Math.max(...b); this._put('hi', `<div class="hi">${b.map((x) => `<i class="${x ? '' : 'z'}" style="height:${x ? Math.max(6, (x / M) * 46).toFixed(0) : 3}px"></i>`).join('')}</div><div class="ax"><span>vor ${c.period} Min.</span><span>jetzt</span></div>`); } else this._put('hi', '');
  },
  async _load() {
    const c = this._config; if (!this._hass?.callWS) return; this._at = Date.now();
    try {
      const r = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(Date.now() - c.period * 60000).toISOString(), entity_ids: [c.distance, c.azimuth], include_start_time_state: false, minimal_response: true, no_attributes: true, significant_changes_only: false });
      const T = (x) => (x.lu ?? x.lc) * 1000; const D = (r[c.distance] || []).filter((x) => parseFloat(x.s) >= 0); const Z = (r[c.azimuth] || []).filter((x) => parseFloat(x.s) >= 0); const times = [...new Set([...D, ...Z].map((x) => Math.round(T(x) / 500)))].sort((p, q) => p - q);
      const at = (l, t) => { let v = l[0]; for (const x of l) { if (Math.round(T(x) / 500) > t + 1) break; v = x; } return parseFloat(v?.s); }; const h = times.map((t) => ({ t: t * 500, km: at(D, t), dir: at(Z, t) })).filter((x) => x.km >= 0 && x.dir >= 0); if (h.length) this._hist = h;
    } catch (e) { /* dann nur die neuen Blitze */ } this._update(true);
  },
};
const boltSchema = () => [
  { name: 'counter', label: 'Zähler', selector: sel.ent('sensor') }, { name: 'distance', label: 'Entfernung', required: true, selector: sel.ent('sensor') }, { name: 'azimuth', label: 'Richtung (Azimut)', required: true, selector: sel.ent('sensor') }, { name: 'name', label: 'Überschrift (optional)', selector: sel.text },
  { name: 'zone', label: 'Mittelpunkt', help: 'Leer lassen für dein Zuhause.', selector: sel.ent('zone') }, { name: 'hide_empty', label: 'Ohne Gewitter ausblenden', selector: sel.bool },
  { name: 'show_map', label: 'Landkarte zeigen', help: 'Zeigt, wo die Blitze eingeschlagen sind. Ohne Blitze bleibt sie ausgeblendet.', selector: sel.bool }, { name: 'show_radar', label: 'Radar zeigen', selector: sel.bool },
  { ...more([{ name: 'map_position', label: 'Wo steht die Landkarte?', selector: { select: { mode: 'dropdown', options: [{ value: 'top', label: 'Über dem Radar' }, { value: 'bottom', label: 'Unter dem Radar' }] } } }, { name: 'map_height', label: 'Höhe der Landkarte', selector: sel.num(160, 600, 10, 'px') }, { name: 'map_theme', label: 'Aussehen der Landkarte', selector: { select: { mode: 'dropdown', options: [{ value: 'auto', label: 'Wie das Theme' }, { value: 'dark', label: 'Immer dunkel' }, { value: 'light', label: 'Immer hell' }] } } }], 'Einstellungen der Landkarte', 'karte'), icon: 'mdi:map-outline' },
  more([{ name: 'radius', label: 'Umkreis', selector: sel.num(10, 200, 5, 'km') }, { name: 'period', label: 'Zeitraum', selector: sel.num(15, 180, 15, 'min') }, { name: 'show_history', label: 'Verlauf zeigen', selector: sel.bool }, { name: 'animate', label: 'Animationen', selector: sel.bool }]),
];
register('rasphome-lightning', 'RaspHome Blitze', 'Radar und Landkarte mit Blitzen, Entfernung, Richtung und Zugrichtung.', make('rasphome-lightning', BOLT, boltSchema, (h) => { const f = (k) => Object.keys(h?.states || {}).find((x) => x.startsWith('sensor.') && x.endsWith(`lightning_${k}`)) || `sensor.blitz_${k}`; return { counter: f('counter'), distance: f('distance'), azimuth: f('azimuth') }; }), VERSION);

// ==================================================================== 3) DNS
const DNSKEY = { total: ['dns_queries', /_dns_(abfragen|queries)$/], blocked: ['dns_queries_blocked', /_(dns_abfragen_blockiert|dns_queries_blocked)$/], ratio: ['dns_queries_blocked_ratio', /_(sperrverhaltnis\w*|dns_queries_blocked_ratio)$/], speed: ['average_processing_speed', /_(durchschnittliche_\w+|average_processing_speed)$/], rules: ['rules_count', /_(anzahl_regeln|rules_count)$/] };
const DNSSW = [['protection', /_(schutz|protection)$/, 'Schutz', 'mdi:shield-check'], ['filtering', /_(filterung|filtering)$/, 'Filterung', 'mdi:filter'], ['safe_browsing', /_(sicheres_surfen|safe_browsing)$/, 'Sicheres Surfen', 'mdi:web-check'], ['parental', /_(kindersicherung|parental_control)$/, 'Jugendschutz', 'mdi:account-child'], ['safe_search', /_(sichere_suche|safe_search)$/, 'Sichere Suche', 'mdi:magnify'], ['query_log', /_(abfrageprotokoll|query_log)$/, 'Protokoll', 'mdi:format-list-bulleted']];
const DNS = {
  _def: () => ({ show_switches: true, animate: true }), _off() { clearTimeout(this._askT); },
  _find() {
    const h = this._hass; const E = h.entities || {}; let dev = this._config.device; if (!dev) { const k = Object.keys(E).find((x) => E[x].platform === 'adguard' && x.startsWith('sensor.')) || Object.keys(h.states).find((x) => DNSKEY.ratio[1].test(x)); dev = E[k]?.device_id; }
    const ids = Object.keys(h.states).filter((x) => /^(sensor|switch)\./.test(x) && (dev ? E[x]?.device_id === dev : /adguard/.test(x))); const p = {}; Object.entries(DNSKEY).forEach(([k, [t, r]]) => { p[k] = ids.find((x) => x.startsWith('sensor.') && E[x]?.translation_key === t) || ids.find((x) => x.startsWith('sensor.') && r.test(x)); });
    p.sw = DNSSW.map(([k, r, label, icon]) => ({ id: ids.find((x) => x.startsWith('switch.') && r.test(x)), k, label, icon })).filter((x) => x.id); return p;
  },
  _build() {
    this._p = null;
    this._shell(`${HEAD} ha-card { --a: #4ADE80; } ha-card.off { --a: #FF9F43; } .hd span { color: var(--a); opacity: 1; font-weight: 500; }
      .fl { position: relative; height: 96px; margin: 12px 0 6px; } .fl svg { width: 100%; height: 100%; display: block; overflow: visible; } .rail { fill: none; stroke: rgba(255,255,255,0.10); stroke-width: 2; stroke-linecap: round; } .q { fill: #7FD4FF; animation: go 3.6s linear infinite; } .off .q { animation-name: free; } .q.x { fill: #FF5A5F; animation-name: stop; } .off .q.x { display: none; } .sh { fill: color-mix(in srgb, var(--a) 24%, #20242e); stroke: var(--a); stroke-width: 2.4; stroke-linejoin: round; transition: fill .4s, stroke .4s; } .tick { fill: none; stroke: #fff; stroke-width: 3.4; stroke-linecap: round; stroke-linejoin: round; } .node { fill: rgba(255,255,255,0.10); } .gl { fill: none; stroke: rgba(255,255,255,0.75); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; } .halo { fill: none; stroke: var(--a); stroke-width: 1.6; transform-origin: 150px 48px; animation: halo 3.6s ease-out infinite; } .off .halo { display: none; }
      .vs { display: grid; grid-template-columns: repeat(3, 1fr); text-align: center; } .vs b { display: block; font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; } .vs span { font-size: 12px; opacity: 0.65; } .bar { height: 6px; margin-top: 14px; border-radius: 6px; background: rgba(127,212,255,0.28); overflow: hidden; } .bar i { display: block; height: 100%; border-radius: 6px; background: #FF5A5F; transform-origin: 0 0; transition: transform .8s; }
      .mr { width: 100%; min-height: 42px; margin: 10px 0 -8px; display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 13px; opacity: 0.75; --mdc-icon-size: 18px; } .mr ha-icon { transition: transform .3s; } .op .mr ha-icon { transform: rotate(180deg); } .bx { display: grid; grid-template-rows: 0fr; transition: grid-template-rows .32s cubic-bezier(.2,.8,.3,1); } .op .bx { grid-template-rows: 1fr; } .bx > div { min-height: 0; overflow: hidden; visibility: hidden; transition: visibility .32s; } .op .bx > div { visibility: visible; } .sws { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding-top: 12px; }
      .w { display: flex; align-items: center; gap: 9px; min-height: 50px; padding: 7px 10px 7px 8px; border-radius: 18px; background: rgba(255,255,255,0.07); font-size: 13px; font-weight: 500; line-height: 1.2; transition: background .3s; } .w span { width: 34px; height: 34px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); --mdc-icon-size: 19px; transition: background .3s, color .3s; } .w.on span { background: #4ADE80; color: #14161c; } .w.ask { background: rgba(255,90,95,0.32); }
      @keyframes go { 0% { transform: translateX(0); opacity: 0; } 8% { opacity: 1; } 92% { opacity: 1; } 100% { transform: translateX(216px); opacity: 0; } } @keyframes free { 0% { transform: translateX(0); opacity: 0; } 8%, 92% { opacity: 1; } 100% { transform: translateX(216px); opacity: 0; } } @keyframes stop { 0% { transform: translateX(0); opacity: 0; } 8% { opacity: 1; } 32% { transform: translate(72px, 0); opacity: 1; } 52% { transform: translate(48px, 34px); opacity: 0; } 100% { transform: translate(48px, 34px); opacity: 0; } } @keyframes halo { 0% { transform: scale(0.8); opacity: 0.6; } 70%, 100% { transform: scale(1.35); opacity: 0; } }`,
    `<div class="hd"><b>${esc(this._config.name || 'DNS-Schutz')}</b><span data-s="st"></span></div><div class="fl" aria-hidden="true"><svg viewBox="0 0 300 96"><path class="rail" d="M42 48 H258"></path><g data-s="q"></g><circle class="halo" cx="150" cy="48" r="30"></circle><path class="sh" d="M150 16 L176 25 V46 Q176 68 150 80 Q124 68 124 46 V25 Z"></path><path class="tick"></path><circle class="node" cx="26" cy="48" r="22"></circle><path class="gl" d="M17 41 H35 V54 H17 Z M22 59 H30 M26 54 V59"></path><circle class="node" cx="274" cy="48" r="22"></circle><path class="gl" d="M274 37 a11 11 0 1 0 0.01 0 M263 48 H285 M274 37 q-9 11 0 22 q9 -11 0 -22"></path></svg></div><div class="vs" data-s="vs"></div><div class="bar"><i></i></div><div data-s="mr"></div><div class="bx"><div><div class="sws" data-s="sws"></div></div></div>`);
  },
  _tap(b) {
    const { a, e } = b.dataset; if (a === 'info') { info(this, e); return; } if (a === 'more') { this._q('ha-card').classList.toggle('op'); b.setAttribute('aria-expanded', this._q('ha-card').classList.contains('op')); return; }
    fire(this, 'haptic', 'light'); const on = this._hass.states[e]?.state === 'on'; if (on && b.dataset.k === 'protection' && this._ask !== e) { this._ask = e; clearTimeout(this._askT); this._askT = setTimeout(() => { this._ask = null; this._update(); }, 4000); this._update(); return; } this._ask = null; clearTimeout(this._askT); this._hass.callService('switch', on ? 'turn_off' : 'turn_on', { entity_id: e }); this._update();
  },
  _update() {
    if (!this._hass || !this._q('.fl')) return; if (!this._p?.total) this._p = this._find(); const p = this._p; const S = this._hass.states; const V = (id) => { const x = parseFloat(S[id]?.state); return Number.isNaN(x) ? null : x; }; const pr = p.sw.find((x) => x.k === 'protection'); const gone = !p.total || bad(S[p.total]); const on = pr ? S[pr.id]?.state === 'on' : true; const card = this._q('ha-card'); card.classList.toggle('off', !on || gone);
    const ratio = V(p.ratio) ?? (V(p.total) ? (V(p.blocked) / V(p.total)) * 100 : null); this._put('st', gone ? 'Nicht erreichbar' : on ? 'Aktiv' : 'Schutz ist aus'); this._q('.tick').setAttribute('d', on && !gone ? 'M139 47 L147 55 L162 39' : 'M142 40 L158 56 M158 40 L142 56');
    const red = Math.round(Math.min(100, ratio || 0) / 100 * 8); const bads = new Set(Array.from({ length: red }, (_, i) => Math.floor((i * 8) / red + 1) % 8)); this._put('q', gone ? '' : Array.from({ length: 8 }, (_, i) => `<circle class="q ${bads.has(i) ? 'x' : ''}" cx="42" cy="48" r="4" style="animation-delay:-${(i * 0.45).toFixed(2)}s"></circle>`).join(''));
    const cell = (id, v, t) => (id ? `<div data-a="info" data-e="${esc(id)}" role="button" tabindex="0"><b class="cv">${v}</b><span>${t}</span></div>` : ''); this._put('vs', cell(p.total, V(p.total) == null ? '–' : num(V(p.total)), 'Anfragen') + cell(p.ratio, ratio == null ? '–' : `${num(ratio, 1)} %`, V(p.blocked) == null ? 'blockiert' : `${num(V(p.blocked))} blockiert`) + cell(p.speed, V(p.speed) == null ? '–' : `${num(V(p.speed))} ms`, 'Antwortzeit')); this._q('.bar i').style.transform = `scaleX(${(Math.min(100, ratio || 0) / 100).toFixed(3)})`;
    const show = this._config.show_switches && p.sw.length; this._put('mr', show ? `<button class="mr" data-a="more" aria-expanded="${card.classList.contains('op')}">Schalter<ha-icon icon="mdi:chevron-down"></ha-icon></button>` : '');
    this._put('sws', show ? p.sw.map((x) => { const o = S[x.id]?.state === 'on'; const q = this._ask === x.id; return `<button class="w ${o ? 'on' : ''} ${q ? 'ask' : ''}" data-a="sw" data-k="${x.k}" data-e="${esc(x.id)}" aria-pressed="${o}"><span><ha-icon icon="${x.icon}"></ha-icon></span>${q ? 'Wirklich aus? Nochmal tippen' : x.label}</button>`; }).join('') : '');
  },
};
const dnsSchema = () => [{ name: 'device', label: 'AdGuard Home', help: 'Leer lassen, dann findet die Karte es selbst.', selector: { device: { integration: 'adguard' } } }, { name: 'name', label: 'Überschrift (optional)', selector: sel.text }, { name: 'show_switches', label: 'Schalter zeigen', selector: sel.bool }, { name: 'animate', label: 'Animationen', selector: sel.bool }];
register('rasphome-dns', 'RaspHome DNS-Schutz', 'AdGuard Home: Anfragen, Blockiertes und Schalter.', make('rasphome-dns', DNS, dnsSchema, () => ({})), VERSION);
console.info(`%c RASPHOME-UMGEBUNG %c ${VERSION} `, 'background:#4ADE80;color:#14161c', '');
