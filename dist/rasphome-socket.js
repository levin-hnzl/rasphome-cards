// RaspHome Steckdose – zeigt den Strom fließen, als Kachel oder als große Ansicht
//   type: custom:rasphome-socket
//   entity: switch.laptop          (auch light, input_boolean, media_player, remote; Leistung, Strom, Spannung, Energie und Kindersicherung findet die Karte selbst)
//   layout: tile | full
// Optional: name, icon, icon_off, accent, color_from: light.x, effect, details: '#laptop', power,
//           battery, battery_state, price: input_number.x, hours: 24, confirm, animate, frame,
//           tap: details (Antippen öffnet das Pop-up, gedrückt halten schaltet), text_on, text_off
const RH_SOCK_VERSION = '1.2.2';
const rhSEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhSNum = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
// Verlauf eines Sensors als [[Zeit, Wert], …]
const rhSHistory = async (hass, id, start) => {
  const r = await hass.callWS({ type: 'history/history_during_period', start_time: new Date(start).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true, significant_changes_only: false });
  return (r?.[id] || []).map((x) => [Math.max(start, (x.lu ?? x.lc) * 1000), parseFloat(x.s)]).filter((x) => !Number.isNaN(x[1]));
};
const RH_SOCK_PARTS = {
  power: ['sensor', 'power', /_(power|leistung)$/], current: ['sensor', 'current', /_(current|stromstarke)$/], voltage: ['sensor', 'voltage', /_(voltage|spannung)$/],
  energy: ['sensor', 'energy', /_(energy|energie)$/], lock: ['switch', null, /_(child_lock|kindersicherung)$/],
};
const RH_SOCK_EFFECTS = [['plug', 'Allgemein (Stromwelle)'], ['lamp', 'Lampe'], ['garland', 'Lichterkette'], ['neon', 'Neonröhre'], ['printer', '3D-Drucker'], ['laptop', 'Laptop'], ['battery', 'Akku lädt'], ['tv', 'Fernseher']];
const RH_SOCK_ICONS = { plug: 'mdi:power-socket-de', lamp: 'mdi:lamp', garland: 'mdi:string-lights', neon: 'mdi:lightbulb-fluorescent-tube', printer: 'mdi:printer-3d-nozzle', laptop: 'mdi:laptop', battery: 'mdi:cellphone-charging', tv: 'mdi:television' };

