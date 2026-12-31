// RaspHome Licht – Lampe und Farb-Presets, beide mit Editor
//   rasphome-light     Lampe mit Helligkeit, Farbe und Farbton                        entity, shape, left, right
//   rasphome-presets   Farb-Presets als kleine Szenen                                 entities: [light.x]
const RH_PL_VERSION = '1.0.0';
const rhPEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhPNum = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const rhPRnd = (i, k = 1) => { const x = Math.sin(i * 91.7 + k * 13.3) * 4375.5; return x - Math.floor(x); };
const rhPRep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const rhPWave = (cls = '') => `<svg class="wv ${cls}" viewBox="0 0 400 200" preserveAspectRatio="none"><path d="M0 12${' q25 -14 50 0 t50 0'.repeat(4)} V200 H0 Z"></path></svg>`;
const RH_PL_CSS = `
  :host { display: block; } * { box-sizing: border-box; }
  ha-card { position: relative; padding: 16px 18px; border-radius: 26px; overflow: hidden; color: var(--primary-text-color); background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); }
  ha-card.bare { background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; padding: 4px; overflow: visible; }
  ha-icon { display: flex; } button { font: inherit; color: inherit; background: none; border: none; padding: 0; margin: 0; cursor: pointer; text-align: left; -webkit-tap-highlight-color: transparent; } button:focus-visible, [tabindex]:focus-visible { outline: 2px solid var(--a, #7FD4FF); outline-offset: 2px; }
  .name { font-size: 14px; font-weight: 600; } .big { font-size: 38px; line-height: 1.1; font-weight: 700; letter-spacing: -1px; font-variant-numeric: tabular-nums; } .big small { font-size: 17px; font-weight: 500; opacity: 0.6; margin-left: 4px; letter-spacing: 0; } .mut { font-size: 13px; line-height: 1.4; opacity: 0.7; }
  .wv { position: absolute; left: 0; top: 0; width: 200%; height: 100%; animation: flow 7s linear infinite; } .wv.b { top: -4%; opacity: 0.5; animation-duration: 11s; animation-direction: reverse; } .wv path { fill: currentColor; }
  @keyframes flow { to { transform: translateX(-50%); } } @keyframes spin { to { transform: rotate(360deg); } }
  .still *, .still *::before, .still *::after { animation: none !important; } @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }`;

// Gemeinsame Bausteine, werden in jede Karte kopiert
class RhPlusBase {
  set hass(hass) { this._hass = hass; if (this._config && !this._built) { this._built = true; this._html = {}; this._build(); } if (this._config) this._update(); }
  _init(config) {
    this._config = config;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => { const t = e.target.closest('[data-e],[data-a]'); if (!t) return; if (t.dataset.a) this._act(t.dataset.a, t); else if (t.dataset.e) this._info(t.dataset.e); });
    }
    this._built = false;
    if (this._hass) this.hass = this._hass;
  }
  _act() {}
  _q(s) { return this.shadowRoot.querySelector(s); }
  _val(id) { const v = parseFloat(this._hass.states[id]?.state); return Number.isNaN(v) ? null : v; }
  _put(k, html) { if (this._html[k] !== html) { this._html[k] = html; this._q(`[data-s=${k}]`).innerHTML = html; } }
  _fire(type, detail) { this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail })); }
  _info(entityId) { this._fire('hass-more-info', { entityId }); }
  async _call(domain, service, data) { try { await this._hass.callService(domain, service, data); } catch (e) { this._fire('hass-notification', { message: `RaspHome: ${e?.message || e}` }); } }
  _shell(css, body, cls = '') { this.shadowRoot.innerHTML = `<style>${RH_PL_CSS}${css}</style><ha-card class="${this._config.animate === false ? 'still' : ''} ${cls}">${body}</ha-card>`; }
}

