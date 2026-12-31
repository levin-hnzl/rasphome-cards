// RaspHome Status – zwei Karten mit richtigen Szenen statt Icons
// 1) custom:rasphome-sensor   Tür, Fenster, Schrank, Bewegung oder Präsenz als kleine Szene
//    entity: binary_sensor.x, kind: door | window | wardrobe | motion | presence
//    optional: name, humidity (färbt offene Fenster), distance (Präsenz), side: left|right|both, details: '#popup', accent, animate
// 2) custom:rasphome-server   Netzwerk und Zustand des Servers, Datenpakete fließen nach echtem Tempo
//    net_in, net_out, temperature, cpu, memory, uptime, name, animate
const RH_STAT_VERSION = '1.2.0';
const rhTEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhTNum = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const rhTAge = (iso) => { const m = Math.max(0, Math.floor((Date.now() - new Date(iso)) / 60000)); return m < 1 ? 'gerade eben' : m < 60 ? `seit ${m} Min.` : m < 1440 ? `seit ${Math.floor(m / 60)} Std.` : `seit ${Math.floor(m / 1440)} ${m < 2880 ? 'Tag' : 'Tagen'}`; };
const rhTInfo = (el, id) => el.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } }));
const RH_STAT_KINDS = [['door', 'Tür'], ['window', 'Fenster'], ['wardrobe', 'Schrank'], ['motion', 'Bewegung'], ['presence', 'Präsenz (Radar)']];

