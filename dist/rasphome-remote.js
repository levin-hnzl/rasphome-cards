// RaspHome Steuerkreuz (D-Pad) für Android-TV-Remote
//
//  - Pfeil antippen        -> Richtung einmal senden
//  - Pfeil gedrückt halten -> Richtung wiederholt senden
//  - OK antippen           -> DPAD_CENTER
//  - OK halten und zu einem Pfeil ziehen -> Richtung senden,
//    weiter festhalten -> Richtung schneller wiederholt senden.
//    Zurück zur Mitte ziehen stoppt die Wiederholung, Loslassen sendet dann kein OK.
//
// Konfiguration:
//   type: custom:rasphome-dpad
//   remote: remote.<android_tv_remote>   (Pflicht)
//   size: 250          Durchmesser in px (optional)
//   ok_size: 78        Durchmesser OK-Taste in px (optional)

const RH_DPAD_VERSION = '1.0.0';

const RH_DPAD_STYLE = `
  :host { display: block; }
  ha-card { background: none; border: none; box-shadow: none; padding: 0; }
  .pad {
    position: relative; width: var(--s); height: var(--s); margin: 4px auto; border-radius: 50%;
    background: radial-gradient(circle at 50% 30%, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.04) 72%);
    border: 1px solid rgba(255,255,255,0.12);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.10), 0 10px 26px rgba(0,0,0,0.35);
    backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
    touch-action: none; user-select: none; -webkit-user-select: none;
  }
  .well {
    position: absolute; left: 50%; top: 50%;
    width: calc(var(--ok) + 22px); height: calc(var(--ok) + 22px);
    transform: translate(-50%, -50%); border-radius: 50%;
    background: rgba(0,0,0,0.28); box-shadow: inset 0 2px 8px rgba(0,0,0,0.45);
  }
  .arrow {
    position: absolute; width: 26%; height: 26%; padding: 0; border: none; border-radius: 50%;
    display: flex; align-items: center; justify-content: center;
    background: none; color: rgba(255,255,255,0.82); cursor: pointer;
    transition: background 0.15s ease, transform 0.12s ease, color 0.15s ease;
    -webkit-tap-highlight-color: transparent; touch-action: none;
  }
  .arrow ha-icon { --mdc-icon-size: 28px; pointer-events: none; }
  .up    { top: 3%;    left: 37%; }
  .down  { bottom: 3%; left: 37%; }
  .left  { left: 3%;   top: 37%; }
  .right { right: 3%;  top: 37%; }
  .arrow.active { background: rgba(255,255,255,0.16); color: #fff; transform: scale(0.92); }
  .ok {
    position: absolute; left: 50%; top: 50%; width: var(--ok); height: var(--ok);
    margin: calc(var(--ok) / -2) 0 0 calc(var(--ok) / -2); padding: 0; border-radius: 50%;
    border: 1px solid rgba(255,255,255,0.14);
    background: linear-gradient(160deg, #3b3e45 0%, #1d1f23 100%);
    box-shadow: inset 0 1px 0 rgba(255,255,255,0.18), 0 6px 16px rgba(0,0,0,0.5);
    color: #fff; font-family: inherit; font-size: 16px; font-weight: 700; letter-spacing: 1.5px;
    cursor: grab; touch-action: none; -webkit-tap-highlight-color: transparent;
    transition: transform 0.15s ease, filter 0.15s ease;
  }
  .ok.pressed { filter: brightness(1.3); }
  .ok.dragging { transition: none; cursor: grabbing; }
`;

const RH_DIRS = { up: 'DPAD_UP', down: 'DPAD_DOWN', left: 'DPAD_LEFT', right: 'DPAD_RIGHT' };

class RasphomeDpad extends HTMLElement {
  static rhVersion = RH_DPAD_VERSION;

  static getStubConfig(hass) {
    return { remote: Object.keys(hass.states).find((e) => e.startsWith('remote.')) || '' };
  }

  setConfig(config) {
    if (!config || typeof config.remote !== 'string' || !config.remote.startsWith('remote.')) {
      throw new Error('Bitte "remote" mit der remote-Entität der Android-TV-Remote-Integration angeben');
    }
    this._c = {
      size: 250,
      ok_size: 78,
      hold_delay: 400, // Pfeil halten: Start der Wiederholung
      hold_repeat: 250, // Pfeil halten: Abstand
      drag_delay: 300, // OK ziehen: Start der Wiederholung
      drag_repeat: 130, // OK ziehen: Abstand (schneller)
      threshold: 22, // px Ziehweg bis eine Richtung zählt
      ...config,
    };
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
  }

  getCardSize() {
    return 5;
  }

  getGridOptions() {
    return { columns: 12, rows: 'auto', min_columns: 6 };
  }

  disconnectedCallback() {
    this._stopRepeat();
  }

  _send(cmd) {
    if (!this._hass) return;
    this._hass.callService('remote', 'send_command', { entity_id: this._c.remote, command: cmd }).catch((err) => {
      console.error('[rasphome-dpad]', err);
    });
  }

  _haptic(type = 'light') {
    this.dispatchEvent(new CustomEvent('haptic', { detail: type, bubbles: true, composed: true }));
  }