// ------------------------------------------------------------------ Lampe
const RH_PL_SHAPES = [['wall', 'Wandlampe (Licht nach oben und unten)'], ['strip', 'LED-Streifen'], ['spot', 'Spots'], ['speaker', 'Lautsprecher'], ['bulb', 'Glühbirne']];
class RasphomeLight extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-light-editor'); }
  static getStubConfig(hass) { return { entity: Object.keys(hass?.states || {}).find((x) => x.startsWith('light.')) || 'light.lampe' }; }
  setConfig(config) { if (!/^light\./.test(config?.entity || '')) throw new Error('Bitte eine Lampe auswählen (entity: light.…)'); this._tg = ''; this._open = !!config.expanded; this._drag = null; this._hold = {}; this._init({ shape: 'bulb', animate: true, ...config }); this._bindDrag(); }
  disconnectedCallback() { clearTimeout(this._rel); }

  _bindDrag() {
    if (this._bound) return; this._bound = true; const root = this.shadowRoot;
    const pos = (e) => { const r = this._drag.el.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left - 14) / (r.width - 28))); };
    root.addEventListener('pointerdown', (e) => { const el = e.target.closest('.sl'); if (!el || e.button > 0) return; this._drag = { el, k: el.dataset.k, x: e.clientX, y: e.clientY, go: e.pointerType === 'mouse' }; if (this._drag.go) this._slide(pos(e)); });
    const move = (e) => { const d = this._drag; if (!d) return; if (!d.go) { const dx = Math.abs(e.clientX - d.x); const dy = Math.abs(e.clientY - d.y); if (dy > 10 && dy > dx) { this._drag = null; return; } if (dx < 6) return; d.go = true; } try { d.el.setPointerCapture(e.pointerId); } catch (x) { /* egal */ } this._slide(pos(e)); };
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', (e) => { const d = this._drag; if (!d) return; this._slide(pos(e), true); this._drag = null; });
    root.addEventListener('pointercancel', () => { this._drag = null; this._hold = {}; this._update(); });
    root.addEventListener('keydown', (e) => { const el = e.target.closest('.sl'); const s = { ArrowRight: 0.05, ArrowUp: 0.05, ArrowLeft: -0.05, ArrowDown: -0.05 }[e.key]; if (!el || !s) return; e.preventDefault(); this._drag = { el, k: el.dataset.k }; this._slide(Math.max(0, Math.min(1, parseFloat(el.style.getPropertyValue('--p')) + s)), true); this._drag = null; });
  }

  // Beim Ziehen sofort anzeigen, höchstens viermal pro Sekunde senden
  _slide(p, end) {
    const k = this._drag.k; this._hold[k] = p; this._update(); const now = Date.now();
    if (end || now - (this._sent || 0) > 250) { this._sent = now; this._send(k, p); }
    clearTimeout(this._rel); this._rel = setTimeout(() => { if (this._drag) return; this._hold = {}; this._update(); }, 2500);
  }

  _send(k, p) {
    const id = this._target(); const data = { entity_id: id };
    if (k === 'b') { const v = Math.round(p * 100); if (!v) { this._call('light', 'turn_off', data); return; } data.brightness_pct = v; } else if (k === 't') data.color_temp_kelvin = Math.round(this._kr(id)[0] + p * (this._kr(id)[1] - this._kr(id)[0])); else { const cur = this._hs(id); data.hs_color = k === 'c' ? [Math.round(p * 360), cur[1] < 15 ? 100 : Math.round(cur[1])] : [Math.round(cur[0]), Math.round(p * 100)]; }
    this._call('light', 'turn_on', data);
  }

  _target() { return this._tg ? this._config[this._tg] : this._config.entity; }
  _kr(id) { const a = this._hass.states[id]?.attributes || {}; return [a.min_color_temp_kelvin || 2000, a.max_color_temp_kelvin || 6500]; }
  _hs(id) { const s = this._hass.states[id]; const hs = s?.attributes.hs_color || [30, 60]; return [this._hold.c != null ? this._hold.c * 360 : hs[0], this._hold.s != null ? this._hold.s * 100 : hs[1]]; }
  _look(id) {
    const s = this._hass.states[id]; const on = s?.state === 'on'; const act = !this._tg || id === this._target(); const a = s?.attributes || {}; let b = on ? (a.brightness ?? 255) / 255 : 0; if (act && this._hold.b != null) b = this._hold.b;
    let rgb = a.rgb_color; if (act && (this._hold.c != null || this._hold.s != null)) { const [h, q] = this._hs(this._target()); return { on: b > 0, b, col: `hsl(${h.toFixed(0)} 100% ${(100 - q / 2).toFixed(0)}%)`, gone: false }; }
    if (act && this._hold.t != null) { const k = this._hold.t; rgb = [255, Math.round(170 + k * 75), Math.round(90 + k * 165)]; }
    return { on: b > 0, b, col: rgb ? `rgb(${rgb.join(',')})` : '#FFD9A0', gone: !s || s.state === 'unavailable' };
  }

  _act(a, t) {
    this._fire('haptic', 'light');
    if (a === 'power') { this._call('light', this._hass.states[this._target()]?.state === 'on' ? 'turn_off' : 'turn_on', { entity_id: this._target() }); return; }
    if (a === 'pick') { this._tg = this._tg === t.dataset.v ? '' : t.dataset.v; this._hold = {}; this._update(); return; }
    if (a === 'colors') { this._open = !this._open; this._update(); return; }
    if (a === 'info') this._info(this._target());
  }

  _build() {
    const c = this._config; const pair = c.left && c.right;
    const wall = (k, x) => `<g class="lamp" ${pair ? `data-a="pick" data-v="${k}"` : ''} data-l="${k}" transform="translate(${x} 0)"><rect x="-48" y="0" width="96" height="150" fill="transparent"></rect><path class="beam" d="M-10 58 L-46 0 H46 L10 58 Z" fill="url(#u-${k})"></path><path class="beam" d="M-10 92 L-46 150 H46 L10 92 Z" fill="url(#d-${k})"></path><rect class="body" x="-13" y="56" width="26" height="38" rx="7"></rect><rect class="slit" x="-9" y="55" width="18" height="3.5" rx="1.7"></rect><rect class="slit" x="-9" y="91.5" width="18" height="3.5" rx="1.7"></rect></g>`;
    const grad = (k) => `<linearGradient id="u-${k}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="var(--c-${k})" stop-opacity="0.8"></stop><stop offset="1" stop-color="var(--c-${k})" stop-opacity="0"></stop></linearGradient><linearGradient id="d-${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--c-${k})" stop-opacity="0.8"></stop><stop offset="1" stop-color="var(--c-${k})" stop-opacity="0"></stop></linearGradient>`;
    const scenes = {
      wall: `<svg viewBox="0 0 300 150" class="big-s"><defs>${pair ? grad('left') + grad('right') : grad('all')}</defs>${pair ? wall('left', 92) + wall('right', 208) : wall('all', 150)}</svg>`,
      strip: `<svg viewBox="0 0 300 74"><path class="rail" d="M14 60 H110 Q150 60 150 38 Q150 16 190 16 H286"></path><path class="tape" pathLength="100" d="M14 60 H110 Q150 60 150 38 Q150 16 190 16 H286"></path><path class="run" pathLength="100" d="M14 60 H110 Q150 60 150 38 Q150 16 190 16 H286"></path></svg>`,
      spot: `<svg viewBox="0 0 300 74"><defs><linearGradient id="sp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--c-all)" stop-opacity="0.75"></stop><stop offset="1" stop-color="var(--c-all)" stop-opacity="0"></stop></linearGradient></defs><path class="rail" d="M30 8 H270"></path>${[70, 150, 230].map((x, i) => `<g transform="translate(${x} 0)"><g class="sw" style="animation-delay:-${i * 2.1}s"><path class="beam" d="M-8 24 L-34 74 H34 L8 24 Z" fill="url(#sp)"></path><path class="body" d="M-8 10 H8 L10 25 H-10 Z"></path></g></g>`).join('')}</svg>`,
      speaker: `<svg viewBox="0 0 300 74">${rhPRep(3, (i) => `<ellipse class="ring" cx="150" cy="54" rx="42" ry="12" style="animation-delay:-${i}s"></ellipse>`)}<path class="body" d="M120 26 Q120 14 150 14 Q180 14 180 26 V50 Q180 62 150 62 Q120 62 120 50 Z"></path><ellipse class="lid" cx="150" cy="25" rx="26" ry="8"></ellipse></svg>`,
      bulb: `<svg viewBox="0 0 300 74"><g transform="translate(150 0)">${rhPRep(7, (i) => `<path class="ray" d="M0 -30 V-38" transform="translate(0 32) rotate(${-90 + i * 30})"></path>`)}<path class="glas" d="M-17 32 Q-17 13 0 13 Q17 13 17 32 Q17 42 9 49 V54 H-9 V49 Q-17 42 -17 32 Z"></path><rect class="body" x="-8" y="56" width="16" height="12" rx="4"></rect></g></svg>`,
    };
    const sl = (k, l, ic) => `<div class="row r-${k}"><ha-icon icon="mdi:${ic}" title="${l}"></ha-icon><div class="sl s-${k}" data-k="${k}" role="slider" tabindex="0" aria-label="${l}"><i></i></div></div>`;
    this._shell(`
      ha-card { transition: background .6s; } .hd { display: flex; align-items: center; justify-content: space-between; gap: 12px; } .hd > button:first-child { min-width: 0; } .pw, .pw2 { flex: none; width: 46px; height: 46px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); transition: background .4s, color .4s, transform .12s; } .pw:active, .pw2:active { transform: scale(0.92); } .on .pw { background: var(--c); color: #1b1b1f; }
      .sc { margin: 8px 0 12px; } .sc svg { display: block; width: 100%; height: 78px; overflow: visible; } .sc svg.big-s { height: 170px; } .body { fill: #39414f; stroke: rgba(255,255,255,0.22); } .lamp { cursor: pointer; transition: opacity .3s; } .dim { opacity: 0.35; } .beam { opacity: 0; transition: opacity .5s; } .slit { fill: rgba(255,255,255,0.2); transition: fill .5s; }
      .lamp .beam { opacity: var(--b); animation: breathe 5s ease-in-out infinite; transform-box: fill-box; transform-origin: 50% 50%; } .sc .sw .beam { opacity: var(--ba); } .sw { transform-origin: 0 10px; } .on .sw { animation: sway 7s ease-in-out infinite; }
      .rail { fill: none; stroke: rgba(255,255,255,0.13); stroke-width: 9; stroke-linecap: round; } .tape { fill: none; stroke: var(--c); stroke-width: 6; stroke-linecap: round; opacity: calc(var(--ba) * 0.65); transition: opacity .5s, stroke .5s; } .run { fill: none; stroke: #fff; stroke-width: 3; stroke-linecap: round; stroke-dasharray: 0.4 4.6; opacity: calc(var(--ba) * 0.7); animation: led 5s linear infinite; }
      .ring { fill: none; stroke: var(--c); stroke-width: 2; opacity: 0; transform-box: fill-box; transform-origin: 50% 50%; } .on .ring { animation: ring 3s ease-out infinite; } .lid { fill: rgba(255,255,255,0.14); } .on .lid { fill: var(--c); opacity: calc(0.35 + var(--ba) * 0.65); } .glas { fill: rgba(255,255,255,0.10); stroke: rgba(255,255,255,0.3); transition: fill .5s; } .on .glas { fill: var(--c); fill-opacity: calc(0.35 + var(--ba) * 0.65); } .ray { stroke: var(--c); stroke-width: 3; stroke-linecap: round; opacity: 0; } .on .ray { animation: ray 2.8s ease-in-out infinite; }
      .row { margin-top: 10px; display: flex; align-items: center; gap: 10px; } .row[hidden] { display: none; } .row ha-icon { --mdc-icon-size: 20px; opacity: 0.6; flex: none; } .btns { display: flex; gap: 8px; flex: none; } .pal.sel { background: rgba(255,255,255,0.88); color: #17191f; } .sl { flex: 1; position: relative; height: 40px; border-radius: 20px; background: rgba(255,255,255,0.10); overflow: hidden; touch-action: pan-y; cursor: pointer; user-select: none; -webkit-user-select: none; } .s-b::before { content: ''; position: absolute; inset: 0; background: var(--c); opacity: 0.75; transform-origin: 0 50%; transform: scaleX(calc(0.05 + var(--p) * 0.95)); } .off .s-b::before { opacity: 0; }
      .s-c { background: linear-gradient(90deg, #f33, #fb3, #ff3 17%, #3f3 33%, #3ff 50%, #33f 67%, #f3f 83%, #f33); opacity: 0.88; } .s-s { background: linear-gradient(90deg, #fff, var(--full, #f80)); opacity: 0.88; } .s-t { background: linear-gradient(90deg, #ffad5c, #fff2e0 55%, #cfe2ff); opacity: 0.88; } .sl i { position: absolute; top: 5px; left: calc(14px + var(--p) * (100% - 28px)); width: 7px; height: 30px; margin-left: -3.5px; border-radius: 4px; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,0.25); pointer-events: none; } .off .r-c, .off .r-s, .off .r-t { opacity: 0.45; }
      .seg { display: flex; gap: 6px; margin-top: 4px; } .seg button { flex: 1; min-height: 38px; border-radius: 19px; text-align: center; font-size: 13px; background: rgba(255,255,255,0.08); } .seg .sel { background: rgba(255,255,255,0.88); color: #17191f; font-weight: 600; }
      @keyframes breathe { 50% { transform: scale(1.05, 1.03); } } @keyframes sway { 0%, 100% { transform: rotate(-9deg); } 50% { transform: rotate(9deg); } } @keyframes led { to { stroke-dashoffset: -25; } } @keyframes ring { 0% { opacity: 0.7; transform: scale(0.7); } 100% { opacity: 0; transform: scale(1.9); } } @keyframes ray { 0%, 100% { opacity: 0.25; } 50% { opacity: 0.95; } }`,
    `<div class="hd"><button data-a="info"><div class="name nn"></div><div class="mut tx"></div></button><div class="btns"><button class="pw2 pal" data-a="colors" aria-label="Farbe einstellen"><ha-icon icon="mdi:palette"></ha-icon></button><button class="pw" data-a="power" aria-label="An oder aus"><ha-icon icon="mdi:power"></ha-icon></button></div></div><div class="sc">${scenes[c.shape] || scenes.bulb}</div><div data-s="seg"></div>${sl('b', 'Helligkeit', 'brightness-6')}${sl('c', 'Farbe', 'palette')}${sl('s', 'Sättigung', 'water-opacity')}${sl('t', 'Weißton', 'thermometer')}`, c.frame === false ? 'bare' : '');
  }

  _update() {
    const c = this._config; const id = this._target(); const s = this._hass.states[id]; const L = this._look(id); const card = this._q('ha-card'); const pair = c.left && c.right;
    card.classList.toggle('on', L.on); card.classList.toggle('off', !L.on); const v = (k, x) => card.style.setProperty(k, x); v('--c', L.col); v('--c-all', L.col); v('--ba', L.on ? (0.3 + L.b * 0.7).toFixed(2) : 0);
    this.shadowRoot.querySelectorAll('.lamp').forEach((g) => { const k = g.dataset.l; const x = k === 'all' ? L : this._look(c[k]); v(`--c-${k}`, x.col); g.style.setProperty('--b', x.on ? (0.25 + x.b * 0.75).toFixed(2) : 0); g.classList.toggle('dim', !!this._tg && this._tg !== k); g.querySelectorAll('.slit').forEach((r) => { r.style.fill = x.on ? x.col : ''; }); });
    this._q('.nn').textContent = c.name || s?.attributes.friendly_name || id; this._q('.tx').textContent = L.gone ? 'Nicht erreichbar' : L.on ? `An · ${Math.max(1, Math.round(L.b * 100))} %` : 'Aus';
    this._put('seg', pair ? `<div class="seg">${[['left', 'Links'], ['', 'Beide'], ['right', 'Rechts']].map(([k, l]) => `<button data-a="pick" data-v="${k}" class="${this._tg === k ? 'sel' : ''}">${l}</button>`).join('')}</div>` : '');
    const m = s?.attributes.supported_color_modes || []; const col = m.some((x) => ['hs', 'rgb', 'rgbw', 'rgbww', 'xy'].includes(x)); const hs = this._hs(id); const [k0, k1] = this._kr(id); const kel = s?.attributes.color_temp_kelvin;
    const set = (k, show, p) => { const r = this._q(`.r-${k}`); r.hidden = !show; r.lastElementChild.style.setProperty('--p', Math.max(0, Math.min(1, p)).toFixed(3)); };
    set('b', !(m.length === 1 && m[0] === 'onoff'), L.b); const C = col && c.color !== false; const W = m.includes('color_temp') && c.white !== false; const pal = this._q('.pal'); pal.hidden = !C && !W; pal.style.display = pal.hidden ? 'none' : ''; pal.classList.toggle('sel', this._open);
    set('c', C && this._open, hs[0] / 360); set('s', C && this._open, hs[1] / 100); set('t', W && this._open, this._hold.t ?? (kel ? (kel - k0) / (k1 - k0) : 0.3)); v('--full', `hsl(${hs[0].toFixed(0)} 100% 50%)`);
  }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
}

