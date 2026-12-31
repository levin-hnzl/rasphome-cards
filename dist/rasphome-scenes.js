// RaspHome Szenen – Strompreis, Wetter und Wetterstation, alle mit Editor
//   rasphome-price     Strompreis als Stromzähler                                     entity, up, down
//   rasphome-forecast  Wetter der nächsten Stunden als bewegter Himmel                entity: weather.x, hours, temperature
//                      ausblenden mit false: show_sky, show_sun, show_text, show_range, show_hours, show_icons, show_temp, show_curve, show_rain
//   rasphome-outdoor   Wetterstation: Temperatur, Wind, Regen, Blitze, Luftdruck      temperature, feels, humidity, wind, wind_gust, wind_max, wind_dir, pressure, rain_*, lightning
import { rhPLand } from './rasphome-scenes-land.js?v=1';

const RH_PL_VERSION = '1.6.1';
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

// ------------------------------------------------------------------ Strompreis
class RasphomePrice extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-price-editor'); }
  static getStubConfig(hass) { const s = Object.keys(hass?.states || {}); const f = (d, r) => s.find((x) => x.startsWith(d) && r.test(x)); return { entity: f('input_number.', /strompreis/) || f('sensor.', /preis|price/) || 'input_number.strompreis', up: f('input_button.', /strompreis_hoch/), down: f('input_button.', /strompreis_runter/) }; }
  setConfig(config) { if (!config?.entity) throw new Error('Bitte den Strompreis auswählen (entity)'); this._init({ name: 'Strompreis', watts: 100, animate: true, ...config }); }

  _build() {
  const c = this._config;
  this._shell(`
  ha-card { --a: #4ADE80; display: flex; align-items: center; gap: 16px; } .m { flex: none; width: 118px; } .m svg { display: block; width: 100%; overflow: visible; }
  .body { flex: 1; min-width: 0; } .pr { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 4px 0; } .pr button { flex: none; width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); transition: transform .12s; } .pr button:active { transform: scale(0.9); } .pr .val { text-align: center; }
  .digits { display: flex; } .case { fill: #2b313d; stroke: rgba(255,255,255,0.22); stroke-width: 1.5; } .win { fill: #12151b; } .dk { fill: #aeb6c4; } .dm { animation: turn var(--t, 6s) linear infinite; }
  .roll { transition: transform .9s cubic-bezier(.3,.8,.3,1); } .roll text { font: 700 15px Roboto, sans-serif; fill: #f2f4f8; text-anchor: middle; } .roll.r text { fill: #FFB547; } .lbl { font: 500 7px Roboto, sans-serif; fill: rgba(255,255,255,0.55); text-anchor: middle; }
  @keyframes turn { from { transform: translateX(-34px); } to { transform: translateX(94px); } }`,
  `<div class="m" aria-hidden="true"><svg viewBox="0 0 118 116"><rect class="case" x="6" y="4" width="106" height="108" rx="16"></rect><rect class="win" x="18" y="18" width="82" height="24" rx="5"></rect>
  <clipPath id="w"><rect x="18" y="18" width="82" height="24" rx="5"></rect></clipPath><g clip-path="url(#w)">${[0, 1, 2, 3].map((i) => `<g transform="translate(${30 + i * 19.5} 35.5)"><g class="roll ${i > 1 ? 'r' : ''}">${rhPRep(10, (n) => `<text y="${n * 24}">${n}</text>`)}</g></g>`).join('')}</g>
  <text class="lbl" x="59" y="52">Cent je kWh</text><rect class="win" x="14" y="62" width="90" height="16" rx="4"></rect><clipPath id="d"><rect x="16" y="66" width="86" height="8" rx="4"></rect></clipPath>
  <g clip-path="url(#d)"><rect class="dk" x="16" y="66" width="86" height="8"></rect><rect class="dm" x="16" y="66" width="12" height="8" fill="#FF5A5F"></rect></g><circle cx="24" cy="94" r="4" fill="rgba(255,255,255,0.18)"></circle><circle cx="94" cy="94" r="4" fill="rgba(255,255,255,0.18)"></circle><path d="M61 85 L52 97 H59 L57 106 L67 93 H60 Z" fill="#FFD60A"></path></svg></div>
  <div class="body"><div class="name">${rhPEsc(c.name)}</div><div class="pr">${c.down ? '<button data-a="down" aria-label="Preis senken"><ha-icon icon="mdi:minus"></ha-icon></button>' : ''}<button class="val" data-a="info" style="all:unset;cursor:pointer;flex:1;min-width:0;text-align:center"><span class="big v"></span></button>${c.up ? '<button data-a="up" aria-label="Preis erhöhen"><ha-icon icon="mdi:plus"></ha-icon></button>' : ''}</div><div class="mut x"></div></div>`);
  }

  _act(a) {
  if (a === 'info') { this._info(this._config.entity); return; }
  const id = this._config[a]; this._fire('haptic', 'light'); this._call(id.split('.')[0], id.startsWith('script.') ? 'turn_on' : 'press', { entity_id: id });
  }

  _update() {
  const c = this._config; const raw = this._val(c.entity); const ct = raw == null ? null : raw < 3 ? raw * 100 : raw; const dec = ct != null && Math.abs(ct - Math.round(ct)) > 0.04 ? 1 : 0;
  this._q('.v').innerHTML = ct == null ? '–' : `${rhPNum(ct, dec)}<small>ct</small>`;
  const s = String(Math.round((ct || 0) * 100)).padStart(4, '0').slice(-4); this.shadowRoot.querySelectorAll('.roll').forEach((g, i) => { g.style.transform = `translateY(${-24 * +s[i]}px)`; });
  this._q('.x').textContent = ct == null ? 'Preis nicht erreichbar' : `${c.watts} W den ganzen Tag kosten ${rhPNum(c.watts * 24 / 1000 * ct / 100, 2)}\u00a0€`;
  const p = c.power ? this._val(c.power) : null; const t = p == null ? 6 : Math.max(1.5, 14 - Math.log10(1 + Math.max(0, p)) * 4); if (!this._t || Math.abs(t / this._t - 1) > 0.3) { this._t = t; this._q('ha-card').style.setProperty('--t', `${t.toFixed(1)}s`); }
  }
  getCardSize() { return 3; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
}

