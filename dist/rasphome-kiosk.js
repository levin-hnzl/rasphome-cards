// RaspHome Kiosk-Karten
//
// 1) custom:rasphome-screen  – Vollbild-Raster, das genau einen Bildschirm füllt (kein Scrollen)
//    columns: "1fr 2.4fr 1fr"
//    rows: "auto auto 1fr"
//    areas: ["clock cam weather", "room cam bahn", "hints cam energy"]
//    gap: 14
//    scale: 1.25            vergrößert alles (Schrift, Karten) für den Fernseher
//    Höhe wird per JavaScript an die echte Fensterhöhe angepasst.
//    height: 1080           optional feste Bildschirmhöhe in px
//    cards: [{ area: clock, card: {...} }, ...]
//
// 2) custom:rasphome-camera-cycle – große Kamera, wechselt automatisch zur nächsten
//    cameras: [{ entity: camera.x, name: Garten }, ...]
//    interval: 10            Sekunden pro Kamera
//    Nicht erreichbare Kameras werden übersprungen.

const RH_KIOSK_VERSION = '1.4.0';

// ---------------------------------------------------------------- Vollbild-Raster
class RasphomeScreen extends HTMLElement {
  static rhVersion = RH_KIOSK_VERSION;

  connectedCallback() {
    this._onResize = this._onResize || (() => this._fit());
    window.addEventListener('resize', this._onResize);
    clearInterval(this._fitT);
    this._fitT = setInterval(() => this._fit(), 3000);
    requestAnimationFrame(() => this._fit());
  }

  disconnectedCallback() {
    window.removeEventListener('resize', this._onResize);
    clearInterval(this._fitT);
  }

  // Füllt die sichtbare Bildschirmhöhe. TV-Browser melden innerHeight teils zu klein,
  // daher wird der größte plausible Wert genommen (oder fest per "height" in px).
  _fit() {
    const screen = this.shadowRoot?.querySelector('.screen');
    if (!screen) return;
    const c = this._config || {};
    const scale = Number(c.scale || 1.25);
    const top = Math.max(0, this.getBoundingClientRect().top + window.scrollY);
    const m = {
      inner: window.innerHeight,
      client: document.documentElement.clientHeight,
      visual: window.visualViewport ? Math.round(window.visualViewport.height) : 0,
      screen: window.screen ? window.screen.height : 0,
      dpr: window.devicePixelRatio,
    };
    const full = c.height ? Number(c.height) : Math.max(m.inner, m.client, m.visual, m.screen);
    const h = Math.max(200, full - top - Number(c.offset || 0));
    screen.style.zoom = String(scale);
    screen.style.height = `${h / scale}px`;
    const dbg = this.shadowRoot.querySelector('.dbg');
    if (dbg) dbg.textContent = `inner ${m.inner} · client ${m.client} · visual ${m.visual} · screen ${m.screen} · dpr ${m.dpr} · top ${Math.round(top)} → ${Math.round(h)}`;
  }

  setConfig(config) {
    if (!config || !Array.isArray(config.cards)) throw new Error('"cards" fehlt');
    this._config = config;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    (this._els || []).forEach((el) => {
      el.hass = hass;
    });
  }

  getCardSize() {
    return 12;
  }