// ------------------------------------------------------------------ Farb-Presets
const RH_PL_PRESETS = {
  warm: ['Warmweiß', [255, 170, 90], 70], bright: ['Hell', [255, 240, 220], 100], ocean: ['Ozean', [0, 200, 255], 60], cinema: ['Kino', [40, 60, 255], 15], party: ['Party', [255, 0, 180], 100], night: ['Nacht', [255, 60, 0], 5],
};
class RasphomePresets extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-presets-editor'); }
  static getStubConfig(hass) { return { entities: Object.keys(hass?.states || {}).filter((x) => x.startsWith('light.')).slice(0, 1) }; }
  setConfig(config) { if (!config) throw new Error('Bitte Lampen auswählen'); this._init({ entities: [], animate: true, ...config }); }
  _p(k) { const [name, rgb, b] = RH_PL_PRESETS[k]; const o = this._config[k] || {}; return { name: o.name || name, rgb: o.rgb || rgb, b: o.brightness || b, hide: !!o.hide }; }

  _build() {
    const art = {
      warm: '<div class="glowb"></div><svg viewBox="0 0 100 70"><g class="flame"><path d="M50 14 C60 28 64 36 58 46 C54 52 46 52 42 46 C36 37 44 28 50 14 Z" fill="#FFB25A"></path><path d="M50 30 C55 37 56 42 53 46 C51 48 49 48 47 46 C44 42 46 36 50 30 Z" fill="#FFE9B0"></path></g><rect x="41" y="52" width="18" height="18" rx="3" fill="#f1dfc8"></rect></svg>',
      bright: `<svg viewBox="0 0 100 70"><g class="rot">${rhPRep(12, (i) => `<path d="M50 11 V${i % 2 ? 17 : 14}" transform="rotate(${i * 30} 50 36)" stroke="#FFE3A8" stroke-width="3.4" stroke-linecap="round"></path>`)}</g><circle class="puls" cx="50" cy="36" r="13" fill="#FFF1D6"></circle></svg>`,
      ocean: `<div class="sea">${rhPWave('b')}${rhPWave()}</div><svg viewBox="0 0 100 70"><g class="boat"><path d="M34 40 H66 L60 49 H40 Z" fill="#fff"></path><path d="M49 14 V37 H33 Z" fill="#fff" opacity="0.9"></path><path d="M52 20 V37 H63 Z" fill="#fff" opacity="0.65"></path></g></svg>`,
      cinema: `<svg viewBox="0 0 100 70"><path class="cone" d="M24 38 L88 8 V60 Z" fill="#8fa0ff"></path><rect x="8" y="30" width="19" height="15" rx="3" fill="#cfd5ff"></rect>${[[13, 22], [23, 22]].map(([x, y]) => `<g transform="translate(${x} ${y})"><g class="reel"><circle r="6.5" fill="#cfd5ff"></circle><circle cx="0" cy="-3.2" r="1.4" fill="#26307a"></circle><circle cx="2.8" cy="1.6" r="1.4" fill="#26307a"></circle><circle cx="-2.8" cy="1.6" r="1.4" fill="#26307a"></circle></g></g>`).join('')}</svg>`,
      party: `<svg viewBox="0 0 100 70">${['#FF4FC3', '#7FD4FF', '#FFD60A', '#4ADE80'].map((f, i) => `<path class="ls l${i}" d="M50 26 L${12 + i * 20} 74 H${28 + i * 20} Z" fill="${f}"></path>`).join('')}<path d="M50 0 V12" stroke="#fff" stroke-width="1.5"></path><clipPath id="bl"><circle cx="50" cy="25" r="14"></circle></clipPath><g clip-path="url(#bl)"><rect x="36" y="11" width="28" height="28" fill="#c9cede"></rect><g class="til">${rhPRep(40, (i) => `<rect x="${30 + (i % 10) * 7}" y="${11 + Math.floor(i / 10) * 7}" width="6" height="6" fill="${['#fff', '#8d95ad', '#FF9FDD', '#a9dcff'][(i * 7 + Math.floor(i / 10)) % 4]}"></rect>`)}</g></g></svg>`,
      night: `${rhPRep(9, (i) => `<i class="star" style="left:${8 + rhPRnd(i, 2) * 84}%;top:${6 + rhPRnd(i, 3) * 52}%;animation-delay:-${(rhPRnd(i, 4) * 3).toFixed(1)}s"></i>`)}<svg viewBox="0 0 100 70"><path class="mo" d="M57 16 A21 21 0 1 0 67 49 A17 17 0 0 1 57 16 Z" fill="#FFD9B8"></path></svg>`,
    };
    this._shell(`
      .g { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; } .p { position: relative; height: 122px; border-radius: 24px; overflow: hidden; text-align: center; background: linear-gradient(160deg, color-mix(in srgb, var(--c) 30%, #171a22), #171a22); border: 1.5px solid color-mix(in srgb, var(--c) 28%, transparent); transition: transform .15s, border-color .4s; } .p:active { transform: scale(0.95); } .p.sel { border-color: #fff; }
      .p > svg { position: absolute; left: 0; right: 0; top: 10px; width: 100%; height: 74px; overflow: visible; } .p b { color: #fff; position: absolute; left: 4px; right: 4px; bottom: 11px; font-size: 13.5px; font-weight: 600; text-shadow: 0 1px 4px rgba(0,0,0,0.5); } .ck { position: absolute; right: 8px; top: 8px; width: 20px; height: 20px; border-radius: 50%; background: #fff; color: #17191f; display: flex; align-items: center; justify-content: center; transform: scale(0); transition: transform .35s cubic-bezier(.4,1.6,.5,1); } .ck ha-icon { --mdc-icon-size: 14px; } .sel .ck { transform: none; }
      .rp { position: absolute; left: 50%; top: 45%; width: 20px; height: 20px; margin: -10px; border-radius: 50%; background: var(--c); opacity: 0; pointer-events: none; } .hit .rp { animation: rp .7s ease-out; }
      .flame { transform-origin: 50px 52px; animation: fl 1.7s ease-in-out infinite; } .glowb { position: absolute; left: 50%; top: 34%; width: 110px; height: 110px; margin: -55px; border-radius: 50%; background: radial-gradient(closest-side, rgba(255,170,90,0.35), transparent); animation: gb 1.7s ease-in-out infinite; } .rot { transform-origin: 50px 36px; animation: spin 24s linear infinite; } .puls { transform-origin: 50px 36px; animation: pu 3.4s ease-in-out infinite; }
      .sea { position: absolute; left: 0; right: 0; bottom: 0; height: 66%; color: var(--c); } .sea .wv { opacity: 0.42; } .sea .wv.b { opacity: 0.3; top: -9%; } .boat { transform-origin: 50px 48px; animation: boat 4.2s ease-in-out infinite; } .cone { transform-origin: 24px 38px; animation: cone 2.6s steps(6) infinite; opacity: 0.4; } .reel { animation: spin 3s linear infinite; }
      .ls { opacity: 0.42; transform-origin: 50px 26px; animation: ls 3.2s ease-in-out infinite alternate; } .l1 { animation-duration: 2.6s; animation-delay: -1s; } .l2 { animation-duration: 3.6s; animation-delay: -2s; } .l3 { animation-duration: 2.9s; animation-delay: -.6s; } .til { animation: til 3s linear infinite; } .star { position: absolute; width: 2.5px; height: 2.5px; border-radius: 50%; background: #fff; animation: st 3s ease-in-out infinite; } .mo { transform-origin: 50px 36px; animation: mo 7s ease-in-out infinite; }
      @keyframes rp { 0% { opacity: 0.8; transform: none; } 100% { opacity: 0; transform: scale(12); } } @keyframes fl { 0%, 100% { transform: scale(1) rotate(-2deg); } 30% { transform: scale(0.94, 1.08) rotate(2deg); } 65% { transform: scale(1.05, 0.95) rotate(-1deg); } } @keyframes gb { 50% { opacity: 0.6; } } @keyframes pu { 50% { transform: scale(1.09); } } @keyframes boat { 0%, 100% { transform: rotate(-6deg) translateY(1px); } 50% { transform: rotate(6deg) translateY(-3px); } } @keyframes cone { 0% { opacity: 0.44; } 40% { opacity: 0.28; } 70% { opacity: 0.5; } 100% { opacity: 0.36; } } @keyframes ls { from { transform: rotate(-16deg); } to { transform: rotate(16deg); } } @keyframes til { to { transform: translateX(-28px); } } @keyframes st { 50% { opacity: 0.15; } } @keyframes mo { 50% { transform: rotate(-7deg); } }`,
    `<div class="g">${Object.keys(RH_PL_PRESETS).filter((k) => !this._p(k).hide).map((k) => { const p = this._p(k); return `<button class="p" data-a="set" data-v="${k}" style="--c:rgb(${p.rgb.join(',')})">${art[k]}<i class="rp"></i><b>${rhPEsc(p.name)}</b><span class="ck"><ha-icon icon="mdi:check-bold"></ha-icon></span></button>`; }).join('')}</div>`, 'bare');
  }

  _act(a, t) {
    const p = this._p(t.dataset.v); if (!this._config.entities.length) return;
    this._fire('haptic', 'medium'); t.classList.remove('hit'); t.offsetWidth; t.classList.add('hit'); // eslint-disable-line no-unused-expressions
    this._call('light', 'turn_on', { entity_id: this._config.entities, rgb_color: p.rgb, brightness_pct: p.b });
  }

  // Haken, wenn alle erreichbaren Lampen gerade so leuchten
  _update() {
    const l = this._config.entities.map((id) => this._hass.states[id]).filter((s) => s && s.state !== 'unavailable');
    const hue = (r) => { const m = Math.max(...r) || 1; return r.map((x) => x / m * 255); };
    this.shadowRoot.querySelectorAll('.p').forEach((e) => { const p = this._p(e.dataset.v); const w = hue(p.rgb); e.classList.toggle('sel', l.length > 0 && l.every((s) => s.state === 'on' && s.attributes.rgb_color && hue(s.attributes.rgb_color).every((x, i) => Math.abs(x - w[i]) < 32) && Math.abs((s.attributes.brightness ?? 0) / 2.55 - p.b) < 6)); });
  }
  getCardSize() { return 4; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
}

