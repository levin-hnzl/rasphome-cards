// RaspHome Lüften – sagt, ob Lüften gerade etwas bringt und wie lange
//   type: custom:rasphome-vent
//   rooms: [{ name, temperature, humidity, window, max }]   (window optional, max = Feuchte in %, ab der gelüftet werden soll)
//   out_temperature, out_humidity                           Optional: name, minutes (0 = nach Außentemperatur), animate
const RH_VENT_VERSION = '1.0.1';
const rhVEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhVNum = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
// Sättigungsdampfdruck (Magnus), Wasser in der Luft in g/m³ und wie feucht Außenluft wird, wenn sie sich drinnen erwärmt
const rhVSat = (t) => 6.112 * Math.exp((17.62 * t) / (243.12 + t));
const rhVAbs = (t, h) => (216.7 * rhVSat(t) * (h / 100)) / (273.15 + t);
const rhVAfter = (to, ho, ti) => Math.min(100, (rhVSat(to) * ho) / rhVSat(ti));
// Übliche Richtwerte fürs Stoßlüften: je kälter draußen, desto schneller ist die Luft getauscht
const rhVMin = (to) => (to < 5 ? 5 : to < 10 ? 10 : to < 15 ? 15 : to < 20 ? 20 : 30);

class RasphomeVent extends HTMLElement {
  setConfig(config) {
    if (!config) throw new Error('Einstellungen fehlen');
    this._config = { minutes: 0, animate: true, rooms: [], ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => {
        const r = e.target.closest('[data-r]'); if (r) { this._pick = Number(r.dataset.r); this._update(); return; }
        const id = e.target.closest('[data-e]')?.dataset.e; if (id) this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } }));
      });
    }
    this._built = false; this._part = {}; this._start = {}; if (this._hass) this.hass = this._hass;
  }

  set hass(hass) { this._hass = hass; if (!this._config) return; if (!this._built) this._build(); this._update(); }
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => this._update(), 5000); }
  disconnectedCallback() { clearInterval(this._t); }
  getCardSize() { return 5; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }

  _num(id) { const v = parseFloat(this._hass.states[id]?.state); return Number.isNaN(v) ? null : v; }

  // Bewertung eines Raums: Text, Farbe, Dringlichkeit und Zeiten
  _judge(r) {
    const s = this._hass.states; const c = this._config; const ti = this._num(r.temperature); const hi = this._num(r.humidity); const to = this._num(c.out_temperature); const ho = this._num(c.out_humidity);
    const w = s[r.window]; const known = w && ['on', 'off'].includes(w.state); const open = known && w.state === 'on'; const max = Number(r.max) || 60;
    if ([ti, hi, to, ho].some((x) => x == null)) return { bad: true, rank: -1, color: '#9AA4B2', head: 'Keine Messwerte', text: 'Mindestens ein Sensor meldet gerade nichts.', open };
    const ai = rhVAbs(ti, hi); const ao = rhVAbs(to, ho); const dry = ai - ao; const after = rhVAfter(to, ho, ti); const need = Number(c.minutes) || rhVMin(to); const base = { ti, hi, to, ho, ai, ao, dry, after, need, open, max, known };
    const helps = dry >= 1; const mild = to >= 17 && to <= ti + 1; const B = '#4FC3FF'; const G = '#4ADE80'; const O = '#FFB547'; const R = '#FF6B70';
    if (open) {
      const gone = Math.max(0, (Date.now() - new Date(w.last_changed)) / 6e4); const left = Math.ceil(need - gone); const run = { ...base, gone, left, pct: Math.min(100, (gone / need) * 100) };
      if (dry < -0.5 && !(ti >= 25 && to < ti - 2)) return { ...run, rank: 3, color: O, head: 'Fenster schließen', text: 'Draußen ist die Luft gerade feuchter als drinnen.', late: true };
      if (left > 0) return { ...run, rank: 1, color: B, head: `Noch ${left} ${left === 1 ? 'Minute' : 'Minuten'}`, text: 'Dann ist die Luft einmal getauscht.' };
      if (mild) return { ...run, rank: 0, color: G, head: 'Kann offen bleiben', text: 'Draußen ist es mild, es kühlt kaum aus.' };
      if (hi > max && helps && gone < need * 2) return { ...run, rank: 1, color: B, head: 'Noch kurz offen lassen', text: `Es sind noch ${Math.round(hi)} % Feuchtigkeit im Raum.` };
      return { ...run, rank: 4, color: O, head: 'Fenster schließen', text: 'Die Luft ist getauscht, jetzt kühlt nur noch der Raum aus.', late: true };
    }
    if (hi >= max && helps) { const hard = hi >= max + 10; return { ...base, rank: hard ? 3 : 2, color: hard ? R : B, call: true, head: hard ? 'Dringend lüften' : 'Jetzt lüften', text: `${need} Minuten Fenster ganz auf reichen.` }; }
    if (hi >= max) return { ...base, rank: 1, color: O, head: 'Lieber noch warten', text: 'Draußen ist die Luft kaum trockener, Lüften hilft gerade nicht.' };
    if (ti >= 25 && to < ti - 2) return { ...base, rank: 2, color: B, call: true, head: 'Lüften kühlt', text: `Draußen sind es ${rhVNum(ti - to)} °C weniger.` };
    if (hi < 40) return { ...base, rank: 0, color: O, head: 'Eher trocken', text: helps ? 'Wenn, dann nur kurz lüften, sonst wird es noch trockener.' : 'Lüften bringt gerade etwas Feuchtigkeit herein.' };
    return { ...base, rank: 0, color: G, head: 'Alles gut', text: 'Die Luftfeuchtigkeit passt, Lüften ist nicht nötig.' };
  }

  _ago(m) { return m < 60 ? `${Math.max(1, Math.round(m))} Min.` : m < 2880 ? `${Math.round(m / 60)} Std.` : `${Math.round(m / 1440)} Tagen`; }

  // Feuchtigkeit beim Öffnen des Fensters, für „schon 9 % weniger“
  async _since(r, j) {
    const w = this._hass.states[r.window]; const key = `${r.humidity}|${w?.last_changed}`; if (!j.open || this._start[key] !== undefined || !this._hass.callWS) return this._start[key];
    this._start[key] = null; const t = new Date(w.last_changed).getTime(); if (Date.now() - t > 864e5) return null;
    try { const x = await this._hass.callWS({ type: 'history/history_during_period', start_time: new Date(t).toISOString(), end_time: new Date(t + 6e4).toISOString(), entity_ids: [r.humidity], minimal_response: true, no_attributes: true }); const v = parseFloat(x?.[r.humidity]?.[0]?.s); if (!Number.isNaN(v)) { this._start[key] = v; this._update(); } } catch (e) { /* dann ohne Vergleich */ }
    return this._start[key];
  }

  _put(k, html) { if (this._part[k] !== html) { this._part[k] = html; this.shadowRoot.querySelector(`[data-s=${k}]`).innerHTML = html; } }

  _build() {
    this._built = true; const c = this._config; const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join(''); const r = (i, k) => { const x = Math.sin(i * 91.7 + k * 217.3) * 43758.5453; return x - Math.floor(x); };
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; } ha-card { padding: 16px; border-radius: 24px; color: var(--primary-text-color); background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; overflow: hidden; --c: #4ADE80; }
      button { font: inherit; color: inherit; border: none; background: none; padding: 0; cursor: pointer; text-align: left; -webkit-tap-highlight-color: transparent; } button:focus-visible { outline: 2px solid var(--c); outline-offset: 2px; }
      .rooms { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; } .rooms:empty { display: none; } .rooms button { flex: 1 1 auto; min-width: 0; min-height: 44px; padding: 0 12px; border-radius: 16px; display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 600; background: rgba(255,255,255,0.06); transition: background .3s; } .rooms button.on { background: rgba(255,255,255,0.15); }
      .rooms i { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--k); transition: background .6s; } .rooms .hot i { animation: ping 2s ease-out infinite; } .rooms span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .rooms em { flex: none; white-space: nowrap; margin-left: auto; font-style: normal; font-weight: 500; opacity: .6; font-variant-numeric: tabular-nums; }
      .top { display: grid; grid-template-columns: 128px 1fr; gap: 18px; align-items: center; } .sc { position: relative; height: 136px; perspective: 520px; }
      .sky { position: absolute; left: 8px; top: 4px; width: 104px; height: 116px; border-radius: 8px; overflow: hidden; background: linear-gradient(180deg, #4d95e0, #b6dcfa); } .night .sky { background: linear-gradient(180deg, #0c1530, #2b3a6c); }
      .orb { position: absolute; right: 16px; top: 16px; width: 20px; height: 20px; border-radius: 50%; background: #FFD75E; box-shadow: 0 0 18px rgba(255,215,94,.8); } .night .orb { background: #E8EEFA; box-shadow: 0 0 12px rgba(232,238,250,.45); } .hill { position: absolute; left: -10px; right: -10px; bottom: -22px; height: 52px; border-radius: 50%; background: #5a9a58; } .night .hill { background: #1c3040; }
      .fr { position: absolute; left: 8px; top: 4px; width: 104px; height: 116px; border-radius: 8px; box-shadow: 0 0 0 6px #EDE7DC, 0 8px 20px 4px rgba(0,0,0,.35); } .sill { position: absolute; left: -4px; top: 124px; width: 128px; height: 9px; border-radius: 4px; background: #D9D1C2; box-shadow: 0 5px 10px rgba(0,0,0,.3); } .night .fr { box-shadow: 0 0 0 6px #B9B4AA, 0 8px 20px 4px rgba(0,0,0,.35); } .night .sill { background: #A29D93; }
      .sash { position: absolute; top: 4px; width: 52px; height: 116px; box-sizing: border-box; border: 5px solid #F6F1E8; background: linear-gradient(125deg, rgba(255,255,255,.34), rgba(255,255,255,.05) 45%, rgba(255,255,255,.16)); transition: transform 1.4s cubic-bezier(.4,.1,.2,1); } .night .sash { border-color: #C4BFB5; } .sl { left: 8px; transform-origin: left; border-radius: 8px 0 0 8px; } .sr { left: 60px; transform-origin: right; border-radius: 0 8px 8px 0; } .open .sl { transform: rotateY(-62deg); } .open .sr { transform: rotateY(62deg); }
      .sr::after { content: ''; position: absolute; left: -4px; top: 48px; width: 4px; height: 15px; border-radius: 2px; background: #8d8577; } .call .sr::after { background: var(--c); animation: knob 1.6s ease-in-out infinite; }
      .dr { position: absolute; width: 5px; height: 6px; border-radius: 50% 50% 50% 50% / 62% 62% 38% 38%; background: rgba(214,238,255,.92); opacity: 0; transition: opacity 1s; } .wet .dr { opacity: 1; animation: drop 7s ease-in infinite; } .open .dr { opacity: 0; animation: none; }
      .air { position: absolute; left: 0; top: 0; width: 100%; height: 100%; overflow: visible; opacity: 0; transition: opacity 1s; pointer-events: none; } .open .air { opacity: 1; } .air path { fill: none; stroke-width: 3; stroke-linecap: round; stroke-dasharray: 16 84; animation: air 2.8s linear infinite; } .in { stroke: #8FD4FF; } .ou { stroke: #FFB08A; animation-direction: reverse !important; }
      .h { font-size: 21px; line-height: 1.2; font-weight: 700; letter-spacing: -.2px; color: var(--c); transition: color .6s; } .x { margin-top: 5px; font-size: 14px; line-height: 1.4; opacity: .78; } .bar { height: 7px; margin-top: 12px; border-radius: 4px; background: rgba(255,255,255,.13); overflow: hidden; } .bar i { display: block; height: 100%; border-radius: 4px; background: var(--c); transition: width 1s linear, background .6s; } .gone { margin-top: 6px; font-size: 12.5px; opacity: .65; } .bx:empty { display: none; }
      .cmp { margin-top: 16px; display: grid; gap: 10px; } .cmp button { display: grid; grid-template-columns: 62px 1fr 92px; gap: 10px; align-items: center; width: 100%; min-height: 26px; font-size: 13.5px; } .cmp .l { opacity: .7; } .tube { height: 12px; border-radius: 6px; background: rgba(255,255,255,.09); overflow: hidden; } .tube i { display: block; height: 100%; border-radius: 6px; background: linear-gradient(90deg, #3E8BE8, #7FD4FF); transition: width 1.2s cubic-bezier(.3,.8,.3,1); } .cmp .v { font-weight: 600; font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; } .cmp .v small { font-weight: 400; opacity: .6; font-size: 12px; }
      .res { margin-top: 13px; padding-top: 12px; border-top: 1px solid rgba(255,255,255,.10); font-size: 13.5px; display: flex; justify-content: space-between; gap: 10px; } .res span { opacity: .7; } .res b { white-space: nowrap; }
      .empty { padding: 18px 4px; font-size: 14px; opacity: .75; text-align: center; } .still *, .still *::after { animation: none !important; }
      @media (prefers-reduced-motion: reduce) { *, *::after { animation: none !important; } }
      @keyframes ping { 0% { box-shadow: 0 0 0 0 color-mix(in srgb, var(--k) 70%, transparent); } 70%, 100% { box-shadow: 0 0 0 9px transparent; } } @keyframes knob { 50% { transform: scale(1.7, 1.15); box-shadow: 0 0 10px var(--c); } } @keyframes air { from { stroke-dashoffset: 100; } to { stroke-dashoffset: 0; } } @keyframes drop { 0%, 55% { transform: none; } 92% { transform: translateY(34px) scaleY(1.5); opacity: .9; } 100% { transform: translateY(40px); opacity: 0; } }
    </style><ha-card class="${c.animate ? '' : 'still'}"><div class="rooms" data-s="rooms"></div><div class="top"><div class="sc" aria-hidden="true"><div class="sky"><div class="orb"></div><div class="hill"></div></div><div class="fr"></div><div class="sash sl">${many(5, (i) => `<i class="dr" style="left:${(6 + r(i, 1) * 26).toFixed(0)}px;top:${(12 + r(i, 2) * 52).toFixed(0)}px;animation-delay:-${(r(i, 3) * 7).toFixed(1)}s"></i>`)}</div><div class="sash sr">${many(5, (i) => `<i class="dr" style="left:${(6 + r(i, 4) * 26).toFixed(0)}px;top:${(12 + r(i, 5) * 52).toFixed(0)}px;animation-delay:-${(r(i, 6) * 7).toFixed(1)}s"></i>`)}</div><div class="sill"></div>
      <svg class="air" viewBox="0 0 128 136"><path class="ou" pathLength="100" d="M60 26 Q92 10 126 26"></path><path class="ou" pathLength="100" style="animation-delay:-1.3s" d="M58 44 Q92 30 130 46"></path><path class="in" pathLength="100" style="animation-delay:-.6s" d="M56 84 Q90 74 130 92"></path><path class="in" pathLength="100" style="animation-delay:-1.9s" d="M58 102 Q92 96 124 112"></path></svg></div><div><div class="h" data-s="h"></div><div class="x" data-s="x"></div><div class="bx" data-s="bx"></div></div></div><div class="cmp" data-s="cmp"></div><div data-s="res"></div></ha-card>`;
  }

  _update() {
    const h = this._hass; const c = this._config; if (!h || !this._built) return; const rooms = (c.rooms || []).filter((r) => r?.temperature && r?.humidity);
    const card = this.shadowRoot.querySelector('ha-card'); const top = this.shadowRoot.querySelector('.top'); const ok = rooms.length && c.out_temperature && c.out_humidity; top.style.display = ok ? '' : 'none';
    if (!ok) { this._put('rooms', ''); this._put('cmp', ''); this._put('res', '<div class="empty">Bitte im Editor einen Raum und die Sensoren für draußen auswählen.</div>'); return; }
    const J = rooms.map((r) => this._judge(r)); const name = (r) => r.name || h.states[r.temperature]?.attributes.friendly_name || 'Raum';
    // Ohne eigene Wahl zeigt die Karte den Raum, der gerade am dringendsten ist
    const n = this._pick != null && rooms[this._pick] ? this._pick : J.reduce((a, j, i) => (j.rank > J[a].rank ? i : a), 0); const r = rooms[n]; const j = J[n];
    this._put('rooms', rooms.length > 1 ? rooms.map((x, i) => `<button data-r="${i}" class="${i === n ? 'on' : ''} ${J[i].rank >= 2 ? 'hot' : ''}" style="--k:${J[i].color}" aria-pressed="${i === n}"><i></i><span>${rhVEsc(name(x))}</span><em>${J[i].hi == null ? '–' : `${Math.round(J[i].hi)} %`}</em></button>`).join('') : '');
    card.style.setProperty('--c', j.color); const sun = h.states['sun.sun']; const sc = this.shadowRoot.querySelector('.sc'); sc.classList.toggle('night', sun?.state === 'below_horizon'); sc.classList.toggle('open', !!j.open); sc.classList.toggle('call', !!j.call); sc.classList.toggle('wet', !j.bad && j.hi >= j.max);
    this._put('h', rhVEsc(rooms.length > 1 ? j.head : `${j.head}`)); this._put('x', rhVEsc(j.text)); this._since(r, j); const was = this._start[`${r.humidity}|${h.states[r.window]?.last_changed}`]; const less = was != null && j.hi != null ? Math.round(was - j.hi) : 0;
    if (j.open && !j.bad) { if (!this.shadowRoot.querySelector('.bar')) this._put('bx', '<div class="bar"><i style="width:0"></i></div><div class="gone"></div>'); this.shadowRoot.querySelector('.bar i').style.width = `${j.pct.toFixed(1)}%`; this.shadowRoot.querySelector('.gone').textContent = `Offen seit ${this._ago(j.gone)}${less > 0 ? `, schon ${less} % weniger` : ''}`; } else this._put('bx', '');
    if (j.bad) { this._put('cmp', ''); this._put('res', ''); return; }
    const m = Math.max(12, j.ai, j.ao) * 1.08; const line = (l, a, t, rh, e) => `<button data-e="${rhVEsc(e)}"><span class="l">${l}</span><span class="tube"><i style="width:${((a / m) * 100).toFixed(0)}%"></i></span><span class="v">${rhVNum(a)} g/m³<br><small>${rhVNum(t)} °C, ${Math.round(rh)} %</small></span></button>`;
    this._put('cmp', line('Drinnen', j.ai, j.ti, j.hi, r.humidity) + line('Draußen', j.ao, j.to, j.ho, c.out_humidity));
    this._put('res', `<div class="res"><span>Feuchtigkeit nach dem Lüften</span><b>${j.dry < 0.3 ? 'kaum anders' : `bis zu ${Math.round(j.after)} %`}</b></div>`);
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
rhDefine('rasphome-vent', RasphomeVent, RH_VENT_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-vent')) window.customCards.push({ type: 'rasphome-vent', name: 'RaspHome Lüften', description: 'Sagt, ob Lüften gerade etwas bringt und wie lange.', preview: true });
console.info(`%c RASPHOME-VENT %c ${RH_VENT_VERSION} `, 'background:#4FC3FF;color:#14161c', '');