  async _build() {
    const c = this._config;
    const areas = (c.areas || []).map((a) => `"${a}"`).join(' ');
    const gap = Number(c.gap ?? 14);
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; width: 100%; overflow: hidden; }
        .screen {
          box-sizing: border-box; height: 100vh; width: auto; padding: ${gap}px;
          display: grid; gap: ${gap}px; overflow: hidden;
          grid-template-columns: ${c.columns || '1fr 2fr 1fr'};
          grid-template-rows: ${c.rows || 'auto auto 1fr'};
          ${areas ? `grid-template-areas: ${areas};` : ''}
        }
        .dbg { position: fixed; right: 8px; bottom: 6px; font-size: 11px; opacity: 0.55; color: #fff; pointer-events: none; z-index: 10; transition: opacity 1s; }
        .dbg.off { opacity: 0; }
        .cell { min-width: 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; gap: ${gap}px; }
        .cell > * { flex: 0 0 auto; }
        .cell.fill > * { flex: 1 1 auto; min-height: 0; }
      </style>
      <div class="screen"></div>
      <div class="dbg"></div>`;
    const screen = this.shadowRoot.querySelector('.screen');
    const helpers = await window.loadCardHelpers();
    this._els = [];
    for (const item of c.cards) {
      const cell = document.createElement('div');
      cell.className = 'cell' + (item.fill ? ' fill' : '');
      if (item.area) cell.style.gridArea = item.area;
      const el = helpers.createCardElement(item.card);
      if (this._hass) el.hass = this._hass;
      cell.appendChild(el);
      screen.appendChild(cell);
      this._els.push(el);
    }
    this._fit();
    setTimeout(() => this._fit(), 500);
    setTimeout(() => this._fit(), 2000);
    // Messwerte 30 s lang unten rechts einblenden (zur Feinabstimmung), dann ausblenden
    const dbg = this.shadowRoot.querySelector('.dbg');
    if (this._config.debug === false) dbg.classList.add('off');
    else setTimeout(() => dbg.classList.add('off'), 30000);
  }
}

// ---------------------------------------------------------------- Kamera-Wechsel
class RasphomeCameraCycle extends HTMLElement {
  static rhVersion = RH_KIOSK_VERSION;

  setConfig(config) {
    if (!config || !Array.isArray(config.cameras) || !config.cameras.length) throw new Error('"cameras" fehlt');
    this._config = { interval: 10, ...config };
    this._idx = -1;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; height: 100%; }
        ha-card {
          position: relative; height: 100%; min-height: 200px; overflow: hidden; border-radius: 26px;
          background: #000; border: 1px solid rgba(255,255,255,0.10);
          box-shadow: 0 10px 30px rgba(0,0,0,0.35);
        }
        img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: 0; transition: opacity 0.8s ease; }
        img.show { opacity: 1; }
        .bar {
          position: absolute; left: 0; right: 0; bottom: 0; padding: 16px 22px;
          display: flex; align-items: center; justify-content: space-between; gap: 12px;
          background: linear-gradient(0deg, rgba(0,0,0,0.65) 0%, rgba(0,0,0,0) 100%);
          color: #fff; font-size: 22px; font-weight: 600; letter-spacing: 0.3px;
        }
        .dots { display: flex; gap: 8px; }
        .dot { width: 9px; height: 9px; border-radius: 50%; background: rgba(255,255,255,0.35); transition: background 0.3s, transform 0.3s; }
        .dot.on { background: #fff; transform: scale(1.25); }
        .empty { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; color: rgba(255,255,255,0.6); font-size: 18px; }
      </style>
      <ha-card>
        <img class="a" alt=""><img class="b" alt="">
        <div class="bar"><span class="name"></span><span class="dots"></span></div>
      </ha-card>`;
    this._imgs = [...this.shadowRoot.querySelectorAll('img')];
    this._front = 0;
    this._restart();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (first) this._next();
  }

  getCardSize() {
    return 8;
  }

  connectedCallback() {
    this._restart();
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    this._timer = null;
  }

  _restart() {
    clearInterval(this._timer);
    if (!this.isConnected || !this._config) return;
    this._timer = setInterval(() => this._next(), Math.max(3, Number(this._config.interval)) * 1000);
  }

  _available() {
    const s = this._hass?.states || {};
    return this._config.cameras
      .map((c, i) => ({ ...c, i }))
      .filter((c) => s[c.entity] && s[c.entity].state !== 'unavailable' && s[c.entity].attributes.entity_picture);
  }

  _next() {
    if (!this._hass) return;
    const list = this._available();
    const nameEl = this.shadowRoot.querySelector('.name');
    const dotsEl = this.shadowRoot.querySelector('.dots');
    if (!list.length) {
      nameEl.textContent = 'Keine Kamera erreichbar';
      dotsEl.innerHTML = '';
      return;
    }
    const pos = list.findIndex((c) => c.i > this._idx);
    const cam = list[pos === -1 ? 0 : pos];
    this._idx = cam.i;
    const st = this._hass.states[cam.entity];
    const pic = st.attributes.entity_picture;
    const url = pic + (pic.includes('?') ? '&' : '?') + '_t=' + Date.now();
    const back = this._imgs[1 - this._front];
    const front = this._imgs[this._front];
    back.onload = () => {
      back.classList.add('show');
      front.classList.remove('show');
      this._front = 1 - this._front;
    };
    back.onerror = () => console.warn('[rasphome-camera-cycle] Bild nicht ladbar:', cam.entity);
    back.src = this._hass.hassUrl ? this._hass.hassUrl(url) : url;
    nameEl.textContent = cam.name || st.attributes.friendly_name || cam.entity;
    dotsEl.innerHTML = list.map((c) => `<span class="dot${c.i === cam.i ? ' on' : ''}"></span>`).join('');
  }
}