// ------------------------------------------------------------------ Editoren
const rhPEnt = (domain, more = {}, multiple = false) => ({ entity: { ...(multiple ? { multiple: true } : {}), filter: { domain, ...more } } });
const RH_PL_ANIM = { name: 'animate', label: 'Animationen', selector: { boolean: {} } }; const RH_PL_NAME = { name: 'name', label: 'Name', selector: { text: {} } };
const rhPMax = (name, label) => ({ name, label, selector: { number: { min: 1, max: 500, mode: 'box', unit_of_measurement: 'mm' } } });
const RH_PL_EDIT = {
  light: [{ shape: 'bulb', expanded: false, color: true, white: true, frame: true, animate: true }, [{ name: 'entity', label: 'Lampe', required: true, selector: rhPEnt('light') }, RH_PL_NAME, { name: 'shape', label: 'Zeichnung', selector: { select: { mode: 'dropdown', options: RH_PL_SHAPES.map(([value, label]) => ({ value, label })) } } }, { name: 'left', label: 'Linke Lampe (nur bei Wandlampe)', selector: rhPEnt('light') }, { name: 'right', label: 'Rechte Lampe (nur bei Wandlampe)', selector: rhPEnt('light') }, { name: 'expanded', label: 'Farbregler gleich ausgeklappt', selector: { boolean: {} } }, { name: 'color', label: 'Farbregler zeigen', selector: { boolean: {} } }, { name: 'white', label: 'Weißton-Regler zeigen', selector: { boolean: {} } }, { name: 'frame', label: 'Als Karte hervorheben', selector: { boolean: {} } }, RH_PL_ANIM]],
  presets: [{ animate: true }, [{ name: 'entities', label: 'Diese Lampen schalten', selector: rhPEnt('light', {}, true) }, ...Object.entries(RH_PL_PRESETS).map(([k, [title]]) => ({ type: 'expandable', name: k, title, icon: 'mdi:palette-outline', schema: [{ name: 'name', label: 'Name', selector: { text: {} } }, { name: 'rgb', label: 'Farbe', selector: { color_rgb: {} } }, { name: 'brightness', label: 'Helligkeit', selector: { number: { min: 1, max: 100, mode: 'slider', unit_of_measurement: '%' } } }, { name: 'hide', label: 'Ausblenden', selector: { boolean: {} } }] })), RH_PL_ANIM]],
};
const rhPEditor = (kind) => class extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  get _def() { return RH_PL_EDIT[kind][0]; }
  async _load() {
    if (this._loading) return;
    this._loading = true;
    if (!customElements.get('ha-form')) { const card = (await window.loadCardHelpers()).createCardElement({ type: 'button' }); await card.constructor.getConfigElement?.(); await customElements.whenDefined('ha-form'); }
    const info = {}; const walk = (l) => l.forEach((x) => { info[x.name] = x; if (x.schema) walk(x.schema); }); walk(RH_PL_EDIT[kind][1]);
    const f = document.createElement('ha-form'); f.computeLabel = (s) => info[s.name]?.label || s.title || s.name; f.computeHelper = (s) => info[s.name]?.help; f.schema = RH_PL_EDIT[kind][1];
    f.addEventListener('value-changed', (e) => { e.stopPropagation(); this._changed(e.detail.value); });
    this._form = f; this.replaceChildren(f); this._sync();
  }
  _sync() {
    if (!this._hass || !this._config) return;
    if (!this._form) { this._load(); return; }
    this._form.hass = this._hass;
    if (this._shown !== this._config) { this._shown = this._config; this._form.data = { ...this._def, ...this._config }; }
  }
  // Nur speichern, was ausgefüllt ist und vom Standard abweicht
  _changed(value) {
    const v = { ...value }; const def = this._def; const empty = (x) => x === '' || x == null || (typeof x === 'object' && !Object.keys(x).length);
    Object.keys(v).forEach((k) => { if (RH_PL_PRESETS[k] && v[k]) { v[k] = Object.fromEntries(Object.entries(v[k]).filter(([, x]) => !empty(x) && x !== false)); } if (v[k] === def[k] || empty(v[k])) delete v[k]; });
    if (kind === 'presets' && !v.entities) v.entities = [];
    this._config = v; this._fire(v); this._sync();
  }
  _fire(config) { this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config } })); }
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
// Gemeinsame Bausteine übernehmen, ohne eigene Methoden zu überschreiben
const rhPlus = (tag, cls) => { Object.getOwnPropertyNames(RhPlusBase.prototype).forEach((k) => { if (k !== 'constructor' && !Object.getOwnPropertyDescriptor(cls.prototype, k)) Object.defineProperty(cls.prototype, k, Object.getOwnPropertyDescriptor(RhPlusBase.prototype, k)); }); rhDefine(tag, cls, RH_PL_VERSION); };
[['light', RasphomeLight, 'Lampe', 'Helligkeit, Farbe und Weißton mit gezeichneter Lampe.'], ['presets', RasphomePresets, 'Farb-Presets', 'Lichtstimmungen als kleine Szenen.']].forEach(([k, cls, name, description]) => {
  rhPlus(`rasphome-${k}`, cls); rhDefine(`rasphome-${k}-editor`, rhPEditor(k), RH_PL_VERSION); window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === `rasphome-${k}`)) window.customCards.push({ type: `rasphome-${k}`, name: `RaspHome ${name}`, description, preview: true });
});
console.info(`%c RASPHOME-LICHT %c ${RH_PL_VERSION} `, 'background:#7FD4FF;color:#14161c', '');
