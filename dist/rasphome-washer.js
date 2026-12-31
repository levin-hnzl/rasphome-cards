// RaspHome Waschmaschine – Karte für Home-Connect-Waschmaschinen (Bosch, Siemens …)
//   type: custom:rasphome-washer
//   device: <Gerät>            (reicht aus, alle Entitäten findet die Karte selbst)
// Optional: name, accent, programs: [..], animate, frame (als Karte hervorheben), show_programs, show_options, show_idos, show_lock, show_power, show_quick
// Schnellwahlen legt man in der Karte an (Plus unter der Trommel). Sie werden je Benutzer in Home Assistant gespeichert.
const RH_WASH_VERSION = '1.7.1';
// Funktion → [Domain, translation_key der Integration, Ersatz-Suche im Entitätsnamen]
const RH_WASH_PARTS = {
  state: ['sensor', 'operation_state', /(betriebszustand|operation_state)$/],
  progress: ['sensor', 'program_progress', /(fortschritt|progress)$/],
  end: ['sensor', 'program_finish_time', /(endzeit|finish_time)$/],
  door: ['sensor', 'door', /_(tur|door)$/],
  selected: ['select', 'selected_program', /(ausgewahltes_programm|selected_program)$/],
  active: ['select', 'active_program', /(aktives_programm|active_program)$/],
  temp: ['select', 'washer_temperature', /(temperatur|temperature)$/],
  spin: ['select', 'spin_speed', /(schleuderdrehzahl|spin_speed)$/],
  finishin: ['number', 'finish_in_relative', /(beenden_in_relativ|finish_in_relative)$/],
  stop: ['button', 'stop_program', /(programm_stoppen|stop_program)$/],
  pause: ['button', 'pause_program', /(programm_pausieren|pause_program)$/],
  resume: ['button', 'resume_program', /(programm_fortsetzen|resume_program)$/],
  power: ['switch', 'power', /(einschalter|power)$/],
  lock: ['switch', 'child_lock', /(kindersicherung|child_lock)$/],
  remote: ['binary_sensor', 'remote_start', /(fernstart|remote_start)$/],
  dos1: ['number', 'washer_i_dos_1_base_level', /i_dos_1_bas/],
  dos2: ['number', 'washer_i_dos_2_base_level', /i_dos_2_bas/],
  low1: ['sensor', 'poor_i_dos_1_fill_level', /(fullstand|fill_level).*1|1_fill_level/],
  low2: ['sensor', 'poor_i_dos_2_fill_level', /(fullstand|fill_level).*2|2_fill_level/],
};
const RH_WASH_ICONS = [[/cotton_eco|cotton_cotton_eco/, 'leaf'], [/cotton/, 'tshirt-crew'], [/easy_care/, 'iron-outline'], [/silk|delicates|chiffon/, 'feather'], [/wool/, 'sheep'],
  [/super|speed|quick/, 'timer-outline'], [/sport|outdoor/, 'run-fast'], [/sensitive|hygiene/, 'hand-heart-outline'], [/dark/, 'weather-night'], [/auto/, 'auto-fix'],
  [/shirts/, 'hanger'], [/duvet/, 'bed-outline'], [/drum_clean/, 'spray-bottle'], [/rinse|spin/, 'water-sync'], [/mix/, 'palette-outline'], [/towels/, 'paper-roll-outline']];
const rhWEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhWBad = (v) => v == null || v === 'unavailable' || v === 'unknown';
const rhWFind = (hass, device) => {
  const ids = Object.values(hass?.entities || {}).filter((e) => e.device_id === device).map((e) => e.entity_id);
  return Object.fromEntries(Object.entries(RH_WASH_PARTS).map(([k, [dom, tk, re]]) => {
    const pool = ids.filter((id) => id.startsWith(`${dom}.`));
    return [k, pool.find((id) => hass.entities[id].translation_key === tk) || pool.find((id) => re.test(id))];
  }));
};
const rhWLabel = (hass, id, option) => {
  const st = hass.states[id];
  const t = (st && hass.formatEntityState?.(st, option)) || option;
  return String(t === option ? String(option).replace(/^.*(program|temperature|spin_speed)_/, '').replace(/_/g, ' ') : t).replace(/ Kleidung$/, '').replace(/º/g, '°');
};
const RH_WASH_QICONS = ['tshirt-crew', 'hanger', 'bed-outline', 'paper-roll-outline', 'shoe-sneaker', 'run-fast', 'sheep', 'feather', 'iron-outline', 'timer-outline', 'leaf', 'weather-night', 'baby-carriage', 'paw', 'broom', 'star-outline'];
const rhWIcon = (o) => (RH_WASH_ICONS.find(([re]) => re.test(o)) || [0, 'washing-machine'])[1];
const rhWStore = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* Speicher gesperrt */ } } };
const rhWDur = (min) => (min < 60 ? `${min} Min.` : `${Math.floor(min / 60)} Std.${min % 60 ? ` ${min % 60} Min.` : ''}`);