// ------------------------------------------------------------------ Wetter der nächsten Stunden
const RH_PL_COND = {
  'clear-night': ['Klar', 'weather-night', 0], sunny: ['Sonnig', 'weather-sunny', 0], partlycloudy: ['Leicht bewölkt', 'weather-partly-cloudy', 2], cloudy: ['Bewölkt', 'weather-cloudy', 5], fog: ['Nebel', 'weather-fog', 3, 'fog'],
  rainy: ['Regen', 'weather-rainy', 5, 'rain'], pouring: ['Starkregen', 'weather-pouring', 5, 'rain heavy'], lightning: ['Gewitter', 'weather-lightning', 5, 'flash'], 'lightning-rainy': ['Gewitter mit Regen', 'weather-lightning-rainy', 5, 'rain flash'],
  snowy: ['Schnee', 'weather-snowy', 4, 'snow'], 'snowy-rainy': ['Schneeregen', 'weather-snowy-rainy', 5, 'snow rain'], hail: ['Hagel', 'weather-hail', 5, 'snow heavy'], windy: ['Windig', 'weather-windy', 2, 'wind'], 'windy-variant': ['Windig und bewölkt', 'weather-windy-variant', 4, 'wind'], exceptional: ['Unwetter', 'alert-circle-outline', 5, 'wind'],
};
// Was sich im Editor ausblenden lässt
const RH_PL_SHOW = { show_sky: true, show_text: true, show_range: true, show_hours: true, show_icons: true, show_temp: true, show_curve: true, show_rain: true, show_sun: true, show_scene: true, show_xmas: true };
// ---- Himmel nach Sonnenhöhe: Farben laufen von der Nacht über die Dämmerung in den Tag
// Höhe der Sonne in Grad (unter 0 = untergegangen) und ob Vormittag ist, für jeden Zeitpunkt
const rhPElev = (t, lat = 51, lon = 10) => {
  const R = Math.PI / 180; const d = t / 864e5 + 2440587.5 - 2451545; const g = (357.529 + 0.98560028 * d) * R; const L = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R; const e = 23.439 * R;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)); const dec = Math.asin(Math.sin(e) * Math.sin(L)); let H = (((18.697374558 + 24.06570982441908 * d) * 15 + lon) * R - ra) % (2 * Math.PI); if (H > Math.PI) H -= 2 * Math.PI; if (H < -Math.PI) H += 2 * Math.PI;
  return [Math.asin(Math.sin(lat * R) * Math.sin(dec) + Math.cos(lat * R) * Math.cos(dec) * Math.cos(H)) / R, H < 0];
};
// Sonnenhöhe: Farbe oben, Mitte, Horizont. Morgens ist der Horizont rosiger als abends.
const RH_PL_DUSK = [[-13, '080f2a', '1a2650', '2b3a6c'], [-8, '0d1738', '2a3568', '5a4a78'], [-4, '1d2f63', '5d4f8a', 'd9776a'], [-1, '2f4c8c', 'a2719a', 'ff9a5a'], [2.5, '3d6fb8', 'd3a497', 'ffc070'], [7, '3a7bd0', 'a3bfdd', 'ffdfaa'], [14, '2f7fd6', '6aa9e8', 'a5d3fb']];
const RH_PL_DAWN = [[-13, '080f2a', '1a2650', '2b3a6c'], [-8, '0e1a40', '2c3b74', '6a5488'], [-4, '22396f', '6d5f9c', 'e08a94'], [-1, '365a9c', 'ae86ae', 'ffa98c'], [2.5, '4379c2', 'c9b0bb', 'ffd19a'], [7, '3a7fd4', 'a3c4e4', 'ffe6bd'], [14, '2f7fd6', '6aa9e8', 'a5d3fb']];
const rhPRgb = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); const rhPMix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k); const rhPHex = (c) => `#${c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')}`; const rhPRamp = (x, a, b) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const rhPSky = (h, am, cover, wet) => {
  const T = am ? RH_PL_DAWN : RH_PL_DUSK; let i = 0; while (i < T.length - 2 && h > T[i + 1][0]) i += 1; const k = Math.max(0, Math.min(1, (h - T[i][0]) / (T[i + 1][0] - T[i][0]))); const clear = [1, 2, 3].map((n) => rhPMix(rhPRgb(T[i][n]), rhPRgb(T[i + 1][n]), k));
  const light = rhPRamp(h, -8, 7); const glow = Math.exp(-((h - 0.5) ** 2) / 34); if (cover < 3 && !wet) return { sky: clear, light, glow };
  // Bedeckt: Grau nach Helligkeit, vom Abendrot bleibt nur ein Hauch am Horizont
  const D = wet ? ['35424f', '53616f', '71808f'] : ['50657d', '7a8da1', 'a3b4c5']; const N = ['10151f', '222a38', '353f52']; const part = [0.06, 0.16, 0.34].map((x) => x * glow * (wet ? 0.6 : 1));
  return { sky: D.map((c, n) => rhPMix(rhPMix(rhPRgb(N[n]), rhPRgb(c), light), clear[n], part[n])), light, glow: glow * (cover >= 5 || wet ? 0.15 : 0.55) };
};
// ---- Landschaft übers Jahr: je Monat ein Wert (Monatsmitte), dazwischen wird gemischt
const RH_PL_YEAR = {
  far: '7d8a94 7d8a94 7f9488 7fa58a 78a886 76a684 7ea680 8ea47c 96a07c 9c9478 8c8880 808a92', back: '7c8068 7c8068 7f8c62 74a45c 69a852 68a44c 78a44a 8ea04c 94984e 9a8a4c 867c5a 7c7c66',
  front: '6a6e54 6a6e54 6f7f4c 5b9a44 4f9f3e 4e9a38 629a38 7c9640 82903e 887c3c 746a48 6a6a52', l1: '7a9a50 7a9a50 9ab85a 8cc45a 5fae48 459638 3f8c34 4a8c34 8a9a38 e08a2c c8682c a85a30', l2: '7a9a50 7a9a50 a8c468 a4d46c 7cc258 5cac46 52a03e 5e9c3c b0a03c f0b03c d88a38 b06a38', l3: '7a9a50 7a9a50 9ab85a 7cb84e 4c9c3e 38842e 34782c 3c782e 7a8630 c8502c a84a2c 8a4a2c',
  leaf: [0, 0, 0.05, 0.6, 0.97, 1, 1, 1, 0.97, 0.66, 0.2, 0], flower: [0, 0.05, 0.4, 1, 1, 0.85, 0.7, 0.5, 0.2, 0, 0, 0], bloom: [0, 0, 0.15, 1, 0.7, 0, 0, 0, 0, 0, 0, 0], pile: [0, 0, 0, 0, 0, 0, 0, 0, 0.1, 0.85, 1, 0.25], apple: [0, 0, 0, 0, 0, 0, 0.2, 0.9, 1, 0.5, 0, 0], sunf: [0, 0, 0, 0, 0, 0.3, 1, 1, 0.7, 0, 0, 0],
};
Object.keys(RH_PL_YEAR).forEach((k) => { const v = RH_PL_YEAR[k]; if (typeof v === 'string') RH_PL_YEAR[k] = v.split(' ').map(rhPRgb); });
const RH_PL_SEASON = { spring: [3, 28], summer: [6, 15], autumn: [9, 22], winter: [0, 15] };
const rhPYear = (k, m) => { const T = RH_PL_YEAR[k]; const i = Math.floor(m); const a = T[((i % 12) + 12) % 12]; const b = T[(((i + 1) % 12) + 12) % 12]; const f = m - i; return Array.isArray(a) ? rhPMix(a, b, f) : a + (b - a) * f; };
// Als Farben angemeldet, damit der Verlauf weich überblendet
['--rh-s1', '--rh-s2', '--rh-s3'].forEach((name) => { try { CSS.registerProperty({ name, syntax: '<color>', inherits: true, initialValue: '#2d3a4d' }); } catch (e) { /* schon angemeldet */ } });
class RasphomeForecast extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-forecast-editor'); }
  static getStubConfig(hass) { return { entity: Object.keys(hass?.states || {}).find((x) => x.startsWith('weather.')) || 'weather.zuhause' }; }
  setConfig(config) { if (!/^weather\./.test(config?.entity || '')) throw new Error('Bitte eine Wetter-Entität auswählen (weather.…)'); this._stop(); this._fc = null; this._sel = 0; this._init({ name: '', hours: 12, animate: true, ...RH_PL_SHOW, ...config }); this._start(); }
  connectedCallback() { this._start(); }
  disconnectedCallback() { this._stop(); clearTimeout(this._backT); }
  _stop() { const u = this._unsub; this._unsub = null; if (u) Promise.resolve(u).then((f) => f?.()).catch(() => {}); }
  _start() {
  if (this._unsub || !this.isConnected || !this._hass?.connection?.subscribeMessage) return;
  const e = this._config.entity;
  this._unsub = this._hass.connection.subscribeMessage((m) => { this._fc = m.forecast || []; this._err = ''; if (this._built) this._update(); }, { type: 'weather/subscribe_forecast', forecast_type: 'hourly', entity_id: e });
  Promise.resolve(this._unsub).catch(() => { this._unsub = null; this._err = 'Dieser Wetterdienst liefert keine Stunden-Vorhersage'; if (this._built) this._update(); });
  }

  _build() {
  // Zwei Ebenen Wolken: Innerhalb einer Ebene ziehen alle gleich schnell und mit gleichem Abstand, so entstehen keine Lücken. n = Rang beim Einblenden
  const cloud = (layer, slot, of, n, y, s) => `<g class="cl ${layer}" data-n="${n}" style="--k:${(slot / of).toFixed(3)}"><g transform="translate(0 ${y}) scale(${s})"><path d="M14 40 Q0 40 0 28 Q0 17 12 16 Q15 2 30 3 Q41 4 45 14 Q50 10 57 13 Q65 17 63 26 Q74 26 74 34 Q73 40 65 40 Z"></path></g></g>`;
  this._shell(`
  ha-card { --a: #7FD4FF; padding: 0; } .sky { position: relative; height: 176px; overflow: hidden; background: linear-gradient(180deg, var(--rh-s1, #2d3a4d), var(--rh-s2, #2d3a4d) 48%, var(--rh-s3, #2d3a4d) 84%); transition: --rh-s1 1.3s ease, --rh-s2 1.3s ease, --rh-s3 1.3s ease; } .sky > * { position: absolute; }
  .glow { width: 340px; height: 190px; margin: -95px -170px; border-radius: 50%; background: radial-gradient(closest-side, var(--gc, #ff9a4a), transparent); transition: left 1.3s cubic-bezier(.4,.1,.3,1), top 1.3s cubic-bezier(.4,.1,.3,1), opacity 1.2s ease; opacity: 0; }
  .orb { width: 42px; height: 42px; margin: -21px; border-radius: 50%; left: 50%; top: 40%; transition: left 1.3s cubic-bezier(.4,.1,.3,1), top 1.3s cubic-bezier(.4,.1,.3,1), opacity .9s ease, scale 1.3s ease, background 1.2s ease, box-shadow 1.2s ease; opacity: 0; } .sun { background: var(--sc, #FFD75E); } .sun svg { transition: opacity 1.2s ease; opacity: var(--ray, 1); position: absolute; inset: -17px; width: 76px; height: 76px; animation: spin 40s linear infinite; } .sun path { stroke: var(--sc, #FFD75E); stroke-width: 3; stroke-linecap: round; } .moon { background: #eef1ff; overflow: hidden; } .moon::after { content: ''; position: absolute; width: 38px; height: 38px; left: -13px; top: -5px; border-radius: 50%; background: #1a2552; }
  .st { width: 2px; height: 2px; border-radius: 50%; background: #fff; animation: tw 3s ease-in-out infinite; } .stars { inset: 0; opacity: 0; transition: opacity 1.2s ease; } .rain, .snow, .fog, .wind { inset: 0; opacity: 0; visibility: hidden; transition: opacity 1s ease, visibility 0s 1s; } .stars i, .rain i, .snow i, .fog i, .wind i { position: absolute; display: block; } .show { opacity: 1 !important; visibility: visible !important; transition: opacity 1s ease !important; }
  .clouds { inset: 0; width: 100%; height: 100%; } .cl { --cd: 64s; opacity: 0; transition: opacity 1.2s ease; transform: translateX(calc(-110px + var(--k) * 560px)); animation: drift var(--cd) linear infinite; animation-delay: calc(var(--cd) * var(--k) * -1); } .cb { --cd: 118s; } .is-wind .ca { --cd: 26s; } .is-wind .cb { --cd: 46s; } .cl path { fill: var(--cl, #fff); transition: fill 1.2s ease; }
  .rain i { top: -20px; width: 1.6px; height: 15px; border-radius: 2px; background: rgba(200,226,255,0.75); animation: rain .75s linear infinite; } .rain i.x { display: none; } .is-heavy .rain i.x { display: block; }
  .snow i { top: -8px; border-radius: 50%; background: #fff; animation: snow 6s linear infinite; } .fog i { left: -30%; width: 160%; height: 34px; border-radius: 20px; background: linear-gradient(90deg, transparent, rgba(225,232,240,0.42), transparent); animation: fog 14s ease-in-out infinite alternate; } .wind i { left: -40%; width: 36%; height: 2px; border-radius: 2px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.7), transparent); animation: gust 3.2s ease-in-out infinite; }
  .bolt { left: 62%; top: 26%; width: 34px; opacity: 0; } .is-flash .bolt { animation: bolt 5s linear infinite; } .bolt path { fill: #FFE27A; } .shade { inset: 0; background: linear-gradient(90deg, rgba(12,22,38,0.5), rgba(12,22,38,0.36) 20%, rgba(12,22,38,0.13) 40%, transparent 60%); }
  .land { left: 0; bottom: 0; width: 100%; height: 100px; overflow: visible; } .land path, .land circle, .land ellipse, .land rect { transition: fill 1.2s ease, opacity 1s ease; } .far { fill: var(--far); } .back { fill: var(--back); } .front { fill: var(--front); } .l1 { fill: var(--l1); } .l2 { fill: var(--l2); } .l3 { fill: var(--l3); } .pi { fill: var(--pi); } .tk, .ht { fill: var(--tk); } .ht { stroke: var(--tk); } .br, .stm, .fc { fill: none; stroke: var(--tk); stroke-linecap: round; } .stm { stroke: var(--stm); stroke-width: 0.9; } .fc { stroke: var(--fc); stroke-width: 1.7; }
  .wall { fill: var(--wall); } .roof { fill: var(--roof); } .ch2 { fill: var(--ch2); } .door { fill: var(--door); } .pth { fill: var(--pth); } .sn, .sm circle:not(.ht) { fill: var(--sn); } .sn { opacity: var(--sno, 0); } .wi { fill: #6c8294; } .night .wi { fill: #FFD27A; } .night .wi rect, .night .wi circle { filter: drop-shadow(0 0 3px rgba(255,200,100,0.8)); } .wx { fill: none; stroke: var(--roof); stroke-width: 0.9; } .f1 { fill: var(--f1); } .f2 { fill: var(--f2); } .f3 { fill: var(--f3); } .f4, .bm { fill: var(--f4); } .ctr, .pe { fill: var(--ye); } .se { fill: var(--tk); } .ap, .nz { fill: var(--ap); } .pk ellipse { fill: var(--l1); } .pk ellipse + ellipse { fill: var(--l2); } .pk path { fill: none; stroke: var(--stm); stroke-width: 1.2; }
  [data-t] { opacity: 0; transition: opacity 1s ease; } [data-t].in { opacity: 1; } .sm, .pk, .fall, .bf, .ff, .birds, .xm, .smk { display: none; } .has-sm .sm, .has-pk .pk, .has-fall .fall, .has-bf .bf, .has-ff .ff, .has-birds .birds, .has-xm .xm, .has-smk .smk { display: inline; } .noscene .sc { display: none; } .smk { transform-box: fill-box; transform-origin: center; fill: rgba(255,255,255,0.38); animation: smoke 5s ease-out infinite; } .pl { transform: scale(var(--pile, 0)); transition: transform 1s ease; }
  .sway { transform-origin: 0 0; animation: sway 7s ease-in-out infinite alternate; } .is-wind .sway { animation-duration: 1.6s; --sw: 2.6deg; } .fall ellipse { opacity: 0; animation: fall 7s linear infinite; } .bf > g { transform: translate(var(--x), var(--y)); animation: flit 13s ease-in-out infinite; } .bf path { animation: flap .32s ease-in-out infinite alternate; } .ff circle { fill: #F4FF9A; animation: firefly 5s ease-in-out infinite; } .birds { animation: birds 46s linear infinite; } .birds path { fill: none; stroke: rgba(24,32,48,0.65); stroke-width: 1.2; stroke-linecap: round; }
  .x1 { fill: #FF5C5C; } .x2 { fill: #FFD55C; } .x3 { fill: #5CE08A; } .x4 { fill: #6CB8FF; } .star5 { fill: #FFE27A; } .xm circle { animation: xmas 2.4s ease-in-out infinite; } .xm .x2, .xm .x4 { animation-delay: -1.2s; }
  @keyframes sway { from { transform: rotate(calc(var(--sw, .7deg) * -1)); } to { transform: rotate(var(--sw, .7deg)); } } @keyframes fall { 0% { opacity: 0; transform: none; } 10%, 80% { opacity: 1; } 100% { opacity: 0; transform: translate(-22px, 50px); } } @keyframes flit { 25% { transform: translate(calc(var(--x) - 26px), calc(var(--y) - 12px)); } 50% { transform: translate(calc(var(--x) - 48px), calc(var(--y) + 6px)); } 75% { transform: translate(calc(var(--x) - 18px), calc(var(--y) + 10px)); } } @keyframes flap { to { transform: scaleX(.35); } } @keyframes firefly { 0%, 100% { opacity: 0; } 45% { opacity: 1; transform: translate(7px, -7px); } } @keyframes birds { from { transform: translate(1000px, 18px); } to { transform: translate(1260px, 4px); } } @keyframes xmas { 50% { opacity: .35; } }
  .info { left: 18px; top: 14px; text-shadow: 0 1px 6px rgba(0,0,0,0.45); color: #fff; } .info .big { font-size: 42px; } .info .when { font-size: 13px; font-weight: 600; opacity: 0.92; } .info .c { font-size: 15px; font-weight: 600; margin-top: 2px; } .info .su { display: flex; align-items: center; gap: 5px; margin-top: 5px; font-size: 12.5px; font-weight: 600; } .info .su ha-icon { --mdc-icon-size: 17px; color: #FFD08A; }
  .bot { padding: 14px 12px; } .bot:not(.has) { display: none; } .sum { padding: 0 6px; font-size: 14px; line-height: 1.35; font-weight: 600; } .sum span { font-weight: 500; opacity: 0.65; white-space: nowrap; } .ch { position: relative; } .gap .ch { margin-top: 12px; } .ch svg { position: absolute; left: 0; width: 100%; height: 46px; overflow: visible; pointer-events: none; } .ln { fill: none; stroke: #FFB547; stroke-width: 2.5; stroke-linejoin: round; } .ar { fill: rgba(255,181,71,0.12); }
  .cols { position: relative; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; } .co { position: relative; min-width: 0; height: 100%; font-size: 12px; font-variant-numeric: tabular-nums; border-radius: 12px; } .co > * { position: absolute; left: 0; right: 0; text-align: center; white-space: nowrap; } .co ha-icon { --mdc-icon-size: 19px; justify-content: center; opacity: 0.9; } .co .hr { opacity: 0.65; } .co b { font-weight: 600; } .co .rp { font-size: 10px; letter-spacing: -0.3px; color: #8FD0FF; } .rb { left: 20% !important; right: 20% !important; border-radius: 3px; background: #4FA8FF; opacity: 0.75; }
  .mark { position: absolute; top: 0; bottom: 0; left: 0; border-radius: 12px; background: rgba(255,255,255,0.10); transition: transform .45s cubic-bezier(.3,.8,.3,1); }
  @keyframes tw { 50% { opacity: 0.2; } } @keyframes drift { from { transform: translateX(-110px); } to { transform: translateX(450px); } } @keyframes rain { to { transform: translate(-16px, 200px); } } @keyframes snow { 50% { transform: translate(14px, 95px); } to { transform: translate(-6px, 190px); } } @keyframes fog { to { transform: translateX(22%); } } @keyframes gust { to { transform: translateX(430%); } } @keyframes bolt { 0%, 90%, 94%, 100% { opacity: 0; } 91%, 93%, 96% { opacity: 1; } } @keyframes smoke { from { transform: none; opacity: 0.5; } to { transform: translate(10px, -16px) scale(1.6); opacity: 0; } }`,
  `<div class="sky"><div class="glow"></div><div class="stars">${rhPRep(22, (i) => `<i class="st" style="left:${rhPRnd(i, 2) * 100}%;top:${rhPRnd(i, 3) * 62}%;animation-delay:-${rhPRnd(i, 4) * 3}s"></i>`)}</div>
  <div class="orb moon"></div><div class="orb sun"><svg viewBox="0 0 76 76">${rhPRep(12, (i) => `<path d="M38 4 V10" transform="rotate(${i * 30} 38 38)"></path>`)}</svg></div>
  <svg class="clouds" viewBox="0 0 400 176" preserveAspectRatio="xMidYMin slice" aria-hidden="true">${[[0, 0, 12, 0.6], [2, 1, 40, 0.5], [1, 2, 2, 0.7], [3, 3, 30, 0.62]].map(([k, n, y, z]) => cloud('cb', k, 4, n, y, z)).join('')}${[[0, 0, 26, 1.1], [2, 1, 52, 0.95], [4, 2, 6, 1.2], [1, 3, 60, 0.85], [3, 4, 14, 1.25], [5, 5, 42, 1]].map(([k, n, y, z]) => cloud('ca', k, 6, n, y, z)).join('')}</svg>
  <div class="fog"><i style="top:46%"></i><i style="top:62%;animation-delay:-6s"></i><i style="top:76%;animation-delay:-10s"></i></div><svg class="bolt" viewBox="0 0 34 60"><path d="M20 0 L4 32 H16 L10 60 L32 24 H19 Z"></path></svg>
  ${rhPLand(rhPRep, rhPRnd)}
  <div class="rain">${rhPRep(46, (i) => `<i class="${i > 24 ? 'x' : ''}" style="left:${rhPRnd(i, 5) * 106}%;animation-delay:-${rhPRnd(i, 6).toFixed(2)}s;animation-duration:${(0.6 + rhPRnd(i, 7) * 0.35).toFixed(2)}s"></i>`)}</div><div class="snow">${rhPRep(26, (i) => { const r = 2 + rhPRnd(i, 8) * 3; return `<i style="left:${rhPRnd(i, 9) * 100}%;width:${r}px;height:${r}px;animation-delay:-${(rhPRnd(i, 1) * 7).toFixed(1)}s;animation-duration:${(4.5 + rhPRnd(i, 3) * 4).toFixed(1)}s"></i>`; })}</div><div class="wind"><i style="top:24%"></i><i style="top:44%;animation-delay:-1.1s"></i><i style="top:62%;animation-delay:-2.2s"></i></div>
  <div class="shade"></div><div class="info" data-s="info"></div></div><div class="bot"><div data-s="sum"></div><div data-s="ch"></div></div>`);
  this._lk = ''; this._start();
  }

  // Sonnenstand zu einer Uhrzeit: [Tag?, Anteil des Bogens]
  _sun(t) {
  const a = this._hass.states['sun.sun']?.attributes; const D = 864e5; const mod = (x) => ((x % D) + D) % D; const d0 = new Date(t);
  let r = a?.next_rising ? +new Date(a.next_rising) : d0.setHours(7, 0, 0, 0); let s = a?.next_setting ? +new Date(a.next_setting) : new Date(t).setHours(19, 0, 0, 0);
  const len = mod(s - r); const x = mod(t - r); return x < len ? [true, x / len] : [false, (x - len) / (D - len)];
  }

  // Pflanzen, Farben und Gäste im Garten: nach Datum, Licht, Temperatur und Wetter
  _scenery(t, el, S, temp, wet, fx) {
    const c = this._config; const d = new Date(t); const [mo, da] = RH_PL_SEASON[c.season] || [d.getMonth(), d.getDate()]; const south = !RH_PL_SEASON[c.season] && (this._hass.config?.latitude ?? 50) < 0; const m = mo + (da - 15) / 30.5 + (south ? 6 : 0); const M = ((Math.round(m * 30.5) + 15 + 366) % 366) / 30.5; const year = (k) => rhPYear(k, m);
    const snow = /snow/.test(fx) ? 1 : 0; const cold = !snow && temp != null && temp <= 0 ? 0.32 : 0; const white = snow ? 0.9 : cold; const sky = this._q('.sky'); const cl = sky.classList;
    // Nachts wird alles dunkel und bläulich, in der Dämmerung bekommt es einen warmen Schimmer
    const lit = (rgb, snowy = 0) => { const x = rhPMix(rgb, [238, 244, 252], snowy * white); const n = rhPMix(x.map((v) => v * 0.2), [14, 24, 46], 0.45); return rhPHex(rhPMix(rhPMix(n, x, S.light * (wet ? 0.72 : 0.94)), [255, 150, 90], S.glow * 0.13)); }; const hex = (h, w) => lit(rhPRgb(h), w);
    const P = { far: lit(year('far'), 0.8), back: lit(year('back'), 0.95), front: lit(year('front'), 1), l1: lit(year('l1')), l2: lit(year('l2')), l3: lit(year('l3')), pi: hex('2f6b48', 0.25), tk: hex('5a4232', 0.1), stm: hex('4c8a3a'), fc: hex('e8dfcc'), wall: hex('f0e2c6'), roof: hex('a8503c'), ch2: hex('8a5a4a'), door: hex('4a6a7a'), pth: hex('c8b48c', 0.8), sn: hex('f4f8ff'), f1: hex('ff7a9c'), f2: hex('ffffff'), f3: hex('a884f0'), f4: hex('ffc4da'), ye: hex('ffcf3f'), ap: hex('e0402e') }; Object.keys(P).forEach((k) => sky.style.setProperty(`--${k}`, P[k]));
    sky.style.setProperty('--sno', snow); const pile = year('pile') * (snow ? 0 : 1); sky.style.setProperty('--pile', pile < 0.12 ? 0 : (0.4 + pile * 0.6).toFixed(2)); const dry = !wet && !/fog/.test(fx); const has = (k, v) => cl.toggle(`has-${k}`, !!v); const leaf = year('leaf');
    cl.toggle('noscene', c.show_scene === false); has('sm', snow); has('pk', M >= 9.3 && M < 10.6 && !snow); has('fall', M >= 9 && M < 11.2 && leaf > 0.06); has('bf', el > 3 && dry && M >= 3.3 && M < 9 && !(temp < 10)); has('ff', el < -5 && dry && M >= 5 && M < 7.6); has('birds', el > 0 && dry && ((M >= 2 && M < 3.6) || (M >= 8.6 && M < 10.6))); has('smk', temp != null && temp < 13);
    has('xm', c.show_xmas !== false && (d.getMonth() === 11 || (d.getMonth() === 0 && d.getDate() <= 6)) && (!RH_PL_SEASON[c.season] || c.season === 'winter'));
    const key = `${Math.round(m * 60)}${snow}`; if (key === this._lk) return; this._lk = key; const V = { flower: snow ? 0 : year('flower'), bloom: year('bloom'), apple: year('apple'), sunf: snow ? 0 : year('sunf') };
    this.shadowRoot.querySelectorAll('.land [data-t]').forEach((e) => e.classList.toggle('in', (e.dataset.k ? V[e.dataset.k] : leaf) > +e.dataset.t));
  }

  // Kurz vor Sonnenauf- oder -untergang steht die Uhrzeit dabei
  _soon(on) {
    const a = this._hass.states['sun.sun']?.attributes; if (!on || !a) return ''; const [t, up] = +new Date(a.next_rising) < +new Date(a.next_setting) ? [new Date(a.next_rising), true] : [new Date(a.next_setting), false]; const m = (t - Date.now()) / 6e4; if (!(m > 0 && m <= 90)) return '';
    return `<div class="su"><ha-icon icon="mdi:weather-sunset-${up ? 'up' : 'down'}"></ha-icon>${up ? 'Sonnenaufgang' : 'Sonnenuntergang'} ${t.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</div>`;
  }

  _act(a, t) { if (a !== 'h') { this._info(this._config.entity); return; } this._sel = +t.dataset.i; this._fire('haptic', 'selection'); clearTimeout(this._backT); if (this._sel) this._backT = setTimeout(() => { this._sel = 0; this._update(); }, 12000); this._update(); }

  _update() {
  this._start();
  const h = this._hass; const c = this._config; const st = h.states[c.entity]; const now = Date.now();
  const fc = (this._fc || []).filter((x) => +new Date(x.datetime) > now - 36e5).slice(0, Math.max(4, Math.min(24, Number(c.hours) || 12)));
  if (this._sel >= fc.length) this._sel = 0;
  const cur = fc[this._sel]; const live = !this._sel; const cond = (live && st && st.state) || cur?.condition || 'cloudy'; const [label, , cover, fx = ''] = RH_PL_COND[cond] || [cond, '', 3];
  const own = c.temperature ? this._val(c.temperature) : null; const temp = live ? own ?? st?.attributes.temperature ?? cur?.temperature : cur?.temperature; const t = live ? now : +new Date(cur.datetime);
  const [, f0] = this._sun(t); const wet = /rain|flash|snow/.test(fx); const [el, am] = rhPElev(t, h.config?.latitude, h.config?.longitude); const day = el > -0.83; const S = rhPSky(el, am, cover, wet);
  const sky = this._q('.sky'); sky.className = `sky ${el > -1 ? '' : 'night'} ${fx.split(' ').filter(Boolean).map((x) => `is-${x}`).join(' ')}`; const on = (s, v) => this._q(s).classList.toggle('show', !!v); const set = (k, v) => sky.style.setProperty(k, v);
  S.sky.forEach((x, i) => set(`--rh-s${i + 1}`, rhPHex(x))); on('.rain', /rain/.test(fx)); on('.snow', /snow/.test(fx)); on('.fog', /fog/.test(fx)); on('.wind', /wind/.test(fx));
  // Die Sonne sinkt hinter die Hügel, wird dabei größer und röter. Danach erst kommen Sterne und Mond.
  const see = cover >= 5 || wet ? 0 : 1; const mv = (q, x, y, o) => { const e = this._q(q).style; e.left = `${x}%`; e.top = `${y}%`; e.opacity = o; }; const edge = am ? 0 : 1; const f = day ? f0 : edge; const sx = 54 + f * 34; const sy = 74 - Math.sin(Math.PI * f) * 50 + (el < 0 ? -el * 7 : 0); const low = 1 - rhPRamp(el, 1, 13);
  mv('.sun', sx, sy, see * rhPRamp(el, -6, -4)); this._q('.sun').style.scale = (1 + low * 0.35).toFixed(2); set('--sc', rhPHex(rhPMix(rhPRgb('ffd75e'), rhPRgb(am ? 'ffc46a' : 'ff7a3a'), low))); set('--ray', (1 - low).toFixed(2)); mv('.glow', sx, Math.min(82, sy), (S.glow * 0.85).toFixed(2)); set('--gc', am ? '#ffb08a' : '#ff9248');
  const nf = day ? (am ? 1 : 0) : f0; mv('.moon', 42 + nf * 46, 74 - Math.sin(Math.PI * nf) * 50 + (1 - rhPRamp(-el, 2, 9)) * 22, see * rhPRamp(-el, 3, 8)); this._q('.stars').style.opacity = cover < 4 ? rhPRamp(-el, 4.5, 12).toFixed(2) : 0; this._scenery(t, el, S, temp, wet, fx);
  set('--cl', rhPHex(rhPMix(rhPMix(rhPRgb('55617a'), rhPRgb(wet ? '9aa7b5' : cover >= 5 ? 'dbe2ea' : 'ffffff'), S.light), rhPRgb(am ? 'ffb7ae' : 'ff9f80'), S.glow * 0.6))); const [na, nb] = [[0, 0], [2, 1], [3, 2], [3, 3], [6, 3], [6, 4]][cover] || [6, 4]; this.shadowRoot.querySelectorAll('.cl').forEach((g) => { const back = g.classList.contains('cb'); g.style.opacity = +g.dataset.n < (back ? nb : na) ? ((0.7 + 0.22 * S.light) * (back ? 0.6 : 1)).toFixed(2) : 0; });
  this._q('.sky').style.display = c.show_sky ? '' : 'none'; const hourly = c.show_hours || c.show_icons || c.show_temp || c.show_curve || c.show_rain; const bot = this._q('.bot').classList; bot.toggle('has', c.show_text || c.show_range || hourly || !fc.length); bot.toggle('gap', c.show_text || c.show_range);
  const hr = (x) => `${new Date(x.datetime).getHours()}`;
  this._put('info', `<button data-a="info"><div class="when">${live ? rhPEsc(c.name || 'Jetzt') : `${hr(cur)} Uhr`}</div><div class="big">${temp == null ? '–' : rhPNum(temp, live && own != null ? 1 : 0)}°</div><div class="c">${rhPEsc(label)}</div>${this._soon(live && c.show_sun)}</button>`);
  if (!fc.length) { this._put('sum', `<div class="sum">${this._err || 'Vorhersage wird geladen …'}</div>`); this._put('ch', ''); return; }
  // Ein Satz: wann kommt Regen, wann hört er auf
  const isWet = (x) => /rain|pour|snow|hail/.test(x.condition) || (x.precipitation_probability ?? 0) >= 50; const what = (x) => (/snow/.test(x.condition) ? 'Schnee' : 'Regen'); const w0 = fc.findIndex(isWet); const dry = fc.findIndex((x, i) => i > w0 && !isWet(x));
  const T = fc.map((x) => x.temperature); const lo = Math.min(...T); const hi = Math.max(...T);
  const say = w0 < 0 ? 'Bleibt trocken' : w0 === 0 ? (dry > 0 ? `${what(fc[0])} bis etwa ${hr(fc[dry])} Uhr` : `${what(fc[0])}, hört erst mal nicht auf`) : `${what(fc[w0])} ab etwa ${hr(fc[w0])} Uhr möglich`; const rg = Math.round(lo) === Math.round(hi) ? `${Math.round(lo)}°` : `${Math.round(lo)}° bis ${Math.round(hi)}°`;
  this._put('sum', c.show_text || c.show_range ? `<div class="sum">${c.show_text ? say : ''}${c.show_text && c.show_range ? ' ' : ''}${c.show_range ? `<span>${c.show_text ? '· ' : ''}${rg}</span>` : ''}</div>` : '');
  if (!hourly) { this._put('ch', ''); return; }
  const n = fc.length; const step = n > 14 ? 2 : 1; const X = (i) => (i + 0.5) * 100 / n; const Y = (v) => 44 - (hi === lo ? 0.5 : (v - lo) / (hi - lo)) * 26;
  // Zeilen von oben nach unten stapeln. Der Regen braucht nur Platz, wenn auch welcher kommen kann.
  const pop = fc.map((x) => x.precipitation_probability ?? 0); const rain = c.show_rain && pop.some((p) => p >= 10); let y = 5; const at = {};
  if (c.show_hours) { at.h = y; y += 20; } if (c.show_icons) { at.i = y; y += 25; } if (c.show_curve) { if (!c.show_temp) y -= 12; at.c = y + 2; y += 52; } else if (c.show_temp) { at.t = y; y += 20; } if (rain) { at.r = y + 4; y += 42; } y += 3;
  let d = `M${X(0)} ${Y(T[0]).toFixed(1)}`; for (let i = 1; i < n; i += 1) { const m = (X(i - 1) + X(i)) / 2; d += ` C${m.toFixed(2)} ${Y(T[i - 1]).toFixed(1)} ${m.toFixed(2)} ${Y(T[i]).toFixed(1)} ${X(i).toFixed(2)} ${Y(T[i]).toFixed(1)}`; }
  const cell = (x, i) => {
    const k = RH_PL_COND[x.condition]; const ic = x.condition === 'partlycloudy' && !this._sun(+new Date(x.datetime))[0] ? 'weather-night-partly-cloudy' : k?.[1] || 'weather-cloudy'; const p = pop[i]; const main = !(i % step); const bar = Math.round(p / 5); const tp = at.t ?? at.c + Y(x.temperature) - 19;
    return `<button class="co" data-a="h" data-i="${i}" aria-label="${hr(x)} Uhr, ${Math.round(x.temperature)} Grad, ${rhPEsc(k?.[0] || x.condition)}, ${Math.round(p)} Prozent Regen">${c.show_hours && main ? `<span class="hr" style="top:${at.h}px">${hr(x)}</span>` : ''}${c.show_icons ? `<ha-icon icon="mdi:${ic}" style="top:${at.i}px"></ha-icon>` : ''}${c.show_temp && main ? `<b style="top:${tp.toFixed(0)}px">${Math.round(x.temperature)}°</b>` : ''}${rain && p >= 10 ? `${main ? `<span class="rp" style="top:${at.r + 21 - bar}px">${Math.round(p)}%</span>` : ''}<i class="rb" style="top:${at.r + 36 - bar}px;height:${bar}px"></i>` : ''}</button>`;
  };
  this._put('ch', `<div class="ch" style="height:${y}px"><div class="mark" style="width:${100 / n}%"></div>${c.show_curve ? `<svg viewBox="0 0 100 46" preserveAspectRatio="none" aria-hidden="true" style="top:${at.c}px"><path class="ar" d="${d} V46 H${X(0)} Z"></path><path class="ln" d="${d}" vector-effect="non-scaling-stroke"></path></svg>` : ''}<div class="cols" style="height:${y}px">${fc.map(cell).join('')}</div></div>`);
  const mk = this._q('.mark'); if (mk) mk.style.transform = `translateX(${this._sel * 100}%)`;
  }
  getCardSize() { return 6; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
}

