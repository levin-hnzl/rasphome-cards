// RaspHome Reolink – Kamerakarte für Reolink-Kameras
// Es reicht, die Kamera anzugeben. Alle Tasten sucht sich die Karte selbst über das Gerät:
//   type: custom:rasphome-reolink
//   entity: camera.einfahrt      (bestimmt auch die Bildqualität)
// Optional: name, stream, show_ptz, show_zoom, show_presets, show_light, show_ir, show_siren,
//           swipe: true (in der Mitte des Steuerkreuzes wischen), show_home, show_person, show_animal, show_vehicle, show_motion, detect_hold: 10, presets: [..], photo: input_button.xyz, max_seconds: 30, tap_ms: 0,
//           speed: 10 (Tempo beim Drehen, 1 bis 64, nur bei Kameras, die das können)
const RH_REO_VERSION = '1.6.1';

// Funktion → [Domain, translation_key der Integration, Ersatz-Suche im Entitätsnamen]
const RH_REO_PARTS = {
  stop: ['button', 'ptz_stop', /_ptz_stop/],
  left: ['button', 'ptz_left', /_ptz_(links|left)$/],
  right: ['button', 'ptz_right', /_ptz_(rechts|right)$/],
  up: ['button', 'ptz_up', /_ptz_(auf|up)(warts)?$/],
  down: ['button', 'ptz_down', /_ptz_(ab|down)(warts)?$/],
  zoomin: ['button', 'ptz_zoom_in', /_ptz_(einzoomen|zoom_in)$/],
  zoomout: ['button', 'ptz_zoom_out', /_ptz_(auszoomen|zoom_out)$/],
  home: ['button', 'guard_go_to', /(gehe_zu_startposition|guard_gehe_zu|guard_go_to)$/],
  preset: ['select', 'ptz_preset', /_ptz_(voreinstellung|preset)$/],
  light: ['light', 'floodlight', /_(scheinwerfer|flutlicht|floodlight)$/],
  ir: ['switch', 'ir_lights', /_(infrarotlicht|infrared|ir_lights)/],
  siren: ['siren', 'siren', /_(sirene|siren)$/],
  motion: ['binary_sensor', 'motion', /_(bewegung|motion)$/],
  person: ['binary_sensor', 'person', /_person$/],
  vehicle: ['binary_sensor', 'vehicle', /_(fahrzeug|vehicle)$/],
  animal: ['binary_sensor', 'pet', /_(tier|pet|animal)$/],
  face: ['binary_sensor', 'face', /_(gesicht|face)$/],
  package: ['binary_sensor', 'package', /_(paket|package)$/],
  visitor: ['binary_sensor', 'visitor', /_(besucher|visitor)$/],
};
// Erkennungen: [Schlüssel, Icon, Text, Farbe]. Jede hat im Editor einen Schalter (show_<Schlüssel>)
const RH_REO_DETECT = [
  ['visitor', 'mdi:doorbell', 'Besucher', '#FF9F43'], ['person', 'mdi:walk', 'Person', '#FF9F43'], ['face', 'mdi:face-recognition', 'Gesicht', '#FF9F43'],
  ['animal', 'mdi:paw', 'Tier', '#5FD38D'], ['vehicle', 'mdi:car', 'Fahrzeug', '#7FD4FF'], ['package', 'mdi:package-variant-closed', 'Paket', '#C9A6FF'],
  ['motion', 'mdi:motion-sensor', 'Bewegung', '#E6E8EE'],
];
const RH_REO_DIRS = ['up', 'right', 'down', 'left', 'zoomin', 'zoomout'];
const rhReoEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const rhReoSiblings = (hass, entity) => {
  const dev = hass?.entities?.[entity]?.device_id;
  return dev ? Object.values(hass.entities).filter((e) => e.device_id === dev).map((e) => e.entity_id) : [entity];
};
const rhReoFind = (hass, entity) => {
  const ids = rhReoSiblings(hass, entity);
  const out = {};
  for (const [key, [domain, tk, re]] of Object.entries(RH_REO_PARTS)) {
    const pool = ids.filter((id) => id.startsWith(`${domain}.`));
    out[key] = pool.find((id) => hass.entities?.[id]?.translation_key === tk) || pool.find((id) => re.test(id));
  }
  out.cameras = ids.filter((id) => id.startsWith('camera.') && hass.states[id]);
  return out;
};
const rhReoDeviceName = (hass, entity) => {
  const d = hass?.devices?.[hass?.entities?.[entity]?.device_id];
  return d?.name_by_user || d?.name || hass?.states?.[entity]?.attributes?.friendly_name || entity;
};