class RasphomeSensor extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-sensor-editor'); }
  static getStubConfig(hass) {
    const id = Object.keys(hass?.states || {}).find((x) => x.startsWith('binary_sensor.') && ['door', 'window', 'motion', 'occupancy', 'presence'].includes(hass.states[x].attributes.device_class));
    return { entity: id || 'binary_sensor.tuer' };
  }

  setConfig(config) {
    if (!config?.entity) throw new Error('Bitte einen Sensor auswählen');
    this._config = { animate: true, side: 'right', ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      const go = () => {
        this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'light' }));
        if (!this._config.details) { rhTInfo(this, this._config.entity); return; }
        window.history.pushState(null, '', this._config.details);
        window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true, detail: { replace: false } }));
      };
      this.shadowRoot.addEventListener('click', go);
      this.shadowRoot.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    }
    this._kind = null;
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) { this._hass = hass; if (this._config) this._update(); }
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => this._update(), 30000); }
  disconnectedCallback() { clearInterval(this._t); }

  _scene(kind) {
    const leaf = (c) => `<div class="leaf ${c}"><i class="knob"></i></div>`;
    return {
      door: `<div class="room"><div class="spill"></div><div class="frame door">${leaf('l')}</div></div><div class="floor"></div>`,
      window: '<div class="frame win"><div class="sky"><i class="moon"></i><i class="st" style="left:18%;top:22%"></i><i class="st" style="left:38%;top:48%;animation-delay:-1s"></i><i class="st" style="left:62%;top:20%;animation-delay:-2s"></i><i class="st" style="left:80%;top:44%;animation-delay:-.5s"></i><i class="cl"></i><i class="cl c2"></i></div><i class="wind"></i><i class="wind w2"></i><i class="wind w3"></i><div class="cur cl1"></div><div class="cur cl2"></div><div class="sash l"></div><div class="sash r"></div></div><div class="sill"></div>',
      wardrobe: `<div class="frame ward ${rhTEsc(this._config.side)}"><div class="inside"><i class="rail"></i><i class="cloth a"></i><i class="cloth b"></i><i class="cloth c"></i></div>${leaf('l')}${leaf('r')}</div><div class="floor"></div>`,
      motion: '<div class="eye"></div><div class="beam"></div><svg class="man" viewBox="0 0 24 44" aria-hidden="true"><circle cx="12" cy="5" r="4.4"></circle><path d="M12 11 V25"></path><path class="arm a1" d="M12 13 L7 22"></path><path class="arm a2" d="M12 13 L17 22"></path><path class="leg l1" d="M12 25 L8 41"></path><path class="leg l2" d="M12 25 L16 41"></path></svg><div class="floor"></div>',
      presence: '<div class="radar"><i class="r1"></i><i class="r2"></i><i class="r3"></i><div class="sweep"></div><div class="blip"><i></i><i></i></div><b></b></div>',
    }[kind];
  }

  _build(kind) {
    this._kind = kind;
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; height: 100%; min-height: 120px; }
      ha-card { --f: #3a4152; position: relative; box-sizing: border-box; height: 100%; min-height: 120px; padding: 12px 16px 13px; border-radius: 26px; overflow: hidden; cursor: pointer; display: flex; flex-direction: column; color: var(--primary-text-color); -webkit-tap-highlight-color: transparent;
        background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); transition: background .6s, border-color .6s, transform .15s; }
      ha-card:active { transform: scale(0.98); } ha-card:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
      ha-card.on { background: linear-gradient(145deg, color-mix(in srgb, var(--a) 13%, transparent), rgba(255,255,255,0.055) 70%); border-color: color-mix(in srgb, var(--a) 30%, transparent); } ha-card.gone { opacity: 0.45; }
      .s { position: relative; flex: 1; min-height: 72px; } .s * { box-sizing: border-box; } .s i { display: block; position: absolute; }
      .n { margin-top: 8px; font-size: 15px; line-height: 1.35; font-weight: 600; letter-spacing: 0.2px; } .t { font-size: 12px; line-height: 1.35; opacity: 0.6; } .on .t { opacity: 0.9; color: color-mix(in srgb, var(--a) 75%, #fff); } .n, .t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .floor { position: absolute; left: 12%; right: 12%; bottom: 0; height: 2px; border-radius: 2px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.28), transparent); }
      .frame { position: absolute; left: 50%; bottom: 2px; perspective: 260px; } .leaf { position: absolute; top: 0; bottom: 0; border-radius: 2px; background: linear-gradient(100deg, #59637a, #444d61); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14); overflow: hidden; transition: transform 1.1s cubic-bezier(.3,.9,.3,1); }
      .leaf::before { content: ''; position: absolute; inset: 14% 18% 54%; border-radius: 2px; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); } .leaf::after { content: ''; position: absolute; inset: 54% 18% 12%; border-radius: 2px; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
      .knob { right: 5px; top: 50%; width: 4px; height: 4px; border-radius: 50%; background: #e7d2a0; z-index: 1; }
      /* Tür */
      .room { position: absolute; inset: 0; } .door { width: 44px; height: 72px; margin-left: -22px; border-radius: 3px 3px 0 0; background: linear-gradient(180deg, #ffe2a6, #ffb75c); box-shadow: 0 0 0 3px #2a303d; } .door .leaf { left: 0; width: 100%; transform-origin: 0 50%; }
      .on .door { box-shadow: 0 0 0 3px #2a303d; } .on .door .leaf { transform: rotateY(-66deg); }
      .spill { position: absolute; left: 50%; bottom: -14px; width: 120px; height: 16px; margin-left: -46px; background: linear-gradient(180deg, rgba(255,200,120,0.55), transparent); clip-path: polygon(20% 0, 57% 0, 100% 100%, 8% 100%); opacity: 0; transition: opacity 1s .2s; } .on .spill { opacity: 1; animation: spill 4s ease-in-out infinite; }
      /* Fenster */
      .win { width: 92px; height: 68px; margin-left: -46px; bottom: 5px; border-radius: 4px; border: 3px solid #c9cfdb; perspective: 300px; } .sky { position: absolute; inset: 0; overflow: hidden; background: linear-gradient(180deg, #4da3ff, #bfe3ff); } .night .sky { background: linear-gradient(180deg, #0c1330, #2a3768); }
      .moon { right: 12%; top: 14%; width: 13px; height: 13px; border-radius: 50%; background: #ffe08a; } .night .moon { background: #eef1ff; }
      .st { width: 2px; height: 2px; border-radius: 50%; background: #fff; opacity: 0; } .night .st { animation: tw 3s ease-in-out infinite; } .cl { top: 30%; left: 0; width: 34px; height: 10px; border-radius: 10px; background: rgba(255,255,255,0.85); box-shadow: 9px -5px 0 -1px rgba(255,255,255,0.85); animation: cloud 19s linear infinite; } .c2 { top: 58%; scale: 0.7; animation-duration: 28s; animation-delay: -13s; } .night .cl { opacity: 0.18; }
      .sash { position: absolute; top: 0; bottom: 0; width: 50%; border: 2.5px solid #dfe4ec; background: linear-gradient(120deg, rgba(255,255,255,0.28), rgba(255,255,255,0.05) 45%, rgba(255,255,255,0.14)); transition: transform 1.2s cubic-bezier(.3,.9,.3,1); } .sash.l { left: 0; transform-origin: 0 50%; } .sash.r { right: 0; transform-origin: 100% 50%; } .on .sash.l { transform: rotateY(-64deg); } .on .sash.r { transform: rotateY(64deg); }
      .cur { position: absolute; top: -2px; width: 24%; height: 104%; background: repeating-linear-gradient(90deg, rgba(255,255,255,0.42) 0 3px, rgba(255,255,255,0.22) 3px 7px); opacity: 0; transition: opacity .8s; transform-origin: 50% 0; } .cl1 { left: 0; } .cl2 { right: 0; } .on .cur { opacity: 1; animation: curt 3.4s ease-in-out infinite; } .on .cl2 { animation-delay: -1.4s; animation-direction: reverse; }
      .wind { left: 50%; top: 26%; width: 34px; height: 1.6px; border-radius: 2px; background: linear-gradient(90deg, transparent, #fff, transparent); opacity: 0; } .w2 { top: 48%; } .w3 { top: 68%; } .on .wind { animation: wind 2.8s ease-out infinite; } .on .w2 { animation-delay: .9s; } .on .w3 { animation-delay: 1.7s; }
      .sill { position: absolute; left: 50%; bottom: 0; width: 108px; height: 5px; margin-left: -54px; border-radius: 2px; background: #aab2c2; }
      /* Schrank */
      .ward { width: 72px; height: 72px; margin-left: -36px; border-radius: 4px; background: #232936; box-shadow: 0 0 0 3px #39414f; } .ward .leaf { width: 50%; } .ward .leaf.l { left: 0; transform-origin: 0 50%; } .ward .leaf.r { right: 0; transform-origin: 100% 50%; } .ward .leaf.r .knob { right: auto; left: 5px; }
      .on .ward.right .leaf.r, .on .ward.both .leaf.r { transform: rotateY(68deg); } .on .ward.left .leaf.l, .on .ward.both .leaf.l { transform: rotateY(-68deg); }
      .inside { position: absolute; inset: 0; background: radial-gradient(80% 60% at 50% 0%, rgba(255,214,140,0.75), transparent); opacity: 0.25; transition: opacity .8s; } .on .inside { opacity: 1; } .rail { left: 6%; right: 6%; top: 15%; height: 2px; background: #cfd5df; } .cloth { top: 17%; width: 13px; height: 34px; border-radius: 5px 5px 2px 2px; transform-origin: 50% 0; animation: hang 3s ease-in-out infinite; animation-play-state: paused; } .on .cloth { animation-play-state: running; } .cloth.a { left: 50%; background: #7C9CFF; } .cloth.b { left: 69%; background: #FF7AB6; height: 28px; animation-delay: -1s; } .cloth.c { left: 14%; background: #4ADE80; animation-delay: -2s; }
      /* Bewegung */
      .eye { position: absolute; left: 50%; top: 0; width: 20px; height: 10px; margin-left: -10px; border-radius: 0 0 12px 12px; background: #dfe4ec; } .eye::after { content: ''; position: absolute; left: 7px; top: 2px; width: 6px; height: 6px; border-radius: 50%; background: var(--a); animation: tw2 2.4s ease-in-out infinite; }
      .beam { position: absolute; left: 50%; top: 9px; bottom: 2px; width: 120px; margin-left: -60px; transform-origin: 50% 0; clip-path: polygon(46% 0, 54% 0, 100% 100%, 0 100%); background: linear-gradient(180deg, color-mix(in srgb, var(--a) 45%, transparent), transparent); opacity: 0.35; animation: scan 6s ease-in-out infinite; } .on .beam { opacity: 0.85; animation: beam 1.6s ease-in-out infinite; }
      .man { position: absolute; bottom: 2px; left: 50%; width: 24px; height: 44px; margin-left: -12px; opacity: 0; transition: opacity .5s; } .man circle { fill: #fff; } .man path { fill: none; stroke: #fff; stroke-width: 3.6; stroke-linecap: round; } .on .man { opacity: 0.95; animation: walk 7s linear infinite; } .arm, .leg { transform-origin: 12px 13px; } .leg { transform-origin: 12px 25px; } .on .l1, .on .a2 { animation: step .7s ease-in-out infinite alternate; } .on .l2, .on .a1 { animation: step .7s ease-in-out infinite alternate-reverse; }
      /* Präsenz */
      .radar { position: absolute; left: 50%; top: 50%; width: 82px; height: 82px; margin: -41px; border-radius: 50%; overflow: hidden; background: radial-gradient(closest-side, color-mix(in srgb, var(--a) 15%, transparent), rgba(255,255,255,0.03)); } .radar i { border-radius: 50%; border: 1px solid color-mix(in srgb, var(--a) 40%, transparent); } .r1 { inset: 0; } .r2 { inset: 17%; } .r3 { inset: 34%; } .radar b { position: absolute; left: 50%; top: 50%; width: 5px; height: 5px; margin: -2.5px; border-radius: 50%; background: var(--a); }
      .sweep { position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(transparent 0 68%, color-mix(in srgb, var(--a) 60%, transparent) 99%, transparent); animation: spin 4.2s linear infinite; opacity: 0.6; } .on .sweep { opacity: 1; animation-duration: 2.6s; }
      .blip { position: absolute; left: calc(50% + var(--x, 14px)); top: calc(50% + var(--y, -14px)); width: 0; height: 0; opacity: 0; transition: opacity .5s, left 1s, top 1s; } .on .blip { opacity: 1; } .blip i { left: -4px; top: -4px; width: 8px; height: 8px; border: none !important; background: #fff; } .blip i + i { background: none; box-shadow: none; border: 1.5px solid #fff !important; animation: ping 1.8s ease-out infinite; }
      @keyframes spill { 50% { opacity: 0.65; } } @keyframes tw { 0%, 100% { opacity: 0.2; } 50% { opacity: 1; } } @keyframes tw2 { 50% { opacity: 0.35; } }
      @keyframes cloud { from { transform: translateX(-60px); } to { transform: translateX(130px); } } @keyframes curt { 0%, 100% { transform: skewX(0) scaleX(1); } 50% { transform: skewX(-9deg) scaleX(1.35); } } @keyframes wind { 0% { transform: translate(-40px, 0) scaleX(0.4); opacity: 0; } 35% { opacity: 0.8; } 100% { transform: translate(46px, 5px) scaleX(1.2); opacity: 0; } }
      @keyframes hang { 0%, 100% { transform: rotate(-4deg); } 50% { transform: rotate(4deg); } } @keyframes scan { 0%, 100% { transform: rotate(-17deg); } 50% { transform: rotate(17deg); } } @keyframes beam { 50% { opacity: 0.55; } }
      @keyframes walk { 0% { transform: translateX(-52px); } 48% { transform: translateX(52px); } 50% { transform: translateX(52px) scaleX(-1); } 98% { transform: translateX(-52px) scaleX(-1); } 100% { transform: translateX(-52px); } } @keyframes step { from { transform: rotate(-20deg); } to { transform: rotate(20deg); } } @keyframes spin { to { transform: rotate(360deg); } } @keyframes ping { from { transform: scale(1); opacity: 0.9; } to { transform: scale(3.4); opacity: 0; } }
      .still * { animation: none !important; } @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
    </style><ha-card role="button" tabindex="0"><div class="s" aria-hidden="true">${this._scene(kind)}</div><div class="n"></div><div class="t"></div></ha-card>`;
  }

  _update() {
    if (!this._hass || !this.shadowRoot) return;
    const h = this._hass; const c = this._config; const e = h.states[c.entity]; const dc = e?.attributes.device_class;
    const kind = c.kind || { window: 'window', motion: 'motion', occupancy: 'presence', presence: 'presence' }[dc] || 'door';
    if (kind !== this._kind) this._build(kind);
    const $ = (s) => this.shadowRoot.querySelector(s); const card = $('ha-card');
    const gone = !e || ['unavailable', 'unknown'].includes(e.state); const on = e?.state === 'on'; const contact = ['door', 'window', 'wardrobe'].includes(kind);
    const hum = c.humidity ? parseFloat(h.states[c.humidity]?.state) : NaN;
    const a = c.accent || (!contact ? '#7FD4FF' : kind === 'wardrobe' ? '#FFB547' : hum < 60 ? '#FF9F43' : '#FF5A5F');
    card.style.setProperty('--a', a);
    const cls = { on, gone, still: !c.animate, night: h.states['sun.sun']?.state === 'below_horizon' };
    Object.entries(cls).forEach(([k, v]) => card.classList.toggle(k, v));
    const dist = c.distance ? parseFloat(h.states[c.distance]?.state) : NaN;
    if (kind === 'presence') { const r = dist > 0 ? Math.min(1, dist / 6) * 36 : 20; $('.blip').style.setProperty('--x', `${(r * 0.72).toFixed(1)}px`); $('.blip').style.setProperty('--y', `${(-r * 0.69).toFixed(1)}px`); }
    $('.n').textContent = c.name || e?.attributes.friendly_name || c.entity;
    $('.t').textContent = gone ? 'Nicht erreichbar' : contact ? (on ? `Offen · ${rhTAge(e.last_changed)}` : 'Geschlossen') : kind === 'motion' ? (on ? 'Bewegung erkannt' : 'Keine Bewegung') : on ? `Jemand da${dist > 0 ? ` · ${rhTNum(dist)} m` : ''}` : 'Niemand da';
  }

  getCardSize() { return 3; }
  getGridOptions() { return { columns: 6, rows: 2.5, min_columns: 4, min_rows: 2 }; }
}

class RasphomeSensorEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  get _def() { return { animate: true, side: 'right' }; }

  _schema() {
    const opt = (l) => l.map(([value, label]) => ({ value, label })); const ent = (domain, more) => ({ entity: { filter: { domain, ...more } } });
    return [
      { name: 'entity', label: 'Sensor', required: true, selector: ent('binary_sensor') },
      { name: 'kind', label: 'Darstellung', help: 'Leer lassen, dann wählt die Karte selbst.', selector: { select: { mode: 'dropdown', options: opt(RH_STAT_KINDS) } } },
      { name: 'name', label: 'Name (optional)', selector: { text: {} } }, { name: 'animate', label: 'Animationen', selector: { boolean: {} } },
      { type: 'expandable', name: 'mehr', title: 'Weitere Einstellungen', icon: 'mdi:cog-outline', flatten: true, schema: [
        { name: 'humidity', label: 'Fenster: Luftfeuchtigkeit', help: 'Offen und unter 60 % wird orange statt rot angezeigt.', selector: ent('sensor', { device_class: 'humidity' }) },
        { name: 'distance', label: 'Präsenz: Entfernung', selector: ent('sensor') },
        { name: 'side', label: 'Schrank: welche Tür', selector: { select: { mode: 'dropdown', options: opt([['left', 'Links'], ['right', 'Rechts'], ['both', 'Beide']]) } } },
        { name: 'accent', label: 'Farbe, wenn aktiv', selector: { select: { mode: 'dropdown', custom_value: true, options: opt([['#FF5A5F', 'Rot'], ['#FF9F43', 'Orange'], ['#FFB547', 'Gelb'], ['#4ADE80', 'Grün'], ['#7FD4FF', 'Hellblau'], ['#A78BFA', 'Lila']]) } } },
        { name: 'details', label: 'Antippen öffnet', help: 'Pop-up, z. B. #presence. Leer lassen für die normalen Details.', selector: { text: {} } }] },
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

// ==================================================================== Server und Netzwerk
class RasphomeServer extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-server-editor'); }
  static getStubConfig(hass) {
    const all = Object.values(hass?.entities || {}).filter((e) => e.platform === 'systemmonitor' && hass.states[e.entity_id]);
    const f = (re) => all.find((e) => re.test(`${e.translation_key || ''} ${e.entity_id}`))?.entity_id;
    return Object.fromEntries(Object.entries({ net_in: f(/network_in\b|netzwerkeingang/), net_out: f(/network_out\b|netzwerkausgang/), temperature: f(/processor_temperature|prozessortemperatur/), cpu: f(/processor_use|prozessornutzung/), memory: f(/memory_use_percent/), uptime: f(/last_boot|uptime|letzter_start/) }).filter(([, v]) => v));
  }

  setConfig(config) {
    if (!config) throw new Error('Konfiguration fehlt');
    this._config = { name: 'Server', animate: true, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => { const k = e.target.closest('[data-e]')?.dataset.e; if (k && this._config[k]) rhTInfo(this, this._config[k]); });
    }
    this._built = false; this._html = {}; this._rate = {};
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) { this._hass = hass; if (!this._config) return; if (!this._built) this._build(); this._update(); }

  // Tempo aus dem Gesamtzähler: Unterschied seit der letzten Messung
  _speed(k) {
    const s = this._hass.states[this._config[k]]; const v = parseFloat(s?.state);
    if (Number.isNaN(v)) return null;
    const u = String(s.attributes.unit_of_measurement || ''); const f = { B: 1, KB: 1e3, MB: 1e6, GB: 1e9, TB: 1e12, KiB: 1024, MiB: 1048576, GiB: 1073741824 };
    if (/\/s$/.test(u)) return v * ({ 'B/s': 1, 'kB/s': 1e3, 'KB/s': 1e3, 'MB/s': 1e6, 'GB/s': 1e9, 'KiB/s': 1024, 'MiB/s': 1048576, 'kbit/s': 125, 'Mbit/s': 125000 }[u] || 1);
    const mem = window.__rhNet = window.__rhNet || {}; const id = this._config[k]; const t = +new Date(s.last_updated); const b = v * (f[u] || 1); const m = mem[id];
    if (!m) mem[id] = { t, b, r: null };
    else if (t > m.t) { m.r = b >= m.b ? (b - m.b) / ((t - m.t) / 1000) : m.r; m.t = t; m.b = b; }
    return mem[id].r;
  }

  _build() {
    this._built = true;
    const leds = Array.from({ length: 3 }, (_, r) => `<div class="unit"><b></b>${Array.from({ length: 4 }, (_, i) => `<i style="animation-duration:${(0.7 + ((r * 5 + i * 3) % 7) * 0.31).toFixed(2)}s;animation-delay:-${((r * 3 + i * 7) % 5) * 0.4}s"></i>`).join('')}</div>`).join('');
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; container-type: inline-size; }
      ha-card { padding: 16px; border-radius: 26px; color: var(--primary-text-color); background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); }
      ha-icon { display: flex; } button { font: inherit; color: inherit; background: none; border: none; padding: 0; text-align: left; cursor: pointer; -webkit-tap-highlight-color: transparent; } button:focus-visible { outline: 2px solid #7FD4FF; outline-offset: 2px; }
      .sc { position: relative; width: min(100%, 440px); margin: 0 auto; height: 118px; display: flex; align-items: center; justify-content: space-between; }
      .net { position: relative; width: 74px; height: 74px; flex: none; border-radius: 50%; background: radial-gradient(circle at 35% 30%, #4fa8ff, #1d4fa8 75%); box-shadow: 0 0 22px rgba(79,168,255,0.35), inset -6px -8px 16px rgba(0,0,0,0.35); overflow: hidden; } .net svg { position: absolute; inset: 0; height: 100%; width: 200%; animation: globe 14s linear infinite; } .net path { fill: none; stroke: rgba(255,255,255,0.42); stroke-width: 1.4; }
      .lanes { flex: 1; min-width: 0; height: 100%; margin: 0 -4px; } .lanes svg { width: 100%; height: 100%; overflow: visible; } .lane { fill: none; stroke: rgba(255,255,255,0.10); stroke-width: 9; stroke-linecap: round; vector-effect: non-scaling-stroke; } .pk { fill: none; stroke-width: 5; stroke-linecap: round; stroke-dasharray: 5 15; vector-effect: non-scaling-stroke; transition: opacity .6s; }
      .in { stroke: #7FD4FF; animation: go var(--i, 4s) linear infinite; opacity: var(--io, 0.3); } .out { stroke: #C084FC; animation: go var(--o, 4s) linear infinite; opacity: var(--oo, 0.3); }
      .box { position: relative; width: 84px; flex: none; padding: 6px; box-sizing: border-box; border-radius: 13px; background: linear-gradient(160deg, #3b4252, #1f232d); box-shadow: inset 0 1px 0 rgba(255,255,255,0.18); display: grid; gap: 4px; }
      .unit { height: 15px; border-radius: 5px; background: rgba(0,0,0,0.38); display: flex; align-items: center; gap: 4px; padding: 0 5px; } .unit b { flex: 1; height: 3px; border-radius: 2px; background: repeating-linear-gradient(90deg, rgba(255,255,255,0.22) 0 2px, transparent 2px 4px); } .unit i { width: 4px; height: 4px; border-radius: 50%; background: #4ADE80; animation: led 1s steps(2) infinite; } .unit i:nth-of-type(2) { background: #7FD4FF; }
      .fan { height: 34px; border-radius: 7px; background: rgba(0,0,0,0.38); display: flex; align-items: center; justify-content: space-evenly; } .logo { --mdc-icon-size: 28px; color: #18BCF2; filter: drop-shadow(0 0 5px rgba(24,188,242,0.45)); } .fan svg { width: 26px; height: 26px; animation: spin var(--fan, 2s) linear infinite; } .fan path { fill: color-mix(in srgb, var(--h, #4ADE80) 55%, #dfe4ec); }
      .rates { display: flex; justify-content: space-between; gap: 12px; margin-top: 8px; } .rates button:last-child { text-align: right; } .rates small { display: flex; align-items: center; gap: 4px; font-size: 12px; opacity: 0.7; } .rates button:last-child small { justify-content: flex-end; } .rates ha-icon { --mdc-icon-size: 15px; } .rates b { display: block; font-size: 21px; font-weight: 700; letter-spacing: -0.4px; font-variant-numeric: tabular-nums; } .rates span { font-size: 11.5px; opacity: 0.55; } .c1 { color: #7FD4FF; } .c2 { color: #C084FC; }
      .m { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 14px; } .m button { min-height: 54px; padding: 9px 12px; border-radius: 18px; background: rgba(255,255,255,0.07); min-width: 0; } .m small { display: block; font-size: 12px; opacity: 0.6; } .m b { font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; } .bar { height: 4px; margin-top: 6px; border-radius: 4px; background: rgba(255,255,255,0.10); overflow: hidden; } .bar i { display: block; height: 100%; border-radius: 4px; transition: width 1s ease; position: relative; overflow: hidden; }
      @keyframes globe { to { transform: translateX(-50%); } } @keyframes go { to { stroke-dashoffset: -100; } } @keyframes led { 0% { opacity: 1; } 100% { opacity: 0.12; } } @keyframes spin { to { transform: rotate(360deg); } }
      .still *, .still *::after { animation: none !important; } @media (prefers-reduced-motion: reduce) { *, *::after { animation: none !important; } }
    </style><ha-card class="${this._config.animate ? '' : 'still'}"><div class="sc" aria-hidden="true">
      <div class="box">${leds}<div class="fan"><ha-icon class="logo" icon="${rhTEsc(this._config.icon || 'mdi:home-assistant')}"></ha-icon><svg viewBox="0 0 40 40"><path d="M20 20 C14 12 16 3 23 3 C29 4 27 13 20 20 M20 20 C28 14 37 16 37 23 C36 29 27 27 20 20 M20 20 C26 28 24 37 17 37 C11 36 13 27 20 20 M20 20 C12 26 3 24 3 17 C4 11 13 13 20 20"></path></svg></div></div>
      <div class="lanes"><svg viewBox="0 0 200 118" preserveAspectRatio="none"><path class="lane" d="M0 47 C60 20 140 20 200 47"></path><path class="lane" d="M0 71 C60 98 140 98 200 71"></path><path class="pk in" pathLength="100" d="M200 47 C140 20 60 20 0 47"></path><path class="pk out" pathLength="100" d="M0 71 C60 98 140 98 200 71"></path></svg></div>
      <div class="net"><svg viewBox="0 0 148 74" preserveAspectRatio="none">${[0, 74].map((x) => `<path d="M${x} 37 H${x + 74} M${x} 18 H${x + 74} M${x} 56 H${x + 74} M${x + 12} 0 Q${x + 2} 37 ${x + 12} 74 M${x + 37} 0 V74 M${x + 62} 0 Q${x + 72} 37 ${x + 62} 74"></path>`).join('')}</svg></div></div>
      <div data-s="r"></div><div data-s="m"></div></ha-card>`;
  }

  _put(k, html) { if (this._html[k] !== html) { this._html[k] = html; this.shadowRoot.querySelector(`[data-s=${k}]`).innerHTML = html; } }

  _update() {
    if (!this._built) return;
    const h = this._hass; const c = this._config; const card = this.shadowRoot.querySelector('ha-card');
    const num = (k) => { const v = parseFloat(h.states[c[k]]?.state); return Number.isNaN(v) ? null : v; };
    const fmt = (b) => (b == null ? 'misst …' : b >= 1e6 ? `${rhTNum(b / 1e6)} MB/s` : `${b >= 1e4 ? Math.round(b / 1e3) : rhTNum(b / 1e3)} KB/s`);
    const dur = (b) => (b > 0 ? Math.max(1.2, 9 - Math.log10(1 + b / 100) * 1.7) : 10); const op = (b) => (b > 2000 ? 1 : 0.35);
    const i = this._speed('net_in'); const o = this._speed('net_out');
    const set = (k, v) => { if (this._rate[k] !== v) { this._rate[k] = v; card.style.setProperty(k, v); } };
    set('--i', `${dur(i).toFixed(0)}s`); set('--o', `${dur(o).toFixed(0)}s`); set('--io', op(i)); set('--oo', op(o));
    const t = num('temperature'); const cpu = num('cpu'); const mem = num('memory');
    const heat = t == null || t < 60 ? '#4ADE80' : t < 72 ? '#FFB547' : '#FF5A5F';
    set('--h', heat); set('--fan', `${Math.max(0.35, 2.6 - (cpu ?? 10) / 45).toFixed(1)}s`);
    const total = (k) => { const s = h.states[c[k]]; return s && !/\/s$/.test(s.attributes.unit_of_measurement || '') && num(k) != null ? `gesamt ${rhTNum(num(k))} ${rhTEsc(s.attributes.unit_of_measurement || '')}` : ''; };
    this._put('r', c.net_in || c.net_out ? `<div class="rates"><button data-e="net_in"><small><ha-icon class="c1" icon="mdi:arrow-down"></ha-icon>Empfangen</small><b>${fmt(i)}</b><span>${total('net_in')}</span></button><button data-e="net_out"><small><ha-icon class="c2" icon="mdi:arrow-up"></ha-icon>Gesendet</small><b>${fmt(o)}</b><span>${total('net_out')}</span></button></div>` : '');
    const m = (k, label, text, pct, col) => (c[k] ? `<button data-e="${k}"><small>${label}</small><b>${text}</b>${pct == null ? '' : `<div class="bar"><i style="width:${Math.max(2, Math.min(100, pct))}%;background:${col}"></i></div>`}</button>` : '');
    const col = (v) => (v < 60 ? '#4ADE80' : v < 85 ? '#FFB547' : '#FF5A5F'); const up = h.states[c.uptime]?.state;
    this._put('m', `<div class="m">${m('temperature', 'Temperatur', t == null ? '–' : `${rhTNum(t)} °C`, t == null ? null : t / 85 * 100, heat)}${m('cpu', 'Prozessor', cpu == null ? '–' : `${Math.round(cpu)} %`, cpu, col(cpu))}${m('memory', 'Arbeitsspeicher', mem == null ? '–' : `${Math.round(mem)} %`, mem, col(mem))}${m('uptime', 'Läuft', up && !Number.isNaN(+new Date(up)) ? rhTAge(up) : '–')}</div>`);
  }

  getCardSize() { return 6; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
}

class RasphomeServerEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  get _def() { return { animate: true }; }

  _schema() {
    const s = (name, label, help) => ({ name, label, help, selector: { entity: { filter: { domain: 'sensor' } } } });
    return [s('net_in', 'Netzwerk Eingang', 'Gesamtmenge oder Tempo, die Karte erkennt beides.'), s('net_out', 'Netzwerk Ausgang'), s('temperature', 'Prozessortemperatur'), s('cpu', 'Prozessor-Auslastung'), s('memory', 'Arbeitsspeicher-Auslastung'), s('uptime', 'Letzter Start'), { name: 'icon', label: 'Logo im Server', help: 'Leer lassen: Home Assistant.', selector: { icon: { placeholder: 'mdi:home-assistant' } } }, { name: 'animate', label: 'Animationen', selector: { boolean: {} } }];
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
rhDefine('rasphome-sensor', RasphomeSensor, RH_STAT_VERSION);
rhDefine('rasphome-sensor-editor', RasphomeSensorEditor, RH_STAT_VERSION);
rhDefine('rasphome-server', RasphomeServer, RH_STAT_VERSION);
rhDefine('rasphome-server-editor', RasphomeServerEditor, RH_STAT_VERSION);
window.customCards = window.customCards || [];
[['rasphome-sensor', 'RaspHome Sensor', 'Tür, Fenster, Schrank, Bewegung oder Präsenz als bewegte Szene.'], ['rasphome-server', 'RaspHome Server', 'Netzwerk und Zustand des Servers mit fließenden Datenpaketen.']].forEach(([type, name, description]) => {
  if (!window.customCards.some((c) => c.type === type)) window.customCards.push({ type, name, description, preview: true });
});
console.info(`%c RASPHOME-STATUS %c ${RH_STAT_VERSION} `, 'background:#7FD4FF;color:#14161c', '');
