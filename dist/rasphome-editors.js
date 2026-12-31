// RaspHome Editoren – Oberfläche zum Hinzufügen und Einstellen aller RaspHome-Karten
// Teil 1: Standort-Karte (custom:rasphome-duo)
// Teil 2: Editoren für alle Karten. Die Karten-Dateien selbst brauchen keinen eigenen Editor.
//         (Die Reolink-Karte bringt ihren Editor selbst mit.)
const RH_EDITORS_VERSION = '1.5.4';
const rhEdEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhEdFire = (el, type, detail) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));

// ==================================================================== Teil 1: Standort-Karte
//   type: custom:rasphome-duo
//   person1: person.a      person2: person.b
//   Die Entfernung rechnet die Karte aus den Standorten der beiden Personen selbst aus.
//   name1, name2, color1, color2, animate (optional)
//   show_map: true, map_position: top | bottom, map_height: 300 (Pixel), map_hours: 24 (Verlauf, 0 = aus), map_theme: auto | dark | light
class RasphomeDuo extends HTMLElement {
  setConfig(config) {
    for (const k of ['person1', 'person2']) {
      if (!/^(person|device_tracker)\./.test(config?.[k] || '')) throw new Error('Bitte zwei Personen auswählen');
    }
    this._config = { color1: '#7FD4FF', color2: '#FF5FA2', show_map: false, map_position: 'top', map_height: 300, map_hours: 24, map_theme: 'auto', ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => {
        const id = e.target.closest('[data-e]')?.dataset.e;
        if (id) rhEdFire(this, 'hass-more-info', { entityId: id });
      });
    }
    this._html = null;
    this._render();
  }

  set hass(hass) { this._hass = hass; if (this._mapEl) this._mapEl.hass = hass; this._render(); }

  // Die Landkarte ist die von Home Assistant. Sie wird nur neu gebaut, wenn sich ihre Einstellungen ändern, nicht bei jedem Messwert.
  async _map() {
    const c = this._config; const box = this.shadowRoot.querySelector('.map'); if (!box) return;
    const key = c.show_map ? JSON.stringify([c.person1, c.person2, c.map_hours, c.map_theme]) : null;
    if (key === this._mapKey && (!key || box.firstChild || this._mapWait)) return;
    this._mapKey = key; this._mapEl = null; box.replaceChildren(); if (!key) return;
    this._mapWait = true;
    try {
      const helpers = await window.loadCardHelpers(); if (this._mapKey !== key) return;
      const el = helpers.createCardElement({ type: 'map', entities: [...new Set([c.person1, c.person2])].map((entity) => ({ entity })), hours_to_show: Number(c.map_hours) || 0, theme_mode: c.map_theme });
      el.layout = 'grid'; el.hass = this._hass; this._mapEl = el;
      el.addEventListener('ll-rebuild', (e) => { e.stopPropagation(); this._mapKey = undefined; this._map(); }, { once: true });
      this.shadowRoot.querySelector('.map').replaceChildren(el);
    } finally { if (this._mapKey === key) this._mapWait = false; }
  }

  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => this._render(), 30000); }
  disconnectedCallback() { clearInterval(this._t); }

  // Position der Person, ohne GPS (z. B. nur WLAN) die Mitte der Zone, in der sie gerade ist
  _pos(p) {
    const at = (x) => (x?.attributes.latitude != null && x.attributes.longitude != null ? x.attributes : null);
    if (at(p)) return at(p);
    const st = this._hass.states; const z = p?.attributes.in_zones?.[0] || (p?.state === 'home' ? 'zone.home' : Object.keys(st).find((id) => id.startsWith('zone.') && st[id].attributes.friendly_name === p?.state));
    return at(st[z]);
  }

  _km(a, b) {
    const p = this._pos(a); const q = this._pos(b);
    if (!p || !q) { // Alte Einträge mit Sensor: nur noch als Ersatz, wenn ein Standort fehlt
      const s = this._hass.states[this._config.distance]; const v = parseFloat(s?.state);
      return s?.attributes.unit_of_measurement === 'm' ? v / 1000 : v;
    }
    const r = Math.PI / 180;
    const h = Math.sin(((q.latitude - p.latitude) * r) / 2) ** 2
      + Math.cos(p.latitude * r) * Math.cos(q.latitude * r) * Math.sin(((q.longitude - p.longitude) * r) / 2) ** 2;
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  _render() {
    if (!this._hass || !this._config || !this.shadowRoot) return;
    const c = this._config; const s = this._hass.states;
    const A = s[c.person1]; const B = s[c.person2];
    const d = this._km(A, B);
    const place = (p) => ({ home: 'Zuhause', not_home: 'Unterwegs', unknown: 'Unbekannt', unavailable: 'Unbekannt' })[p?.state] || p?.state || 'Unbekannt';
    const age = (p) => {
      if (!p) return '';
      const m = Math.max(0, Math.floor((Date.now() - new Date(p.last_updated)) / 60000));
      return m < 1 ? 'gerade eben' : m < 60 ? `vor ${m} Min.` : m < 1440 ? `vor ${Math.floor(m / 60)} Std.` : m < 2880 ? 'vor 1 Tag' : `vor ${Math.floor(m / 1440)} Tagen`;
    };
    const home = A?.state === 'home' && B?.state === 'home';
    const near = !Number.isNaN(d) && d < 0.15;
    const big = home || near ? 'Zusammen' : Number.isNaN(d) ? '–' : d < 1 ? `${Math.round(d * 1000)} m` : `${d.toFixed(1).replace('.', ',')} km`;
    const sub = home ? 'zu Hause' : near ? 'am selben Ort' : Number.isNaN(d) ? 'Entfernung unbekannt' : 'voneinander entfernt';
    const who = (p, id, n, i) => {
      const name = n || p?.attributes.friendly_name || id;
      const pic = p?.attributes.entity_picture;
      return `<button class="who p${i}" data-e="${rhEdEsc(id)}" aria-label="${rhEdEsc(name)} öffnen"><span class="pic">${pic ? `<img src="${rhEdEsc(pic)}" alt="">` : `<span class="ini">${rhEdEsc(name[0])}</span>`}</span>
        <span class="n">${rhEdEsc(name)}</span><span class="o">${rhEdEsc(place(p))}</span><span class="t">${age(p)}</span></button>`;
    };
    // Je näher, desto schneller laufen die Lichtpunkte aufeinander zu und schlägt das Herz
    const tempo = near || home ? 1.1 : Number.isNaN(d) ? 3.2 : Math.min(4, 1.6 + Math.log10(1 + d) * 0.9);
    const love = home || near ? [0, 1, 2, 3, 4].map((i) => `<ha-icon class="fly" icon="mdi:heart" style="--x:${[-22, 14, -6, 26, -14][i]}px;--mdc-icon-size:${[11, 9, 13, 10, 8][i]}px;animation-delay:${i * 0.65}s"></ha-icon>`).join('') : '';
    const html = `${who(A, c.person1, c.name1, 1)}
      <div class="mid"><div class="line"><i></i><ha-icon class="heart" icon="mdi:heart${home || near ? '' : '-outline'}"></ha-icon>${love}<i></i></div>
        <div class="big">${big}</div><div class="sub">${sub}</div></div>
      ${who(B, c.person2, c.name2, 2)}`;
    if (!this.shadowRoot.querySelector('.duo')) { this.shadowRoot.innerHTML = `<style>
      :host { display: block; container-type: inline-size; }
      .line { position: relative; } .line i { position: relative; }
      .line i::after { content: ''; position: absolute; top: -2px; left: 0; width: 6px; height: 6px; border-radius: 50%; background: #fff; box-shadow: 0 0 8px 2px var(--a); animation: run var(--tempo) ease-in infinite; }
      .line i:last-child::after { left: auto; right: 0; box-shadow: 0 0 8px 2px var(--b); animation-name: runr; }
      .line i { container-type: inline-size; }
      .line .heart { animation: beat var(--tempo) ease-out infinite; }
      .fly { position: absolute; left: 50%; top: 50%; margin: -6px; opacity: 0; animation: fly 3.25s ease-out infinite; }
      @keyframes run { 0% { transform: none; opacity: 0; } 20% { opacity: 1; } 95% { opacity: 1; } 100% { transform: translateX(calc(100cqw - 6px)); opacity: 0; } }
      @keyframes runr { 0% { transform: none; opacity: 0; } 20% { opacity: 1; } 95% { opacity: 1; } 100% { transform: translateX(calc(6px - 100cqw)); opacity: 0; } }
      @keyframes beat { 0% { transform: scale(1.28); } 35% { transform: scale(1); } 100% { transform: scale(1); } }
      @keyframes fly { 0% { transform: scale(0.4); opacity: 0; } 20% { opacity: 0.95; } 100% { transform: translate(var(--x), -46px) scale(1); opacity: 0; } }
      .still *, .still *::after { animation: none !important; } .still i::after, .still .fly { display: none; }
      @media (prefers-reduced-motion: reduce) { *, *::after { animation: none !important; } i::after { display: none; } }
      ha-card { display: flex; flex-direction: column; padding: 0 14px; border-radius: 26px; color: var(--primary-text-color);
        background: linear-gradient(145deg, color-mix(in srgb, var(--a) 12%, transparent), rgba(167,139,250,0.08) 50%, color-mix(in srgb, var(--b) 12%, transparent));
        border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px); }
      button { font: inherit; color: inherit; background: none; border: none; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      button:focus-visible { outline: 2px solid var(--a); outline-offset: 4px; border-radius: 12px; }
      .who { width: 88px; flex: none; text-align: center; --c: var(--a); } .p2 { --c: var(--b); }
      .who > span { display: block; }
      .who .pic { width: 64px; height: 64px; margin: 0 auto; padding: 3px; box-sizing: border-box; border-radius: 50%; border: 2px solid var(--c); box-shadow: 0 0 18px color-mix(in srgb, var(--c) 33%, transparent); }
      img, .ini { width: 100%; height: 100%; border-radius: 50%; display: block; object-fit: cover; }
      .ini { display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); font-size: 24px; font-weight: 600; }
      .n { margin-top: 10px; font-size: 15px; font-weight: 600; }
      .o { margin-top: 2px; font-size: 12px; opacity: 0.75; } .t { margin-top: 1px; font-size: 11px; opacity: 0.5; }
      .n, .o, .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .mid { flex: 1; min-width: 0; text-align: center; }
      .line { display: flex; align-items: center; gap: 8px; height: 64px; }
      .line i { flex: 1; height: 2px; border-radius: 2px; background: linear-gradient(90deg, color-mix(in srgb, var(--a) 40%, transparent), #A78BFA); }
      .line i:last-child { background: linear-gradient(90deg, #A78BFA, color-mix(in srgb, var(--b) 40%, transparent)); }
      .line ha-icon { --mdc-icon-size: 24px; color: var(--b); }
      .big { margin-top: 4px; font-size: 24px; font-weight: 700; letter-spacing: -0.3px; white-space: nowrap; }
      .sub { margin-top: 2px; font-size: 12px; opacity: 0.6; }
      .duo { display: flex; align-items: flex-start; padding: 20px 0; }
      .map { display: none; }
      .with-map { overflow: hidden; }
      .with-map .map { display: block; position: relative; z-index: 0; flex: none; height: var(--map-h); width: 100cqw; margin-inline: calc(50% - 50cqw); overflow: hidden;
        --ha-card-border-width: 0px; --ha-card-border-radius: 0px; --ha-card-box-shadow: none; --ha-card-background: transparent; --ha-card-backdrop-filter: none; }
      .with-map .map > * { display: block; height: 100%; }
      .with-map.bottom .map { order: 1; }
    </style><ha-card><div class="map"></div><div class="duo"></div></ha-card>`; this._html = null; this._mapKey = null; }
    const card = this.shadowRoot.querySelector('ha-card');
    card.className = `${c.animate === false ? 'still' : ''} ${c.show_map ? `with-map ${c.map_position === 'bottom' ? 'bottom' : ''}` : ''}`.trim();
    Object.entries({ '--a': c.color1, '--b': c.color2, '--tempo': `${tempo.toFixed(2)}s`, '--map-h': `${Math.max(120, Number(c.map_height) || 300)}px` }).forEach(([k, v]) => { if (card.style.getPropertyValue(k) !== v) card.style.setProperty(k, v); });
    if (html !== this._html) { this._html = html; this.shadowRoot.querySelector('.duo').innerHTML = html; }
    this._map();
  }

  getCardSize() { return this._config?.show_map ? 9 : 3; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }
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
rhDefine('rasphome-duo', RasphomeDuo, RH_EDITORS_VERSION);

// ==================================================================== Teil 2: Editoren
const RH_COLORS = [['#7C9CFF', 'Blau'], ['#7FD4FF', 'Hellblau'], ['#A78BFA', 'Lila'], ['#FF5FA2', 'Pink'], ['#FF5A5F', 'Rot'], ['#FF7027', 'Orange'], ['#FFB547', 'Gelb'], ['#34C759', 'Grün'], ['#FFFFFF', 'Weiß']]
  .map(([value, label]) => ({ value, label }));
const rhColor = { select: { mode: 'dropdown', custom_value: true, options: RH_COLORS } };
const rhText = { text: {} };
const rhBool = { boolean: {} };
const rhNum = (min, max, step, unit) => ({ number: { min, max, step, mode: 'slider', ...(unit ? { unit_of_measurement: unit } : {}) } });
const rhEnt = (domain, integration) => ({ entity: { filter: { domain, ...(integration ? { integration } : {}) } } });
const rhCls = (domain, device_class) => ({ entity: { filter: { domain, device_class } } });
const rhList = (fields, label_field, description_field) => ({ object: { multiple: true, fields, label_field, ...(description_field ? { description_field } : {}) } });
const rhMore = (schema, title = 'Weitere Einstellungen') => ({ type: 'expandable', name: 'mehr', title, icon: 'mdi:cog-outline', flatten: true, schema });

const rhIds = (hass, domain, integration) => Object.keys(hass?.states || {}).filter((id) => id.startsWith(`${domain}.`) && (!integration || hass.entities?.[id]?.platform === integration));
const rhFirst = (hass, domain, integration) => rhIds(hass, domain, integration)[0] || rhIds(hass, domain)[0];
const rhStation = (hass) => rhIds(hass, 'sensor').find((id) => Array.isArray(hass.states[id].attributes.next_departures));
const rhLineColors = { name: 'line_colors', label: 'Eigene Linienfarben', selector: rhList({ line: { label: 'Linie, z. B. RE7', required: true, selector: rhText }, color: { label: 'Farbe', required: true, selector: rhColor } }, 'line', 'color') };
const rhWalk = { name: 'walk_minutes', label: 'Fußweg zum Bahnhof', selector: rhNum(0, 60, 1, 'min') };
const rhDb = { name: 'entity', label: 'Bahnhof (Abfahrts-Sensor)', required: true, selector: rhEnt('sensor') };

// Je Karte: Name, Beschreibung, Startwerte (stub), Standardwerte (def) und Formular (form)
const RH_EDITORS = {
  'rasphome-duo': {
    name: 'RaspHome Standort', description: 'Zeigt, wo zwei Personen sind und wie weit sie voneinander entfernt sind.', preview: true,
    stub: (h) => { const p = rhIds(h, 'person'); return { person1: p[0] || 'person.a', person2: p[1] || p[0] || 'person.b' }; },
    def: { color1: '#7FD4FF', color2: '#FF5FA2', animate: true, show_map: false, map_position: 'top', map_height: 300, map_hours: 24, map_theme: 'auto' },
    form: [
      { name: 'person1', label: 'Person links', required: true, selector: rhEnt('person') },
      { name: 'person2', label: 'Person rechts', required: true, selector: rhEnt('person') },
      { name: 'show_map', label: 'Landkarte anzeigen', help: 'Zeigt beide Personen auf einer Landkarte, in derselben Karte.', selector: rhBool },
      { name: 'map_position', label: 'Wo steht die Landkarte?', when: (c) => c.show_map, selector: { select: { mode: 'list', options: [{ value: 'top', label: 'Oben' }, { value: 'bottom', label: 'Unten' }] } } },
      { name: 'map_height', label: 'Höhe der Landkarte', when: (c) => c.show_map, selector: rhNum(160, 600, 10, 'px') },
      { name: 'map_hours', label: 'Verlauf auf der Landkarte', help: '0 zeigt nur den aktuellen Standort.', when: (c) => c.show_map, selector: rhNum(0, 72, 1, 'h') },
      { name: 'map_theme', label: 'Aussehen der Landkarte', when: (c) => c.show_map, selector: { select: { mode: 'dropdown', options: [{ value: 'auto', label: 'Wie das Theme' }, { value: 'dark', label: 'Immer dunkel' }, { value: 'light', label: 'Immer hell' }] } } },
      rhMore([{ name: 'name1', label: 'Name links', selector: rhText }, { name: 'name2', label: 'Name rechts', selector: rhText },
        { name: 'color1', label: 'Farbe links', selector: rhColor }, { name: 'color2', label: 'Farbe rechts', selector: rhColor }], 'Namen und Farben'),
      { name: 'animate', label: 'Animationen', selector: rhBool },
    ],
  },
  'rasphome-updates': {
    name: 'RaspHome Updates', preview: true,
    stub: () => ({}),
    def: { script: 'script.alle_updates_installieren', accent: '#7C9CFF', animate: true, layout: 'full' },
    form: [
      { name: 'layout', label: 'Ansicht', selector: { select: { mode: 'dropdown', options: [{ value: 'full', label: 'Ganze Liste' }, { value: 'hint', label: 'Kleiner Hinweis, nur bei Updates sichtbar' }] } } },
      { name: 'link', label: 'Tippen auf den Hinweis öffnet (optional)', help: 'Zum Beispiel #update. Gilt nur für den kleinen Hinweis.', selector: rhText },
      { name: 'script', label: 'Skript für „Alle installieren“', selector: rhEnt('script') },
      { name: 'accent', label: 'Farbe', selector: rhColor },
      { name: 'animate', label: 'Animationen', selector: rhBool },
    ],
  },
  'rasphome-app-launcher': {
    name: 'RaspHome App-Launcher',
    stub: (h) => ({ entity: rhFirst(h, 'media_player', 'androidtv_remote') || 'media_player.fernseher', title: 'Apps' }),
    def: { show_name: true },
    form: [
      { name: 'entity', label: 'Fernseher', help: 'Der Mediaplayer von „Android TV Remote“. Die Apps kommen aus dieser Integration.', required: true, selector: rhEnt('media_player', 'androidtv_remote') },
      { name: 'title', label: 'Überschrift (optional)', selector: rhText },
      { name: 'show_name', label: 'App-Namen anzeigen', selector: rhBool },
      rhMore([{ name: 'remote', label: 'Fernbedienung', help: 'Nur nötig, wenn sie anders heißt als der Fernseher.', selector: rhEnt('remote', 'androidtv_remote') }]),
    ],
  },
  'rasphome-dpad': {
    name: 'RaspHome Steuerkreuz', preview: true,
    stub: (h) => ({ remote: rhFirst(h, 'remote', 'androidtv_remote') || 'remote.fernseher' }),
    def: { size: 250, ok_size: 78, hold_delay: 400, hold_repeat: 250, drag_delay: 300, drag_repeat: 130, threshold: 22 },
    form: [
      { name: 'remote', label: 'Fernbedienung', required: true, selector: rhEnt('remote', 'androidtv_remote') },
      { name: 'size', label: 'Größe', selector: rhNum(160, 360, 10, 'px') },
      { name: 'ok_size', label: 'Größe der OK-Taste', selector: rhNum(50, 130, 2, 'px') },
      rhMore([
        { name: 'hold_delay', label: 'Pfeil halten: Wiederholung startet nach', selector: rhNum(100, 1000, 50, 'ms') },
        { name: 'hold_repeat', label: 'Pfeil halten: Abstand', selector: rhNum(50, 1000, 10, 'ms') },
        { name: 'drag_delay', label: 'OK ziehen: Wiederholung startet nach', selector: rhNum(100, 1000, 50, 'ms') },
        { name: 'drag_repeat', label: 'OK ziehen: Abstand', selector: rhNum(50, 1000, 10, 'ms') },
        { name: 'threshold', label: 'OK ziehen: Weg bis zur Richtung', selector: rhNum(8, 60, 1, 'px') },
      ], 'Geschwindigkeit'),
    ],
  },
  'rasphome-camera-cycle': {
    name: 'RaspHome Kamera-Wechsel',
    stub: (h) => ({ cameras: (rhIds(h, 'camera').slice(0, 3).map((entity) => ({ entity }))).concat(rhIds(h, 'camera').length ? [] : [{ entity: 'camera.beispiel' }]) }),
    def: { interval: 10 },
    form: [
      { name: 'cameras', label: 'Kameras', required: true, selector: rhList({ entity: { label: 'Kamera', required: true, selector: rhEnt('camera') }, name: { label: 'Name (optional)', selector: rhText } }, 'entity', 'name') },
      { name: 'interval', label: 'Nächste Kamera nach', selector: rhNum(3, 120, 1, 's') },
    ],
  },
  'rasphome-countdown': {
    name: 'RaspHome Countdown',
    stub: (h) => ({ timers: [{ entity: rhFirst(h, 'timer') || 'timer.beispiel' }] }),
    def: { animate: true },
    form: [
      { name: 'timers', label: 'Timer', required: true, selector: rhList({
        entity: { label: 'Timer', required: true, selector: rhEnt('timer') }, name: { label: 'Text, z. B. Licht geht aus', selector: rhText },
        icon: { label: 'Icon', selector: { icon: {} } }, color: { label: 'Farbe', selector: rhColor } }, 'entity', 'name') },
      { name: 'animate', label: 'Animationen', selector: rhBool },
      { type: 'constant', name: 'hinweis', label: 'Die Karte ist nur sichtbar, solange ein Timer läuft.' },
    ],
  },
  'rasphome-screen': {
    name: 'RaspHome Vollbild-Raster', cells: true,
    stub: () => ({ columns: '1fr 2fr 1fr', rows: 'auto 1fr', areas: ['links mitte rechts', 'links mitte rechts'], debug: false, cards: [] }),
    def: { gap: 14, scale: 1.25, debug: true },
    form: [
      { name: 'areas', label: 'Reihe', help: 'Aufbau des Rasters: Bereiche mit Leerzeichen trennen, z. B. „uhr kamera wetter“. Gleicher Name in mehreren Reihen verbindet sie.', selector: { text: { multiple: true } } },
      { name: 'columns', label: 'Spaltenbreiten', help: 'z. B. „1fr 2fr 1fr“: Die mittlere Spalte ist doppelt so breit.', selector: rhText },
      { name: 'rows', label: 'Reihenhöhen', help: '„auto“ richtet sich nach dem Inhalt, „1fr“ füllt den Rest.', selector: rhText },
      rhMore([
        { name: 'gap', label: 'Abstand', selector: rhNum(0, 40, 1, 'px') },
        { name: 'scale', label: 'Vergrößerung', selector: rhNum(0.5, 3, 0.05) },
        { name: 'height', label: 'Feste Höhe in Pixeln (optional)', selector: { number: { min: 200, max: 4400, mode: 'box' } } },
        { name: 'offset', label: 'Unten freilassen in Pixeln (optional)', selector: { number: { min: 0, max: 1000, mode: 'box' } } },
        { name: 'debug', label: 'Messwerte 30 Sekunden anzeigen', selector: rhBool },
      ]),
    ],
  },
  'rasphome-vent': {
    name: 'RaspHome Lüften', description: 'Sagt, ob Lüften gerade etwas bringt und wie lange.', preview: true,
    stub: (h) => { const f = (c, x) => rhIds(h, 'sensor').find((id) => h.states[id].attributes.device_class === c && /out|aussen|außen/i.test(id) === x); return { rooms: [{ temperature: f('temperature', false), humidity: f('humidity', false) }], out_temperature: f('temperature', true), out_humidity: f('humidity', true) }; },
    def: { minutes: 0, animate: true },
    form: [
      { name: 'rooms', label: 'Räume', help: 'Ohne eigene Wahl zeigt die Karte den Raum, der es am nötigsten hat.', required: true, selector: rhList({ name: { label: 'Name', required: true, selector: rhText }, temperature: { label: 'Temperatur', required: true, selector: rhCls('sensor', 'temperature') }, humidity: { label: 'Luftfeuchtigkeit', required: true, selector: rhCls('sensor', 'humidity') }, window: { label: 'Fensterkontakt (optional)', selector: rhCls('binary_sensor', ['window', 'door', 'opening']) }, max: { label: 'Lüften ab Luftfeuchtigkeit (sonst 60 %)', selector: rhNum(40, 80, 1, '%') } }, 'name', 'window') },
      { name: 'out_temperature', label: 'Temperatur draußen', required: true, selector: rhCls('sensor', 'temperature') }, { name: 'out_humidity', label: 'Luftfeuchtigkeit draußen', required: true, selector: rhCls('sensor', 'humidity') },
      { name: 'minutes', label: 'Dauer fürs Lüften', help: '0 richtet sich nach der Außentemperatur: 5 Minuten bei Kälte, bis 30 Minuten bei Wärme.', selector: rhNum(0, 60, 1, 'min') }, { name: 'animate', label: 'Animationen', selector: rhBool },
    ],
  },
  'rasphome-tv-remote': {
    name: 'RaspHome TV-Fernbedienung', description: 'Zeigt, was gerade läuft, und steuert den Fernseher.', preview: true,
    stub: (h) => ({ entity: rhFirst(h, 'media_player', 'androidtv_remote'), remote: rhFirst(h, 'remote', 'androidtv_remote'), cast: rhIds(h, 'media_player', 'cast')[0] }),
    def: { accent: '#E20074', show_now: true, show_channel: true, animate: true },
    form: [
      { name: 'entity', label: 'Fernseher (Android TV Remote)', required: true, selector: rhEnt('media_player') }, { name: 'remote', label: 'Fernbedienung (Android TV Remote)', required: true, selector: rhEnt('remote') },
      { name: 'cast', label: 'Google Cast (optional)', help: 'Dasselbe Gerät in der Cast-Integration. Daher kommen Titel, Bild, Fortschritt und Pause.', selector: rhEnt('media_player') },
      { name: 'show_now', label: '„Läuft gerade“ zeigen', selector: rhBool }, { name: 'show_channel', label: 'Sender-Wippe zeigen', selector: rhBool },
      rhMore([{ name: 'accent', label: 'Farbe (z. B. #E20074)', selector: rhText }, { name: 'animate', label: 'Animationen', selector: rhBool }]),
    ],
  },
  'rasphome-schedule': {
    name: 'RaspHome Zeitschaltuhr', description: 'Stellt ein, wann ein Gerät an- und ausgeht.', preview: true,
    stub: (h) => { const d = rhIds(h, 'input_datetime').filter((id) => h.states[id].attributes.has_time && !h.states[id].attributes.has_date); return { entity: rhIds(h, 'switch')[0], start: d[0], end: d[1], enabled: rhIds(h, 'input_boolean')[0] }; },
    def: { name: 'Zeitschaltuhr', accent: '#FFB547', default_start: '16:30', default_end: '22:00', step: 5, animate: true },
    form: [
      { name: 'name', label: 'Überschrift', selector: rhText },
      { name: 'entity', label: 'Gerät', required: true, selector: rhEnt(['switch', 'light', 'input_boolean', 'fan']) },
      { name: 'start', label: 'Helfer für „Geht an“', help: 'Ein Helfer „Datum und/oder Uhrzeit“, nur mit Uhrzeit.', required: true, selector: rhEnt('input_datetime') }, { name: 'end', label: 'Helfer für „Geht aus“', required: true, selector: rhEnt('input_datetime') },
      { name: 'enabled', label: 'Schalter der Zeitschaltuhr', help: 'Geschaltet wird von einer Automatisierung, die diese Helfer auswertet.', required: true, selector: rhEnt('input_boolean') },
      { name: 'sunset', label: 'Schalter „Bei Sonnenuntergang einschalten“ (optional)', help: 'Leer lassen: Zu input_boolean.x_zeitschaltuhr wird input_boolean.x_sonnenuntergang gesucht.', selector: rhEnt('input_boolean') },
      { name: 'person', label: 'Schalter „An bei Person“ (optional)', help: 'Leer lassen: Gesucht wird input_boolean.x_personenlicht.', selector: rhEnt('input_boolean') }, { name: 'hold', label: 'Helfer für „Bleibt danach an“ (optional)', help: 'Eine Zahl in Minuten. Leer lassen: Gesucht wird input_number.x_nachlaufzeit.', selector: rhEnt('input_number') },
      rhMore([{ name: 'accent', label: 'Farbe (z. B. #FFB547)', selector: rhText }, { name: 'default_start', label: 'Vorgabe „Geht an“ (z. B. 16:30)', help: 'Gilt nur, solange noch keine Zeiten eingestellt sind.', selector: rhText }, { name: 'default_end', label: 'Vorgabe „Geht aus“ (z. B. 22:00)', selector: rhText }, { name: 'step', label: 'Schritte beim Ziehen', selector: rhNum(1, 30, 1, 'min') }, { name: 'animate', label: 'Animationen', selector: rhBool }]),
    ],
  },
  'rasphome-week': {
    name: 'RaspHome Wochenrückblick', description: 'Strom, Wetter, Wäsche und Termine einer Woche im Vergleich.', preview: true,
    stub: (h) => ({ energy: rhIds(h, 'sensor').filter((id) => h.states[id].attributes.device_class === 'energy' && !/month|week|day|cost/.test(id)).slice(0, 12) }),
    def: { mode: 'auto', animate: true },
    form: [
      { name: 'name', label: 'Überschrift (optional)', selector: rhText },
      { name: 'mode', label: 'Welche Woche zuerst?', help: 'Automatisch: Montag bis Donnerstag die letzte Woche, ab Freitag die laufende. Blättern geht immer.', selector: { select: { mode: 'dropdown', options: [{ value: 'auto', label: 'Automatisch' }, { value: 'last', label: 'Letzte Woche' }, { value: 'current', label: 'Laufende Woche' }] } } },
      { name: 'energy', label: 'Stromzähler der Geräte', selector: { entity: { multiple: true, filter: { domain: 'sensor', device_class: 'energy' } } } }, { name: 'price', label: 'Strompreis pro kWh', selector: rhEnt(['input_number', 'number', 'sensor']) },
      { name: 'temperature', label: 'Temperatur draußen', selector: rhCls('sensor', 'temperature') }, { name: 'rain', label: 'Regen gesamt', help: 'Ein Sensor, der immer weiter zählt.', selector: rhEnt('sensor') },
      { name: 'washer', label: 'Betriebszustand der Waschmaschine', selector: rhEnt('sensor') }, { name: 'calendars', label: 'Kalender', selector: { entity: { multiple: true, filter: { domain: 'calendar' } } } }, { name: 'todos', label: 'To-do-Listen', help: 'Erscheint nur, wenn die Liste meldet, wann etwas erledigt wurde.', selector: { entity: { multiple: true, filter: { domain: 'todo' } } } },
      rhMore([{ name: 'room_temperature', label: 'Temperatur im Zimmer', selector: rhCls('sensor', 'temperature') }, { name: 'room_humidity', label: 'Luftfeuchtigkeit im Zimmer', selector: rhCls('sensor', 'humidity') }], 'Raumklima'), { name: 'animate', label: 'Animationen', selector: rhBool },
    ],
  },
  'rh-bahn-departures': {
    name: 'RaspHome Bahn – Abfahrten',
    stub: (h) => ({ entity: rhStation(h) || 'sensor.bahnhof' }),
    def: { max: 6, walk_minutes: 0, animate: true, remember: true },
    form: [rhDb, { name: 'title', label: 'Überschrift (optional)', selector: rhText }, { name: 'max', label: 'Wie viele Züge', selector: rhNum(1, 20, 1) }, rhWalk,
      { name: 'directions', label: 'Richtungen (Tasten oben)', selector: rhList({ name: { label: 'Beschriftung, z. B. Berlin', required: true, selector: rhText }, via: { label: 'Fährt über (Halt auf dem Weg)', required: true, selector: rhText }, drive: { label: 'Kleiner Zug fährt nach', selector: { select: { mode: 'dropdown', options: [{ value: 'left', label: 'Links' }, { value: 'right', label: 'Rechts' }] } } } }, 'name', 'via') },
      { name: 'auto_direction', label: 'Richtung nach Uhrzeit wählen', selector: rhList({ tab: { label: 'Beschriftung der Richtung', required: true, selector: rhText }, from: { label: 'Von (Stunde)', required: true, selector: rhNum(0, 24, 1) }, to: { label: 'Bis (Stunde)', required: true, selector: rhNum(0, 24, 1) } }, 'tab') },
      { name: 'remember', label: 'Zuletzt gewählte Richtung merken', help: 'Aus: Beim Öffnen entscheidet wieder die Uhrzeit.', selector: rhBool },
      { name: 'animate', label: 'Animationen', selector: rhBool },
      rhMore([rhLineColors], 'Linienfarben')],
  },
  'rh-bahn-occupancy': {
    name: 'RaspHome Bahn – Auslastung',
    stub: (h) => ({ entity: rhStation(h) || 'sensor.bahnhof' }),
    def: { walk_minutes: 0, count: 3, cars: 5, animate: true },
    form: [rhDb, { name: 'count', label: 'Wie viele Züge', selector: rhNum(1, 8, 1) }, { name: 'cars', label: 'Wagen je Zug', selector: rhNum(1, 12, 1) }, rhWalk, { name: 'animate', label: 'Animationen', selector: rhBool }, rhMore([rhLineColors], 'Linienfarben')],
  },
  'rh-bahn-weather': {
    name: 'RaspHome Bahn – Wetter',
    stub: (h) => ({ entity: rhFirst(h, 'weather') || 'weather.home' }),
    def: { title: 'Wetter für den Weg', animate: true },
    form: [
      { name: 'entity', label: 'Wetter', required: true, selector: rhEnt('weather') },
      { name: 'temperature_entity', label: 'Eigener Temperatur-Sensor (optional)', selector: { entity: { filter: { domain: 'sensor', device_class: 'temperature' } } } },
      { name: 'title', label: 'Überschrift', selector: rhText },
      { name: 'animate', label: 'Animationen', selector: rhBool },
    ],
  },
};

// Home Assistant lädt seine Formular-Bausteine erst bei Bedarf
const rhWait = (tag, ms = 8000) => Promise.race([customElements.whenDefined(tag), new Promise((r) => { setTimeout(r, ms); })]);
const rhLoadForm = async () => {
  if (customElements.get('ha-form')) return;
  const el = (await window.loadCardHelpers()).createCardElement({ type: 'button' });
  await el.constructor.getConfigElement?.();
  await rhWait('ha-form');
};
const rhLoadCardEditor = async () => {
  if (customElements.get('hui-card-element-editor') && customElements.get('hui-card-picker')) return;
  (await window.loadCardHelpers()).createCardElement({ type: 'vertical-stack', cards: [] });
  await rhWait('hui-vertical-stack-card');
  await customElements.get('hui-vertical-stack-card')?.getConfigElement?.();
  await Promise.all([rhWait('hui-card-element-editor'), rhWait('hui-card-picker')]);
};

class RasphomeFormEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  set lovelace(l) { this._lovelace = l; this._sync(); }
  get lovelace() { return this._lovelace; }

  _sync() {
    if (!this._hass || !this._config || !this.spec) return;
    if (!this._form) { this._init(); return; }
    this._form.hass = this._hass;
    if (this._shown !== this._config) {
      this._shown = this._config;
      const d = { ...this.spec.def, ...this._config };
      if (d.line_colors && !Array.isArray(d.line_colors)) d.line_colors = Object.entries(d.line_colors).map(([line, color]) => ({ line, color }));
      // Felder mit „when“ erscheinen nur, wenn sie gebraucht werden
      const schema = this.spec.form.filter((x) => !x.when || x.when(d)); const key = schema.map((x) => x.name).join();
      if (key !== this._schemaKey) { this._schemaKey = key; this._form.schema = schema; }
      this._form.data = d;
      if (this.spec.cells) this._cells();
    }
    this.querySelectorAll('hui-card-element-editor, hui-card-picker').forEach((e) => { e.hass = this._hass; if (this._lovelace) e.lovelace = this._lovelace; });
  }

  async _init() {
    if (this._starting) return;
    this._starting = true;
    await rhLoadForm();
    const f = document.createElement('ha-form');
    const info = {};
    (function walk(s) { s.forEach((x) => { info[x.name] = x; if (x.schema) walk(x.schema); }); }(this.spec.form));
    f.computeLabel = (s) => info[s.name]?.label || s.title || s.name;
    f.computeHelper = (s) => info[s.name]?.help;
    f.addEventListener('value-changed', (e) => { e.stopPropagation(); this._emit(e.detail.value); });
    this._form = f;
    this.replaceChildren(f);
    if (this.spec.cells) { this._box = document.createElement('div'); this.append(this._box); }
    this._sync();
  }

  // Nur speichern, was ausgefüllt ist und vom Standard abweicht
  _emit(value) {
    const v = { ...value };
    if (Array.isArray(v.line_colors)) v.line_colors = Object.fromEntries(v.line_colors.filter((x) => x.line && x.color).map((x) => [x.line, x.color]));
    const required = new Set(this.spec.form.filter((s) => s.required).map((s) => s.name));
    for (const k of Object.keys(v)) {
      const x = v[k];
      const empty = x === '' || x == null || (typeof x === 'object' && !Object.keys(x).length && k !== 'cards');
      if (k === 'hinweis' || (empty && !required.has(k)) || (k in this.spec.def && x === this.spec.def[k])) delete v[k];
    }
    this._config = v;
    rhEdFire(this, 'config-changed', { config: v });
    this._sync();
  }

  // ---- Vollbild-Raster: Karten im Raster hinzufügen, bearbeiten, verschieben, löschen
  _cards(fn) { const cards = [...(this._config.cards || [])]; fn(cards); this._emit({ ...this._config, cards }); }

  _cells() {
    const cards = this._config.cards || [];
    const areas = [...new Set((this._config.areas || []).join(' ').split(/\s+/).filter((a) => a && !/^\.+$/.test(a)))];
    const key = JSON.stringify([cards.map((c) => [c.area, !!c.fill, c.card?.type]), areas, this._open, this._adding]);
    if (key === this._cellKey) {
      const ed = this._box.querySelector('hui-card-element-editor');
      if (ed && cards[this._open] && ed.value !== cards[this._open].card) ed.value = cards[this._open].card;
      return;
    }
    this._cellKey = key;
    this._box.innerHTML = `<style>
      .rh-h { font-size: 16px; font-weight: 500; margin: 24px 0 8px; }
      .rh-c { border: 1px solid var(--divider-color); border-radius: 12px; margin-bottom: 8px; }
      .rh-r { display: flex; align-items: center; gap: 4px; padding: 4px 4px 4px 12px; }
      .rh-r button, .rh-add { font: inherit; color: var(--primary-text-color); background: none; border: none; cursor: pointer; border-radius: 10px; min-height: 44px; }
      .rh-r button { min-width: 40px; display: flex; align-items: center; justify-content: center; }
      .rh-r button:disabled { opacity: 0.3; cursor: default; }
      .rh-r .rh-n { flex: 1; min-width: 0; justify-content: flex-start; text-align: left; }
      .rh-n small { display: block; opacity: 0.6; }
      .rh-b { padding: 8px 12px 12px; border-top: 1px solid var(--divider-color); display: grid; gap: 16px; }
      .rh-add { width: 100%; border: 1px dashed var(--divider-color); color: var(--primary-color); font-weight: 500; }
    </style><div class="rh-h">Karten im Raster</div>`;
    const btn = (icon, label, fn, off) => {
      const b = document.createElement('button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label', label); b.disabled = !!off;
      b.innerHTML = `<ha-icon icon="${icon}"></ha-icon>`; b.addEventListener('click', fn); return b;
    };
    cards.forEach((c, i) => {
      const box = document.createElement('div'); box.className = 'rh-c';
      const row = document.createElement('div'); row.className = 'rh-r';
      const type = String(c.card?.type || '?').replace(/^custom:/, '');
      const name = document.createElement('button'); name.type = 'button'; name.className = 'rh-n';
      name.innerHTML = `<span>${rhEdEsc(c.area || 'Ohne Bereich')}<small>${rhEdEsc(RH_EDITORS[type]?.name || type)}</small></span>`;
      name.addEventListener('click', () => { this._open = this._open === i ? null : i; this._adding = false; this._cells(); });
      const move = (to) => { this._open = null; this._cards((l) => { l.splice(to, 0, l.splice(i, 1)[0]); }); };
      row.append(name, btn('mdi:arrow-up', 'Nach oben', () => move(i - 1), !i), btn('mdi:arrow-down', 'Nach unten', () => move(i + 1), i === cards.length - 1),
        btn('mdi:delete-outline', 'Entfernen', () => { this._open = null; this._cards((l) => l.splice(i, 1)); }));
      box.append(row);
      if (this._open === i) box.append(this._cellBody(c, i, areas));
      this._box.append(box);
    });
    if (this._adding) {
      const p = document.createElement('hui-card-picker');
      p.hass = this._hass; p.lovelace = this._lovelace;
      p.addEventListener('config-changed', (e) => {
        e.stopPropagation();
        const used = new Set(cards.map((c) => c.area));
        this._adding = false; this._open = cards.length;
        const area = areas.find((a) => !used.has(a)) || areas[0];
        this._cards((l) => l.push({ ...(area ? { area } : {}), card: e.detail.config }));
      });
      this._box.append(p);
      rhLoadCardEditor();
    } else {
      const add = document.createElement('button'); add.type = 'button'; add.className = 'rh-add'; add.textContent = 'Karte hinzufügen';
      add.addEventListener('click', async () => { await rhLoadCardEditor(); this._adding = true; this._open = null; this._cells(); });
      this._box.append(add);
    }
  }

  _cellBody(c, i, areas) {
    const body = document.createElement('div'); body.className = 'rh-b';
    const f = document.createElement('ha-form');
    f.hass = this._hass;
    f.computeLabel = (s) => ({ area: 'Bereich', fill: 'Bereich ganz ausfüllen' })[s.name];
    f.schema = [{ name: 'area', selector: { select: { mode: 'dropdown', custom_value: true, options: areas } } }, { name: 'fill', selector: rhBool }];
    f.data = { area: c.area, fill: !!c.fill };
    f.addEventListener('value-changed', (e) => {
      e.stopPropagation();
      const { area, fill } = e.detail.value;
      this._cards((l) => { const n = { ...l[i], area, fill }; if (!area) delete n.area; if (!fill) delete n.fill; l[i] = n; });
    });
    body.append(f);
    rhLoadCardEditor().then(() => {
      const ed = document.createElement('hui-card-element-editor');
      ed.hass = this._hass; ed.lovelace = this._lovelace; ed.value = this._config.cards[i]?.card;
      ed.addEventListener('config-changed', (e) => {
        e.stopPropagation();
        const card = e.detail.config;
        if (e.detail.error || !card) return;
        this._cards((l) => { l[i] = { ...l[i], card }; });
      });
      body.append(ed);
    });
    return body;
  }
}
const RH_FORM_TAG = `rasphome-form-editor-${RH_EDITORS_VERSION.replace(/\./g, '-')}`; // je Fassung ein eigener Name, sonst bliebe die alte aktiv
if (!customElements.get(RH_FORM_TAG)) customElements.define(RH_FORM_TAG, RasphomeFormEditor);

// Editoren an die Karten hängen, egal welche Datei zuerst geladen wird
window.customCards = window.customCards || [];
const rhAttach = () => Object.entries(RH_EDITORS).forEach(([tag, spec]) => customElements.whenDefined(tag).then(() => {
  const cls = customElements.get(tag);
  cls.getConfigElement = () => { const e = document.createElement(RH_FORM_TAG); e.spec = spec; return e; };
  cls.getStubConfig = (hass) => spec.stub(hass);
  let entry = window.customCards.find((c) => c.type === tag);
  if (!entry) { entry = { type: tag }; window.customCards.push(entry); }
  entry.name = spec.name;
  if (spec.description) entry.description = spec.description;
  if (spec.preview) entry.preview = true;
}));
rhAttach();
[4000, 6000, 10000].forEach((t) => setTimeout(rhAttach, t)); // falls eine ältere, zwischengespeicherte Fassung später geladen wurde

console.info(`%c RASPHOME-EDITOREN %c ${RH_EDITORS_VERSION} `, 'background:#A78BFA;color:#14161c', '');