class RasphomeReolink extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-reolink-config'); }
  static getStubConfig(hass) {
    const cams = Object.keys(hass?.states || {}).filter((id) => id.startsWith('camera.'));
    return { entity: cams.find((id) => hass.entities?.[id]?.platform === 'reolink') || cams[0] || '' };
  }

  setConfig(config) {
    if (!config?.entity || !String(config.entity).startsWith('camera.')) throw new Error('Bitte eine Kamera auswählen (entity: camera.…)');
    this._stop();
    this._config = { speed: 10, swipe: true, show_ptz: true, show_zoom: true, show_presets: true, show_light: true, show_ir: true, show_siren: true, show_home: true, max_seconds: 30, tap_ms: 0, detect_hold: 10, ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._built = null;
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const parts = rhReoFind(hass, this._config.entity);
    const opts = parts.preset ? hass.states[parts.preset]?.attributes?.options || [] : [];
    const key = JSON.stringify([parts, opts]);
    if (key !== this._built) { this._parts = parts; this._opts = opts; this._built = key; this._build(); }
    if (this._stream) this._stream.hass = hass;
    this._update();
  }

  connectedCallback() {
    this._onHide = () => { if (document.visibilityState === 'hidden') this._stop(); };
    this._onLeave = () => this._stop();
    document.addEventListener('visibilitychange', this._onHide);
    window.addEventListener('pagehide', this._onLeave);
  }

  disconnectedCallback() {
    this._stop();
    clearTimeout(this._detT);
    document.removeEventListener('visibilitychange', this._onHide);
    window.removeEventListener('pagehide', this._onLeave);
  }

  // ---------------------------------------------------------------- Bewegung
  // Antippen: kleiner Schritt. Gedrückt halten: läuft bis zum Loslassen. Doppelt tippen: läuft bis Stopp.
  // Joystick (Mitte ziehen): läuft in Zugrichtung, bis losgelassen wird.
  // Ohne Tempo dreht die Kamera mit ihrem eigenen, oft sehr schnellen Tempo. Ob sie eines annimmt, verrät die Taste selbst.
  _hasSpeed(entity) { return !!(this._hass?.states[entity]?.attributes.supported_features & 2); }
  _press(entity) {
    const p = this._parts || {}; const turn = [p.left, p.right, p.up, p.down].includes(entity);
    if (turn && this._hasSpeed(entity)) return this._hass.callService('reolink', 'ptz_move', { entity_id: entity, speed: Math.min(64, Math.max(1, Math.round(Number(this._config.speed) || 10))) });
    return this._hass.callService('button', 'press', { entity_id: entity });
  }

  // Befehle laufen nacheinander. Überholte Befehle fallen weg, der letzte wird immer gesendet.
  // Kurzes Antippen (must) wird nie übersprungen, damit jeder Tipp genau einen kleinen Schritt macht.
  _send(entity, tries = 1, must = false, wait = 0) {
    const seq = this._seq = (this._seq || 0) + 1;
    const attempt = (n) => (!must && seq !== this._seq ? undefined : this._press(entity).catch((e) => {
      if (n <= 1) throw e;
      return new Promise((r) => { setTimeout(r, 300); }).then(() => attempt(n - 1));
    }));
    this._queue = (this._queue || Promise.resolve()).catch(() => {})
      .then(() => (wait > 0 ? new Promise((r) => { setTimeout(r, wait); }) : null)).then(() => attempt(tries));
    return this._queue;
  }

  _start(dir, must) {
    if (!this._parts[dir]) return;
    clearTimeout(this._limit);
    // Rot wird die Mitte erst bei längerem Lauf, ein kurzer Tipp soll nicht aufblitzen
    if (!this._moving) { this._long = false; clearTimeout(this._longT); this._longT = setTimeout(() => { this._long = !!this._moving; this._update(); }, 1000); }
    this._moving = dir;
    this._limit = setTimeout(() => this._stop(), Math.max(1, Number(this._config.max_seconds) || 30) * 1000);
    this._must = !!must;
    this._send(this._parts[dir], 1, this._must).catch((e) => { this._toast(e); if (this._moving === dir) this._stop(); });
    this._update();
  }

  _stop(force, wait) {
    clearTimeout(this._limit);
    this._locked = false;
    if (!this._moving && !force) return;
    this._moving = null; this._long = false; clearTimeout(this._longT);
    this._update();
    // Stopp ist wichtig: bei einem Fehler noch zweimal versuchen
    if (this._parts?.stop) this._send(this._parts.stop, 3, this._must, wait).catch((e) => this._toast(e));
  }

  // Welche Erkennungen gerade gezeigt werden. Die Kamera meldet Person, Tier usw. oft nur kurz,
  // deshalb bleiben sie detect_hold Sekunden stehen. Abgewählte lösen auch kein „Bewegung“ aus.
  _detections(st) {
    const c = this._config; const now = Date.now(); const hold = Math.max(0, Number(c.detect_hold) || 0) * 1000;
    this._seen = this._seen || {};
    clearTimeout(this._detT);
    let next = Infinity; let known = false; const out = [];
    const shown = (k) => c.show_detection !== false && c[`show_${k}`] !== false;
    for (const [k, icon, text, color] of RH_REO_DETECT) {
      const on = st(this._parts[k]) === 'on';
      if (k === 'motion') {
        // kurz warten, ob die Kamera noch sagt, was sich bewegt
        if (!on) this._motionAt = 0; else this._motionAt = this._motionAt || now;
        if (!on || known || !shown(k)) continue;
        if (now - this._motionAt < 1500) { next = Math.min(next, 1500 - (now - this._motionAt)); continue; }
        out.push([k, icon, text, color, false]);
        continue;
      }
      if (on) this._seen[k] = now;
      const left = on ? hold : hold - (now - (this._seen[k] ?? -Infinity));
      if (!on && !(left > 0)) continue;
      known = true;
      if (!on) next = Math.min(next, left);
      if (shown(k)) out.push([k, icon, text, color, !on]);
    }
    if (next < Infinity) this._detT = setTimeout(() => this._update(), next + 30);
    return out;
  }

  _toast(e) {
    this.dispatchEvent(new CustomEvent('hass-notification', { bubbles: true, composed: true, detail: { message: `Kamera: ${e?.message || e}` } }));
  }

  _haptic(t = 'light') { this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: t })); }

  _bindMove(el, dir) {
    let t = 0; let down = false; let last = 0; let ended = false;
    const begin = () => {
      this._haptic(); down = true; t = Date.now(); ended = false;
      // Läuft diese Richtung schon dauerhaft, beendet ein weiterer Tipp sie
      if (this._locked && this._moving === dir) { ended = true; last = 0; this._stop(); return; }
      const twice = t - last < 350;
      last = twice ? 0 : t;
      this._start(dir, true);
      this._locked = twice;
      this._update();
    };
    const end = (cancel) => {
      if (!down) return;
      down = false;
      if (ended || this._moving !== dir || (this._locked && !cancel)) return;
      this._stop(false, Math.max(0, (Number(this._config.tap_ms) || 0) - (Date.now() - t)));
    };
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
      begin();
    });
    el.addEventListener('pointerup', () => end(false));
    el.addEventListener('pointercancel', () => end(true));
    // Tastatur
    el.addEventListener('click', (e) => { if (e.detail === 0) { begin(); end(false); } });
  }

  _bindJoystick(el) {
    let from = 0; const flick = () => (this._hasSpeed(this._parts.left || this._parts.right) ? 250 : 80); // so lange läuft ein kurzer Wisch mindestens (ms), ohne Tempo-Einstellung kürzer
    let id = null; let x0 = 0; let y0 = 0; let dir = null; let dragged = false; let stopped = false;
    const knob = (x, y) => { el.style.transform = x || y ? `translate(${x}px, ${y}px)` : ''; };
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if (e.button || id !== null) return;
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch (_) { /* egal */ }
      id = e.pointerId; x0 = e.clientX; y0 = e.clientY; dir = null; dragged = false;
      this._haptic(); stopped = !!this._moving;
      if (stopped) this._stop();
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== id) return;
      const dx = e.clientX - x0; const dy = e.clientY - y0; const len = Math.hypot(dx, dy);
      const size = el.parentElement.clientWidth; const max = size * 0.3; const k = len > max ? max / len : 1;
      if (!dragged && len < 8) return;
      if (!dragged) { dragged = true; this._joy = true; el.classList.add('drag'); }
      knob(dx * k, dy * k);
      let next = dir;
      if (len < size * (dir ? 0.07 : 0.11)) next = null;
      else {
        const ax = Math.abs(dx); const ay = Math.abs(dy);
        const horiz = dir === 'left' || dir === 'right' ? ax * 1.3 > ay : dir ? ax > ay * 1.3 : ax > ay; // nicht flattern an der Diagonale
        next = horiz ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      }
      if (next === dir) return;
      dir = next;
      if (dir && this._parts[dir]) { this._haptic(); from = Date.now(); this._start(dir, true); } else this._stop();
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null; this._joy = false; el.classList.remove('drag'); knob(0, 0);
      if (dragged) this._stop(false, Math.max(0, flick() - (Date.now() - from))); else if (!stopped && e.type === 'pointerup') this._stop(true);
      this._update();
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((t) => el.addEventListener(t, end));
    el.addEventListener('click', (e) => { if (e.detail === 0) this._stop(true); });
  }

  // ---------------------------------------------------------------- Aufbau
  async _loadStream(box) {
    const cam = this._config.stream || this._config.entity;
    const helpers = await window.loadCardHelpers();
    if (!box.isConnected && !this.shadowRoot.contains(box)) return;
    const card = helpers.createCardElement({
      type: 'picture-entity', entity: cam, camera_image: cam, camera_view: 'live', fit_mode: 'cover',
      show_name: false, show_state: false, tap_action: { action: 'more-info' }, hold_action: { action: 'none' },
    });
    card.hass = this._hass;
    this._stream = card;
    box.replaceChildren(card);
  }

  _build() {
    const c = this._config; const p = this._parts;
    const ptz = c.show_ptz && p.stop && ['left', 'right', 'up', 'down'].some((d) => p[d]);
    const zoom = c.show_zoom && p.stop && (p.zoomin || p.zoomout);
    const btn = (id, icon, label) => `<button class="b" data-id="${id}" aria-label="${label}" title="${label}"><ha-icon icon="${icon}"></ha-icon></button>`;
    const tools = [
      zoom && p.zoomout && btn('zoomout', 'mdi:magnify-minus-outline', 'Herauszoomen'),
      zoom && p.zoomin && btn('zoomin', 'mdi:magnify-plus-outline', 'Heranzoomen'),
      c.show_home && p.home && btn('home', 'mdi:home-map-marker', 'Startposition'),
      c.show_light && p.light && btn('light', 'mdi:spotlight-beam', 'Flutlicht'),
      c.show_ir && p.ir && btn('ir', 'mdi:weather-night', 'Infrarotlicht'),
      c.photo && btn('photo', 'mdi:camera', 'Foto aufnehmen'),
      c.show_siren && p.siren && btn('siren', 'mdi:bullhorn', 'Sirene'),
      !ptz && zoom && btn('stop', 'mdi:stop', 'Stopp'),
    ].filter(Boolean);
    const presets = c.show_presets && p.preset ? (c.presets?.length ? c.presets.filter((o) => this._opts.includes(o)) : this._opts) : [];
    const arrow = (d, icon, label) => (p[d] ? `<button class="a ${d}" data-id="${d}" aria-label="${label}"><ha-icon icon="${icon}"></ha-icon></button>` : '');
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; container-type: inline-size; --a: #7FD4FF; }
      ha-card { display: block; overflow: hidden; border-radius: 26px; color: var(--primary-text-color); background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10);
        box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); }
      ha-icon { display: flex; }
      .view { position: relative; aspect-ratio: 16 / 9; background: #0b0c10; overflow: hidden; }
      .cam { position: absolute; inset: 0; display: grid; --ha-card-border-width: 0; --ha-card-border-radius: 0; --ha-card-background: #0b0c10; --ha-card-box-shadow: none; }
      .cam > * { min-width: 0; min-height: 0; height: 100%; }
      .over { position: absolute; left: 12px; right: 12px; top: 12px; display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; pointer-events: none; }
      .chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; font-size: 13px; line-height: 1.2; font-weight: 600; color: #fff; background: rgba(15,17,22,0.62); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); }
      .chip ha-icon { --mdc-icon-size: 16px; }
      .det { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
      .det .chip { background: var(--k); color: #1b1b1f; padding: 6px 10px; transition: opacity .3s ease; } .det .past { opacity: 0.72; }
      .off { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; background: #0b0c10; color: rgba(255,255,255,0.7); font-size: 14px; }
      .off ha-icon { --mdc-icon-size: 32px; }
      [hidden] { display: none !important; }
      .ctrl { display: flex; gap: 14px; padding: 14px; }
      button { font: inherit; color: inherit; border: none; padding: 0; cursor: pointer; background: none; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
      button:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
      .pad { position: relative; flex: none; width: min(50%, 230px); aspect-ratio: 1; align-self: center; box-sizing: border-box; border-radius: 50%; background: radial-gradient(circle, rgba(255,255,255,0.05) 40%, rgba(255,255,255,0.12) 100%); border: 1px solid rgba(255,255,255,0.12); box-shadow: inset 0 1px 0 rgba(255,255,255,0.12); }
      .pad:only-child { width: min(68%, 250px); margin: 0 auto; }
      .a { position: absolute; width: 32%; height: 32%; border-radius: 50%; display: flex; align-items: center; justify-content: center; touch-action: none; transition: background .15s ease, color .15s ease; }
      .a ha-icon { --mdc-icon-size: 28px; opacity: 0.9; }
      .up { top: 0; left: 34%; } .down { bottom: 0; left: 34%; } .left { left: 0; top: 34%; } .right { right: 0; top: 34%; }
      .mid { position: absolute; left: 33%; top: 33%; width: 34%; height: 34%; z-index: 1; border-radius: 50%; display: flex; align-items: center; justify-content: center; touch-action: none; background: linear-gradient(160deg, #3b3e45, #1d1f23); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.14), 0 4px 12px rgba(0,0,0,0.3); transition: transform .18s ease, background .2s ease, box-shadow .2s ease; }
      .mid ha-icon { --mdc-icon-size: 24px; opacity: 0.6; pointer-events: none; }
      .mid.go { background: #FF5A5F; color: #fff; box-shadow: 0 0 18px rgba(255,90,95,0.55); }
      .mid.drag { transition: background .2s ease; background: linear-gradient(160deg, #565a63, #33363c); color: #fff; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.25), 0 6px 18px rgba(0,0,0,0.45); }
      .mid.go ha-icon, .mid.drag ha-icon { opacity: 1; }
      .tools { flex: 1; min-width: 0; display: flex; flex-wrap: wrap; gap: 10px; }
      .b { flex: 1 1 56px; min-height: 48px; border-radius: 24px; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); transition: background .2s ease, color .2s ease, box-shadow .2s ease, transform .12s ease; }
      .pad + .tools .b { flex-basis: calc(50% - 10px); }
      @container (min-width: 520px) { .pad + .tools .b { flex-basis: calc(33.3% - 10px); } }
      .b ha-icon { --mdc-icon-size: 24px; }
      .b:active { transform: scale(0.94); }
      .b[data-id^=zoom] { touch-action: none; }
      .on { background: var(--c, var(--a)); color: #1b1b1f; box-shadow: 0 0 16px color-mix(in srgb, var(--c, var(--a)) 50%, transparent); }
      .on ha-icon { opacity: 1; }
      .b.ask { font-size: 14px; font-weight: 700; color: #fff; }
      .b[data-id=light] { --c: #FFB547; } .b[data-id=ir] { --c: #A78BFA; } .b[data-id=siren] { --c: #FF5A5F; } .b[data-id=stop] { --c: #FF5A5F; }
      .pre { display: flex; flex-wrap: wrap; gap: 10px; padding: 0 14px 14px; }
      .view + .pre, .view + .hint + .pre { padding-top: 14px; }
      .o { flex: 1 1 auto; min-height: 42px; padding: 0 14px; border-radius: 999px; font-size: 13px; font-weight: 500; background: rgba(255,255,255,0.10); transition: background .2s ease; }
      .o:active { filter: brightness(1.3); }
      .o.sel { background: color-mix(in srgb, var(--a) 30%, transparent); }
      .hint { padding: 0 16px 14px; margin-top: -4px; font-size: 12px; text-align: center; opacity: 0.75; }
    </style><ha-card>
      <div class="view"><div class="cam"></div><div class="off" hidden><ha-icon icon="mdi:video-off-outline"></ha-icon>Kamera nicht erreichbar</div>
        <div class="over"><span class="chip name"></span><div class="det"></div></div></div>
      ${ptz || tools.length ? `<div class="ctrl">${ptz ? `<div class="pad" role="group" aria-label="Kamera schwenken">${arrow('up', 'mdi:chevron-up', 'Nach oben')}${arrow('right', 'mdi:chevron-right', 'Nach rechts')}${arrow('down', 'mdi:chevron-down', 'Nach unten')}${arrow('left', 'mdi:chevron-left', 'Nach links')}<button class="mid" data-id="stop" aria-label="${c.swipe === false ? 'Stopp' : 'Wischen zum Schwenken, antippen zum Stoppen'}"><ha-icon icon="${c.swipe === false ? 'mdi:stop' : 'mdi:cursor-move'}"></ha-icon></button></div>` : ''}${tools.length ? `<div class="tools">${tools.join('')}</div>` : ''}</div>` : ''}
      <div class="hint" hidden></div>
      ${presets.length ? `<div class="pre">${presets.map((o) => `<button class="o" data-preset="${rhReoEsc(o)}">${rhReoEsc(o)}</button>`).join('')}</div>` : ''}
    </ha-card>`;
    const $ = (s) => this.shadowRoot.querySelector(s);
    this.shadowRoot.querySelectorAll('[data-id]').forEach((el) => {
      const id = el.dataset.id;
      if (RH_REO_DIRS.includes(id)) this._bindMove(el, id);
      else if (el.classList.contains('mid') && c.swipe !== false) this._bindJoystick(el);
      else el.addEventListener('click', () => this._tool(id));
    });
    this.shadowRoot.querySelectorAll('[data-preset]').forEach((el) => el.addEventListener('click', () => {
      this._haptic(); this._stop(); this._preset = el.dataset.preset; this._update();
      this._hass.callService('select', 'select_option', { entity_id: p.preset, option: el.dataset.preset }).catch((e) => this._toast(e));
    }));
    this._stream = null;
    this._loadStream($('.cam'));
  }

  _tool(id) {
    const p = this._parts; const call = (d, s, e) => this._hass.callService(d, s, { entity_id: e }).catch((x) => this._toast(x));
    this._haptic();
    if (id === 'stop') this._stop(true);
    else if (id === 'home') { this._stop(); this._preset = null; call('button', 'press', p.home); }
    else if (id === 'light') call('light', 'toggle', p.light);
    else if (id === 'ir') call('switch', 'toggle', p.ir);
    else if (id === 'photo') {
      const d = this._config.photo.split('.')[0];
      call(d === 'script' ? 'script' : d, d === 'script' ? 'turn_on' : 'press', this._config.photo);
      this._say('Foto wird gespeichert');
    } else if (id === 'siren') {
      clearTimeout(this._sirenT);
      if (this._siren === 'ask' && Date.now() - this._sirenAt < 400) { // versehentlicher Doppeltipp zählt nicht
        this._sirenT = setTimeout(() => { this._siren = null; this._update(); }, 5000);
      } else if (this._siren === 'on') { this._siren = null; call('siren', 'turn_off', p.siren); }
      else if (this._siren === 'ask') { this._siren = 'on'; call('siren', 'turn_on', p.siren); this._sirenT = setTimeout(() => { this._siren = null; this._update(); }, 30000); }
      else { this._siren = 'ask'; this._sirenAt = Date.now(); this._sirenT = setTimeout(() => { this._siren = null; this._update(); }, 5000); }
    }
    this._update();
  }

  _say(text) { clearTimeout(this._sayT); this._msg = text; this._sayT = setTimeout(() => { this._msg = null; this._update(); }, 2500); }

  _update() {
    const r = this.shadowRoot; const h = this._hass; const p = this._parts;
    if (!r || !h || !p || !r.querySelector('.view')) return;
    const st = (e) => h.states[e]?.state;
    const cam = this._config.stream || this._config.entity;
    r.querySelector('.name').textContent = this._config.name || rhReoDeviceName(h, this._config.entity);
    r.querySelector('.off').hidden = !!h.states[cam] && st(cam) !== 'unavailable';
    const det = this._detections(st);
    const detKey = det.map((d) => d[0] + d[4]).join();
    if (detKey !== r.querySelector('.det').dataset.k) {
      r.querySelector('.det').dataset.k = detKey;
      r.querySelector('.det').innerHTML = det.map(([, i, n, col, past]) => `<span class="chip ${past ? 'past' : ''}" style="--k:${col}"><ha-icon icon="${i}"></ha-icon>${n}</span>`).join('');
    }
    r.querySelectorAll('[data-id]').forEach((el) => {
      const id = el.dataset.id;
      if (id === 'stop') {
        const mid = el.classList.contains('mid'); const go = !!this._moving && (!mid || ((this._long || this._locked) && !this._joy));
        el.classList.toggle(mid ? 'go' : 'on', go);
        if (mid) { const i = go || this._config.swipe === false ? 'mdi:stop' : 'mdi:cursor-move'; const ic = el.querySelector('ha-icon'); if (ic.getAttribute('icon') !== i) ic.setAttribute('icon', i); }
        return;
      }
      const on = RH_REO_DIRS.includes(id) ? this._moving === id : id === 'light' ? st(p.light) === 'on' : id === 'ir' ? st(p.ir) === 'on' : id === 'siren' ? !!this._siren : false;
      el.classList.toggle('on', on);
      if (id === 'light' || id === 'ir') el.setAttribute('aria-pressed', on);
      if (id === 'siren') {
        const ask = this._siren === 'ask';
        if (el.classList.contains('ask') !== ask) {
          el.classList.toggle('ask', ask);
          el.innerHTML = ask ? '<span>Sicher?</span>' : '<ha-icon icon="mdi:bullhorn"></ha-icon>';
          el.setAttribute('aria-label', ask ? 'Sirene wirklich auslösen? Noch einmal antippen' : 'Sirene');
        }
      }
    });
    const cur = p.preset && st(p.preset);
    r.querySelectorAll('[data-preset]').forEach((el) => el.classList.toggle('sel', !this._moving && (el.dataset.preset === cur || el.dataset.preset === this._preset)));
    if (this._moving) this._preset = null;
    const hint = r.querySelector('.hint');
    const text = this._siren === 'on' ? 'Sirene ausgelöst. Antippen zum Ausschalten.' : this._msg || '';
    hint.hidden = !text; hint.textContent = text;
  }

  getCardSize() { return 7; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }
}

// ------------------------------------------------------------------ Einstellungen (Oberfläche)
class RasphomeReolinkEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._render(); }
  set hass(hass) { this._hass = hass; this._render(); }

  async _load() {
    if (this._loading) return;
    this._loading = true;
    if (!customElements.get('ha-form')) {
      const helpers = await window.loadCardHelpers();
      const card = await helpers.createCardElement({ type: 'button' });
      await card.constructor.getConfigElement?.();
      await customElements.whenDefined('ha-form');
    }
    this._form = document.createElement('ha-form');
    this._form.computeLabel = (s) => this._labels[s.name] || s.title || s.name;
    this._form.computeHelper = (s) => this._helpers[s.name];
    this._form.addEventListener('value-changed', (e) => { e.stopPropagation(); this._changed(e.detail.value); });
    this.replaceChildren(this._form);
    this._render();
  }

  get _labels() {
    return { entity: 'Kamera', stream: 'Bildqualität', name: 'Name (optional)', show_ptz: 'Steuerkreuz', swipe: 'In der Mitte wischen', speed: 'Tempo beim Drehen', show_zoom: 'Zoom', show_presets: 'Positionen', show_home: 'Startposition', show_light: 'Flutlicht', show_ir: 'Infrarotlicht', show_siren: 'Sirene', detect_hold: 'Danach noch anzeigen für', ...Object.fromEntries(RH_REO_DETECT.map(([k, , t]) => [`show_${k}`, t])), presets: 'Welche Positionen', photo: 'Foto-Taste', max_seconds: 'Dauerlauf höchstens', tap_ms: 'Schrittweite beim Antippen' };
  }

  get _helpers() {
    return { speed: 'Dreht die Kamera zu weit, stell es kleiner. Gilt für links, rechts, hoch und runter.', swipe: 'In der Mitte des Steuerkreuzes wischen: Die Kamera dreht in diese Richtung, bis du loslässt. Aus: In der Mitte ist nur eine Stopp-Taste.', detect_hold: 'Die Kamera meldet Person, Tier und Fahrzeug oft nur für wenige Sekunden.', entity: 'Alle Tasten findet die Karte selbst.', stream: 'Hochauflösung sieht besser aus, lädt aber langsamer.', presets: 'Leer lassen, um alle anzuzeigen.', photo: 'Taste oder Skript, das ein Foto speichert. Leer lassen zum Ausblenden.', max_seconds: 'Danach stoppt die Kamera zur Sicherheit von selbst.', tap_ms: '0 ist der kleinste Schritt. Höher bewegt die Kamera pro Tipp weiter.' };
  }

  _schema(p) {
    const h = this._hass; const dev = rhReoDeviceName(h, this._config.entity || '');
    const nice = (id) => { const n = h.states[id]?.attributes?.friendly_name || id; return n.startsWith(dev) ? n.slice(dev.length).trim() || n : n; };
    const bool = (name, ok) => (ok ? [{ name, selector: { boolean: {} } }] : []);
    const opts = p.preset ? h.states[p.preset]?.attributes?.options || [] : [];
    const schema = [{ name: 'entity', required: true, selector: { entity: { filter: { domain: 'camera', integration: 'reolink' } } } }];
    if (this._config.entity && p.cameras.length > 1) schema.push({ name: 'stream', selector: { select: { mode: 'list', options: p.cameras.map((id) => ({ value: id, label: nice(id) })) } } });
    schema.push({ name: 'name', selector: { text: {} } });
    schema.push({ type: 'expandable', name: 'anzeige', title: 'Anzeigen oder ausblenden', icon: 'mdi:eye-outline', flatten: true, expanded: true, schema: [{ type: 'grid', name: '', schema: [
      ...bool('show_ptz', p.left || p.right || p.up || p.down), ...bool('show_zoom', p.zoomin || p.zoomout), ...bool('show_presets', p.preset), ...bool('show_home', p.home),
      ...bool('show_light', p.light), ...bool('show_ir', p.ir), ...bool('show_siren', p.siren)] }] });
    if (this._config.show_ptz !== false && (p.left || p.right || p.up || p.down)) schema.push({ name: 'swipe', selector: { boolean: {} } }, ...((this._hass.states[p.left || p.right || p.up || p.down]?.attributes.supported_features & 2) ? [{ name: 'speed', selector: { number: { min: 1, max: 64, step: 1, mode: 'slider' } } }] : []));
    const seen = RH_REO_DETECT.filter(([k]) => p[k]);
    if (seen.length) schema.push({ type: 'expandable', name: 'erkennung', title: 'Erkennung im Bild', icon: 'mdi:motion-sensor', flatten: true, expanded: true, schema: [
      { type: 'grid', name: '', schema: seen.map(([k]) => ({ name: `show_${k}`, selector: { boolean: {} } })) },
      { name: 'detect_hold', selector: { number: { min: 0, max: 60, step: 5, mode: 'slider', unit_of_measurement: 's' } } }] });
    schema.push({ type: 'expandable', name: 'mehr', title: 'Weitere Einstellungen', icon: 'mdi:cog-outline', flatten: true, schema: [
      ...(opts.length ? [{ name: 'presets', selector: { select: { multiple: true, mode: 'list', options: opts } } }] : []),
      { name: 'photo', selector: { entity: { filter: { domain: ['input_button', 'button', 'script'] } } } },
      { name: 'tap_ms', selector: { number: { min: 0, max: 1000, step: 50, mode: 'slider', unit_of_measurement: 'ms' } } },
      { name: 'max_seconds', selector: { number: { min: 5, max: 120, step: 5, mode: 'slider', unit_of_measurement: 's' } } }] });
    return schema;
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) { this._load(); return; }
    const p = rhReoFind(this._hass, this._config.entity || '');
    const key = JSON.stringify([this._config.entity, this._config.show_ptz !== false, p, p.preset && this._hass.states[p.preset]?.attributes?.options]);
    if (key !== this._key) { this._key = key; this._form.schema = this._schema(p); }
    this._form.hass = this._hass;
    this._form.data = { speed: 10, swipe: true, show_ptz: true, show_zoom: true, show_presets: true, show_home: true, show_light: true, show_ir: true, show_siren: true, ...Object.fromEntries(RH_REO_DETECT.map(([k]) => [`show_${k}`, this._config.show_detection !== false])), max_seconds: 30, tap_ms: 0, detect_hold: 10, ...this._config, stream: this._config.stream || this._config.entity };
  }

  _changed(value) {
    const v = { ...value };
    const old = this._config;
    const dev = (id) => this._hass.entities?.[id]?.device_id;
    if (v.entity !== old.entity && dev(v.entity) !== dev(old.entity)) { delete v.stream; delete v.presets; }
    else if (v.entity !== old.entity) v.stream = v.entity;
    // Nur speichern, was vom Standard abweicht
    if (v.stream === v.entity || !v.stream) delete v.stream;
    Object.keys(v).forEach((k) => { if (k.startsWith('show_') && v[k] === true) delete v[k]; if (v[k] === '' || v[k] == null || (Array.isArray(v[k]) && !v[k].length)) delete v[k]; });
    if (v.swipe === true) delete v.swipe;
    if (v.speed === 10) delete v.speed;
    if (v.max_seconds === 30) delete v.max_seconds;
    if (!v.tap_ms) delete v.tap_ms;
    if (v.detect_hold === 10) delete v.detect_hold;
    delete v.show_detection; // alter Sammelschalter, jetzt einzeln
    this._config = v;
    this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config: v } }));
    this._render();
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
rhDefine('rasphome-reolink', RasphomeReolink, RH_REO_VERSION);
rhDefine('rasphome-reolink-config', RasphomeReolinkEditor, RH_REO_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-reolink')) {
  window.customCards.push({ type: 'rasphome-reolink', name: 'RaspHome Reolink', description: 'Live-Bild und Steuerung für Reolink-Kameras. Kamera auswählen reicht.', preview: true });
}
console.info(`%c RASPHOME-REOLINK %c ${RH_REO_VERSION} `, 'background:#7FD4FF;color:#14161c', '');