class RasphomeSocket extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-socket-editor'); }
  static getStubConfig(hass) {
    const power = Object.keys(hass?.states || {}).filter((id) => /^sensor\..*_power$/.test(id)).map((id) => id.replace(/^sensor\.(.*)_power$/, 'switch.$1'));
    return { entity: power.find((id) => hass.states[id]) || Object.keys(hass?.states || {}).find((id) => id.startsWith('switch.')) || 'switch.steckdose' };
  }

  setConfig(config) {
    if (!/^(switch|light|input_boolean|media_player|remote)\./.test(config?.entity || '')) throw new Error('Bitte eine Steckdose auswählen (entity: switch.…)');
    this._config = { layout: 'tile', effect: 'plug', accent: '#FFB547', hours: 24, animate: true, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this._bind();
    }
    this._built = false; this._hist = null; this._html = {}; this._speed = null;
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._built) this._build();
    this._update();
  }

  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => this._loadHistory(), 300000); if (this._built) this._loadHistory(); }
  disconnectedCallback() { clearInterval(this._t); clearTimeout(this._holdT); clearTimeout(this._askT); }

  _find() {
    const h = this._hass; const c = this._config; const dev = h.entities?.[c.entity]?.device_id; const base = c.entity.split('.')[1];
    const ids = dev ? Object.values(h.entities).filter((e) => e.device_id === dev).map((e) => e.entity_id) : Object.keys(h.states).filter((id) => id.split('.')[1].startsWith(`${base}_`));
    const out = {};
    for (const [k, [dom, cls, re]] of Object.entries(RH_SOCK_PARTS)) {
      const pool = ids.filter((id) => id.startsWith(`${dom}.`) && id !== c.entity && h.states[id]);
      out[k] = c[k] || pool.find((id) => re.test(id)) || (cls && pool.find((id) => h.states[id].attributes.device_class === cls));
    }
    return out;
  }

  _val(id) { const v = parseFloat(this._hass.states[id]?.state); return Number.isNaN(v) ? null : v; }

  // ---------------------------------------------------------------- Bedienung
  _bind() {
    const root = this.shadowRoot; let held = false; let x = 0; let y = 0;
    root.addEventListener('contextmenu', (e) => { if (e.target.closest('.tile')) e.preventDefault(); });
    root.addEventListener('pointerdown', (e) => {
      if (!e.target.closest('.tile')) return;
      held = false; x = e.clientX; y = e.clientY; clearTimeout(this._holdT);
      this._holdT = setTimeout(() => { held = true; this._haptic('medium'); if (this._config.tap === 'details') this._toggle(); else this._details(); }, 500);
    });
    root.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - x, e.clientY - y) > 10) clearTimeout(this._holdT); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => root.addEventListener(t, () => clearTimeout(this._holdT)));
    root.addEventListener('click', (e) => {
      const a = e.target.closest('[data-a]')?.dataset.a;
      if (held || !a) { held = false; return; }
      this._haptic();
      if (a === 'toggle') { if (this._config.tap === 'details' && this._config.layout !== 'full') this._details(); else this._toggle(); }
      else if (a === 'lock') this._call('switch', 'toggle', this._p.lock);
      else if (this._p[a] || this._config[a]) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: this._p[a] || this._config[a] } }));
    });
    root.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.tile')) { e.preventDefault(); if (this._config.tap === 'details') this._details(); else this._toggle(); } });
  }

  // Fernseher und Player melden auch „playing“ oder „idle“
  _isOn() { const s = this._hass.states[this._config.entity]?.state; return this._config.entity.startsWith('media_player.') ? !!s && !['off', 'standby', 'unavailable', 'unknown'].includes(s) : s === 'on'; }

  _haptic(d = 'light') { this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: d })); }

  _details() {
    const to = this._config.details;
    if (!to) { this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: this._config.entity } })); return; }
    window.history.pushState(null, '', to);
    window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true, detail: { replace: false } }));
  }

  _toggle() {
    const on = this._isOn();
    if (on && this._config.confirm && !this._ask) {
      this._ask = true; clearTimeout(this._askT);
      this._askT = setTimeout(() => { this._ask = false; this._update(); }, 5000);
      this._update();
      return;
    }
    this._ask = false;
    this._call('homeassistant', on ? 'turn_off' : 'turn_on', this._config.entity);
  }

  async _call(domain, service, id) {
    try { await this._hass.callService(domain, service, { entity_id: id }); } catch (e) {
      this.dispatchEvent(new CustomEvent('hass-notification', { bubbles: true, composed: true, detail: { message: `Steckdose: ${e?.message || e}` } }));
    }
    this._update();
  }

  // ---------------------------------------------------------------- Verlauf (nur große Ansicht)
  async _loadHistory() {
    if (!this._built || this._config.layout !== 'full' || !this._hass?.callWS || !this.isConnected) return;
    const now = Date.now(); const day = new Date().setHours(0, 0, 0, 0); const from = now - (Number(this._config.hours) || 24) * 3600000;
    try {
      const [p, e] = await Promise.all([this._p.power ? rhSHistory(this._hass, this._p.power, from) : [], this._p.energy ? rhSHistory(this._hass, this._p.energy, day) : []]);
      this._hist = { p, from, now, e0: e.length ? e[0][1] : null };
      this._histHtml = this._graph();
    } catch (err) { if (!this._hist) { this._hist = { p: [], from, now, e0: null }; this._histHtml = ''; } }
    this._update();
  }

  _graph() {
    const g = this._hist;
    if (!g || g.p.length < 2) return '';
    const now = g.now; const max = Math.max(1, ...g.p.map((x) => x[1]));
    const step = Math.ceil(g.p.length / 240);
    const pts = g.p.filter((_, i) => i % step === 0 || i === g.p.length - 1);
    const X = (t) => ((t - g.from) / (now - g.from) * 320).toFixed(1); const Y = (v) => (64 - v / max * 56).toFixed(1);
    let d = `M${X(pts[0][0])} ${Y(pts[0][1])}`;
    pts.slice(1).forEach(([t, v]) => { d += ` H${X(t)} V${Y(v)}`; });
    d += ' H320';
    return `<div class="graph"><div class="gh"><span>Letzte ${this._config.hours} Stunden</span><span>max. ${rhSNum(max, max < 10 ? 1 : 0)} W</span></div>
      <svg viewBox="0 0 320 68" preserveAspectRatio="none" aria-hidden="true"><path class="area" d="${d} V68 H${X(pts[0][0])} Z"></path><path class="ln" d="${d}" vector-effect="non-scaling-stroke"></path></svg></div>`;
  }

  // ---------------------------------------------------------------- Aufbau
  _build() {
    this._built = true; this._bv = RH_SOCK_VERSION; this._p = this._find();
    const c = this._config;
    // Kleines Motiv oben rechts: bei allen Kacheln gleich groß, gleich blass, gleicher Platz
    const fx = {
      plug: '<svg viewBox="0 0 52 34"><path class="sine" d="M-26 17 q6.5 -22 13 0 t13 0 t13 0 t13 0 t13 0 t13 0 t13 0 t13 0"></path></svg>',
      lamp: '<svg viewBox="0 0 52 34"><circle class="core" cx="26" cy="28" r="5"></circle><g class="rays"><path d="M8 28 H15"></path><path d="M12 14 L18 19"></path><path d="M26 7 V15"></path><path d="M40 14 L34 19"></path><path d="M44 28 H37"></path></g></svg>',
      garland: '<svg viewBox="0 0 52 34"><path class="wire" d="M0 8 Q13 24 26 12 Q39 24 52 8"></path><g class="bulbs"><circle cx="7" cy="17" r="3.6"></circle><circle cx="19" cy="20" r="3.6"></circle><circle cx="33" cy="20" r="3.6"></circle><circle cx="45" cy="17" r="3.6"></circle></g></svg>',
      neon: '<svg viewBox="0 0 52 34"><path class="tube" d="M5 13 H47"></path><path class="tube t2" d="M5 23 H47"></path></svg>',
      printer: '<svg viewBox="0 0 52 34"><g class="lay"><path pathLength="100" d="M8 31 H44"></path><path pathLength="100" d="M41 26 H11"></path><path pathLength="100" d="M14 21 H38"></path><path pathLength="100" d="M35 16 H17"></path></g><path class="head" d="M4 3 h8 v4 l-4 5 l-4 -5 Z"></path></svg>',
      laptop: '<svg viewBox="0 0 52 34"><g class="code"><path d="M4 6 H34"></path><path d="M10 14 H46"></path><path d="M10 22 H32"></path><path d="M4 30 H20"></path></g></svg>',
      battery: '<svg viewBox="0 0 52 34"><rect class="case" x="3" y="6" width="42" height="22" rx="6"></rect><path class="cap" d="M49 14 V20"></path><rect class="fill" x="6.5" y="9.5" width="35" height="15" rx="3.5"></rect></svg>',
      tv: '<svg viewBox="0 0 52 34"><path class="scr" d="M9 3 H43 Q46 3 46 6 V23 Q46 26 43 26 H9 Q6 26 6 23 V6 Q6 3 9 3 Z M19 32 H33"></path><g class="pic"><path d="M12 20 V15"></path><path d="M18 20 V10"></path><path d="M24 20 V13"></path></g><path class="play" d="M31 9.5 L40 14.5 L31 19.5 Z"></path></svg>',
    }[c.effect] || '';
    const css = `
      :host { display: block; height: 100%; }
      ha-card { --s: 2.4s; position: relative; box-sizing: border-box; color: var(--primary-text-color); }
      ha-icon { display: flex; } button { font: inherit; color: inherit; border: none; background: none; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      .still *, .still *::before, .still *::after { animation: none !important; }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } }
      @keyframes spin { to { transform: rotate(360deg); } } @keyframes flow { to { transform: translateX(-50%); } }`;
    if (c.layout !== 'full') {
      this.shadowRoot.innerHTML = `<style>${css}
        :host { container-type: size; min-height: 60px; }
        .tile { height: 100%; padding: 14px 16px; border-radius: 26px; overflow: hidden; cursor: pointer; display: grid; grid-template: 'i .' 1fr 'n n' min-content 's s' min-content / auto 1fr; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
          background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); transition: background .5s ease, border-color .5s ease, transform .15s ease, opacity .3s ease; }
        .tile:active { transform: scale(0.97); } .tile:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
        .tile.on { background: linear-gradient(145deg, color-mix(in srgb, var(--a) 11%, transparent), rgba(255,255,255,0.055) 65%); border-color: color-mix(in srgb, var(--a) 20%, transparent); }
        .tile.gone { opacity: 0.4; } .tile.ask { background: rgba(255,90,95,0.32); }
        .ic { grid-area: i; position: relative; width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); transition: background .5s ease, box-shadow .5s ease, color .5s ease; }
        .ic ha-icon { --mdc-icon-size: 24px; } .on .ic { background: var(--a); color: #1b1b1f; }
        .n { grid-area: n; position: relative; margin-top: 12px; font-size: 15px; font-weight: 600; letter-spacing: 0.2px; } .st { grid-area: s; position: relative; font-size: 12px; opacity: 0.6; }
        .n, .st { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.35; }
        .fx { position: absolute; right: 14px; top: 19px; width: 52px; height: 34px; opacity: 0; transition: opacity .6s ease; pointer-events: none; color: color-mix(in srgb, var(--a) 80%, #fff); }
        .on .fx { opacity: 0.42; } .tile[data-e=battery] .fx { opacity: 0.42; }
        .fx svg { width: 100%; height: 100%; display: block; overflow: hidden; } .fx path { fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; } .fx circle { fill: currentColor; }
        .sine { animation: sine 2.6s linear infinite; }
        .core { animation: soft 3s ease-in-out infinite; } .rays path { animation: soft 3s ease-in-out infinite; } .rays path:nth-child(2) { animation-delay: .2s; } .rays path:nth-child(3) { animation-delay: .4s; } .rays path:nth-child(4) { animation-delay: .6s; } .rays path:nth-child(5) { animation-delay: .8s; }
        .fx .wire { stroke-width: 1.4; opacity: 0.6; } .bulbs circle { animation: soft 2s ease-in-out infinite; } .bulbs circle:nth-child(2) { animation-delay: -.5s; } .bulbs circle:nth-child(3) { animation-delay: -1s; } .bulbs circle:nth-child(4) { animation-delay: -1.5s; }
        .fx .tube { stroke-width: 3.4; animation: neon 6s linear infinite; } .fx .t2 { animation-delay: -2.4s; }
        .fx .code path { stroke-dasharray: 40; animation: draw 8s ease-in-out infinite both; stroke-width: 3; } .code path:nth-child(2) { animation-delay: .9s; } .code path:nth-child(3) { animation-delay: 1.8s; } .code path:nth-child(4) { animation-delay: 2.7s; }
        /* Drucker: Kopf und Schichten laufen auf derselben Zeitachse, jede Schicht entsteht genau unter der Düse; auf dem Rückweg nimmt er sie wieder weg */
        .fx .lay path { stroke-dasharray: 100; stroke-width: 3; animation: 7s linear infinite alternate; } .fx .lay path:nth-child(1) { animation-name: lay1; } .fx .lay path:nth-child(2) { animation-name: lay2; } .fx .lay path:nth-child(3) { animation-name: lay3; } .fx .lay path:nth-child(4) { animation-name: lay4; }
        .fx .head { fill: currentColor; stroke: none; animation: head 7s linear infinite alternate; }
        .fx .case { fill: none; stroke: currentColor; stroke-width: 2.4; } .fx .fill { fill: var(--lc, #34C759); transform-origin: 6.5px 0; transform: scaleX(var(--b, 0)); transition: transform 1s ease; } .charge .fill { animation: soft2 2.6s ease-in-out infinite; }
        /* Funke, der bei jeder eingeschalteten Kachel um den Rand gleitet: je mehr Watt, desto schneller */
        .orbit { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; pointer-events: none; opacity: 0; transition: opacity .8s ease; }
        .orbit rect { fill: none; x: 0.5px; y: 0.5px; width: calc(100% - 1px); height: calc(100% - 1px); rx: 25.5px; stroke: var(--a); stroke-width: 1.6; stroke-linecap: round; stroke-dasharray: calc(var(--l) * 1px) calc((100 - var(--l)) * 1px); animation: orbit calc(var(--s) * 2.6) linear infinite; }
        .orbit .o1 { --l: 20; opacity: 0.2; } .orbit .o2 { --l: 12; opacity: 0.3; } .orbit .o3 { --l: 5; opacity: 0.55; }
        .idle .orbit { opacity: 0.45; } .live .orbit { opacity: 0.95; }
        @keyframes orbit { from { stroke-dashoffset: calc(var(--l) * 1px); } to { stroke-dashoffset: calc((var(--l) - 100) * 1px); } }
        @keyframes sine { to { transform: translateX(26px); } }
        @keyframes soft { 0%, 100% { opacity: 1; } 50% { opacity: 0.3; } }
        @keyframes neon { 0%, 8%, 11%, 60%, 63%, 100% { opacity: 1; } 9.5% { opacity: 0.35; } 61.5% { opacity: 0.5; } }
        @keyframes draw { 0% { stroke-dashoffset: 40; opacity: 1; } 18%, 86% { stroke-dashoffset: 0; opacity: 1; } 100% { stroke-dashoffset: 0; opacity: 0; } }
        @keyframes lay1 { 0%, 3.99% { stroke-dashoffset: 100; opacity: 0; } 4% { stroke-dashoffset: 100; opacity: 1; } 22%, 100% { stroke-dashoffset: 0; opacity: 1; } }
        @keyframes lay2 { 0%, 25.99% { stroke-dashoffset: 100; opacity: 0; } 26% { stroke-dashoffset: 100; opacity: 1; } 43%, 100% { stroke-dashoffset: 0; opacity: 1; } }
        @keyframes lay3 { 0%, 46.99% { stroke-dashoffset: 100; opacity: 0; } 47% { stroke-dashoffset: 100; opacity: 1; } 61%, 100% { stroke-dashoffset: 0; opacity: 1; } }
        @keyframes lay4 { 0%, 64.99% { stroke-dashoffset: 100; opacity: 0; } 65% { stroke-dashoffset: 100; opacity: 1; } 77%, 100% { stroke-dashoffset: 0; opacity: 1; } }
        @keyframes head { 0%, 4% { transform: translate(0, 17.5px); stroke-dashoffset: 0; } 22% { transform: translate(36px, 17.5px); } 26% { transform: translate(33px, 12.5px); } 43% { transform: translate(3px, 12.5px); } 47% { transform: translate(6px, 7.5px); } 61% { transform: translate(30px, 7.5px); } 65% { transform: translate(27px, 2.5px); } 77% { transform: translate(9px, 2.5px); } 83%, 100% { transform: translate(9px, -2px); stroke-dashoffset: 1; } }
        @keyframes soft2 { 50% { opacity: 0.55; } }
        .fx .scr { stroke-width: 2.4; } .fx .pic path { stroke-width: 2.6; animation: soft 3.4s ease-in-out infinite; } .pic path:nth-child(2) { animation-delay: -1.1s; } .pic path:nth-child(3) { animation-delay: -2.2s; }
        .fx .play { fill: currentColor; stroke: none; animation: soft 3s ease-in-out infinite; }
        @container (max-height: 104px) { .tile { padding: 10px 14px; border-radius: 20px; grid-template: 'i n' 1fr 'i s' 1fr / 40px 1fr; column-gap: 12px; } .orbit rect { rx: 19.5px; } .ic { width: 40px; height: 40px; align-self: center; } .n { margin: 0; align-self: end; font-size: 14px; } .st { align-self: start; } .fx { right: 10px; top: auto; bottom: 8px; width: 40px; height: 26px; } .on .fx, .tile[data-e=battery] .fx { opacity: 0.26; } }
      </style><ha-card class="tile" data-a="toggle" data-e="${rhSEsc(c.effect)}" role="button" tabindex="0"><div class="fx" aria-hidden="true">${fx}</div><svg class="orbit" aria-hidden="true"><rect class="o1" pathLength="100"></rect><rect class="o2" pathLength="100"></rect><rect class="o3" pathLength="100"></rect></svg><div class="ic"><ha-icon></ha-icon></div><div class="n"></div><div class="st"></div></ha-card>`;
      return;
    }
    this.shadowRoot.innerHTML = `<style>${css}
      :host { container-type: inline-size; height: auto; }
      ha-card { padding: 4px; background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; }
      ha-card.frame { padding: 16px; border-radius: 26px; background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); }
      .scene { position: relative; width: min(100%, 420px); margin: 0 auto; aspect-ratio: 340 / 130; container-type: inline-size; cursor: pointer; display: block; }
      .scene svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
      .plate { fill: rgba(255,255,255,0.08); stroke: rgba(255,255,255,0.18); } .well { fill: rgba(0,0,0,0.35); stroke: rgba(255,255,255,0.14); } .hole { fill: rgba(255,255,255,0.35); }
      .plug { transition: transform .45s cubic-bezier(.5, 1.6, .5, 1), opacity .4s; transform: translateX(40px); } .on .plug { transform: none; }
      .plug .bd { fill: #d9dce3; } .plug .pin { fill: #9aa0ab; } .plug .hd { fill: #b9bec8; }
      .cable { fill: none; stroke: rgba(255,255,255,0.18); stroke-width: 5; stroke-linecap: round; transition: opacity .35s; } .c-on { opacity: 0; } .on .c-on { opacity: 1; } .on .c-off { opacity: 0; }
      .pulse { fill: none; stroke: var(--a); stroke-width: 4; stroke-linecap: round; stroke-dasharray: 9 24.333; opacity: 0; transition: opacity .5s; animation: run var(--s) linear infinite; } .live .pulse { opacity: 1; } .idle .pulse { opacity: 0.3; }
      .zap { opacity: 0; stroke: #fff; stroke-width: 2.5; stroke-linecap: round; } .spark .zap { animation: zap .55s ease-out; }
      .dev { position: absolute; left: 83%; top: 50%; width: 24cqw; height: 24cqw; margin: -12cqw; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.09); transition: background .5s, box-shadow .5s, color .5s; } .dev ha-icon { --mdc-icon-size: 11cqw; }
      .on .dev { background: var(--a); color: #1b1b1f; } .dev::before { content: ''; position: absolute; inset: 0; border-radius: 50%; border: 2px solid var(--a); box-sizing: border-box; opacity: 0; } .live .dev::before { animation: ring calc(var(--g) * 1.6) ease-out infinite; }
      .bat { position: absolute; inset: -8px; border-radius: 50%; background: conic-gradient(var(--lc, #34C759) var(--b, 0%), rgba(255,255,255,0.12) 0); -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 4px), #000 calc(100% - 3.5px)); mask: radial-gradient(closest-side, transparent calc(100% - 4px), #000 calc(100% - 3.5px)); }
      .mid { text-align: center; margin-top: 6px; } .big { font-size: 46px; line-height: 1.1; font-weight: 700; letter-spacing: -1.2px; font-variant-numeric: tabular-nums; } .big small { font-size: 20px; font-weight: 500; opacity: 0.6; margin-left: 5px; letter-spacing: 0; } .sub { font-size: 14px; opacity: 0.7; margin-top: 2px; }
      .main { width: 100%; min-height: 50px; margin-top: 16px; border-radius: 22px; font-size: 15px; font-weight: 600; display: flex; align-items: center; justify-content: center; gap: 8px; background: rgba(255,255,255,0.10); transition: background .3s, transform .12s; } .main:active { transform: scale(0.98); } .main ha-icon { --mdc-icon-size: 22px; }
      .main.go { background: var(--a); color: #1b1b1f; } .main.ask { background: #FF5A5F; color: #fff; } button:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
      .tiles { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; } .t { flex: 1 1 calc(50% - 8px); min-width: 130px; box-sizing: border-box; min-height: 58px; padding: 9px 12px; border-radius: 20px; display: flex; align-items: center; gap: 10px; text-align: left; background: rgba(255,255,255,0.08); }
      .t > span:first-child { width: 36px; height: 36px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); } .t ha-icon { --mdc-icon-size: 20px; } .t.act > span:first-child { background: var(--a); color: #1b1b1f; }
      .t div { min-width: 0; } .t b, .t i { display: block; font-style: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .t b { font-size: 14px; font-weight: 600; font-variant-numeric: tabular-nums; } .t i { font-size: 12px; opacity: 0.6; }
      .graph { margin-top: 18px; } .gh { display: flex; justify-content: space-between; font-size: 12px; opacity: 0.6; padding: 0 4px 6px; } .graph svg { width: 100%; height: 74px; display: block; overflow: visible; }
      .area { fill: color-mix(in srgb, var(--a) 20%, transparent); } .ln { fill: none; stroke: var(--a); stroke-width: 2; stroke-linejoin: round; } .graph.new svg { animation: reveal 1.1s ease-out both; }
      @keyframes run { to { stroke-dashoffset: -33.333; } } @keyframes zap { 0% { opacity: 0; } 20% { opacity: 1; } 100% { opacity: 0; } }
      @keyframes ring { 0% { transform: scale(1); opacity: 0.45; } 80%, 100% { transform: scale(1.32); opacity: 0; } }
      @keyframes reveal { from { clip-path: inset(-10px 100% -10px 0); } to { clip-path: inset(-10px -5px -10px 0); } }
    </style><ha-card><button class="scene" data-a="toggle" aria-label="Steckdose schalten">
      <svg viewBox="0 0 340 130" aria-hidden="true">
        <rect class="plate" x="8" y="27" width="76" height="76" rx="16"></rect><circle class="well" cx="46" cy="65" r="28"></circle><circle class="hole" cx="46" cy="54" r="3.6"></circle><circle class="hole" cx="46" cy="76" r="3.6"></circle>
        <path class="cable c-off" d="M132 65 C160 65 158 112 196 108 C226 105 218 65 246 65"></path><path class="cable c-on" d="M92 65 C140 65 134 104 172 98 C208 92 200 65 246 65"></path>
        <path class="pulse" pathLength="100" d="M92 65 C140 65 134 104 172 98 C208 92 200 65 246 65"></path>
        <g class="plug"><rect class="pin" x="44" y="51.5" width="12" height="5" rx="2"></rect><rect class="pin" x="44" y="73.5" width="12" height="5" rx="2"></rect><rect class="bd" x="54" y="44" width="24" height="42" rx="9"></rect><rect class="hd" x="76" y="57" width="18" height="16" rx="6"></rect></g>
        <g class="zap"><path d="M44 30 L38 18"></path><path d="M62 28 L66 15"></path><path d="M44 100 L38 112"></path><path d="M62 102 L66 115"></path><path d="M26 65 L13 65"></path></g>
      </svg><div class="dev"><div class="bat" hidden></div><ha-icon></ha-icon></div></button>
      <div class="mid" data-s="mid"></div><div data-s="btn"></div><div data-s="tiles"></div><div data-s="graph"></div></ha-card>`;
    this._loadHistory();
  }

  _put(k, html) { if (this._html[k] !== html) { this._html[k] = html; this.shadowRoot.querySelector(`[data-s=${k}]`).innerHTML = html; } }

  _update() {
    if (!this._built || !this._hass) return;
    if (this._bv !== RH_SOCK_VERSION) { this._html = {}; this._speed = null; this._build(); } // von einer älteren Datei aufgebaut
    const h = this._hass; const c = this._config; const $ = (s) => this.shadowRoot.querySelector(s); const card = $('ha-card');
    if (!this._p.power) this._p = this._find();
    const p = this._p; const st = h.states[c.entity]; const on = this._isOn(); const gone = !st || st.state === 'unavailable';
    const w = this._val(p.power); const live = on && w != null && w >= 1; const idle = on && !live;
    const bat = c.battery ? this._val(c.battery) : null;
    const charge = !!c.battery_state && ['charging', 'on', 'true'].includes(String(h.states[c.battery_state]?.state).toLowerCase());
    const rgb = c.color_from && h.states[c.color_from]?.state === 'on' && h.states[c.color_from].attributes.rgb_color;
    const color = rgb ? `rgb(${rgb.join(',')})` : c.battery_state && charge ? '#34C759' : c.accent;
    const speed = w > 0 ? Math.max(0.45, 3.4 - Math.log10(1 + w) * 1.05) : 4;
    card.style.setProperty('--a', color);
    if (!this._speed || Math.abs(speed / this._speed - 1) > 0.3) { this._speed = speed; card.style.setProperty('--s', `${speed.toFixed(1)}s`); card.style.setProperty('--g', `${(speed * 1.2).toFixed(1)}s`); }
    const lc = bat == null ? '' : bat <= 15 ? '#FF5A5F' : bat <= 35 ? '#FFB547' : '#34C759';
    if (lc) card.style.setProperty('--lc', lc);
    const cls = { on, live, idle, gone, charge: charge && on, still: !c.animate, ask: !!this._ask, frame: !!c.frame };
    Object.entries(cls).forEach(([k, v]) => card.classList.toggle(k, v));
    const base = RH_SOCK_ICONS[c.effect] || RH_SOCK_ICONS.plug;
    const icon = (!on && c.icon_off) || c.icon || (c.effect === 'battery' ? (charge && on ? 'mdi:cellphone-charging' : 'mdi:cellphone') : base);
    const ic = $('.ic ha-icon, .dev ha-icon'); if (ic.getAttribute('icon') !== icon) ic.setAttribute('icon', icon);
    const name = c.name || st?.attributes.friendly_name || c.entity;
    const watt = w == null ? '' : `${rhSNum(w, w < 10 ? 1 : 0)} W`;
    if (c.layout !== 'full') {
      $('.n').textContent = name;
      $('.st').textContent = this._ask ? 'Sicher? Nochmal tippen' : gone ? 'Nicht erreichbar' : [on ? c.text_on || 'An' : c.text_off || 'Aus', on && watt, bat != null && `${Math.round(bat)} %`].filter(Boolean).join(' · ');
      card.setAttribute('aria-pressed', on);
      if (c.effect === 'battery') card.style.setProperty('--b', bat == null ? 0 : Math.max(0.06, bat / 100));
      return;
    }
    if (this._was === false && on) { card.classList.add('spark'); setTimeout(() => card.classList.remove('spark'), 650); }
    this._was = on;
    const be = $('.bat'); be.hidden = bat == null; if (bat != null) be.style.setProperty('--b', `${bat}%`);
    this._put('mid', `<div class="big">${w == null ? '–' : rhSNum(on ? w : 0, on && w < 10 ? 1 : 0)}<small>W</small></div><div class="sub">${gone ? 'Nicht erreichbar' : !on ? 'Ausgeschaltet' : charge ? 'Lädt gerade' : live ? 'Strom fließt' : 'An, aber im Standby'}</div>`);
    this._put('btn', `<button class="main ${this._ask ? 'ask' : on ? '' : 'go'}" data-a="toggle"><ha-icon icon="mdi:${this._ask ? 'alert' : 'power'}"></ha-icon>${this._ask ? 'Sicher ausschalten?' : on ? 'Ausschalten' : 'Einschalten'}</button>`);
    const t = (a, i, b, s, act = '') => `<button class="t ${act}" data-a="${a}"><span><ha-icon icon="mdi:${i}"></ha-icon></span><div><b>${b}</b><i>${s}</i></div></button>`;
    const A = this._val(p.current); const V = this._val(p.voltage); const E = this._val(p.energy); const lock = h.states[p.lock]?.state;
    const today = E != null && this._hist?.e0 != null ? Math.max(0, E - this._hist.e0) : null; const price = c.price ? this._val(c.price) : null;
    this._put('tiles', `<div class="tiles">${bat != null ? t('battery', charge ? 'battery-charging' : 'battery', `${Math.round(bat)} %`, charge ? 'Akku, lädt' : 'Akku') : ''}${today != null ? t('energy', 'calendar-today', `${rhSNum(today, 2)} kWh`, `Heute${price != null ? ` · ${rhSNum(today * price, 2)} €` : ''}`) : ''}${E != null ? t('energy', 'counter', `${rhSNum(E, E < 100 ? 1 : 0)} kWh`, `Gesamt${price != null ? ` · ${rhSNum(E * price, 2)} €` : ''}`) : ''}${A != null ? t('current', 'current-ac', `${rhSNum(A, 2)} A`, 'Stromstärke') : ''}${V != null ? t('voltage', 'sine-wave', `${rhSNum(V, 0)} V`, 'Spannung') : ''}${lock && lock !== 'unavailable' ? t('lock', lock === 'on' ? 'lock' : 'lock-open-variant-outline', 'Kindersicherung', lock === 'on' ? 'An' : 'Aus', lock === 'on' ? 'act' : '') : ''}</div>`);
    // Die Kurve kommt aus dem letzten Abruf (alle 5 Minuten). Neue Messwerte lassen sie in Ruhe.
    if (this._histHtml && this._html.graph !== this._histHtml) {
      const first = !this._html.graph; this._put('graph', this._histHtml);
      if (first) $('.graph').classList.add('new');
    }
  }

  getCardSize() { return this._config?.layout === 'full' ? 7 : 2; }
  getGridOptions() { return this._config?.layout === 'full' ? { columns: 12, rows: 'auto', min_columns: 6 } : { columns: 6, rows: 2.2, min_columns: 4, min_rows: 1 }; }
}