// ---------------------------------------------------------------- Countdown mit Balken
// custom:rasphome-countdown
//   timers:
//     - entity: timer.x
//       name: Licht geht aus
//       icon: mdi:lightbulb-off-outline
//       color: '#FFB547'
// Zeigt den Timer, der als Nächstes abläuft; ist er durch, wechselt die Karte automatisch
// zum nächsten. Unten brennt ein Balken wie eine Zündschnur ab (animate: false schaltet das aus).
const rhDur = (d) => {
  if (typeof d === 'number') return d;
  const p = String(d || '0').split(':').map(Number);
  return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p.length === 2 ? p[0] * 60 + p[1] : Number(p[0]) || 0;
};
const rhFmt = (s) => {
  s = Math.max(0, Math.ceil(s));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m} Min. ${String(r).padStart(2, '0')} Sek.` : `${r} Sek.`;
};

class RasphomeCountdown extends HTMLElement {
  static rhVersion = RH_KIOSK_VERSION;

  setConfig(config) {
    if (!config || !Array.isArray(config.timers) || !config.timers.length) throw new Error('"timers" fehlt');
    this._config = config;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        :host([hidden]) { display: none; }
        ha-card {
          position: relative; overflow: visible; padding: 10px 14px 12px; border-radius: 18px;
          display: grid; grid-template-columns: 32px 1fr auto; align-items: center; column-gap: 10px;
          background: transparent; box-shadow: none;
          border: none;
        }
        .ic {
          width: 32px; height: 32px; border-radius: 10px; display: flex; align-items: center; justify-content: center;
          background: color-mix(in srgb, var(--c) 16%, transparent); color: var(--c);
        }
        .ic ha-icon { --mdc-icon-size: 18px; }
        .txt { min-width: 0; }
        .name { font-size: 13px; font-weight: 500; opacity: 0.85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .next { font-size: 11px; opacity: 0.5; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .time { font-size: 15px; font-weight: 600; opacity: 0.9; font-variant-numeric: tabular-nums; }
        .track { position: absolute; left: 14px; right: 14px; bottom: 5px; height: 2px; border-radius: 2px; background: rgba(255,255,255,0.06); }
        .bar {
          height: 100%; width: 100%; border-radius: 2px; background: var(--c); opacity: 0.8;
          transition: width 0.25s linear, background 0.4s ease; position: relative;
        }
        .spark { position: absolute; right: -3px; top: 50%; width: 0; height: 0; }
        .spark b { position: absolute; width: 7px; height: 7px; margin: -3.5px; border-radius: 50%; background: #fff; box-shadow: 0 0 5px 1px #fff, 0 0 12px 4px var(--c); animation: glow 0.5s ease-in-out infinite alternate; }
        .spark i { position: absolute; width: 2.5px; height: 2.5px; margin: -1.25px; border-radius: 50%; background: var(--c); opacity: 0; animation: fly 0.9s ease-out infinite; }
        .spark i:nth-child(2) { --x: 9px; --y: -10px; } .spark i:nth-child(3) { --x: 13px; --y: -3px; animation-delay: 0.3s; } .spark i:nth-child(4) { --x: 3px; --y: -13px; animation-delay: 0.55s; } .spark i:nth-child(5) { --x: -5px; --y: -9px; animation-delay: 0.75s; }
        .last .time { animation: beat 1s ease-in-out infinite; color: var(--c); opacity: 1; } .last .ic { animation: shake 0.5s ease-in-out infinite; }
        @keyframes glow { from { transform: scale(0.75); } to { transform: scale(1.15); } }
        @keyframes fly { 0% { transform: none; opacity: 1; } 100% { transform: translate(var(--x), var(--y)); opacity: 0; } }
        @keyframes beat { 0%, 100% { transform: none; } 20% { transform: scale(1.12); } }
        @keyframes shake { 0%, 100% { transform: rotate(0); } 25% { transform: rotate(-9deg); } 75% { transform: rotate(9deg); } }
        .still .spark { display: none; } .still * { animation: none !important; }
        @media (prefers-reduced-motion: reduce) { * { animation: none !important; } .spark i { display: none; } }
      </style>
      <ha-card>
        <div class="ic"><ha-icon></ha-icon></div>
        <div class="txt"><div class="name"></div><div class="next"></div></div>
        <div class="time"></div>
        <div class="track"><div class="bar"><span class="spark"><b></b><i></i><i></i><i></i><i></i></span></div></div>
      </ha-card>`;
    this._tick();
  }

  set hass(hass) {
    this._hass = hass;
    this._tick();
  }

  getCardSize() {
    return 1;
  }

  getGridOptions() {
    return { columns: 12, rows: 1, min_columns: 4 };
  }

  connectedCallback() {
    clearInterval(this._t);
    this._t = setInterval(() => this._tick(), 250);
  }

  disconnectedCallback() {
    clearInterval(this._t);
  }

  _active() {
    const now = Date.now();
    const s = this._hass?.states || {};
    const list = this._config.timers
      .map((t) => {
        const st = s[t.entity];
        if (!st || st.state !== 'active' || !st.attributes.finishes_at) return null;
        const end = new Date(st.attributes.finishes_at).getTime();
        const total = rhDur(st.attributes.duration) || 1;
        return { ...t, end, left: (end - now) / 1000, total, st };
      })
      .filter((t) => t && t.left > 0)
      .sort((a, b) => a.end - b.end);
    // Beim Bearbeiten ein Beispiel zeigen, sonst wäre die Karte unsichtbar
    if (!list.length && this.preview) {
      const t = this._config.timers[0];
      return [{ ...t, left: 95, total: 180, end: 0, st: s[t.entity] || { attributes: {} } }];
    }
    return list;
  }

  _tick() {
    if (!this.shadowRoot || !this._config || !this._hass) return;
    const list = this._active();
    if (!list.length) {
      this.hidden = true;
      return;
    }
    this.hidden = false;
    const t = list[0];
    const root = this.shadowRoot;
    const card = root.querySelector('ha-card');
    card.style.setProperty('--c', t.color || '#FFB547');
    card.classList.toggle('still', this._config.animate === false);
    card.classList.toggle('last', t.left <= 10);
    root.querySelector('ha-icon').setAttribute('icon', t.icon || t.st.attributes.icon || 'mdi:timer-sand');
    root.querySelector('.name').textContent = t.name || t.st.attributes.friendly_name || t.entity;
    root.querySelector('.time').textContent = rhFmt(t.left);
    const n = list[1];
    root.querySelector('.next').textContent = n ? `Danach: ${n.name || n.st.attributes.friendly_name} in ${rhFmt(n.left)}` : '';
    const pct = Math.max(0, Math.min(100, (t.left / t.total) * 100));
    root.querySelector('.bar').style.width = `${pct}%`;
  }
}