class RasphomeWasher extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-washer-config'); }
  static getStubConfig(hass) {
    const e = Object.values(hass?.entities || {}).find((x) => x.entity_id.startsWith('select.') && /selected_program/.test(x.translation_key || '') && (hass.states[x.entity_id]?.attributes.options || []).some((o) => /washer/.test(o)));
    return { device: e?.device_id || '' };
  }

  setConfig(config) {
    if (!config) throw new Error('Konfiguration fehlt');
    this._config = { accent: '#FF4FB8', animate: true, frame: false, show_programs: true, show_options: true, show_idos: true, show_lock: true, show_power: true, show_quick: true, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => this._click(e));
      this.shadowRoot.addEventListener('change', (e) => this._change(e));
      this.shadowRoot.addEventListener('input', (e) => { if (e.target.name === 'qn' && this._draft) { this._draft.name = e.target.value; this._draft.err = ''; this.shadowRoot.querySelector('.qf .er').textContent = ''; } });
      this.shadowRoot.addEventListener('keydown', (e) => { if (e.target.name === 'qn' && e.key === 'Enter') e.target.blur(); });
      this.shadowRoot.addEventListener('pointerdown', (e) => this._press(e));
      ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => this.shadowRoot.addEventListener(t, () => { clearTimeout(this._pressT); setTimeout(() => { this._held = false; }, 350); }));
      this.shadowRoot.addEventListener('contextmenu', (e) => { if (e.target.closest?.('.q')) e.preventDefault(); });
    }
    this._built = false; this._html = {};
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._built) this._build();
    this._update();
  }

  connectedCallback() {
    clearInterval(this._t); this._t = setInterval(() => this._update(), 15000);
    this._onSize = this._onSize || (() => this._fit());
    window.addEventListener('resize', this._onSize);
    requestAnimationFrame(this._onSize); setTimeout(this._onSize, 600);
  }

  disconnectedCallback() { clearInterval(this._t); window.removeEventListener('resize', this._onSize); }

  // Ohne Rahmen füllt die Anzeige die ganze Seite bis zur Navigationsleiste
  _fit() {
    const wrap = this.shadowRoot?.querySelector('.wrap');
    if (!wrap) return;
    const full = !this._config.frame && !this.preview && this.isConnected;
    const top = full ? Math.max(0, this.getBoundingClientRect().top + window.scrollY) : 0;
    wrap.style.minHeight = full ? `${Math.max(0, Math.round(window.innerHeight - top - 124))}px` : '';
  }

  _build() {
    this._built = true;
    this._p = rhWFind(this._hass, this._config.device);
    // Welle mit zwei Perioden auf doppelter Breite, damit sie nahtlos durchläuft
    const wave = (n, h) => `<svg class="w w${n}" viewBox="0 0 400 200" preserveAspectRatio="none" aria-hidden="true"><path d="M0 12${[0, 1, 2, 3].map((i) => ` q25 ${-h} 50 0 t50 0`).join('')} V200 H0 Z"></path></svg>`;
    const bubbles = [[18, 7, 3.6, 0], [28, 11, 4.8, -1.7], [38, 5, 3.1, -2.4], [47, 8, 4.2, -0.8], [55, 13, 5.4, -3.1], [63, 6, 3.4, -1.2], [71, 9, 4.5, -2.9], [80, 6, 3.9, -0.4]]
      .map(([x, size, b, d]) => `<i class="bub" style="left:${x}%;width:${size}px;height:${size}px;--b:${b}s;--d:${d}s"></i>`).join('');
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; container-type: inline-size; }
      ha-card { --a: ${rhWEsc(this._config.accent)}; --r: var(--a); display: block; padding: 20px 16px; border-radius: 26px; overflow: hidden; color: var(--primary-text-color);
        background: radial-gradient(420px 300px at 50% 0%, color-mix(in srgb, var(--r) 16%, transparent), transparent 75%), rgba(255,255,255,0.07);
        border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); }
      ha-card { --d: 208px; }
      ha-card.page { --d: min(70cqw, 290px); padding: 4px; overflow: visible; border: none; border-radius: 0; background: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; }
      .page .wrap { display: flex; flex-direction: column; }
      .page .hero { position: relative; flex: 1; display: flex; flex-direction: column; justify-content: center; padding: 12px 0; }
      .page .hero::before { content: ''; position: absolute; left: 50%; top: 50%; width: min(130cqw, 640px); height: min(130cqw, 640px); transform: translate(-50%, -62%); pointer-events: none; background: radial-gradient(closest-side, color-mix(in srgb, var(--r) 17%, transparent), transparent); }
      .page .hero > * { position: relative; }
      .page .prog { font-size: 25px; margin-top: 22px; } .page .line { font-size: 15px; } .page .chips { margin-top: 14px; }
      ha-card.off { --r: #8b8f98; } ha-card.done { --r: #34C759; } ha-card.pause { --r: #FFB547; } ha-card.error { --r: #FF5A5F; }
      ha-icon { display: flex; } [hidden] { display: none !important; }
      button, select { font: inherit; color: inherit; } button { border: none; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: background .2s ease, transform .12s ease; }
      button:active { transform: scale(0.97); } button:disabled { opacity: 0.4; cursor: default; transform: none; }
      button:focus-visible, .tile:focus-within { outline: 2px solid var(--a); outline-offset: 2px; }
      .hero { text-align: center; }
      .drum { position: relative; width: var(--d); height: var(--d); margin: 4px auto 0; }
      .drum > svg { overflow: visible; position: absolute; inset: 0; width: 100%; height: 100%; }
      .track { fill: none; stroke: rgba(255,255,255,0.10); stroke-width: 9; }
      .arc { fill: none; stroke: var(--r); stroke-width: 9; stroke-linecap: round; transform: rotate(-90deg); transform-origin: 50% 50%; transition: stroke-dashoffset 1s ease, stroke .4s ease; }
      .glass { position: absolute; inset: calc(var(--d) * 0.096); border-radius: 50%; overflow: hidden; background: radial-gradient(circle at 35% 25%, #30343f, #14161c 70%); box-shadow: inset 0 0 0 5px rgba(255,255,255,0.08), inset 0 8px 24px rgba(0,0,0,0.55); }
      /* Wasser: Behälter steigt mit dem Fortschritt und schwappt, darin laufen mehrere Wellen und Blasen */
      .water { position: absolute; left: -10%; right: -10%; top: 0; height: 115%; transform: translateY(var(--lvl, 105%)); transition: transform 1.8s cubic-bezier(.3,.7,.3,1); }
      .slosh { position: absolute; inset: 0; transform-origin: 50% 0; animation: slosh var(--ts) ease-in-out infinite alternate; }
      .w { position: absolute; left: 0; width: 200%; height: 100%; animation: flow var(--t) linear infinite; }
      .w path { fill: currentColor; }
      .w1 { top: -5%; color: color-mix(in srgb, var(--r) 45%, #14161c); --t: calc(var(--tw) * 1.7); animation-direction: reverse; }
      .w2 { top: 0; color: color-mix(in srgb, var(--r) 68%, #14161c); --t: var(--tw); }
      .w3 { top: 24%; color: color-mix(in srgb, var(--r) 58%, #14161c); opacity: 0.75; --t: calc(var(--tw) * 2.3); animation-direction: reverse; }
      .w4 { top: 50%; color: color-mix(in srgb, var(--r) 46%, #14161c); opacity: 0.75; --t: calc(var(--tw) * 1.4); }
      .bub { position: absolute; bottom: 14%; border-radius: 50%; box-sizing: border-box; border: 1px solid rgba(255,255,255,0.55); background: radial-gradient(circle at 35% 30%, rgba(255,255,255,0.55), rgba(255,255,255,0.08) 60%); opacity: 0; animation: rise var(--b) ease-in infinite; animation-delay: var(--d); }
      .holes { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0.16; }
      .bubs { position: absolute; inset: 5% 0 0; overflow: hidden; }
      .holes circle { fill: none; stroke: #fff; stroke-linecap: round; }
      /* Trommel dreht sich immer: gemütlich im Ruhezustand, kräftig beim Waschen */
      .holes { animation: idle 26s linear infinite; } .run .holes { animation: drum 14s ease-in-out infinite; } .off .holes { opacity: 0.24; }
      .holes path { fill: #fff; opacity: 0.55; }
      @keyframes idle { to { transform: rotate(360deg); } }
      ha-card { --tw: 5s; --ts: 3.2s; } ha-card.run { --tw: 2.6s; --ts: 1.5s; } ha-card.pause { --tw: 9s; --ts: 5s; }
      .off .water, .still .bub { display: none; } .still .slosh, .still .w, .still .holes { animation: none !important; }
      @keyframes flow { to { transform: translateX(-50%); } }
      @keyframes slosh { from { transform: rotate(-3.5deg) translateY(1.5%); } to { transform: rotate(3.5deg) translateY(-1.5%); } }
      @keyframes rise { 0% { transform: translate(0, 0) scale(0.5); opacity: 0; } 15% { opacity: 0.9; } 50% { transform: translate(6px, calc(var(--d) * -0.34)) scale(0.85); } 85% { opacity: 0.8; } 100% { transform: translate(-4px, calc(var(--d) * -0.72)) scale(1.1); opacity: 0; } }
      @keyframes drum { 0% { transform: rotate(0); } 42% { transform: rotate(700deg); } 50% { transform: rotate(700deg); } 92% { transform: rotate(0); } 100% { transform: rotate(0); } }
      .mid { position: absolute; inset: calc(var(--d) * 0.125); display: flex; flex-direction: column; align-items: center; justify-content: center; text-shadow: 0 1px 8px rgba(0,0,0,0.6); color: #fff; }
      .mid ha-icon { --mdc-icon-size: calc(var(--d) * 0.22); } .big { font-size: calc(var(--d) * 0.183); line-height: 1.05; font-weight: 700; letter-spacing: -1px; font-variant-numeric: tabular-nums; } .small { font-size: calc(var(--d) * 0.0625); opacity: 0.85; margin-top: 2px; }
      .prog { margin-top: 14px; font-size: 21px; line-height: 1.25; font-weight: 700; letter-spacing: -0.2px; }
      .line { margin-top: 3px; font-size: 14px; opacity: 0.7; }
      .chips { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 12px; }
      .chip { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border-radius: 999px; font-size: 13px; background: rgba(255,255,255,0.10); }
      .chip ha-icon { --mdc-icon-size: 16px; } .chip.warn { background: rgba(255,181,71,0.18); color: #FFB547; }
      .qs { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-top: 18px; }
      .q { min-height: 44px; max-width: 100%; padding: 0 16px 0 12px; border-radius: 999px; display: inline-flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; background: color-mix(in srgb, var(--a) 16%, rgba(var(--rh-ink, 255,255,255), 0.06)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--a) 34%, transparent); user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; }
      .q ha-icon { --mdc-icon-size: 20px; flex: none; color: color-mix(in srgb, var(--a) 80%, var(--primary-text-color)); } .q span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .q.on { background: var(--a); color: #1b1b1f; } .q.on ha-icon { color: inherit; } .q.job { animation: job 1s ease-in-out infinite alternate; }
      .q.add { padding: 0 16px 0 12px; font-weight: 500; background: none; box-shadow: none; border: 1.5px dashed rgba(var(--rh-ink, 255,255,255), 0.30); } .q.add.solo { width: 44px; padding: 0; justify-content: center; } .q.add ha-icon { color: inherit; opacity: 0.8; }
      .qmsg { margin-top: 10px; font-size: 13px; opacity: 0.75; } .qmsg.bad { color: #FFB547; opacity: 1; }
      .qf { margin-top: 16px; padding: 16px; border-radius: 24px; display: grid; gap: 12px; text-align: left; background: rgba(var(--rh-ink, 255,255,255), 0.07); animation: qf .3s cubic-bezier(.2,.8,.3,1); }
      .qf h3 { margin: 0; font-size: 17px; font-weight: 700; } .qf .tiles { margin: 0; } .qf .note { margin: 0; } .qf .lb { font-size: 12.5px; opacity: 0.65; margin-bottom: -6px; }
      .qf input { font: inherit; font-size: 16px; color: inherit; width: 100%; box-sizing: border-box; min-height: 48px; padding: 0 14px; border-radius: 16px; border: 1.5px solid transparent; outline: none; background: rgba(var(--rh-ink, 255,255,255), 0.09); } .qf input:focus { border-color: var(--a); } .qf input::placeholder { color: inherit; opacity: 0.45; }
      .qi { display: grid; grid-template-columns: repeat(auto-fill, minmax(42px, 1fr)); gap: 6px; } .qi button { height: 42px; padding: 0; border-radius: 14px; display: flex; align-items: center; justify-content: center; background: rgba(var(--rh-ink, 255,255,255), 0.08); --mdc-icon-size: 21px; } .qi .on { background: var(--a); color: #1b1b1f; }
      .qf .acts { margin: 0; } .qf .act.sl { flex: 0 0 50px; padding: 0; } .qf .er { font-size: 13px; color: #FFB547; } .qf .er:empty { display: none; }
      @keyframes job { to { opacity: 0.45; } } @keyframes qf { from { opacity: 0; transform: translateY(-8px); } }
      .acts { display: flex; gap: 10px; margin-top: 16px; } .acts:empty { display: none; }
      .act { flex: 1; min-height: 50px; padding: 0 12px; border-radius: 22px; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 15px; font-weight: 600; background: rgba(255,255,255,0.10); }
      .act.main { background: var(--a); color: #1b1b1f; box-shadow: 0 0 18px color-mix(in srgb, var(--a) 40%, transparent); } .act.ask { background: #FF5A5F; color: #fff; }
      .act ha-icon { --mdc-icon-size: 22px; }
      .note { margin-top: 10px; font-size: 13px; line-height: 1.45; opacity: 0.7; text-align: center; }
      .sec { margin-top: 18px; }
      .h { width: 100%; min-height: 40px; padding: 0 4px; background: none; display: flex; align-items: center; justify-content: space-between; font-size: 14px; font-weight: 600; } .h ha-icon { --mdc-icon-size: 22px; opacity: 0.6; }
      div.h { cursor: default; }
      .list { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
      .p { flex: 1 1 auto; min-height: 44px; padding: 0 14px; border-radius: 999px; display: flex; align-items: center; justify-content: center; gap: 8px; font-size: 14px; background: rgba(255,255,255,0.08); }
      .p ha-icon { --mdc-icon-size: 18px; opacity: 0.8; } .p.on { background: var(--a); color: #1b1b1f; font-weight: 600; } .p.on ha-icon { opacity: 1; } .p.wait { opacity: 0.55; }
      .tiles { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; } .tiles:empty { display: none; }
      .tile { position: relative; flex: 1 1 auto; min-width: 120px; max-width: 100%; box-sizing: border-box; min-height: 60px; padding: 9px 10px; border-radius: 22px; display: flex; align-items: center; gap: 8px; text-align: left; background: rgba(255,255,255,0.08); }
      .tile > ha-icon { --mdc-icon-size: 16px; opacity: 0.6; margin-left: -2px; }
      .ic { width: 36px; height: 36px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); } .ic ha-icon { --mdc-icon-size: 21px; }
      .tile.on .ic { background: var(--a); color: #1b1b1f; } .tile.ask { background: rgba(255,90,95,0.3); }
      .t { min-width: 0; flex: 1; } .t b, .t span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .t b { font-size: 13px; font-weight: 600; } .t span { font-size: 12px; opacity: 0.65; margin-top: 1px; }
      .tile select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; } .tile select option { color: #111; background: #fff; }
      .step { width: 44px; height: 44px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); padding: 0; } .dos { flex-basis: 100%; } .low .ic { background: rgba(255,181,71,0.25); color: #FFB547; }
      .ctl > :first-child { margin-top: 16px; }
      @container (min-width: 640px) { .tile { flex-basis: calc(50% - 8px); } .dos { flex-basis: 100%; } .wrap { display: grid; grid-template-columns: minmax(240px, 0.8fr) 1fr; gap: 28px; align-items: center; } .ctl > :first-child { margin-top: 0; } }
      @container (min-width: 640px) { .page .wrap { display: grid; } .page .hero { flex: none; } .wrap.solo { display: block; } .page .wrap.solo { display: flex; } .page .solo .hero { flex: 1; } }
      @media (prefers-reduced-motion: reduce) { .slosh, .w, .bub, .holes { animation: none !important; } }
    </style><ha-card><div class="wrap"><div class="hero">
      <div class="drum"><svg viewBox="0 0 208 208" aria-hidden="true"><circle class="track" cx="104" cy="104" r="98"></circle><circle class="arc" cx="104" cy="104" r="98" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="100"></circle></svg>
        <div class="glass"><svg class="holes" viewBox="0 0 168 168" aria-hidden="true"><circle cx="84" cy="84" r="70" stroke-width="5" stroke-dasharray="0 14.66"></circle><circle cx="84" cy="84" r="52" stroke-width="5" stroke-dasharray="0 16.34"></circle>${[0, 120, 240].map((a) => `<path d="M76 4 H92 L88 27 Q84 31 80 27 Z" transform="rotate(${a} 84 84)"></path>`).join('')}</svg>
          <div class="water"><div class="slosh">${wave(1, 18)}${wave(2, 16)}${wave(3, 20)}${wave(4, 18)}</div><div class="bubs">${bubbles}</div></div></div><div class="mid" data-s="mid"></div></div>
      <div data-s="info"></div><div data-s="quick"></div><div data-s="form"></div></div>
      <div class="ctl"><div class="acts" data-s="acts"></div><div data-s="note"></div><div data-s="programs"></div><div data-s="options"></div><div data-s="extra"></div></div></div></ha-card>`;
  }

  _st(k) { return this._hass.states[this._p[k]]; }
  _v(k) { const v = this._st(k)?.state; return rhWBad(v) ? null : v; }
  _put(name, html) {
    if (this._html[name] === html) return;
    this._html[name] = html;
    this.shadowRoot.querySelector(`[data-s=${name}]`).innerHTML = html;
  }

  _update() {
    if (!this._built || !this._hass) return;
    if (!this._p.state) this._p = rhWFind(this._hass, this._config.device);
    const h = this._hass; const c = this._config; const p = this._p; const $ = (s) => this.shadowRoot.querySelector(s);
    const icon = (i) => `<ha-icon icon="mdi:${i}"></ha-icon>`;
    if (!p.state || !this._st('state')) {
      $('ha-card').className = c.frame ? 'off' : 'off page'; $('.wrap').className = 'wrap solo';
      this._put('mid', icon('washing-machine-alert'));
      this._put('info', `<div class="prog">Keine Waschmaschine gefunden</div><div class="line">${c.device ? 'Das Gerät liefert keine Daten.' : 'Bitte in den Einstellungen der Karte auswählen.'}</div>`);
      ['quick', 'form', 'acts', 'note', 'programs', 'options', 'extra'].forEach((s) => this._put(s, ''));
      return;
    }
    const state = this._v('state') || 'off';
    const power = this._v('power');
    const off = state === 'off' || state === 'inactive' || power === 'off';
    const busy = ['run', 'pause', 'delayedstart', 'actionrequired', 'aborting'].includes(state);
    const done = state === 'finished'; const run = state === 'run';
    if (state !== this._last) { this._last = state; this._open = null; this._wait = null; }
    const cls = off ? 'off' : done ? 'done idle' : run ? 'run' : state === 'error' ? 'error idle' : state === 'pause' || state === 'actionrequired' ? 'pause idle' : 'idle';
    const all0 = c.frame ? cls : `${cls} page`;
    if ($('ha-card').className !== all0) { $('ha-card').className = all0; this._fit(); }
    $('.drum').classList.toggle('still', !c.animate);

    const prog = this._v(busy || done ? 'active' : 'selected') || this._v('selected') || this._v('active');
    const progId = this._v('active') === prog && prog ? p.active : p.selected;
    const pct = done ? 100 : busy ? Math.min(100, Math.max(0, parseFloat(this._v('progress')) || 0)) : 0;
    $('.arc').style.strokeDashoffset = 100 - pct; $('.arc').style.opacity = pct ? 1 : 0;
    // Wasserstand = Fortschritt: leer vor dem Start, bis oben voll wenn fertig, nur die Wellen bleiben sichtbar
    $('.water').style.setProperty('--lvl', pct || busy ? `${(100 - Math.max(9, pct) * 0.99) / 1.15}%` : '105%');

    const end = this._v('end') ? new Date(this._v('end')) : null;
    const left = end ? Math.ceil((end - Date.now()) / 60000) : null;
    const clock = end && end.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    const day = end && end.toDateString() !== new Date().toDateString() ? 'morgen ' : '';
    const [bigT, smallT] = left == null || left <= 0 ? [`${Math.round(pct)} %`, run ? (pct >= 90 ? 'gleich fertig' : 'läuft') : '']
      : left < 60 ? [left, left === 1 ? 'Minute' : 'Minuten'] : [`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, 'Stunden'];
    this._put('mid', off ? icon('washing-machine-off') : done ? icon('check-bold') : state === 'pause' ? `${icon('pause')}<div class="small">${left > 0 ? `noch ${rhWDur(left)}` : 'pausiert'}</div>`
      : state === 'error' || state === 'actionrequired' ? icon('alert-outline') : busy ? `<div class="big">${bigT}</div><div class="small">${smallT}</div>` : icon('washing-machine'));

    const since = Math.floor((Date.now() - new Date(this._st('state').last_changed)) / 60000);
    const name = c.name || 'Waschmaschine';
    const title = off ? `${rhWEsc(name)} ist aus` : done ? 'Wäsche ist fertig' : prog ? rhWEsc(rhWLabel(h, progId, prog)) : rhWEsc(name);
    const line = off ? (power === 'off' ? 'Bereit zum Einschalten' : 'Schalte sie am Gerät ein, um ein Programm zu starten.')
      : done ? `${prog ? `${rhWEsc(rhWLabel(h, progId, prog))} · ` : ''}${since < 1 ? 'gerade eben' : `seit ${rhWDur(since)}`}`
        : state === 'delayedstart' ? `Startet später${clock ? `, fertig ${day}um ${clock} Uhr` : ''}`
          : state === 'pause' ? 'Pausiert' : state === 'actionrequired' ? 'Bitte an der Maschine nachsehen' : state === 'error' ? 'Störung, bitte an der Maschine nachsehen' : state === 'aborting' ? 'Wird abgebrochen …'
            : run ? (clock && left > 0 ? `Fertig ${day}um ${clock} Uhr · ${Math.round(pct)} %` : 'Fast fertig') : 'Bereit';
    const ready0 = state === 'ready';
    const door = { open: ['door-open', 'Tür offen'], closed: ['door-closed', 'Tür zu'], locked: ['lock', 'Tür verriegelt'] }[this._v('door')];
    const low = off || !c.show_idos ? [] : [1, 2].filter((n) => ['present', 'confirmed'].includes(this._v(`low${n}`)));
    this._put('info', `<div class="prog">${title}</div><div class="line">${line}</div>${off ? '' : `<div class="chips">${door ? `<span class="chip">${icon(door[0])}${door[1]}</span>` : ''}${low.map((n) => `<span class="chip warn">${icon('cup-water')}i-Dos ${n} fast leer</span>`).join('')}</div>`}`);

    // Schnellwahlen: antippen stellt ein, lange drücken bearbeitet
    if (!c.show_quick || busy || off) { this._draft = null; this._put('quick', ''); this._put('form', ''); } else {
      this._loadQuick(); this._learn(); const qs = this._quick(); const hit = (q) => ready0 && this._v('selected') === q.program && ['temp', 'spin'].every((k) => !q[k] || this._v(k) === q[k]);
      this._put('quick', `<div class="qs">${qs.map((q, i) => `<button class="q ${this._job === i ? 'job' : hit(q) ? 'on' : ''}" data-q="${i}" title="Lange drücken zum Bearbeiten">${icon(q.icon || rhWIcon(q.program))}<span>${rhWEsc(q.name)}</span></button>`).join('')}<button class="q add ${qs.length ? 'solo' : ''}" data-a="qadd" aria-label="Schnellwahl hinzufügen">${icon('plus')}${qs.length ? '' : 'Schnellwahl'}</button></div>${this._msg ? `<div class="qmsg ${this._msg[1] ? 'bad' : ''}" role="status">${rhWEsc(this._msg[0])}</div>` : ''}`);
      this._form2();
    }

    // Knöpfe
    const act = (id, i, t, main, dis) => (this._ask === id ? `<button class="act ask" data-a="${id}">${icon(i)}Wirklich ${t.toLowerCase()}?</button>` : `<button class="act ${main ? 'main' : ''}" data-a="${id}" ${dis ? 'disabled' : ''}>${icon(i)}${t}</button>`);
    const can = (k) => p[k] && this._st(k) && this._st(k).state !== 'unavailable';
    const remote = this._v('remote') === 'on';
    const ready = state === 'ready';
    this._put('acts', off ? (power === 'off' ? act('power', 'power', 'Einschalten', true) : '')
      : ready ? act('start', 'play', 'Starten', true, !remote || !prog)
        : `${run && can('pause') ? act('pause', 'pause', 'Pausieren') : ''}${state === 'pause' && can('resume') ? act('resume', 'play', 'Fortsetzen', true) : ''}${busy && state !== 'aborting' && can('stop') ? act('stop', 'stop', 'Stoppen') : ''}`);
    this._put('note', ready && !remote ? '<div class="note">Zum Starten vom Handy zuerst „Fernstart“ an der Maschine drücken.</div>' : '');

    // Programme
    const all = this._st('selected')?.attributes.options || [];
    const list = c.programs?.length ? all.filter((o) => c.programs.includes(o)) : all;
    if (off || busy || !c.show_programs || !list.length) this._put('programs', '');
    else {
      const open = this._open ?? ready;
      if (this._wait && this._v('selected') === this._wait) this._wait = null;
      this._put('programs', `<div class="sec"><button class="h" data-a="open" aria-expanded="${open}"><span>${done ? 'Nächstes Programm' : 'Programm'}</span>${icon(open ? 'chevron-up' : 'chevron-down')}</button>${open ? `<div class="list">${list.map((o) => `<button class="p ${this._v('selected') === o ? 'on' : ''} ${this._wait === o ? 'wait' : ''}" data-p="${rhWEsc(o)}">${icon(rhWIcon(o))}${rhWEsc(rhWLabel(h, p.selected, o))}</button>`).join('')}</div>` : ''}</div>`);
    }

    // Temperatur, Schleudern, Fertig in
    const sel = (k, i, t) => {
      const s = this._st(k); const v = this._v(k);
      if (!v || !s?.attributes.options) return '';
      return `<label class="tile"><span class="ic">${icon(i)}</span><span class="t"><b>${rhWEsc(rhWLabel(h, p[k], v))}</b><span>${t}</span></span>${icon('chevron-down')}<select data-k="${k}" aria-label="${t}">${s.attributes.options.map((o) => `<option value="${rhWEsc(o)}" ${o === v ? 'selected' : ''}>${rhWEsc(rhWLabel(h, p[k], o))}</option>`).join('')}</select></label>`;
    };
    const step = (k, i, t, v, cl = '') => `<div class="tile dos ${cl}"><span class="ic">${icon(i)}</span><span class="t"><b>${v}</b><span>${t}</span></span><button class="step" data-n="${k}" data-d="-1" aria-label="${t} weniger">${icon('minus')}</button><button class="step" data-n="${k}" data-d="1" aria-label="${t} mehr">${icon('plus')}</button></div>`;
    const num = (k) => this._num?.[k] ?? parseFloat(this._v(k));
    const fin = !off && !busy && this._v('finishin') != null ? num('finishin') : null;
    const sec = this._st('finishin')?.attributes.unit_of_measurement;
    const finMin = fin == null ? 0 : Math.round(sec === 'min' ? fin : sec === 'h' ? fin * 60 : fin / 60);
    const opts = off || !c.show_options ? '' : `${sel('temp', 'thermometer', 'Temperatur')}${sel('spin', 'rotate-right', 'Schleudern')}${fin != null ? step('finishin', 'clock-end', 'Fertig in', rhWDur(finMin)) : ''}`;
    this._put('options', opts ? `<div class="sec"><div class="h"><span>Einstellungen</span></div><div class="tiles">${opts}</div></div>` : '');

    // Kindersicherung, Ausschalten, i-Dos
    const lock = this._v('lock');
    const extra = off ? '' : `${c.show_lock && lock ? `<button class="tile ${lock === 'on' ? 'on' : ''}" data-a="lock" aria-pressed="${lock === 'on'}"><span class="ic">${icon(lock === 'on' ? 'lock' : 'lock-open-variant-outline')}</span><span class="t"><b>Kindersicherung</b><span>${lock === 'on' ? 'An' : 'Aus'}</span></span></button>` : ''}${c.show_power && power === 'on' && !busy ? `<button class="tile ${this._ask === 'power' ? 'ask' : ''}" data-a="power"><span class="ic">${icon('power')}</span><span class="t"><b>${this._ask === 'power' ? 'Wirklich aus?' : 'Ausschalten'}</b><span>${this._ask === 'power' ? 'Nochmal tippen' : 'Maschine'}</span></span></button>` : ''}`;
    const dos = off || !c.show_idos ? '' : [1, 2].filter((n) => this._v(`dos${n}`) != null).map((n) => step(`dos${n}`, 'cup-water', `i-Dos ${n}${low.includes(n) ? ' · fast leer' : ' Grundmenge'}`, `${num(`dos${n}`)} ml`, low.includes(n) ? 'low' : '')).join('');
    this._put('extra', `${extra ? `<div class="sec"><div class="tiles">${extra}</div></div>` : ''}${dos ? `<div class="sec"><button class="h" data-a="dos" aria-expanded="${!!this._dos}"><span>Waschmittel</span>${icon(this._dos ? 'chevron-up' : 'chevron-down')}</button>${this._dos ? `<div class="tiles">${dos}</div>` : ''}</div>` : ''}`);
    $('.wrap').classList.toggle('solo', !['acts', 'note', 'programs', 'options', 'extra'].some((s) => this._html[s]));
  }

  async _call(domain, service, data) {
    try { await this._hass.callService(domain, service, data); } catch (e) {
      this._wait = null; this._num = {};
      this.dispatchEvent(new CustomEvent('hass-notification', { bubbles: true, composed: true, detail: { message: `Waschmaschine: ${e?.message || e}` } }));
      this._update();
    }
  }

  // ---------------------------------------------------------------- Schnellwahlen
  _quick() { return (this._all || rhWStore.get('rh-wash-quick') || {})[this._config.device] || []; }
  async _loadQuick() {
    if (this._asked || !this._hass.callWS) return;
    this._asked = true;
    try {
      const x = await this._hass.callWS({ type: 'frontend/get_user_data', key: 'rasphome_washer' });
      this._all = x?.value || {}; rhWStore.set('rh-wash-quick', this._all); this._update();
    } catch (e) { setTimeout(() => { this._asked = false; }, 10000); }
  }
  async _saveQuick(list) {
    if (!this._all) throw new Error('Home Assistant ist gerade nicht erreichbar.'); // sonst gingen vorhandene Einträge verloren
    const all = { ...this._all, [this._config.device]: list };
    await this._hass.callWS({ type: 'frontend/set_user_data', key: 'rasphome_washer', value: all });
    this._all = all; rhWStore.set('rh-wash-quick', all);
  }
  // Die Maschine nennt nur zum gerade gewählten Programm, was erlaubt ist. Das merken wir uns für das Formular.
  _learn() {
    const prog = this._v('selected'); if (!prog) return;
    ['temp', 'spin'].forEach((k) => { const o = this._v(k) != null && this._st(k)?.attributes.options; if (!o) return; const all = this._seen = this._seen || rhWStore.get('rh-wash-seen') || {}; const id = `${prog}/${k}`; if (JSON.stringify(all[id]) !== JSON.stringify(o)) { all[id] = o; rhWStore.set('rh-wash-seen', all); } });
  }
  _allowed(k, prog) {
    const all = this._st(k)?.attributes.options || []; const seen = (this._seen || rhWStore.get('rh-wash-seen') || {})[`${prog}/${k}`];
    return seen || all.filter((o) => !/_ul_/.test(o));
  }
  _form2() {
    const d = this._draft; if (!d) { this._put('form', ''); return; }
    const h = this._hass; const p = this._p; const icon = (i) => `<ha-icon icon="mdi:${i}"></ha-icon>`; const progs = this._st('selected')?.attributes.options || [];
    const tile = (k, i, t, v, opts, none) => `<label class="tile"><span class="ic">${icon(i)}</span><span class="t"><b>${rhWEsc(v ? rhWLabel(h, k === 'program' ? p.selected : p[k], v) : none)}</b><span>${t}</span></span>${icon('chevron-down')}<select data-qk="${k}" aria-label="${t}">${none ? `<option value="">${none}</option>` : ''}${opts.map((o) => `<option value="${rhWEsc(o)}" ${o === v ? 'selected' : ''}>${rhWEsc(rhWLabel(h, k === 'program' ? p.selected : p[k], o))}</option>`).join('')}</select></label>`;
    const part = (k, i, t) => (p[k] && this._allowed(k, d.program).length ? tile(k, i, t, d[k], [...new Set([...this._allowed(k, d.program), ...(d[k] ? [d[k]] : [])])], 'Wie im Programm') : '');
    const n = this._quick().length; const old = d.at != null;
    this._put('form', `<div class="qf"><h3>${old ? 'Schnellwahl bearbeiten' : 'Neue Schnellwahl'}</h3>
      <input name="qn" type="text" maxlength="24" autocomplete="off" enterkeyhint="done" aria-label="Name" placeholder="Name, z. B. Handtücher" value="${rhWEsc(d.start)}">
      <div class="tiles">${tile('program', d.program ? rhWIcon(d.program) : 'washing-machine', 'Programm', d.program, progs, d.program ? '' : 'Programm wählen')}${part('temp', 'thermometer', 'Temperatur')}${part('spin', 'rotate-right', 'Schleudern')}</div>
      <div class="lb">Symbol</div><div class="qi">${RH_WASH_QICONS.map((x) => `<button class="${(d.icon || rhWIcon(d.program || '')) === x ? 'on' : ''}" data-qi="${x}" aria-label="Symbol ${x}">${icon(x)}</button>`).join('')}</div>
      <div class="er" role="alert">${rhWEsc(d.err || '')}</div>
      ${old ? `<div class="acts">${n > 1 ? `<button class="act sl" data-a="qleft" aria-label="Nach vorne" ${d.at ? '' : 'disabled'}>${icon('arrow-left')}</button><button class="act sl" data-a="qright" aria-label="Nach hinten" ${d.at < n - 1 ? '' : 'disabled'}>${icon('arrow-right')}</button>` : ''}<button class="act ${d.sure ? 'ask' : ''}" data-a="qdel">${icon('trash-can-outline')}${d.sure ? 'Wirklich löschen?' : 'Löschen'}</button></div>` : ''}
      <div class="acts"><button class="act" data-a="qcancel">Abbrechen</button><button class="act main" data-a="qsave">Speichern</button></div>
      ${old ? '' : '<div class="note">Später bearbeiten: lange auf die Schnellwahl drücken.</div>'}</div>`);
  }
  _press(e) {
    const el = e.target.closest?.('[data-q]'); this._held = false; clearTimeout(this._pressT); if (!el) return;
    const i = Number(el.dataset.q); const x = e.clientX; const y = e.clientY; const move = (m) => { if (Math.hypot(m.clientX - x, m.clientY - y) > 12) clearTimeout(this._pressT); };
    this.shadowRoot.addEventListener('pointermove', move); setTimeout(() => this.shadowRoot.removeEventListener('pointermove', move), 600);
    this._pressT = setTimeout(() => { this._held = true; this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'medium' })); this._edit(i); }, 520);
  }
  _edit(i) {
    const q = i == null ? { name: '', program: this._v('selected') || this._v('active') || '', temp: this._v('temp') || '', spin: this._v('spin') || '' } : this._quick()[i];
    this._draft = { ...q, start: q.name, at: i }; this._say(null); this._html.form = null; this._update();
    this.shadowRoot.querySelector('.qf')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  _say(t, bad) { clearTimeout(this._msgT); this._msg = t ? [t, bad] : null; if (t) this._msgT = setTimeout(() => { this._msg = null; this._update(); }, bad ? 9000 : 5000); this._update(); }
  async _quickAct(a) {
    const d = this._draft; const list = [...this._quick()]; const redo = () => { d.start = d.name; this._form2(); };
    if (a === 'qadd') { if (d && d.at == null) this._draft = null; else { this._edit(null); return; } this._update(); return; }
    if (a === 'qcancel') { this._draft = null; this._update(); return; }
    if (!d) return;
    if (a === 'qdel' && !d.sure) { d.sure = true; redo(); setTimeout(() => { if (this._draft === d && d.sure) { d.sure = false; redo(); } }, 4000); return; }
    const q = { name: d.name.trim(), program: d.program }; ['temp', 'spin', 'icon'].forEach((k) => { if (d[k]) q[k] = d[k]; });
    if (a === 'qsave') {
      d.err = !q.name ? 'Bitte einen Namen eingeben.' : !q.program ? 'Bitte ein Programm wählen.' : ''; if (d.err) { redo(); return; }
      if (d.at == null) list.push(q); else list[d.at] = q;
    }
    if (a === 'qdel') list.splice(d.at, 1);
    const to = a === 'qleft' ? d.at - 1 : a === 'qright' ? d.at + 1 : null; if (to != null) [list[d.at], list[to]] = [list[to], list[d.at]];
    try { await this._saveQuick(list); d.err = ''; if (to == null) this._draft = null; else { d.at = to; redo(); } } catch (e) { d.err = `Nicht gespeichert: ${e?.message || e}`; redo(); }
    this._update();
  }
  async _until(ok, ms) { const end = Date.now() + ms; while (Date.now() < end) { if (ok()) return true; await new Promise((r) => setTimeout(r, 250)); } return ok(); }
  // Der Reihe nach: Programm wählen, auf die Maschine warten, dann Temperatur und Schleudern
  async _apply(i) {
    const q = this._quick()[i]; if (!q || this._job != null) return; const p = this._p; const call = (d, s, x) => this._hass.callService(d, s, x); const opt = (k, o) => call('select', 'select_option', { entity_id: p[k], option: o });
    const st = this._v('state');
    if (!st || st === 'off' || st === 'inactive' || this._v('power') === 'off') { this._say('Bitte zuerst die Maschine einschalten.', true); return; }
    this._draft = null; this._job = i; this._say(null); let bad = '';
    try {
      if (this._v('selected') !== q.program || this._v('state') === 'finished') { await opt('selected', q.program); if (!await this._until(() => this._v('selected') === q.program, 20000)) throw new Error('Die Maschine hat das Programm nicht übernommen.'); }
      for (const [k, t] of [['temp', 'Temperatur'], ['spin', 'Schleudern']]) {
        if (!q[k]) continue; // eslint-disable-line no-continue
        let ok = await this._until(() => this._v(k) != null, 12000);
        for (let n = 0; ok && n < 2 && this._v(k) !== q[k]; n += 1) { await new Promise((r) => setTimeout(r, 700)); if (this._v(k) !== q[k]) await opt(k, q[k]); await this._until(() => this._v(k) === q[k], 6000); }
        ok = this._v(k) === q[k]; if (!ok) bad = `${t} hat die Maschine nicht übernommen. Bitte vor dem Start prüfen.`;
      }
      this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: bad ? 'warning' : 'success' }));
      this._job = null; this._say(bad || `${q.name} ist eingestellt.`, !!bad);
    } catch (e) { this._job = null; this._say(e?.message || String(e), true); }
  }

  _click(e) {
    const el = e.target.closest('[data-a],[data-p],[data-n],[data-q],[data-qi]');
    if (!el || el.disabled) return;
    if (el.dataset.q) { if (this._held) { this._held = false; return; } }
    const p = this._p; const { a, p: prog, n, d } = el.dataset;
    this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'light' }));
    if (el.dataset.q) { this._apply(Number(el.dataset.q)); return; }
    if (el.dataset.qi) { this._draft.icon = el.dataset.qi; this._draft.start = this._draft.name; this._form2(); return; }
    if (a?.startsWith('q')) { this._quickAct(a); return; }
    if (prog) { this._wait = prog; this._call('select', 'select_option', { entity_id: p.selected, option: prog }); }
    else if (n) this._step(n, Number(d));
    else if (a === 'open') this._open = !(this._open ?? this._v('state') === 'ready');
    else if (a === 'dos') this._dos = !this._dos;
    else if (a === 'lock') this._call('switch', 'toggle', { entity_id: p.lock });
    else if (a === 'pause' || a === 'resume') this._call('button', 'press', { entity_id: p[a] });
    else if (a === 'power' && this._v('power') === 'off') this._call('switch', 'turn_on', { entity_id: p.power });
    else if (this._ask !== a) { // Starten, Stoppen, Ausschalten erst beim zweiten Tippen
      clearTimeout(this._askT); this._ask = a;
      this._askT = setTimeout(() => { this._ask = null; this._update(); }, 5000);
    } else {
      clearTimeout(this._askT); this._ask = null;
      if (a === 'start') this._call('home_connect', 'start_selected_program', { device_id: this._config.device });
      if (a === 'stop') this._call('button', 'press', { entity_id: p.stop });
      if (a === 'power') this._call('switch', 'turn_off', { entity_id: p.power });
    }
    this._update();
  }

  _step(k, dir) {
    const at = this._st(k).attributes; const unit = at.unit_of_measurement;
    const by = k !== 'finishin' ? 5 : unit === 'min' ? 30 : unit === 'h' ? 1 : 1800;
    const cur = this._num?.[k] ?? parseFloat(this._st(k).state);
    let v = dir > 0 ? Math.floor(cur / by) * by + by : Math.ceil(cur / by) * by - by;
    v = Math.min(at.max ?? v, Math.max(at.min ?? v, v));
    this._num = { ...this._num, [k]: v };
    this._numT = this._numT || {};
    clearTimeout(this._numT[k]);
    // Erst senden, wenn kurz nicht mehr getippt wird
    this._numT[k] = setTimeout(async () => {
      await this._call('number', 'set_value', { entity_id: this._p[k], value: v });
      setTimeout(() => { if (this._num?.[k] === v) { delete this._num[k]; this._update(); } }, 3000);
    }, 900);
  }

  _change(e) {
    const k = e.target.dataset?.k; const qk = e.target.dataset?.qk; const d = this._draft;
    if (qk && d) { d[qk] = e.target.value; if (qk === 'program') ['temp', 'spin'].forEach((x) => { if (d[x] && !this._allowed(x, d.program).includes(d[x])) d[x] = ''; }); d.start = d.name; this._form2(); return; }
    if (k) this._call('select', 'select_option', { entity_id: this._p[k], option: e.target.value });
  }

  getCardSize() { return 8; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
}

// ------------------------------------------------------------------ Einstellungen (Oberfläche)
class RasphomeWasherEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._render(); }
  set hass(hass) { this._hass = hass; this._render(); }

  async _load() {
    if (this._loading) return;
    this._loading = true;
    if (!customElements.get('ha-form')) {
      const card = (await window.loadCardHelpers()).createCardElement({ type: 'button' });
      await card.constructor.getConfigElement?.();
      await customElements.whenDefined('ha-form');
    }
    const labels = { device: 'Waschmaschine', name: 'Name (optional)', accent: 'Farbe', animate: 'Bewegtes Wasser', frame: 'Als Karte hervorheben', show_programs: 'Programmwahl', show_options: 'Temperatur und Schleudern', show_idos: 'Waschmittel (i-Dos)', show_lock: 'Kindersicherung', show_power: 'Ausschalten', show_quick: 'Schnellwahlen (nur bei eingeschalteter Maschine)', programs: 'Welche Programme' };
    const helpers = { device: 'Alles andere findet die Karte selbst.', programs: 'Leer lassen, um alle anzuzeigen.' };
    this._form = document.createElement('ha-form');
    this._form.computeLabel = (s) => labels[s.name] || s.title || s.name;
    this._form.computeHelper = (s) => helpers[s.name];
    this._form.addEventListener('value-changed', (e) => { e.stopPropagation(); this._changed(e.detail.value); });
    this.replaceChildren(this._form);
    this._render();
  }

  get _def() { return { accent: '#FF4FB8', animate: true, frame: false, show_programs: true, show_options: true, show_idos: true, show_lock: true, show_power: true, show_quick: true }; }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) { this._load(); return; }
    const id = rhWFind(this._hass, this._config.device).selected;
    const opts = (this._hass.states[id]?.attributes.options || []).map((value) => ({ value, label: rhWLabel(this._hass, id, value) }));
    const key = JSON.stringify(opts);
    if (key !== this._key) {
      this._key = key;
      const colors = [['#FF4FB8', 'Pink'], ['#7C9CFF', 'Blau'], ['#7FD4FF', 'Hellblau'], ['#A78BFA', 'Lila'], ['#FF7027', 'Orange'], ['#FFB547', 'Gelb'], ['#34C759', 'Grün']].map(([value, label]) => ({ value, label }));
      this._form.schema = [
        { name: 'device', required: true, selector: { device: { filter: { integration: 'home_connect' } } } },
        { name: 'name', selector: { text: {} } },
        { name: 'accent', selector: { select: { mode: 'dropdown', custom_value: true, options: colors } } },
        { type: 'expandable', name: 'anzeige', title: 'Anzeigen oder ausblenden', icon: 'mdi:eye-outline', flatten: true, expanded: true, schema: [{ type: 'grid', name: '', schema: ['frame', 'animate', 'show_quick', 'show_programs', 'show_options', 'show_idos', 'show_lock', 'show_power'].map((name) => ({ name, selector: { boolean: {} } })) }] },
        ...(opts.length ? [{ type: 'expandable', name: 'auswahl', title: 'Programme auswählen', icon: 'mdi:format-list-checks', flatten: true, schema: [{ name: 'programs', selector: { select: { multiple: true, mode: 'list', options: opts } } }] }] : []),
      ];
    }
    this._form.hass = this._hass;
    if (this._shown !== this._config) { this._shown = this._config; this._form.data = { ...this._def, ...this._config }; }
  }

  _changed(value) {
    const v = { ...value }; const def = this._def;
    if (v.device !== this._config.device) delete v.programs;
    Object.keys(v).forEach((k) => { if (v[k] === def[k] || v[k] === '' || v[k] == null || (Array.isArray(v[k]) && !v[k].length)) delete v[k]; });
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
rhDefine('rasphome-washer', RasphomeWasher, RH_WASH_VERSION);
rhDefine('rasphome-washer-config', RasphomeWasherEditor, RH_WASH_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-washer')) {
  window.customCards.push({ type: 'rasphome-washer', name: 'RaspHome Waschmaschine', description: 'Fortschritt, Programme und Steuerung für Home-Connect-Waschmaschinen.', preview: true });
}
console.info(`%c RASPHOME-WASHER %c ${RH_WASH_VERSION} `, 'background:#FF4FB8;color:#14161c', '');
