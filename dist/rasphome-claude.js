// RaspHome Claude – custom:rasphome-claude
// Sitzung und Woche als Ringe mit Zeitmarke, dazu die Verteilung der Woche auf Chat, Claude Code, Cowork und Sonstiges
//   entity: ein beliebiger Sensor des Claude-Kontos (sensor.…_sitzungsnutzung), den Rest findet die Karte selbst
//   name, warn (60), critical (85), hours (24), show_history, show_split, animate
const VERSION = '1.0.0';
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
const CKEY = { session: 'sitzungsnutzung', sreset: 'sitzungs_reset', week: 'wochentliche_nutzung', wreset: 'wochentlicher_reset', limit: 'limit_erreicht_um', plan: 'abo' };
const PART = [['chat', 'Chat', '#D97757', 'mdi:message-text-outline'], ['claude_code', 'Claude Code', '#7C9CFF', 'mdi:console'], ['cowork', 'Cowork', '#4ADE80', 'mdi:account-group-outline'], ['sonstiges', 'Sonstiges', '#A78BFA', 'mdi:dots-horizontal']];
const SPAN = { session: 5 * 36e5, week: 7 * 864e5 }; const R = 52; const U = 2 * Math.PI * R;
const left = (ms) => { const m = Math.max(0, Math.round(ms / 6e4)); const d = Math.floor(m / 1440); const h = Math.floor(m / 60) % 24; return d ? `${d} T ${h} Std.` : m >= 60 ? `${h} Std. ${m % 60} Min.` : `${m} Min.`; };
const CLAUDE = {
  _def: () => ({ warn: 60, critical: 85, hours: 24, show_history: true, show_split: true, animate: true }),
  _on() { clearInterval(this._t); this._t = setInterval(() => { this._update(true); this._load(); }, 30000); if (this._hass) this._load(); }, _off() { clearInterval(this._t); },
  _find() { const S = this._hass.states; const e = this._config.entity || Object.keys(S).find((x) => /^sensor\..*_sitzungsnutzung$/.test(x)); const base = String(e || '').replace(new RegExp(`_(${Object.values(CKEY).join('|')}|wochenanteil_\\w+|sitzungsnutzung_\\w+|[a-z]+)$`), ''); const p = {}; Object.entries(CKEY).forEach(([k, v]) => { const id = `${base}_${v}`; if (S[id]) p[k] = id; }); p.parts = PART.map(([k, n, c, i]) => ({ id: `${base}_wochenanteil_${k}`, n, c, i })).filter((x) => S[x.id]); return p; },
  _build() {
    this._p = null; this._at = 0;
    this._shell(`
      ha-card { --a: #D97757; padding: 18px; } .hd { display: flex; align-items: center; gap: 10px; } .hd > ha-icon { --mdc-icon-size: 24px; color: var(--a); } .hd b { font-size: 16px; font-weight: 650; } .hd span { margin-left: auto; padding: 5px 12px; border-radius: 14px; font-size: 12px; font-weight: 550; background: rgba(127,127,140,0.18); } .hd span.w { background: rgba(255,181,71,0.24); } .hd span.c { background: rgba(255,90,95,0.30); } .hd span:empty { display: none; }
      .rs { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 16px; } .r { --c: #4ADE80; min-width: 0; text-align: center; border-radius: 18px; } .g { position: relative; width: min(100%, 136px); margin: 0 auto; aspect-ratio: 1; } .g svg { width: 100%; height: 100%; display: block; overflow: visible; } .g circle { fill: none; stroke-width: 11; } .bg { stroke: rgba(127,127,140,0.22); } .ar { stroke: var(--c); stroke-linecap: round; transform: rotate(-90deg); transform-origin: 60px 60px; transition: stroke-dashoffset 1.1s cubic-bezier(.2,.8,.3,1), stroke .5s, opacity .3s; } .tm { stroke: var(--primary-text-color); stroke-width: 2.6; stroke-linecap: round; transform-origin: 60px 60px; transition: transform .8s; } 
      .m { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; } .m .pv { font-size: 27px; line-height: 1.1; font-weight: 700; letter-spacing: -0.6px; font-variant-numeric: tabular-nums; } .m i { font-style: normal; font-size: 12px; opacity: 0.65; } .re { margin-top: 8px; font-size: 13px; font-weight: 550; } .pc2 { min-height: 17px; font-size: 12px; opacity: 0.65; margin-top: 1px; }
      .hi { margin-top: 16px; } .hi svg { width: 100%; height: 52px; display: block; overflow: visible; } .hi path { vector-effect: non-scaling-stroke; } .ln { fill: none; stroke: var(--a); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; } .af { fill: color-mix(in srgb, var(--a) 18%, transparent); } .new svg { animation: rev 1s ease-out both; } .ax { display: flex; justify-content: space-between; margin-top: 5px; font-size: 11px; opacity: 0.55; }
      .sp { margin-top: 18px; padding-top: 16px; border-top: 1px solid rgba(127,127,140,0.18); } .st2 { font-size: 13px; opacity: 0.65; margin-bottom: 9px; } .bar { display: flex; gap: 3px; height: 14px; } .bar i { min-width: 0; border-radius: 5px; background: var(--c); transition: flex-grow .9s cubic-bezier(.2,.8,.3,1); } .bar i.z { display: none; } .le { display: grid; gap: 2px; margin-top: 10px; } .l { width: 100%; min-height: 36px; display: grid; grid-template-columns: 26px 1fr auto; align-items: center; font-size: 14px; } .l ha-icon { --mdc-icon-size: 18px; color: var(--c); } .l b { font-weight: 650; font-variant-numeric: tabular-nums; } .l.z { opacity: 0.45; }
      @keyframes rev { from { clip-path: inset(-6px 100% -6px 0); } to { clip-path: inset(-6px -6px -6px 0); } }`,
    `<div class="hd"><ha-icon icon="mdi:creation"></ha-icon><b data-s="name"></b><span class="pl"></span></div><div class="rs">${[['session', 'Sitzung'], ['week', 'Woche']].map(([k, t]) => `<button class="r" data-a="info" data-k="${k}"><div class="g"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="bg" cx="60" cy="60" r="${R}"></circle><circle class="ar" cx="60" cy="60" r="${R}" stroke-dasharray="${U}" stroke-dashoffset="${U}" style="opacity:0"></circle><path class="tm" d="M60 1 V15"></path></svg><div class="m"><span class="pv cv">–</span><i>${t}</i></div></div><div class="re"></div><div class="pc2"></div></button>`).join('')}</div><div data-s="hi"></div><div data-s="sp"></div>`);
    if (this._hass) this._load();
  },
  _tap(b) { const id = b.dataset.e || this._p?.[b.dataset.k]; if (id) info(this, id); },
  _update(tick) {
    if (!this._hass || !this._q('.rs')) return; if (!this._p?.session) this._p = this._find(); const p = this._p; const S = this._hass.states; const c = this._config; const V = (id) => { const x = parseFloat(S[id]?.state); return Number.isNaN(x) ? null : x; }; const T = (id) => { const s = S[id]; const d = bad(s) ? NaN : Date.parse(s.state); return Number.isNaN(d) ? null : d; }; const now = Date.now();
    const sig = Object.values(p).flat().map((x) => S[x?.id || x]?.last_updated || S[x?.id || x]?.state).join('|'); if (sig === this._sg && !tick) return; this._sg = sig; const plan = bad(S[p.plan]) ? '' : S[p.plan].state; this._put('name', esc(c.name || (plan ? `Claude ${plan}` : 'Claude')));
    const set = (n, t) => { if (n.textContent !== t) n.textContent = t; }; let worst = 0;
    ['session', 'week'].forEach((k) => {
      const el = this._q(`[data-k=${k}]`); const v = V(p[k]); const re = T(p[k === 'session' ? 'sreset' : 'wreset']); const open = re != null && re > now; const lv = v == null ? 0 : v >= c.critical ? 2 : v >= c.warn ? 1 : 0; worst = Math.max(worst, lv); el.style.setProperty('--c', ['#4ADE80', '#FFB547', '#FF5A5F'][lv]);
      const a = el.querySelector('.ar'); a.style.strokeDashoffset = U * (1 - Math.min(100, v || 0) / 100); a.style.opacity = v > 0 ? 1 : 0; set(el.querySelector('.pv'), v == null ? '–' : `${Math.round(v)} %`); const part = open ? Math.min(1, Math.max(0, 1 - (re - now) / SPAN[k])) : null; const tm = el.querySelector('.tm'); tm.style.display = part == null ? 'none' : ''; if (part != null) tm.style.transform = `rotate(${(part * 360).toFixed(1)}deg)`;
      const d = re && new Date(re); set(el.querySelector('.re'), v == null ? 'Nicht erreichbar' : open ? `Neu in ${left(re - now)}` : 'Gerade frei'); set(el.querySelector('.pc2'), !open ? '' : k === 'session' ? `um ${clock(re)} Uhr` : `${d.toLocaleDateString('de-DE', { weekday: 'long' })}, ${clock(re)} Uhr`); el.setAttribute('aria-label', `${k === 'session' ? 'Sitzung' : 'Woche'}: ${v == null ? 'nicht erreichbar' : `${Math.round(v)} Prozent verbraucht`}`);
    });
    // Reicht es bis zum nächsten Reset?
    const lim = T(p.limit); const sr = T(p.sreset); const sv = V(p.session); const pl = this._q('.pl'); const hit = lim != null && sr != null && lim > now && lim < sr && sv > 0; pl.className = `pl ${worst === 2 || sv >= 100 ? 'c' : hit || worst === 1 ? 'w' : ''}`; set(pl, sv == null ? '' : sv >= 100 ? 'Limit erreicht' : hit ? `Voll gegen ${clock(lim)} Uhr` : sv > 0 ? 'Reicht bis zum Reset' : 'Bereit');
    const parts = p.parts.map((x) => ({ ...x, v: V(x.id) || 0 })); const sum = parts.reduce((a, x) => a + x.v, 0);
    if (!c.show_split || !parts.length) this._put('sp', ''); else { this._put('sp', `<div class="sp"><div class="st2">Verteilung diese Woche</div><div class="bar">${parts.map((x) => `<i style="--c:${x.c};flex:0 1 0"></i>`).join('')}</div><div class="le">${parts.map((x) => `<button class="l" data-a="info" data-e="${esc(x.id)}" style="--c:${x.c}"><ha-icon icon="${x.i}"></ha-icon><span>${x.n}</span><b class="cv"></b></button>`).join('')}</div></div>`); const bs = this._q('[data-s=sp]').querySelectorAll('.bar i'); const ls = this._q('[data-s=sp]').querySelectorAll('.l'); parts.forEach((x, i) => { bs[i].style.flexGrow = sum ? x.v : 0; bs[i].classList.toggle('z', !x.v); ls[i].classList.toggle('z', !x.v); ls[i].style.display = !x.v && i === 3 ? 'none' : ''; set(ls[i].querySelector('b'), `${Math.round(x.v)} %`); }); this._q('[data-s=sp]').querySelector('.bar').style.background = sum ? '' : 'rgba(127,127,140,0.22)'; }
    if (!this._at) this._load();
  },
  async _load() {
    const c = this._config; const id = this._p?.session; if (!c.show_history) { this._put('hi', ''); return; } if (!id || !this._hass?.callWS || Date.now() - this._at < 240000) return; this._at = Date.now(); const a = Date.now() - c.hours * 36e5;
    try {
      const r = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(a).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true, significant_changes_only: false }); const l = (r[id] || []).map((x) => [Math.max(a, (x.lc ?? x.lu) * 1000), parseFloat(x.s)]).filter((x) => !Number.isNaN(x[1])); if (l.length < 2) { this._put('hi', ''); return; }
      const now = Date.now(); const X = (t) => (((t - a) / (now - a)) * 300).toFixed(1); const top = Math.max(20, ...l.map((x) => x[1])); const Y = (v) => (50 - (v / top) * 46).toFixed(1); let d = `M${X(l[0][0])} ${Y(l[0][1])}`; l.slice(1).forEach(([t, v]) => { d += ` H${X(t)} V${Y(v)}`; }); d += ' H300'; const first = !this._html.hi;
      this._put('hi', `<div class="hi ${first ? 'new' : ''}"><svg viewBox="0 0 300 52" preserveAspectRatio="none" role="img" aria-label="Sitzungsnutzung der letzten ${c.hours} Stunden, höchstens ${Math.round(Math.max(...l.map((x) => x[1])))} Prozent"><path class="af" d="${d} V52 H${X(l[0][0])} Z"></path><path class="ln" d="${d}"></path></svg><div class="ax"><span>vor ${c.hours} Std.</span><span>Sitzung, höchstens ${Math.round(Math.max(...l.map((x) => x[1])))} %</span><span>jetzt</span></div></div>`);
    } catch (e) { /* ohne Verlauf bleibt der Rest nutzbar */ }
  },
};
const claudeSchema = () => [
  { name: 'entity', label: 'Claude-Konto', help: 'Ein Sensor des Kontos, z. B. „Sitzungsnutzung“. Leer lassen, dann findet die Karte ihn selbst.', selector: sel.ent('sensor') }, { name: 'name', label: 'Überschrift (optional)', selector: sel.text },
  { name: 'show_split', label: 'Verteilung auf die Anwendungen zeigen', selector: sel.bool }, { name: 'show_history', label: 'Verlauf der Sitzung zeigen', selector: sel.bool },
  more([{ name: 'warn', label: 'Gelb ab', selector: sel.num(10, 95, 5, '%') }, { name: 'critical', label: 'Rot ab', selector: sel.num(20, 100, 5, '%') }, { name: 'hours', label: 'Stunden im Verlauf', selector: sel.num(6, 72, 6) }, { name: 'animate', label: 'Animationen', selector: sel.bool }]),
];
register('rasphome-claude', 'RaspHome Claude', 'Deine Claude-Nutzung: Sitzung, Woche und Verteilung in einer Karte.', make('rasphome-claude', CLAUDE, claudeSchema, () => ({})), VERSION);
console.info(`%c RASPHOME-CLAUDE %c ${VERSION} `, 'background:#D97757;color:#14161c', '');