for (const [name, cls] of [
  ['rasphome-screen', RasphomeScreen],
  ['rasphome-camera-cycle', RasphomeCameraCycle],
  ['rasphome-countdown', RasphomeCountdown],
]) {
  const old = customElements.get(name);
  if (!old) {
    customElements.define(name, cls);
  } else if (old !== cls && (old.rhVersion || '0') < RH_KIOSK_VERSION) {
    // ältere, zwischengespeicherte Version auf diesen Stand bringen
    for (const key of Object.getOwnPropertyNames(cls.prototype)) {
      if (key === 'constructor') continue;
      Object.defineProperty(old.prototype, key, Object.getOwnPropertyDescriptor(cls.prototype, key));
    }
    old.rhVersion = RH_KIOSK_VERSION;
  }
}
window.customCards = window.customCards || [];
[
  ['rasphome-screen', 'RaspHome Vollbild-Raster', 'Ordnet Karten bildschirmfüllend in einem Raster an.'],
  ['rasphome-camera-cycle', 'RaspHome Kamera-Wechsel', 'Große Kamera, die automatisch durch mehrere Kameras wechselt.'],
  ['rasphome-countdown', 'RaspHome Countdown', 'Zeigt den nächsten ablaufenden Timer mit ablaufendem Balken.'],
].forEach(([type, name, description]) => {
  if (!window.customCards.some((c) => c.type === type)) window.customCards.push({ type, name, description });
});
console.info(`%c RASPHOME-KIOSK %c ${RH_KIOSK_VERSION} `, 'background:#2a2c31;color:#fff;font-weight:700', '');
