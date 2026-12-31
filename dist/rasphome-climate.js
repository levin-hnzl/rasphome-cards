// RaspHome Klima – Temperatur als Ring, Luftfeuchtigkeit als Wasserstand, ohne Hintergrund
//   type: custom:rasphome-climate
//   entity: sensor.x_temperature        (die Luftfeuchtigkeit vom selben Gerät findet die Karte selbst)
// Optional: humidity, name, min: 0, max: 40, comfort_min: 19, comfort_max: 26, outdoor, frame, animate
const RH_CLIM_VERSION = '1.1.0';
const rhCEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhCNum = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
// Verlauf eines Sensors als [[Zeit, Wert], …]
const rhCHistory = async (hass, id, start) => {
  const r = await hass.callWS({ type: 'history/history_during_period', start_time: new Date(start).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true, significant_changes_only: false });
  return (r?.[id] || []).map((x) => [Math.max(start, (x.lu ?? x.lc) * 1000), parseFloat(x.s)]).filter((x) => !Number.isNaN(x[1]));
};

class RasphomeClimate extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-climate-editor'); }
  static getStubConfig(hass) {
    const id = Object.keys(hass?.states || {}).find((x) => x.startsWith('sensor.') && hass.states[x].attributes.device_class === 'temperature');
    return { entity: id || 'sensor.temperatur' };
  }

  setConfig(config) {
    if (!config?.entity) throw new Error('Bitte einen Temperatur-Sensor auswählen');
    this._config = { min: 0, max: 40, comfort_min: 19, comfort_max: 26, animate: true, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => {
        const k = e.target.closest('[data-e]')?.dataset.e; const id = k === 'h' ? this._hum() : k && this._config.entity;
        if (id) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } }));
      });
    }
    this._built = false; this._html = {}; this._hist = null;
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) { this._hass = hass; if (!this._config) return; if (!this._built) this._build(); this._update(); }
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => this._loadHistory(), 600000); if (this._built) this._loadHistory(); }
  disconnectedCallback() { clearInterval(this._t); }

  _hum() {
    const h = this._hass; const c = this._config;
    if (c.humidity) return c.humidity;
    const dev = h.entities?.[c.entity]?.device_id;
    return dev && Object.values(h.entities).find((e) => e.device_id === dev && h.states[e.entity_id]?.attributes.device_class === 'humidity')?.entity_id;
  }

  async _loadHistory() {
    if (!this._hass?.callWS || !this.isConnected) return;
    const now = Date.now(); const day = new Date().setHours(0, 0, 0, 0);
    try {
      const l = await rhCHistory(this._hass, this._config.entity, Math.min(day, now - 3600000));
      const today = l.filter((x) => x[0] >= day).map((x) => x[1]); const old = l.filter((x) => x[0] <= now - 3600000).pop() || l[0];
      this._hist = l.length ? { lo: Math.min(...today, l[l.length - 1][1]), hi: Math.max(...today, l[l.length - 1][1]), old: old?.[1] } : null;
    } catch (e) { this._hist = null; }
    this._update();
  }

  // Farbe passend zum Wohlfühlbereich
  _color(t) { const c = this._config; return t < c.comfort_min - 14 ? '#6AA8FF' : t < c.comfort_min ? '#4FC3FF' : t <= c.comfort_max ? '#4ADE80' : t <= c.comfort_max + 3 ? '#FF9F43' : '#FF5A5F'; }

  _build() {
    this._built = true;
    const c = this._config; const f = (t) => Math.max(0, Math.min(1, (t - c.min) / (c.max - c.min))) * 75;
    // Bereiche auf der Skala: zu kühl, angenehm, warm, heiß
    const stops = [[c.min, '#4FC3FF'], [c.comfort_min, '#4ADE80'], [c.comfort_max, '#FF9F43'], [c.comfort_max + 3, '#FF5A5F'], [c.max]];
    const zones = stops.slice(0, 4).map(([t, col], i) => { const a = f(t); const b = f(stops[i + 1][0]); return b - a > 0.2 ? `<circle class="zone" cx="120" cy="120" r="108" pathLength="100" stroke="${col}" stroke-dasharray="${Math.max(0, b - a - 0.6)} 100" stroke-dashoffset="${-a}"></circle>` : ''; }).join('');
    const wave = (n, h) => `<svg class="w w${n}" viewBox="0 0 400 200" preserveAspectRatio="none"><path d="M0 12${` q25 ${-h} 50 0 t50 0`.repeat(4)} V200 H0 Z"></path></svg>`;
    const r = (i, k) => { const x = Math.sin(i * 91.7 + k * 217.3) * 43758.5453; return x - Math.floor(x); };
    const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
    this._scenes = {
      frost: many(14, (i) => { const t = 5 + r(i, 1) * 5; const z = 3 + r(i, 2) * 3; return `<i class="fl" style="left:${(r(i, 3) * 100).toFixed(0)}%;width:${z.toFixed(1)}px;height:${z.toFixed(1)}px;--x:${(r(i, 4) * 30 - 15).toFixed(0)}px;animation-duration:${t.toFixed(1)}s;animation-delay:-${(r(i, 5) * t).toFixed(1)}s"></i>`; }),
      cool: many(4, (i) => `<i class="gust" style="top:${18 + i * 15}%;animation-duration:${(5 + r(i, 1) * 4).toFixed(1)}s;animation-delay:-${(r(i, 2) * 8).toFixed(1)}s"></i>`),
      good: many(9, (i) => { const t = 6 + r(i, 1) * 5; return `<i class="mote" style="left:${(10 + r(i, 3) * 80).toFixed(0)}%;top:${(20 + r(i, 6) * 60).toFixed(0)}%;--x:${(r(i, 4) * 36 - 18).toFixed(0)}px;animation-duration:${t.toFixed(1)}s;animation-delay:-${(r(i, 5) * t).toFixed(1)}s"></i>`; }),
      warm: many(6, (i) => { const t = 3.4 + r(i, 1) * 2; return `<svg class="heat" viewBox="0 0 12 60" style="left:${10 + i * 14}%;animation-duration:${t.toFixed(1)}s;animation-delay:-${(r(i, 5) * t).toFixed(1)}s"><path d="M6 60 Q0 50 6 40 T6 20 T6 0"></path></svg>`; }),
    };
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; container-type: inline-size; }
      ha-card { --d: min(74cqw, 256px); padding: 6px 0 2px; color: var(--primary-text-color); background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; text-align: center; overflow: visible; }
      ha-card.frame { padding: 18px 12px; border-radius: 26px; background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); }
      ha-icon { display: inline-flex; }
      .g { position: relative; width: var(--d); height: var(--d); margin: 0 auto calc(var(--d) * -0.06); }
      .g::before { content: ''; position: absolute; inset: -14%; border-radius: 50%; background: radial-gradient(closest-side, color-mix(in srgb, var(--c) 16%, transparent), transparent); pointer-events: none; }
      .g > svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; transform: rotate(135deg); }
      circle { fill: none; stroke-linecap: butt; } .zone { stroke-width: 7; opacity: 0.22; }
      .val { stroke: var(--c); stroke-width: 9; stroke-linecap: round; transition: stroke-dasharray 1.4s cubic-bezier(.3,.8,.3,1), stroke .6s; }
      .dot { position: absolute; inset: 0; transition: transform 1.4s cubic-bezier(.3,.8,.3,1); } .dot::after { content: ''; position: absolute; left: 50%; top: 5%; width: 15px; height: 15px; margin: -7.5px; border-radius: 50%; background: #fff; box-shadow: 0 0 0 3px color-mix(in srgb, var(--c) 45%, transparent); animation: dot 2.6s ease-in-out infinite; }
      .in { position: absolute; inset: 12%; border-radius: 50%; overflow: hidden; -webkit-mask: radial-gradient(closest-side, #000 92%, transparent); mask: radial-gradient(closest-side, #000 92%, transparent); }
      .water { position: absolute; left: 0; right: 0; top: 0; height: 110%; transform: translateY(var(--l, 100%)); transition: transform 1.8s ease; } .w { position: absolute; left: 0; top: 0; width: 200%; height: 100%; animation: flow 9s linear infinite; } .w1 { top: -5%; opacity: 0.6; animation-duration: 14s; animation-direction: reverse; }
      .w path { fill: rgba(64, 156, 255, 0.34); } .w1 path { fill: rgba(120, 200, 255, 0.28); }
      .sc i, .sc svg { position: absolute; display: block; }
      .fl { top: -6px; border-radius: 50%; background: #fff; opacity: 0.75; animation: fall linear infinite; }
      .gust { left: 0; width: 46%; height: 2px; border-radius: 2px; background: linear-gradient(90deg, transparent, rgba(160, 215, 255, 0.55), transparent); animation: gust ease-in-out infinite; }
      .mote { width: 5px; height: 5px; border-radius: 50%; background: var(--c); opacity: 0; animation: mote ease-in-out infinite; }
      .heat { bottom: 0; width: 12px; height: 60px; opacity: 0; animation: heat ease-out infinite; } .heat path { fill: none; stroke: var(--c); stroke-width: 2; stroke-linecap: round; }
      .mid { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-shadow: 0 1px 8px rgba(0,0,0,0.45); }
      button { font: inherit; color: inherit; text-shadow: inherit; background: none; border: none; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; } button:focus-visible { outline: 2px solid var(--c); outline-offset: 4px; border-radius: 10px; }
      .t { font-size: calc(var(--d) * 0.205); line-height: 1.05; font-weight: 700; letter-spacing: -1.5px; font-variant-numeric: tabular-nums; } .t small { font-size: 42%; font-weight: 500; opacity: 0.65; letter-spacing: 0; margin-left: 2px; vertical-align: 0.65em; }
      .h { margin-top: 6px; font-size: calc(var(--d) * 0.068); font-weight: 600; display: inline-flex; align-items: center; gap: 4px; min-height: 28px; } .h ha-icon { --mdc-icon-size: 1.15em; color: #8FD0FF; }
      .tr { position: absolute; left: 0; right: 0; bottom: 7%; font-size: 12px; opacity: 0.75; } .tr ha-icon { --mdc-icon-size: 22px; color: var(--c); } .tr.up ha-icon { animation: up 1.8s ease-in-out infinite; } .tr.down ha-icon { animation: down 1.8s ease-in-out infinite; }
      .txt { font-size: 16px; font-weight: 600; } .mm { margin-top: 3px; font-size: 13px; opacity: 0.6; min-height: 1.3em; }
      .still * { animation: none !important; } .still .sc { display: none; }
      @media (prefers-reduced-motion: reduce) { *, *::after { animation: none !important; } .sc { display: none; } }
      @keyframes flow { to { transform: translateX(-50%); } } @keyframes dot { 0%, 100% { scale: 0.85; } 50% { scale: 1.1; } }
      @keyframes fall { 0% { transform: translate(0, 0); } 50% { transform: translate(var(--x), 105px); } 100% { transform: translate(0, 210px); } }
      @keyframes gust { 0% { transform: translateX(-110%); opacity: 0; } 40%, 60% { opacity: 1; } 100% { transform: translateX(230%); opacity: 0; } }
      @keyframes mote { 0%, 100% { transform: translate(0, 12px); opacity: 0; } 50% { transform: translate(var(--x), -14px); opacity: 0.6; } }
      @keyframes heat { 0% { transform: translateY(20px); opacity: 0; } 40% { opacity: 0.45; } 100% { transform: translateY(-150px); opacity: 0; } }
      @keyframes up { 0%, 100% { transform: translateY(2px); } 50% { transform: translateY(-3px); } } @keyframes down { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }
    </style><ha-card class="${c.frame ? 'frame' : ''} ${c.animate ? '' : 'still'}"><div class="g">
      <div class="in" aria-hidden="true"><div class="sc" data-s="sc"></div><div class="water">${wave(1, 18)}${wave(2, 15)}</div></div>
      <svg viewBox="0 0 240 240" aria-hidden="true">${zones}<circle class="val" cx="120" cy="120" r="108" pathLength="100" stroke-dasharray="0 100"></circle></svg><div class="dot"></div>
      <div class="mid"><button class="t" data-e="t" data-s="t"></button><button class="h" data-e="h" data-s="h"></button></div><div class="tr" data-s="tr"></div></div>
      <div data-s="txt"></div></ha-card>`;
    this._loadHistory();
  }

  _put(k, html) { if (this._html[k] !== html) { this._html[k] = html; this.shadowRoot.querySelector(`[data-s=${k}]`).innerHTML = html; } }

  _text(t, h) {
    const c = this._config;
    if (c.outdoor) return t <= 0 ? 'Frost' : t <= 3 ? 'Kalt, Glätte möglich' : t < 10 ? 'Kalt' : t < 17 ? 'Frisch' : t < 25 ? 'Angenehm' : t < 30 ? 'Warm' : 'Heiß';
    const a = t < c.comfort_min - 3 ? 'Zu kalt' : t < c.comfort_min ? 'Etwas kühl' : t > c.comfort_max + 3 ? 'Zu warm' : t > c.comfort_max ? 'Etwas warm' : '';
    const b = h == null ? '' : h > 70 ? 'Sehr feucht, lüften' : h > 60 ? 'Etwas feucht' : h < 30 ? 'Sehr trocken' : h < 40 ? 'Etwas trocken' : '';
    return a && b ? `${a} · ${b[0].toLowerCase()}${b.slice(1)}` : a || b || 'Angenehm';
  }

  _update() {
    if (!this._built || !this._hass) return;
    const h = this._hass; const c = this._config; const $ = (s) => this.shadowRoot.querySelector(s);
    const num = (id) => { const v = parseFloat(h.states[id]?.state); return Number.isNaN(v) ? null : v; };
    const t = num(c.entity); const hu = num(this._hum()); const unit = h.states[c.entity]?.attributes.unit_of_measurement || '°C';
    const pos = t == null ? 0 : Math.max(0, Math.min(1, (t - c.min) / (c.max - c.min)));
    $('ha-card').style.setProperty('--c', t == null ? '#8b8f98' : this._color(t));
    $('.val').setAttribute('stroke-dasharray', `${(pos * 75).toFixed(2)} 100`); $('.val').style.opacity = t == null ? 0 : 1;
    $('.dot').style.transform = `rotate(${-135 + pos * 270}deg)`; $('.dot').style.opacity = t == null ? 0 : 1;
    $('.water').style.setProperty('--l', hu == null ? '105%' : `${((100 - hu) / 1.1).toFixed(1)}%`);
    const scene = t == null ? '' : t <= 3 ? 'frost' : t < c.comfort_min ? 'cool' : t <= c.comfort_max ? 'good' : 'warm';
    this._put('sc', c.animate && scene ? this._scenes[scene] : '');
    this._put('t', t == null ? '–' : `${rhCNum(t)}<small>${rhCEsc(unit)}</small>`);
    this._put('h', hu == null ? '' : `<ha-icon icon="mdi:water-percent"></ha-icon>${Math.round(hu)} %`);
    const d = this._hist?.old != null && t != null ? t - this._hist.old : 0; const tr = d >= 0.3 ? 'up' : d <= -0.3 ? 'down' : '';
    $('.tr').className = `tr ${tr}`;
    this._put('tr', tr ? `<ha-icon icon="mdi:arrow-${tr}-thin" title="${tr === 'up' ? 'steigt' : 'fällt'}"></ha-icon><div>${d > 0 ? '+' : '−'}${rhCNum(Math.abs(d))}° in 1 Std.</div>` : '');
    this._put('txt', `${c.name ? `<div class="mm">${rhCEsc(c.name)}</div>` : ''}<div class="txt">${t == null ? 'Sensor nicht erreichbar' : this._text(t, hu)}</div><div class="mm">${this._hist && t != null ? `Heute ${rhCNum(Math.min(this._hist.lo, t))}° bis ${rhCNum(Math.max(this._hist.hi, t))}°` : ''}</div>`);
  }

  getCardSize() { return 5; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 5 }; }
}

// ------------------------------------------------------------------ Einstellungen (Oberfläche)
class RasphomeClimateEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  get _def() { return { min: 0, max: 40, comfort_min: 19, comfort_max: 26, animate: true, frame: false, outdoor: false }; }

  _schema() {
    const ent = (device_class) => ({ entity: { filter: { domain: 'sensor', device_class } } }); const n = (min, max) => ({ number: { min, max, step: 1, mode: 'slider', unit_of_measurement: '°' } });
    return [
      { name: 'entity', label: 'Temperatur', required: true, selector: ent('temperature') },
      { name: 'humidity', label: 'Luftfeuchtigkeit (optional)', help: 'Leer lassen, wenn sie vom selben Gerät kommt.', selector: ent('humidity') },
      { name: 'name', label: 'Name (optional)', selector: { text: {} } },
      { name: 'outdoor', label: 'Draußen', selector: { boolean: {} } }, { name: 'animate', label: 'Animationen', selector: { boolean: {} } }, { name: 'frame', label: 'Als Karte hervorheben', selector: { boolean: {} } },
      { type: 'expandable', name: 'bereich', title: 'Angenehmer Bereich und Skala', icon: 'mdi:thermometer-lines', flatten: true, schema: [
        { name: 'comfort_min', label: 'Angenehm ab', selector: n(-10, 35) }, { name: 'comfort_max', label: 'Angenehm bis', selector: n(-5, 40) }, { name: 'min', label: 'Skala von', selector: n(-40, 20) }, { name: 'max', label: 'Skala bis', selector: n(20, 60) }] },
    ];
  }

  async _load() {
    if (this._loading) return;
    this._loading = true;
    if (!customElements.get('ha-form')) {
      const card = (await window.loadCardHelpers()).createCardElement({ type: 'button' });
      await card.constructor.getConfigElement?.();
      await customElements.whenDefined('ha-form');
    }
    const info = {};
    const walk = (list) => list.forEach((x) => { info[x.name] = x; if (x.schema) walk(x.schema); });
    const schema = this._schema(); walk(schema);
    const f = document.createElement('ha-form');
    f.computeLabel = (s) => info[s.name]?.label || s.title || s.name;
    f.computeHelper = (s) => info[s.name]?.help;
    f.schema = schema;
    f.addEventListener('value-changed', (e) => { e.stopPropagation(); this._changed(e.detail.value); });
    this._form = f;
    this.replaceChildren(f);
    this._sync();
  }

  _sync() {
    if (!this._hass || !this._config) return;
    if (!this._form) { this._load(); return; }
    this._form.hass = this._hass;
    if (this._shown !== this._config) { this._shown = this._config; this._form.data = { ...this._def, ...this._config }; }
  }

  // Nur speichern, was ausgefüllt ist und vom Standard abweicht
  _changed(value) {
    const v = { ...value }; const def = this._def;
    Object.keys(v).forEach((k) => { if (v[k] === def[k] || v[k] === '' || v[k] == null) delete v[k]; });
    this._config = v;
    this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config: v } }));
    this._sync();
  }
}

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
rhDefine('rasphome-climate', RasphomeClimate, RH_CLIM_VERSION);
rhDefine('rasphome-climate-editor', RasphomeClimateEditor, RH_CLIM_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-climate')) window.customCards.push({ type: 'rasphome-climate', name: 'RaspHome Klima', description: 'Temperatur und Luftfeuchtigkeit als bewegte Anzeige ohne Hintergrund.', preview: true });
console.info(`%c RASPHOME-CLIMATE %c ${RH_CLIM_VERSION} `, 'background:#4FC3FF;color:#14161c', '');