// ------------------------------------------------------------------ Wetterstation
class RasphomeOutdoor extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-outdoor-editor'); }
  static getStubConfig(hass) { const f = (r) => Object.keys(hass?.states || {}).find((x) => x.startsWith('sensor.') && r.test(x)); return { temperature: f(/outdoor_temperature$|aussentemperatur/), humidity: f(/outdoor_humidity$/), pressure: f(/relative_pressure$|luftdruck/), rain_rate: f(/[^y]_rain_rate$/), rain_day: f(/daily_rain/), wind: f(/wind_speed$/), wind_gust: f(/wind_gust$/), wind_max: f(/max_daily_gust$/), wind_dir: f(/wind_direction$/), feels: f(/feels_like/) }; }
  setConfig(config) { if (!config) throw new Error('Bitte Sensoren auswählen'); this._old = null; this._init({ animate: true, radius: 50, max_rate: 20, max_hour: 20, max_day: 40, max_month: 100, ...config }); }
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => this._load(), 900000); this._load(); }
  disconnectedCallback() { clearInterval(this._t); }

  // Luftdruck vor drei Stunden, für steigend oder fallend
  async _load() {
  const id = this._config?.pressure; if (!id || !this._hass?.callWS || this._busy) return; this._busy = true;
  try { const r = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(Date.now() - 108e5).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true }); this._old = (r?.[id] || []).map((x) => parseFloat(x.s)).find((x) => !Number.isNaN(x)) ?? null; } catch (e) { this._old = null; }
  this._busy = false; if (this._built) this._update();
  }

  _build() {
  this._bv = RH_PL_VERSION; const c = this._config; const pt = (deg, r) => [80 + Math.sin(deg * Math.PI / 180) * r, 80 - Math.cos(deg * Math.PI / 180) * r]; const arc = (a, b, col) => { const [x, y] = pt(a, 66); const [X, Y] = pt(b, 66); return `<path d="M${x} ${y} A66 66 0 0 1 ${X} ${Y}" stroke="${col}" class="z"></path>`; };
  const tube = (k, l) => (c[k] ? `<button class="tb" data-e="${rhPEsc(c[k])}"><span class="gl" data-k="${k}"><span class="lv">${rhPWave('b')}${rhPWave()}</span>${rhPRep(3, (i) => `<i class="tk" style="top:${25 + i * 25}%"></i>`)}</span><b></b><span>${l}</span></button>` : '');
  const li = (c.lightning || []).map((x) => (typeof x === 'string' ? { counter: x } : x));
  this._li = li.map((x) => { const b = x.counter.replace(/_counter$/, ''); return { counter: x.counter, azimuth: x.azimuth || `${b}_azimuth`, distance: x.distance || `${b}_distance`, name: x.name }; });
  this._shell(`
  ha-card { --a: #7FD4FF; } .box { border-radius: 24px; background: rgba(255,255,255,0.07); padding: 14px 16px; margin-bottom: 10px; } .h { font-size: 14px; font-weight: 600; }
  .up { display: grid; grid-template-columns: 1fr 160px; gap: 8px; align-items: center; } .up.solo { grid-template-columns: 1fr; } .th { width: 100%; } .fe { display: block; margin-top: 8px; font-size: 14px; } .fe span { opacity: .7; } .fe b { font-variant-numeric: tabular-nums; } .hu { display: inline-flex; align-items: center; gap: 5px; margin-top: 8px; font-size: 15px; font-weight: 600; } .hu ha-icon { --mdc-icon-size: 19px; color: #8FD0FF; animation: drip 3s ease-in-out infinite; }
  .ba { position: relative; width: 160px; height: 136px; } .ba svg { width: 160px; height: 160px; } .z { fill: none; stroke-width: 7; opacity: 0.75; } .tick { stroke: rgba(255,255,255,0.35); stroke-width: 1.5; } .nd { transform-origin: 80px 80px; transition: transform 1.6s cubic-bezier(.3,1.5,.5,1); } .nd g { transform-origin: 80px 80px; animation: quiver 5s ease-in-out infinite; } .nd path { fill: var(--primary-text-color, #fff); } .ba text { font: 600 9px Roboto, sans-serif; fill: rgba(255,255,255,0.6); text-anchor: middle; } .pv { position: absolute; left: 0; right: 0; bottom: 0; text-align: center; font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; } .pt { font-size: 13px; opacity: 0.75; margin-top: 8px; }
  .wi { position: relative; overflow: hidden; } .wg { display: grid; grid-template-columns: 1fr 132px; gap: 12px; align-items: center; margin-top: 6px; } .ws { display: flex; gap: 20px; margin-top: 12px; font-size: 12px; } .ws span { opacity: .65; } .ws b { display: block; margin-top: 2px; font-size: 15px; white-space: nowrap; font-variant-numeric: tabular-nums; } .co { text-align: center; font-size: 13px; font-weight: 600; } .co svg { display: block; width: 132px; height: 132px; margin-bottom: 4px; } .co .ring { fill: rgba(127,212,255,0.07); stroke: rgba(127,212,255,0.35); } .co text { font: 600 11px Roboto, sans-serif; fill: var(--primary-text-color, #fff); fill-opacity: .7; text-anchor: middle; } .di { transform-origin: 66px 66px; transition: transform 1.6s cubic-bezier(.3,1.3,.5,1); } .di .ar { fill: #7FD4FF; }
  .gu { fill: none; stroke: #6FBCEE; stroke-width: 2.4; stroke-linecap: round; stroke-dasharray: 16 84; opacity: 0; transition: opacity 1s; animation: gust var(--w, 3s) linear infinite; } .blow .gu { opacity: .8; } .drift { position: absolute; left: 0; top: 0; width: 100%; height: 100%; pointer-events: none; } .drift path { fill: none; stroke: #6FBCEE; stroke-width: 1.6; stroke-linecap: round; stroke-dasharray: 14 86; opacity: 0; transition: opacity 1s; animation: gust calc(var(--w, 3s) * 1.7) linear infinite; } .blow .drift path { opacity: .16; }
  .rn { position: relative; overflow: hidden; } .drops { position: absolute; inset: 0; opacity: 0; transition: opacity 1s; pointer-events: none; } .wet .drops { opacity: 0.55; } .drops i { position: absolute; top: -16px; width: 1.6px; height: 13px; border-radius: 2px; background: #8FD0FF; animation: rain 1s linear infinite; } .rh { display: flex; justify-content: space-between; gap: 10px; align-items: baseline; }
  .tubes { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px; margin-top: 14px; } .tb { text-align: center; font-size: 12px; min-width: 0; } .tb > span:last-child { opacity: 0.65; } .tb b { display: block; margin-top: 8px; font-size: 14px; white-space: nowrap; font-variant-numeric: tabular-nums; } .gl { position: relative; display: block; width: 40px; height: 96px; margin: 0 auto; overflow: hidden; border-radius: 6px 6px 18px 18px; border: 2px solid rgba(255,255,255,0.24); border-top: none; background: rgba(255,255,255,0.05); } .lv { position: absolute; left: 0; right: 0; top: 0; height: 110%; color: #4FA8FF; transform: translateY(var(--y, 100%)); transition: transform 1.8s cubic-bezier(.3,.8,.3,1); } .lv .wv { opacity: 0.8; } .lv .wv.b { opacity: 0.45; } .tk { position: absolute; right: 0; width: 9px; height: 1.5px; background: rgba(255,255,255,0.35); }
  .rad { display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); gap: 12px; margin-top: 12px; } .rd { text-align: center; font-size: 12px; } .rd b { display: block; font-size: 14px; margin-top: 8px; } .rd > span:last-child { opacity: 0.65; } .dish { position: relative; display: block; width: 104px; height: 104px; margin: 0 auto; border-radius: 50%; overflow: hidden; background: rgba(127,212,255,0.07); border: 1px solid rgba(127,212,255,0.35); } .dish > i { position: absolute; border-radius: 50%; border: 1px solid rgba(127,212,255,0.25); } .dish u { position: absolute; inset: 0; background: conic-gradient(transparent 0 72%, rgba(127,212,255,0.42) 99%, transparent); animation: spin 4.5s linear infinite; } .me { left: 50%; top: 50%; width: 5px; height: 5px; margin: -2.5px; background: #7FD4FF; border: none !important; } .hit { position: absolute; width: 18px; height: 26px; margin: -13px -9px; opacity: 0; } .hot .hit { opacity: 1; animation: hit 2.2s ease-in-out infinite; } .hit path { fill: #FFD60A; } .hot .dish { border-color: rgba(255,214,10,0.6); }
  @keyframes gust { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } } @keyframes drip { 50% { transform: translateY(2px); } } @keyframes quiver { 0%, 100% { transform: rotate(-0.8deg); } 50% { transform: rotate(0.8deg); } } @keyframes rain { to { transform: translate(-12px, 230px); } } @keyframes hit { 0%, 55%, 65%, 100% { opacity: 1; } 60% { opacity: 0.15; } }`,
  `<div class="box up ${c.pressure ? '' : 'solo'}"><div><button class="th" data-e="${rhPEsc(c.temperature)}"><div class="h">Temperatur</div><div class="big tv"></div></button><button data-e="${rhPEsc(c.humidity)}" class="hu"><ha-icon icon="mdi:water-percent"></ha-icon><span class="hv"></span></button>${c.feels ? `<button class="fe" data-e="${rhPEsc(c.feels)}"><span>Gefühlt</span> <b class="fv"></b></button>` : ''}<div class="pt"></div></div>
  ${c.pressure ? `<button class="ba" data-e="${rhPEsc(c.pressure)}" aria-label="Luftdruck"><svg viewBox="0 0 160 160" aria-hidden="true">${arc(-120, -42, '#6A8FB8')}${arc(-38, 38, '#7FD4FF')}${arc(42, 120, '#FFD27A')}${rhPRep(13, (i) => { const [a, b] = pt(-120 + i * 20, 58); const [x, y] = pt(-120 + i * 20, i % 3 ? 54 : 50); return `<path class="tick" d="M${a} ${b} L${x} ${y}"></path>`; })}<text x="38" y="86">Regen</text><text x="80" y="42">Wechselhaft</text><text x="122" y="86">Schön</text><g class="nd"><g><path d="M77.5 84 L80 24 L82.5 84 Z"></path><circle cx="80" cy="80" r="5.5" fill="#FF5A5F"></circle></g></g></svg><span class="pv"></span></button>` : ''}</div>
  ${c.wind ? `<div class="box wi"><svg class="drift" viewBox="0 0 360 180" preserveAspectRatio="none" aria-hidden="true">${[[24, 9], [70, 12], [118, 8], [160, 11]].map(([y, h], i) => `<path pathLength="100" style="animation-delay:-${(i * 1.3).toFixed(1)}s" d="M-40 ${y} q50 -${h} 110 0 t110 0 t110 0 t110 0"></path>`).join('')}</svg><div class="rh"><span class="h">Wind</span><span class="mut wt"></span></div><div class="wg"><div><button data-e="${rhPEsc(c.wind)}"><div class="big wv2"></div></button><div class="ws">${c.wind_gust ? `<button data-e="${rhPEsc(c.wind_gust)}"><span>Böen</span><b class="gv"></b></button>` : ''}${c.wind_max ? `<button data-e="${rhPEsc(c.wind_max)}"><span>Stärkste heute</span><b class="mv"></b></button>` : ''}</div></div>
  ${c.wind_dir ? `<button class="co" data-e="${rhPEsc(c.wind_dir)}"><svg viewBox="0 0 132 132" aria-hidden="true"><circle class="ring" cx="66" cy="66" r="48"></circle>${rhPRep(24, (i) => `<path class="tick" transform="rotate(${i * 15} 66 66)" d="M66 18 V${i % 6 ? 22 : 26}"></path>`)}<text x="66" y="12">N</text><text x="125" y="70">O</text><text x="66" y="129">S</text><text x="7" y="70">W</text><g class="di"><path class="ar" d="M66 40 L56 17 L66 22 L76 17 Z"></path>${[[50, 0.2], [66, 0], [82, 0.45]].map(([x, d]) => `<path class="gu" pathLength="100" style="animation-delay:calc(var(--w, 3s) * -${d})" d="M${x} ${x === 66 ? 46 : 40} q5 13 0 26 t0 ${x === 66 ? 34 : 24}"></path>`).join('')}</g></svg><span class="dv"></span></button>` : ''}</div></div>` : ''}
  <div class="box rn"><div class="drops">${rhPRep(22, (i) => `<i style="left:${rhPRnd(i, 5) * 105}%;animation-delay:-${rhPRnd(i, 6).toFixed(2)}s"></i>`)}</div><div class="rh"><span class="h">Regen</span><span class="mut rt"></span></div><div class="tubes">${tube('rain_rate', 'Gerade')}${tube('rain_hour', 'Stunde')}${tube('rain_day', 'Heute')}${tube('rain_month', 'Monat')}</div></div>
  ${li.length ? `<div class="box"><div class="h">Blitze</div><div class="rad">${this._li.map((x, i) => `<button class="rd" data-e="${rhPEsc(x.counter)}" data-i="${i}"><span class="dish"><i style="inset:16%"></i><i style="inset:33%"></i><u></u><i class="me"></i><svg class="hit" viewBox="0 0 18 26"><path d="M11 0 L1 15 H8 L5 26 L17 10 H10 Z"></path></svg></span><b></b><span></span></button>`).join('')}</div></div>` : ''}`, 'bare');
  this._load();
  }

  _update() {
  if (this._bv !== RH_PL_VERSION) { this._sp = null; this._build(); }
  const c = this._config; const t = this._val(c.temperature); const hu = this._val(c.humidity); const p = this._val(c.pressure);
  this._q('.tv').textContent = t == null ? '–' : `${rhPNum(t)}°`; this._q('.hv').textContent = hu == null ? '–' : `${Math.round(hu)} % feucht`;
  if (c.feels) { const f = this._val(c.feels); this._q('.fv').textContent = f == null ? '–' : `${rhPNum(f)}°`; }
  if (c.wind) {
  const num = (id) => { const v = this._val(id); return v == null ? '–' : `${rhPNum(v, v >= 10 ? 0 : 1)} ${this._hass.states[id].attributes.unit_of_measurement || 'km/h'}`; };
  const w = this._val(c.wind); const unit = this._hass.states[c.wind]?.attributes.unit_of_measurement || 'km/h'; const kmh = (w || 0) * ({ 'm/s': 3.6, mph: 1.609, kn: 1.852 }[unit] || 1);
  const bf = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118].filter((x) => kmh >= x).length;
  this._q('.wv2').innerHTML = w == null ? '–' : `${rhPNum(w, w >= 10 ? 0 : 1)}<small>${rhPEsc(unit)}</small>`; this._q('.wt').textContent = w == null ? 'Keine Messwerte' : ['Windstill', 'Leiser Zug', 'Leichte Brise', 'Schwacher Wind', 'Mäßiger Wind', 'Frischer Wind', 'Starker Wind', 'Steifer Wind', 'Stürmischer Wind', 'Sturm', 'Schwerer Sturm', 'Orkanartiger Sturm', 'Orkan'][bf];
  if (c.wind_gust) this._q('.gv').textContent = num(c.wind_gust); if (c.wind_max) this._q('.mv').textContent = num(c.wind_max);
  const box = this._q('.wi'); box.classList.toggle('blow', kmh >= 1); const sp = `${Math.max(0.7, 4 - bf * 0.42).toFixed(2)}s`; if (this._sp !== sp || !box.style.getPropertyValue('--w')) { this._sp = sp; box.style.setProperty('--w', sp); }
  if (c.wind_dir) {
  const d = this._val(c.wind_dir); this._q('.di').style.opacity = d == null ? 0 : 1; this._q('.dv').textContent = d == null ? '–' : `${kmh >= 1 ? '' : 'zuletzt '}aus ${['Nord', 'Nordost', 'Ost', 'Südost', 'Süd', 'Südwest', 'West', 'Nordwest'][Math.round(d / 45) % 8]}`;
  if (d != null) { const o = this._dir ?? 0; this._dir = o + (((d - o) % 360) + 540) % 360 - 180; this._q('.di').style.transform = `rotate(${this._dir}deg)`; }
  }
  }
  if (c.pressure) {
  this._q('.pv').textContent = p == null ? '–' : `${Math.round(p)} hPa`; this._q('.nd').style.transform = `rotate(${Math.max(-120, Math.min(120, ((p ?? 1013) - 1013) * 3.2))}deg)`;
  const d = p != null && this._old != null ? p - this._old : null; this._q('.pt').textContent = d == null ? '' : Math.abs(d) < 1 ? 'Luftdruck bleibt gleich' : d > 0 ? `Luftdruck steigt (+${rhPNum(d)}), wird eher schöner` : `Luftdruck fällt (−${rhPNum(-d)}), wird eher schlechter`;
  }
  const rate = this._val(c.rain_rate); this._q('.rn').classList.toggle('wet', rate > 0); this._q('.rt').textContent = rate > 0 ? (rate < 2.5 ? 'Es regnet leicht' : rate < 10 ? 'Es regnet' : 'Es regnet stark') : 'Gerade trocken';
  this.shadowRoot.querySelectorAll('.gl').forEach((g) => { const k = g.dataset.k; const v = this._val(c[k]); const max = c[k.replace('rain_', 'max_')] || 20; g.style.setProperty('--y', `${v ? Math.round(88 - Math.min(1, v / max) * 80) : 100}%`); g.nextElementSibling.textContent = v == null ? '–' : `${rhPNum(v, v >= 100 ? 0 : 1)}${k === 'rain_rate' ? ' mm/h' : ' mm'}`; });
  this.shadowRoot.querySelectorAll('.rd').forEach((e) => {
  const x = this._li[+e.dataset.i]; const n = this._val(x.counter) || 0; const az = this._val(x.azimuth); const km = this._val(x.distance); const hot = n > 0; e.classList.toggle('hot', hot && km != null);
  const s = this._hass.states[x.counter]; e.querySelector('b').textContent = x.name || String(s?.attributes.friendly_name || x.counter).replace(/Blitzortung |Lightning counter/gi, '').trim(); e.querySelector('b').nextElementSibling.textContent = hot ? `${n} Blitze${km != null ? `, zuletzt ${Math.round(km)} km weg` : ''}` : 'Alles ruhig';
  if (hot && km != null) { const r = Math.min(1, km / c.radius) * 44; const hi = e.querySelector('.hit'); hi.style.left = `${50 + Math.sin((az || 0) * Math.PI / 180) * r}%`; hi.style.top = `${50 - Math.cos((az || 0) * Math.PI / 180) * r}%`; }
  });
  }
  getCardSize() { return 9; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }
}