  _stopRepeat() {
    clearTimeout(this._delayT);
    clearInterval(this._repeatT);
    this._delayT = this._repeatT = null;
  }

  _startRepeat(cmd, delay, every) {
    this._stopRepeat();
    this._delayT = setTimeout(() => {
      this._repeatT = setInterval(() => this._send(cmd), every);
    }, delay);
  }

  _setActive(dir) {
    this.shadowRoot.querySelectorAll('.arrow').forEach((a) => a.classList.toggle('active', a.dataset.dir === dir));
  }

  _build() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    const c = this._c;
    this.shadowRoot.innerHTML = `
      <style>${RH_DPAD_STYLE}</style>
      <ha-card>
        <div class="pad" style="--s:${Number(c.size)}px; --ok:${Number(c.ok_size)}px">
          <div class="well"></div>
          <button class="arrow up" data-dir="up" aria-label="Hoch"><ha-icon icon="mdi:chevron-up"></ha-icon></button>
          <button class="arrow left" data-dir="left" aria-label="Links"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
          <button class="arrow right" data-dir="right" aria-label="Rechts"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
          <button class="arrow down" data-dir="down" aria-label="Runter"><ha-icon icon="mdi:chevron-down"></ha-icon></button>
          <button class="ok" aria-label="OK">OK</button>
        </div>
      </ha-card>`;

    const pad = this.shadowRoot.querySelector('.pad');
    // Verhindert, dass das Bubble-Pop-up beim Ziehen mitscrollt oder sich schließt.
    ['touchstart', 'touchmove'].forEach((ev) =>
      pad.addEventListener(
        ev,
        (e) => {
          e.stopPropagation();
          if (ev === 'touchmove') e.preventDefault();
        },
        { passive: false }
      )
    );

    // Pfeiltasten: tippen und halten
    this.shadowRoot.querySelectorAll('.arrow').forEach((btn) => {
      const cmd = RH_DIRS[btn.dataset.dir];
      const end = () => {
        this._stopRepeat();
        btn.classList.remove('active');
      };
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.setPointerCapture?.(e.pointerId);
        btn.classList.add('active');
        this._haptic();
        this._send(cmd);
        this._startRepeat(cmd, c.hold_delay, c.hold_repeat);
      });
      ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((ev) => btn.addEventListener(ev, end));
    });

    // OK: tippen = OK, halten + ziehen = Richtung (wiederholt schneller)
    const ok = this.shadowRoot.querySelector('.ok');
    let start = null;
    let dragged = false;
    let dir = null;
    const reset = () => {
      this._stopRepeat();
      this._setActive(null);
      ok.classList.remove('pressed', 'dragging');
      ok.style.transform = '';
      start = null;
      dir = null;
    };
    ok.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      ok.setPointerCapture?.(e.pointerId);
      start = { x: e.clientX, y: e.clientY };
      dragged = false;
      dir = null;
      ok.classList.add('pressed');
    });
    ok.addEventListener('pointermove', (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const dist = Math.hypot(dx, dy);
      const k = Math.min(1, 16 / (dist || 1));
      ok.classList.add('dragging');
      ok.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      if (dist >= c.threshold) {
        dragged = true;
        const next = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
        if (next !== dir) {
          dir = next;
          this._setActive(dir);
          this._haptic('selection');
          this._send(RH_DIRS[dir]);
          this._startRepeat(RH_DIRS[dir], c.drag_delay, c.drag_repeat);
        }
      } else if (dir && dist < c.threshold * 0.6) {
        // zurück in die Mitte: Wiederholung stoppen
        dir = null;
        this._stopRepeat();
        this._setActive(null);
      }
    });
    ok.addEventListener('pointerup', () => {
      const wasTap = start && !dragged;
      reset();
      if (wasTap) {
        this._haptic();
        this._send('DPAD_CENTER');
      }
    });
    ['pointercancel', 'lostpointercapture'].forEach((ev) => ok.addEventListener(ev, () => start && reset()));
  }
}

const RH_DPAD_EXISTING = customElements.get('rasphome-dpad');
if (!RH_DPAD_EXISTING) {
  customElements.define('rasphome-dpad', RasphomeDpad);
} else if (RH_DPAD_EXISTING !== RasphomeDpad && (RH_DPAD_EXISTING.rhVersion || '0') < RH_DPAD_VERSION) {
  for (const key of Object.getOwnPropertyNames(RasphomeDpad.prototype)) {
    if (key === 'constructor') continue;
    Object.defineProperty(RH_DPAD_EXISTING.prototype, key, Object.getOwnPropertyDescriptor(RasphomeDpad.prototype, key));
  }
  RH_DPAD_EXISTING.rhVersion = RH_DPAD_VERSION;
}
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-dpad')) {
  window.customCards.push({
    type: 'rasphome-dpad',
    name: 'RaspHome Steuerkreuz',
    description: 'Steuerkreuz für Android TV Remote mit Wisch-Steuerung über die OK-Taste.',
  });
}
console.info(`%c RASPHOME-DPAD %c ${RH_DPAD_VERSION} `, 'background:#2a2c31;color:#fff;font-weight:700', '');
