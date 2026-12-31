// RaspHome Zeitschaltuhr – stellt ein, wann ein Gerät an- und ausgeht
//   type: custom:rasphome-schedule
//   entity: switch.x, start: input_datetime.x, end: input_datetime.y, enabled: input_boolean.z
//   Optional: name, accent, default_start: '16:30', default_end: '22:00', step: 5 (Minuten beim Ziehen), animate
//   Optional: sunset: input_boolean.s – ist er an, gilt statt „Geht an“ der Sonnenuntergang. Ohne Angabe wird zu
//   input_boolean.x_zeitschaltuhr der Helfer input_boolean.x_sonnenuntergang gesucht.
//   Optional: person: input_boolean.p und hold: input_number.h – nach „Geht aus“ nur noch an, wenn die Kamera eine Person sieht,
//   hold ist die Dauer in Minuten. Ohne Angabe: input_boolean.x_personenlicht und input_number.x_nachlaufzeit.
//   Geschaltet wird von einer Automatisierung, die Karte stellt nur die Helfer ein.
const RH_SCH_VERSION = '1.2.0';
const rhSchEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhSMin = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(t || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const rhSTxt = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const rhSIn = (m) => (m < 1 ? 'gleich' : m < 60 ? `in ${m} Min.` : `in ${Math.floor(m / 60)} Std.${m % 60 ? ` ${m % 60} Min.` : ''}`);

const RH_SCH_HOLD = [1, 2, 3, 5, 10, 15, 20, 30, 45, 60];

class RasphomeSchedule extends HTMLElement {
  setConfig(config) {
    if (!config) throw new Error('Einstellungen fehlen');
    this._config = { name: 'Zeitschaltuhr', accent: '#FFB547', default_start: '16:30', default_end: '22:00', step: 5, animate: true, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }); const r = this.shadowRoot;
      r.addEventListener('click', (e) => { if (e.target.closest('.sw')) this._toggle(); });
      r.addEventListener('change', (e) => { const k = e.target.dataset?.t; const v = rhSMin(e.target.value); if (k && v != null) this._save({ [k]: v }); else if (k) this._update(); });
      // Antippen der ganzen Kachel öffnet die Uhrzeit-Auswahl des Handys
      r.addEventListener('click', (e) => { const i = e.target.closest('.tm')?.querySelector('input'); if (i && !i.hidden) try { i.showPicker(); } catch (x) { i.focus(); } });
      r.addEventListener('pointerdown', (e) => this._drag(e));
      // Ziehen am Regler darf das Pop-up nicht verschieben
      ['touchstart', 'touchmove'].forEach((t) => r.addEventListener(t, (e) => { if (e.target.closest?.('.day')) e.stopPropagation(); }, { passive: true }));
      r.addEventListener('keydown', (e) => { const k = e.target.dataset?.h; const d = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key]; if (k && d && !e.target.hidden) { e.preventDefault(); this._save({ [k]: (this._times()[k] + d * this._config.step + 1440) % 1440 }); } });
    }
    this._build(); if (this._hass) this._update();
  }

  set hass(hass) { this._hass = hass; if (this._config && !this._on) this._update(); }
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => { if (this._hass && !this._on) this._update(); }, 15000); }
  disconnectedCallback() { clearInterval(this._t); clearTimeout(this._w); }
  getCardSize() { return 4; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }

  // Zusätzliche Helfer: aus den Einstellungen oder über den Namen gefunden
  _extra(key) { const c = this._config; const m = /^input_boolean\.(.+)_zeitschaltuhr$/.exec(c.enabled || ''); const id = c[key] || (m && { person: `input_boolean.${m[1]}_personenlicht`, hold: `input_number.${m[1]}_nachlaufzeit` }[key]); return id && this._hass.states[id] ? id : null; }
  _togglePerson() { const id = this._extra('person'); if (!id) return; this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'light' })); this._hass.callService('input_boolean', this._hass.states[id].state === 'on' ? 'turn_off' : 'turn_on', { entity_id: id }); }
  _holdNow() { if (this._hold != null) return this._hold; const v = Number(this._hass.states[this._extra('hold')]?.state); return Number.isFinite(v) ? v : 5; }
  _holdList() { const a = this._hass.states[this._extra('hold')]?.attributes || {}; return RH_SCH_HOLD.filter((v) => v >= (a.min ?? 1) && v <= (a.max ?? 60)); }
  _step(d) {
    const id = this._extra('hold'); const now = this._holdNow(); const l = this._holdList(); const v = d > 0 ? l.find((x) => x > now) : l.filter((x) => x < now).pop(); if (!id || v == null) return;
    this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'light' })); this._hold = v; this._update(); clearTimeout(this._hw);
    this._hw = setTimeout(() => { this._hass.callService('input_number', 'set_value', { entity_id: id, value: v }); this._hw = setTimeout(() => { this._hold = null; this._update(); }, 1500); }, 400); // schnelles Tippen sammeln
  }

  // Schalter „Bei Sonnenuntergang“ und die Uhrzeit des Sonnenuntergangs in Minuten
  _sunId() { const c = this._config; const id = c.sunset || String(c.enabled || '').replace(/_zeitschaltuhr$/, '_sonnenuntergang'); return id !== c.enabled && this._hass.states[id] ? id : null; }
  _sun() { const id = this._sunId(); const d = new Date(this._hass.states['sun.sun']?.attributes.next_setting); return id && this._hass.states[id].state === 'on' && !Number.isNaN(d.getTime()) ? d.getHours() * 60 + d.getMinutes() : null; }
  async _toggleSun() {
    const id = this._sunId(); if (!id) return; const on = this._hass.states[id].state === 'on'; this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'light' }));
    if (this._times().fresh) await this._save({}); this._hass.callService('input_boolean', on ? 'turn_off' : 'turn_on', { entity_id: id });
  }

  // Zeiten aus den Helfern. Solange beide gleich sind, wurde noch nichts eingestellt: dann gelten die Vorgaben.
  _times() {
    if (this._draft) return this._draft;
    const s = this._hass.states; const c = this._config; const start = rhSMin(s[c.start]?.state); const end = rhSMin(s[c.end]?.state);
    const sun = this._sun();
    if (start == null || end == null || start === end) return { start: sun ?? rhSMin(c.default_start) ?? 990, end: rhSMin(c.default_end) ?? 1320, fresh: true };
    return { start: sun ?? start, end };
  }

  async _save(change) {
    const c = this._config; const old = this._times(); const t = { start: old.start, end: old.end, ...change }; if (t.start === t.end) { this._draft = null; this._update(); return; }
    this._draft = t; clearTimeout(this._w); this._w = setTimeout(() => { this._draft = null; if (this._hass) this._update(); }, 4000); this._update();
    try { for (const k of ['start', 'end']) if (old.fresh || change[k] != null) await this._hass.callService('input_datetime', 'set_datetime', { entity_id: c[k], time: `${rhSTxt(t[k])}:00` }); } // eslint-disable-line no-await-in-loop, no-restricted-syntax
    catch (e) { this._draft = null; this._update(); }
  }

  async _toggle() {
    const id = this._config.enabled; const on = this._hass.states[id]?.state === 'on'; if (!this._hass.states[id]) return;
    this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'light' }));
    if (!on && this._times().fresh) await this._save({});
    this._hass.callService('input_boolean', on ? 'turn_off' : 'turn_on', { entity_id: id });
  }

  _drag(e) {
    const h = e.target.closest?.('[data-h]'); if (!h || e.button) return; e.preventDefault(); e.stopPropagation(); const k = h.dataset.h; const box = this.shadowRoot.querySelector('.track').getBoundingClientRect(); const st = Math.max(1, Number(this._config.step) || 5);
    const t0 = this._times(); const t = { start: t0.start, end: t0.end }; const old = t0; const was = t[k]; const off = e.clientX - (box.left + (was / 1440) * box.width); this._on = true; h.classList.add('grab'); h.setPointerCapture?.(e.pointerId);
    const move = (m) => { const v = Math.max(0, Math.min(1439, Math.round((((m.clientX - off - box.left) / box.width) * 1440) / st) * st)); if (v === (k === 'start' ? t.end : t.start) || v === t[k]) return; t[k] = v; this._draft = { ...t }; this._update(); };
    const end = (m) => { h.removeEventListener('pointermove', move); h.removeEventListener('pointerup', end); h.removeEventListener('pointercancel', end); h.classList.remove('grab'); this._on = false; this._draft = null; if (m.type === 'pointerup' && t[k] !== was) { if (old.fresh) this._save({ ...t }); else this._save({ [k]: t[k] }); } else this._update(); };
    h.addEventListener('pointermove', move); h.addEventListener('pointerup', end); h.addEventListener('pointercancel', end);
  }

  _build() {
    this._bv = RH_SCH_VERSION; const c = this._config; const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; } * { box-sizing: border-box; }
      ha-card { --i: var(--rh-ink, 255, 255, 255); padding: 16px; border-radius: 24px; color: var(--primary-text-color); background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; overflow: hidden; --a: ${rhSchEsc(c.accent)}; }
      button { font: inherit; color: inherit; border: none; background: none; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; } button:focus-visible, .h:focus-visible, .tm:focus-within { outline: 2px solid var(--a); outline-offset: 2px; }
      .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; } .nm { font-size: 15px; font-weight: 600; } .sub { font-size: 13px; opacity: .72; margin-top: 2px; }
      .sw { flex: none; width: 60px; height: 44px; display: flex; align-items: center; justify-content: flex-end; } .sw i { position: relative; width: 52px; height: 31px; border-radius: 16px; background: rgba(var(--i), .16); transition: background .25s; } .sw i::after { content: ''; position: absolute; left: 3px; top: 3px; width: 25px; height: 25px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.35); transition: transform .3s cubic-bezier(.3,1.4,.5,1); } .on .sw i { background: var(--a); } .on .sw i::after { transform: translateX(21px); }
      .day { position: relative; margin: 20px 14px 0; height: 62px; touch-action: none; } .track { position: absolute; left: 0; right: 0; top: 8px; height: 28px; border-radius: 14px; background: linear-gradient(90deg, #1c2550 0%, #1c2550 22%, #f0a35e 31%, #7cc3f2 40%, #7cc3f2 62%, #f0a35e 70%, #1c2550 80%, #1c2550 100%); opacity: .45; }
      .seg { position: absolute; top: 8px; height: 28px; border-radius: 14px; background: var(--a); box-shadow: 0 0 18px color-mix(in srgb, var(--a) 45%, transparent); overflow: hidden; } .seg[hidden] { display: none; } .off .seg { background: rgba(var(--i), .30); box-shadow: none; }
      .b { position: absolute; inset: 0; background: radial-gradient(circle, #fffffff2 0 2.2px, #ffffff59 3px, transparent 5px) 0 50% / 22px 100% repeat-x; opacity: .35; } .lit .b { animation: tw 2.4s ease-in-out infinite; } .lit .b + .b { animation-delay: -1.2s; background-position: 11px 50%; } .off .b { display: none; } @keyframes tw { 0%, 100% { opacity: .15; } 50% { opacity: .95; } }
      .h { position: absolute; top: 0; width: 44px; height: 44px; margin-left: -22px; cursor: grab; touch-action: none; z-index: 2; border-radius: 22px; } .h::before { content: ''; position: absolute; left: 9px; top: 9px; width: 26px; height: 26px; border-radius: 50%; background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,.45); transition: transform .18s; } .h::after { content: ''; position: absolute; left: 17px; top: 17px; width: 10px; height: 10px; border-radius: 50%; background: var(--a); } .off .h::after { background: #9AA4B2; } .h[data-h=end]::after { box-sizing: border-box; background: none; border: 2.5px solid var(--a); } .off .h[data-h=end]::after { border-color: #9AA4B2; } .grab { z-index: 3; cursor: grabbing; } .grab::before { transform: scale(1.18); }
      .now { position: absolute; top: 3px; width: 2px; height: 38px; margin-left: -1px; border-radius: 1px; background: rgb(var(--i)); pointer-events: none; z-index: 1; } .sc { position: absolute; left: 0; right: 0; top: 45px; font-size: 11.5px; opacity: .6; } .sc span { position: absolute; transform: translateX(-50%); font-variant-numeric: tabular-nums; }
      .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px; } .tm { position: relative; display: block; padding: 10px 14px 11px; border-radius: 18px; background: rgba(var(--i), .07); border: 1px solid rgba(var(--i), .08); cursor: pointer; } .tm span { font-size: 12.5px; opacity: .7; }
      .tm b { display: block; font-size: 27px; line-height: 1.2; font-weight: 700; font-variant-numeric: tabular-nums; }
      /* Das Eingabefeld liegt unsichtbar darüber: so öffnet sich die Uhrzeit-Auswahl des Handys, angezeigt wird immer im 24-Stunden-Format */
      .tm input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; padding: 0; border: none; opacity: 0; font-size: 16px; cursor: pointer; } .tm input::-webkit-calendar-picker-indicator { display: none; } .bad { font-size: 13px; line-height: 1.45; opacity: .8; margin-top: 12px; } .bad[hidden], .day[hidden], .two[hidden], .h[hidden], .tm input[hidden], .sn[hidden], .ho[hidden] { display: none; }
      .sn { width: 100%; min-height: 48px; margin-top: 10px; padding: 0 0 0 14px; display: flex; align-items: center; justify-content: space-between; gap: 12px; border-radius: 18px; text-align: left; font-size: 14px; } .sn i { position: relative; flex: none; width: 52px; height: 31px; border-radius: 16px; background: rgba(var(--i), .16); transition: background .25s; } .sn i::after { content: ''; position: absolute; left: 3px; top: 3px; width: 25px; height: 25px; border-radius: 50%; background: #fff; box-shadow: 0 2px 6px rgba(0,0,0,.35); transition: transform .3s cubic-bezier(.3,1.4,.5,1); } .sn[aria-checked=true] i { background: var(--a); } .sn[aria-checked=true] i::after { transform: translateX(21px); } .off .sn[aria-checked=true] i { background: rgba(var(--i), .34); } .sun .tm:first-child { cursor: default; }
      .sn small { display: block; font-size: 12.5px; line-height: 1.35; opacity: .7; margin-top: 2px; } .pe { padding-top: 4px; padding-bottom: 4px; } .ho { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; margin-top: 4px; padding-left: 14px; font-size: 14px; } .ho div { display: flex; align-items: center; } .ho b { min-width: 64px; text-align: center; font-size: 15px; font-weight: 600; font-variant-numeric: tabular-nums; } .ho button { width: 44px; height: 44px; border-radius: 22px; background: rgba(var(--i), .1); font-size: 22px; line-height: 1; transition: transform .15s; } .ho button:active { transform: scale(.92); } .ho button:disabled { opacity: .35; cursor: default; }
      .still *, .still *::before, .still *::after { animation: none !important; transition: none !important; } @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
    </style><ha-card class="${c.animate === false ? 'still' : ''}"><div class="top"><div><div class="nm">${rhSchEsc(c.name)}</div><div class="sub"></div></div><button class="sw" role="switch" aria-label="${rhSchEsc(c.name)}"><i></i></button></div>
      <div class="bad" hidden></div><div class="day"><div class="track"></div>${rep(2, () => '<div class="seg"><i class="b"></i><i class="b"></i></div>')}<div class="now"></div><div class="h" data-h="start" role="slider" tabindex="0" aria-label="Einschalten" aria-valuemin="0" aria-valuemax="1439"></div><div class="h" data-h="end" role="slider" tabindex="0" aria-label="Ausschalten" aria-valuemin="0" aria-valuemax="1439"></div><div class="sc">${[0, 6, 12, 18, 24].map((h) => `<span style="left:${(h / 24) * 100}%">${h}</span>`).join('')}</div></div>
      <div class="two"><label class="tm"><span>Geht an</span><b></b><input type="time" data-t="start"></label><label class="tm"><span>Geht aus</span><b></b><input type="time" data-t="end"></label></div><button class="sn" role="switch" hidden><span>Bei Sonnenuntergang einschalten</span><i></i></button>
      <button class="sn pe" role="switch" hidden><span>Nach dem Ausschalten: an bei Person<small>Wenn die Kamera jemanden sieht, bis Sonnenaufgang</small></span><i></i></button>
      <div class="ho" hidden><span>Bleibt danach an</span><div><button data-s="-1" aria-label="Kürzer">−</button><b aria-live="polite"></b><button data-s="1" aria-label="Länger">+</button></div></div></ha-card>`;
    this.shadowRoot.querySelector('.sn').onclick = () => this._toggleSun(); this.shadowRoot.querySelector('.pe').onclick = () => this._togglePerson(); this.shadowRoot.querySelectorAll('.ho button').forEach((b) => { b.onclick = () => this._step(Number(b.dataset.s)); });
  }

  _update() {
    if (this._bv !== RH_SCH_VERSION) this._build();
    const s = this._hass.states; const c = this._config; const $ = (q) => this.shadowRoot.querySelector(q); const card = $('ha-card'); const miss = ['start', 'end', 'enabled'].filter((k) => !s[c[k]]);
    $('.bad').hidden = !miss.length; $('.day').hidden = $('.two').hidden = miss.length > 0; if (miss.length) { $('.sn').hidden = $('.pe').hidden = $('.ho').hidden = true; $('.bad').textContent = `Es fehlt noch: ${miss.map((k) => ({ start: 'Helfer für „Geht an“', end: 'Helfer für „Geht aus“', enabled: 'Schalter der Zeitschaltuhr' })[k]).join(', ')}. Wähle ihn im Editor der Karte aus.`; $('.sub').textContent = 'Noch nicht eingerichtet'; return; }
    const t = this._times(); const on = s[c.enabled].state === 'on'; const dev = s[c.entity]; const lit = dev?.state === 'on'; const d = new Date(); const now = d.getHours() * 60 + d.getMinutes(); const inside = t.start < t.end ? now >= t.start && now < t.end : now >= t.start || now < t.end;
    const sun = this._sun(); if (this._draft && !this._on && (sun != null || rhSMin(s[c.start].state) === t.start) && rhSMin(s[c.end].state) === t.end) { this._draft = null; clearTimeout(this._w); }
    const sid = this._sunId(); const sn = $('.sn'); sn.hidden = !sid; sn.setAttribute('aria-checked', !!sid && s[sid].state === 'on'); const pid = this._extra('person'); const pe = $('.pe'); const pon = !!pid && s[pid].state === 'on'; pe.hidden = !pid; pe.setAttribute('aria-checked', pon); const hid = this._extra('hold'); $('.ho').hidden = !pon || !hid; if (pon && hid) { const v = this._holdNow(); const l = this._holdList(); $('.ho b').textContent = `${v} Min.`; $('[data-s="-1"]').disabled = v <= l[0]; $('[data-s="1"]').disabled = v >= l[l.length - 1]; }
    card.classList.toggle('sun', sun != null); $('[data-h=start]').hidden = $('[data-t=start]').hidden = sun != null; $('.tm span').textContent = sun != null ? 'Sonnenuntergang' : 'Geht an'; card.classList.toggle('on', on); card.classList.toggle('off', !on); card.classList.toggle('lit', on && lit); $('.sw').setAttribute('aria-checked', on);
    const next = inside ? t.end : t.start; const wait = (next - now + 1440) % 1440;
    $('.sub').textContent = !on ? 'Aus, geschaltet wird nur von Hand' : `Geht ${rhSIn(wait)} ${inside ? 'aus' : 'an'}${dev && !['on', 'off'].includes(dev.state) ? ' · Steckdose nicht erreichbar' : inside && dev && !lit ? ' · gerade aus' : !inside && lit ? ' · gerade an' : ''}`;
    const P = (m) => `${(m / 1440) * 100}%`; const segs = this.shadowRoot.querySelectorAll('.seg'); const parts = t.start < t.end ? [[t.start, t.end]] : [[t.start, 1440], [0, t.end]];
    segs.forEach((e, i) => { const p = parts[i]; e.hidden = !p || p[0] === p[1]; if (p) { e.style.left = P(p[0]); e.style.width = P(p[1] - p[0]); } }); $('.now').style.left = P(now);
    ['start', 'end'].forEach((k) => { const h = $(`[data-h=${k}]`); h.style.left = P(t[k]); h.setAttribute('aria-valuenow', t[k]); h.setAttribute('aria-valuetext', `${rhSTxt(t[k])} Uhr`); const i = $(`[data-t=${k}]`); i.previousElementSibling.textContent = `${k === 'start' && sun != null ? 'ca. ' : ''}${rhSTxt(t[k])}`; if (i.value !== rhSTxt(t[k]) && (this._on || this.shadowRoot.activeElement !== i)) i.value = rhSTxt(t[k]); });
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
rhDefine('rasphome-schedule', RasphomeSchedule, RH_SCH_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-schedule')) window.customCards.push({ type: 'rasphome-schedule', name: 'RaspHome Zeitschaltuhr', description: 'Stellt ein, wann ein Gerät an- und ausgeht.', preview: true });
console.info(`%c RASPHOME-ZEITSCHALTUHR %c ${RH_SCH_VERSION} `, 'background:#FFB547;color:#14161c', '');