// ------------------------------------------------------------------ Einstellungen (Oberfläche)
class RasphomeSocketEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  get _def() { return { tap: 'toggle', layout: 'tile', effect: 'plug', accent: '#FFB547', hours: 24, animate: true, confirm: false, frame: false }; }

  _schema() {
    const opt = (l) => l.map(([value, label]) => ({ value, label })); const ent = (domain, more) => ({ entity: { filter: { domain, ...more } } });
    return [
      { name: 'entity', label: 'Steckdose', help: 'Leistung, Spannung und den Rest findet die Karte selbst.', required: true, selector: ent(['switch', 'light', 'input_boolean', 'media_player', 'remote']) },
      { name: 'layout', label: 'Ansicht', selector: { select: { mode: 'list', options: opt([['tile', 'Kachel'], ['full', 'Groß, z. B. im Pop-up']]) } } },
      { name: 'effect', label: 'Was hängt dran? (Animation)', selector: { select: { mode: 'dropdown', options: opt(RH_SOCK_EFFECTS) } } },
      { name: 'name', label: 'Name (optional)', selector: { text: {} } },
      { name: 'accent', label: 'Farbe', selector: { select: { mode: 'dropdown', custom_value: true, options: opt([['#FFB547', 'Gelb'], ['#FF7027', 'Orange'], ['#FF5A5F', 'Rot'], ['#FF7AB6', 'Pink'], ['#A78BFA', 'Lila'], ['#7C9CFF', 'Blau'], ['#7FD4FF', 'Hellblau'], ['#4ADE80', 'Grün']]) } } },
      { name: 'animate', label: 'Animationen', selector: { boolean: {} } },
      { name: 'confirm', label: 'Vor dem Ausschalten nachfragen', selector: { boolean: {} } },
      { type: 'expandable', name: 'akku', title: 'Akku', icon: 'mdi:battery-charging', flatten: true, schema: [
        { name: 'battery', label: 'Akkustand', selector: ent('sensor', { device_class: 'battery' }) }, { name: 'battery_state', label: 'Ladezustand (lädt oder nicht)', selector: ent(['sensor', 'binary_sensor']) }] },
      { type: 'expandable', name: 'mehr', title: 'Weitere Einstellungen', icon: 'mdi:cog-outline', flatten: true, schema: [
        { name: 'icon', label: 'Icon', selector: { icon: {} } }, { name: 'icon_off', label: 'Icon, wenn aus', selector: { icon: {} } },
        { name: 'details', label: 'Pop-up', help: 'Zum Beispiel #laptop. Leer lassen für die normalen Details.', selector: { text: {} } },
        { name: 'tap', label: 'Antippen', selector: { select: { mode: 'dropdown', options: opt([['toggle', 'schaltet, gedrückt halten öffnet Pop-up'], ['details', 'öffnet Pop-up, gedrückt halten schaltet']]) } } },
        { name: 'text_on', label: 'Text, wenn an', selector: { text: {} } }, { name: 'text_off', label: 'Text, wenn aus', selector: { text: {} } },
        { name: 'color_from', label: 'Farbe von diesem Licht übernehmen', selector: ent('light') },
        { name: 'power', label: 'Anderer Leistungs-Sensor', selector: ent('sensor', { device_class: 'power' }) },
        { name: 'price', label: 'Strompreis je kWh', help: 'Für die Kosten in der großen Ansicht.', selector: ent(['input_number', 'sensor', 'number']) },
        { name: 'hours', label: 'Verlauf', selector: { number: { min: 6, max: 168, step: 6, mode: 'slider', unit_of_measurement: 'h' } } },
        { name: 'frame', label: 'Große Ansicht als Karte hervorheben', selector: { boolean: {} } }] },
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
rhDefine('rasphome-socket', RasphomeSocket, RH_SOCK_VERSION);
rhDefine('rasphome-socket-editor', RasphomeSocketEditor, RH_SOCK_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-socket')) window.customCards.push({ type: 'rasphome-socket', name: 'RaspHome Steckdose', description: 'Steckdose mit sichtbarem Stromfluss, als Kachel oder große Ansicht.', preview: true });
console.info(`%c RASPHOME-SOCKET %c ${RH_SOCK_VERSION} `, 'background:#FFB547;color:#14161c', '');