// ------------------------------------------------------------------ Editoren
const rhPEnt = (domain, more = {}, multiple = false) => ({ entity: { ...(multiple ? { multiple: true } : {}), filter: { domain, ...more } } });
const RH_PL_ANIM = { name: 'animate', label: 'Animationen', selector: { boolean: {} } }; const RH_PL_NAME = { name: 'name', label: 'Name', selector: { text: {} } };
const rhPMax = (name, label) => ({ name, label, selector: { number: { min: 1, max: 500, mode: 'box', unit_of_measurement: 'mm' } } });
const RH_PL_EDIT = {
  price: [{ name: 'Strompreis', watts: 100, animate: true }, [{ name: 'entity', label: 'Strompreis', required: true, selector: rhPEnt(['input_number', 'sensor', 'number']) }, RH_PL_NAME, { name: 'down', label: 'Taste „runter“', selector: rhPEnt(['input_button', 'button', 'script']) }, { name: 'up', label: 'Taste „hoch“', selector: rhPEnt(['input_button', 'button', 'script']) }, { name: 'watts', label: 'Beispielrechnung mit', selector: { number: { min: 1, max: 3000, mode: 'box', unit_of_measurement: 'W' } } }, { name: 'power', label: 'Zählerscheibe dreht nach diesem Verbrauch (optional)', selector: rhPEnt('sensor', { device_class: 'power' }) }, RH_PL_ANIM]],
  forecast: [{ hours: 12, animate: true, season: 'auto', ...RH_PL_SHOW }, [{ name: 'entity', label: 'Wetter', required: true, selector: rhPEnt('weather') }, { name: 'temperature', label: 'Eigener Außensensor (optional)', help: 'Für die aktuelle Temperatur.', selector: rhPEnt('sensor', { device_class: 'temperature' }) }, { name: 'hours', label: 'Stunden', selector: { number: { min: 4, max: 24, mode: 'slider' } } }, { ...RH_PL_NAME, label: 'Überschrift (optional)' }, { name: 'season', label: 'Jahreszeit der Landschaft', help: 'Automatisch richtet sich nach dem Datum. Zum Ausprobieren eine andere wählen.', selector: { select: { mode: 'dropdown', options: [['auto', 'Automatisch'], ['spring', 'Frühling'], ['summer', 'Sommer'], ['autumn', 'Herbst'], ['winter', 'Winter']].map(([value, label]) => ({ value, label })) } } },
    { type: 'expandable', name: 'oben', title: 'Anzeigen: oben', icon: 'mdi:eye-outline', flatten: true, schema: [['show_sky', 'Bewegter Himmel'], ['show_sun', 'Uhrzeit kurz vor Sonnenauf- und -untergang'], ['show_scene', 'Haus, Bäume und Garten'], ['show_xmas', 'Weihnachtsbeleuchtung (1. Dezember bis 6. Januar)'], ['show_text', 'Satz zum Regen („Bleibt trocken“)'], ['show_range', 'Tiefste und höchste Temperatur']].map(([name, label]) => ({ name, label, selector: { boolean: {} } })) },
    { type: 'expandable', name: 'stunden', title: 'Anzeigen: Stunden', icon: 'mdi:eye-outline', flatten: true, schema: [['show_hours', 'Uhrzeiten'], ['show_icons', 'Wettersymbole'], ['show_temp', 'Temperaturen'], ['show_curve', 'Temperaturkurve'], ['show_rain', 'Regenwahrscheinlichkeit']].map(([name, label]) => ({ name, label, selector: { boolean: {} }, ...(name === 'show_rain' ? { help: 'Verschwindet von selbst, solange kein Regen erwartet wird.' } : {}) })) }, RH_PL_ANIM]],
  outdoor: [{ animate: true, radius: 50, max_rate: 20, max_hour: 20, max_day: 40, max_month: 100 }, [{ name: 'temperature', label: 'Temperatur', selector: rhPEnt('sensor', { device_class: 'temperature' }) }, { name: 'humidity', label: 'Luftfeuchtigkeit', selector: rhPEnt('sensor', { device_class: 'humidity' }) }, { name: 'feels', label: 'Gefühlte Temperatur', selector: rhPEnt('sensor', { device_class: 'temperature' }) }, { name: 'pressure', label: 'Luftdruck', selector: rhPEnt('sensor') },
  { type: 'expandable', name: 'windwerte', title: 'Wind', icon: 'mdi:weather-windy', flatten: true, schema: [{ name: 'wind', label: 'Windgeschwindigkeit', help: 'Ohne diesen Sensor bleibt der Abschnitt „Wind“ ausgeblendet.', selector: rhPEnt('sensor', { device_class: 'wind_speed' }) }, { name: 'wind_gust', label: 'Böen', selector: rhPEnt('sensor', { device_class: 'wind_speed' }) }, { name: 'wind_max', label: 'Stärkste Böe heute', selector: rhPEnt('sensor', { device_class: 'wind_speed' }) }, { name: 'wind_dir', label: 'Windrichtung', selector: rhPEnt('sensor', { device_class: 'wind_direction' }) }] }, { name: 'rain_rate', label: 'Regen gerade', selector: rhPEnt('sensor') }, { name: 'rain_hour', label: 'Regen in dieser Stunde', selector: rhPEnt('sensor') }, { name: 'rain_day', label: 'Regen heute', selector: rhPEnt('sensor') }, { name: 'rain_month', label: 'Regen im Monat', selector: rhPEnt('sensor') }, { name: 'lightning', label: 'Blitzzähler', help: 'Richtung und Entfernung findet die Karte selbst.', selector: rhPEnt('sensor', { integration: 'blitzortung' }, true) },
  { type: 'expandable', name: 'voll', title: 'Wann ist ein Regenglas voll?', icon: 'mdi:cup-water', flatten: true, schema: [rhPMax('max_rate', 'Gerade'), rhPMax('max_hour', 'Stunde'), rhPMax('max_day', 'Heute'), rhPMax('max_month', 'Monat')] }, RH_PL_ANIM]],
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
  Object.keys(v).forEach((k) => { if (v[k] === def[k] || empty(v[k])) delete v[k]; });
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
[['price', RasphomePrice, 'Strompreis', 'Stromzähler mit rollenden Ziffern.'], ['forecast', RasphomeForecast, 'Wetter', 'Die nächsten Stunden als bewegter Himmel.'], ['outdoor', RasphomeOutdoor, 'Wetterstation', 'Temperatur, Luftdruck, Wind, Regen und Blitze.']].forEach(([k, cls, name, description]) => {
  rhPlus(`rasphome-${k}`, cls); rhDefine(`rasphome-${k}-editor`, rhPEditor(k), RH_PL_VERSION); window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === `rasphome-${k}`)) window.customCards.push({ type: `rasphome-${k}`, name: `RaspHome ${name}`, description, preview: true });
});
console.info(`%c RASPHOME-SZENEN %c ${RH_PL_VERSION} `, 'background:#7FD4FF;color:#14161c', '');
