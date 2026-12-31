// RaspHome Wochenrückblick – Strom, Wetter, Wäsche und Termine einer Woche im Vergleich zur Woche davor
//   type: custom:rasphome-week
//   energy: [sensor.…_energy], price, temperature (draußen), rain (Regen gesamt), room_temperature, room_humidity, washer (Betriebszustand), calendars: [calendar.…], todos: [todo.…]
//   Optional: name, mode: auto | last | current (auto: Montag bis Donnerstag die letzte, ab Freitag die laufende Woche), animate
const RH_WEEK_VERSION = '1.0.0';
const rhWEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhWNum = (x, d = 1) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const RH_WD = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']; const RH_WDL = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
const rhWDay = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); const rhWMon = (d) => rhWDay(d, -((d.getDay() + 6) % 7));
const rhWNo = (mon) => { const t = rhWDay(mon, 3); const a = rhWMon(new Date(t.getFullYear(), 0, 4)); return 1 + Math.round((mon - a) / 6048e5); };
const rhWArr = (x) => (Array.isArray(x) ? x : x ? [x] : []);

class RasphomeWeek extends HTMLElement {
  setConfig(config) {
    if (!config) throw new Error('Einstellungen fehlen');
    this._config = { mode: 'auto', animate: true, ...config }; this._off = null; this._day = null;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => {
        const go = e.target.closest('[data-go]'); if (go) { this._off = Math.min(0, this._offset() + Number(go.dataset.go)); this._day = null; this._load(); return; }
        const d = e.target.closest('[data-d]'); if (d) { const n = Number(d.dataset.d); this._day = this._day === n ? null : n; this._draw(); }
      });
    }
    this._built = false; this._data = null; if (this._hass) this.hass = this._hass;
  }

  set hass(hass) { const first = !this._hass; this._hass = hass; if (!this._config) return; if (!this._built) this._build(); if (first || !this._data) this._load(); }
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => this._load(), 9e5); if (this._data && Date.now() - this._at > 9e5) this._load(); }
  disconnectedCallback() { clearInterval(this._t); }
  getCardSize() { return 9; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }

  // 0 = laufende Woche, -1 = letzte Woche …
  _offset() { if (this._off != null) return this._off; const m = this._config.mode; const d = (new Date().getDay() + 6) % 7; return m === 'last' ? -1 : m === 'current' ? 0 : d >= 4 ? 0 : -1; }

  async _stats(ids, start, end, period, types, units) {
    if (!ids.length) return {};
    try { return (await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: start.toISOString(), end_time: end.toISOString(), statistic_ids: ids, period, types, ...(units ? { units } : {}) })) || {}; } catch (e) { return {}; }
  }

  async _load() {
    if (!this._hass?.callWS) return; const off = this._offset(); const run = this._run = (this._run || 0) + 1; const c = this._config; const h = this._hass; const now = new Date();
    const mon = rhWDay(rhWMon(now), off * 7); const end = rhWDay(mon, 7); const pre = rhWDay(mon, -7); const live = off === 0; const till = live ? now : end; const past = Math.max(0, till - mon);
    this.shadowRoot.querySelector('ha-card')?.classList.add('load');
    const E = rhWArr(c.energy); const M = [c.temperature, c.room_temperature, c.room_humidity].filter(Boolean); const R = c.rain ? [c.rain] : [];
    const day = (t) => Math.floor((rhWDay(new Date(t), 0) - mon) / 864e5 + 0.5);
    const wash = async () => {
      if (!c.washer || now - end > 864e6 - 6048e5) return null; // die Aufzeichnung reicht üblicherweise nur 10 Tage zurück
      try { const r = await h.callWS({ type: 'history/history_during_period', start_time: mon.toISOString(), end_time: till.toISOString(), entity_ids: [c.washer], minimal_response: true, no_attributes: true, significant_changes_only: false }); const l = r?.[c.washer]; if (!l?.length) return null; const days = Array(7).fill(0); let prev = null; l.forEach((x) => { if (/^(finished|fertig)$/i.test(x.s) && prev && !/^(finished|fertig|unavailable|unknown)$/i.test(prev)) { const d = day((x.lu ?? x.lc) * 1000); if (d >= 0 && d < 7) days[d] += 1; } if (!/^(unavailable|unknown)$/i.test(x.s)) prev = x.s; }); return days; } catch (e) { return null; }
    };
    const cal = async () => { const ids = rhWArr(c.calendars); if (!ids.length || !h.callApi) return null; const all = await Promise.all(ids.map((id) => h.callApi('GET', `calendars/${id}?start=${encodeURIComponent(mon.toISOString())}&end=${encodeURIComponent(end.toISOString())}`).catch(() => null))); if (all.every((x) => !x)) return null; const seen = new Set(); return all.flat().filter((x) => { if (!x) return false; const k = `${x.summary}|${x.start?.dateTime || x.start?.date}`; if (seen.has(k)) return false; seen.add(k); return true; }).length; };
    const todo = async () => { const ids = rhWArr(c.todos); if (!ids.length) return null; let n = 0; let any = false; await Promise.all(ids.map(async (id) => { try { const r = await h.callWS({ type: 'todo/item/list', entity_id: id }); (r?.items || []).forEach((x) => { const t = x.completed && new Date(x.completed); if (t && !Number.isNaN(+t)) { any = true; if (t >= mon && t < end) n += 1; } }); } catch (e) { /* Liste nicht lesbar */ } })); return any ? n : null; };
    const [en, me, ra, wa, ca, td] = await Promise.all([this._stats(E, pre, till, 'hour', ['change'], { energy: 'kWh' }), this._stats(M, pre, till, 'day', ['min', 'max', 'mean']), this._stats(R, pre, till, 'day', ['change']), wash(), cal(), todo()]);
    if (run !== this._run) return;
    const cur = Array(7).fill(null); const old = Array(7).fill(null); let oldSame = 0; const dev = {};
    E.forEach((id) => (en[id] || []).forEach((x) => { const v = Math.max(0, x.change || 0); const t = +new Date(x.start); const d = day(t); if (d >= 0 && d < 7) { cur[d] = (cur[d] || 0) + v; dev[id] = (dev[id] || 0) + v; } else if (d < 0 && d >= -7) { old[d + 7] = (old[d + 7] || 0) + v; if (t - pre < past) oldSame += v; } }));
    const pick = (id) => { const w = Array(7).fill(null); const p = []; (me[id] || []).forEach((x) => { const d = day(x.start); if (d >= 0 && d < 7) w[d] = x; else if (d >= -7 && d < 0) p.push(x); }); return { w, p }; }; const mean = (l) => { const v = l.filter((x) => x?.mean != null).map((x) => x.mean); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
    const rain = [0, 0, false]; (ra[c.rain] || []).forEach((x) => { const d = day(x.start); const v = Math.max(0, x.change || 0); if (d >= 0 && d < 7) { rain[0] += v; rain[2] = true; } else if (d < 0) rain[1] += v; });
    const T = c.temperature ? pick(c.temperature) : null; const rt = c.room_temperature ? pick(c.room_temperature) : null; const rh = c.room_humidity ? pick(c.room_humidity) : null; const has = (l) => l.some((x) => x != null);
    this._at = Date.now(); this._data = { off, mon, end, live, cur: has(cur) ? cur : null, old: has(old) ? old : null, total: cur.reduce((a, b) => a + (b || 0), 0), oldSame, dev: Object.entries(dev).filter((x) => x[1] >= 0.005).sort((a, b) => b[1] - a[1]), temp: T && has(T.w) ? T.w : null, rain: rain[2] ? rain : null, rt: rt && [mean(rt.w), mean(rt.p)], rh: rh && [mean(rh.w), mean(rh.p)], wash: wa, cal: ca, todo: td, today: live ? (now.getDay() + 6) % 7 : -1 };
    this._draw(true);
  }

  _build() {
    this._built = true;
    this.shadowRoot.innerHTML = `<style>
      :host { display: block; container-type: inline-size; } ha-card { padding: 16px; border-radius: 24px; color: var(--primary-text-color); background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; } ha-icon { display: inline-flex; }
      button { font: inherit; color: inherit; border: none; background: none; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; } button:focus-visible { outline: 2px solid #7C9CFF; outline-offset: 2px; } .wrap { transition: opacity .3s; } .load .wrap { opacity: .45; }
      .hd { display: flex; align-items: center; gap: 6px; } .hd > div { flex: 1; min-width: 0; } .hd b { display: block; font-size: 18px; font-weight: 700; } .hd i { font-style: normal; font-size: 13px; opacity: .65; } .hd button { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; background: rgba(255,255,255,.07); } .hd button[disabled] { opacity: .3; cursor: default; }
      .big { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px 12px; margin-top: 18px; } .big b { font-size: 32px; line-height: 1.1; font-weight: 700; letter-spacing: -.8px; font-variant-numeric: tabular-nums; } .big b small { font-size: 16px; font-weight: 500; opacity: .65; letter-spacing: 0; margin-left: 4px; } .big span { font-size: 14px; opacity: .7; } .dl { display: inline-flex; align-items: center; gap: 4px; margin-top: 6px; font-size: 14px; font-weight: 600; --mdc-icon-size: 18px; } .dl.g { color: #4ADE80; } .dl.r { color: #FFB547; } .dl.n { opacity: .7; }
      .ch { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; margin-top: 14px; } .ch button { display: flex; flex-direction: column; align-items: center; gap: 7px; font-size: 12.5px; } .ch .co { position: relative; width: 100%; height: 104px; } .ch .co i { position: absolute; left: 50%; bottom: 0; border-radius: 8px; transform: translateX(-50%); } .ch .p { width: 100%; max-width: 38px; background: rgba(255,255,255,.09); } .ch .c { width: 62%; max-width: 24px; background: linear-gradient(180deg, #8FB0FF, #5B7BEA); transform-origin: bottom; animation: grow .8s cubic-bezier(.2,.9,.3,1) both; animation-delay: calc(var(--n) * 55ms); } .ch .to { font-weight: 700; } .ch span { opacity: .65; } .ch .to span, .ch .on span { opacity: 1; } .ch .on .c { background: linear-gradient(180deg, #FFD08A, #FFB547); } .ch .dim .c { opacity: .45; }
      .leg { display: flex; gap: 14px; margin-top: 10px; font-size: 12px; opacity: .65; } .leg i { display: inline-block; width: 9px; height: 9px; border-radius: 3px; margin-right: 6px; background: #7C9CFF; } .leg i.o { background: rgba(255,255,255,.22); }
      .sec { margin-top: 18px; padding-top: 16px; border-top: 1px solid rgba(255,255,255,.10); } .sec h4 { margin: 0 0 11px; font-size: 14px; font-weight: 600; } .dv { display: grid; grid-template-columns: 1fr auto; gap: 5px 10px; margin-top: 10px; font-size: 14px; } .dv span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .dv em { font-style: normal; font-variant-numeric: tabular-nums; opacity: .75; } .dv u { grid-column: 1 / -1; height: 6px; border-radius: 3px; background: rgba(255,255,255,.09); overflow: hidden; } .dv u i { display: block; height: 100%; border-radius: 3px; background: #7C9CFF; transform-origin: left; animation: wide .9s cubic-bezier(.2,.9,.3,1) both; }
      .wx { display: grid; grid-template-columns: repeat(7, 1fr); gap: 6px; text-align: center; font-size: 12.5px; font-variant-numeric: tabular-nums; } .wx .tr { position: relative; height: 66px; margin: 5px 0; } .wx .tr i { position: absolute; left: 50%; width: 9px; margin-left: -4.5px; border-radius: 5px; animation: fade .7s ease both; animation-delay: calc(var(--n) * 55ms); } .wx .lo { opacity: .6; } .wx .d { opacity: .65; } .wx .hot b { color: #FFB547; } .wx b { font-weight: 600; }
      .tl { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 18px; } .tl > div { padding: 13px 14px; border-radius: 18px; background: rgba(255,255,255,.06); min-width: 0; } .tl > div:last-child:nth-child(odd) { grid-column: 1 / -1; } .tl p { margin: 0 0 5px; font-size: 13px; opacity: .7; display: flex; align-items: center; gap: 6px; --mdc-icon-size: 17px; } .tl b { font-size: 20px; font-weight: 700; font-variant-numeric: tabular-nums; } .tl b small { font-size: 13px; font-weight: 500; opacity: .65; } .tl i { display: block; margin-top: 3px; font-style: normal; font-size: 12.5px; line-height: 1.35; opacity: .65; }
      .empty { padding: 26px 8px; text-align: center; font-size: 14px; opacity: .7; } .calm *, .still * { animation: none !important; } @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
      @keyframes grow { from { scale: 1 0; } } @keyframes wide { from { transform: scaleX(0); } } @keyframes fade { from { opacity: 0; } }
    </style><ha-card class="load ${this._config.animate ? '' : 'still'}"><div class="wrap"><div class="empty">Woche wird geladen …</div></div></ha-card>`;
  }

  _draw(fresh) {
    const D = this._data; if (!D) return; const c = this._config; const h = this._hass; const f = (d) => `${d.getDate()}.${d.getMonth() + 1}.`; const last = rhWDay(D.end, -1); const out = [];
    const btn = (n, ic, l, off) => `<button data-go="${n}" aria-label="${l}" ${off ? 'disabled' : ''}><ha-icon icon="mdi:chevron-${ic}"></ha-icon></button>`;
    out.push(`<div class="hd"><div><b>${rhWEsc(c.name || 'Wochenrückblick')}</b><i>${D.live ? 'Diese Woche' : D.off === -1 ? 'Letzte Woche' : `KW ${rhWNo(D.mon)}`} · ${f(D.mon)} bis ${f(last)}</i></div>${btn(-1, 'left', 'Woche zurück')}${btn(1, 'right', 'Woche vor', D.live)}</div>`);
    const price = c.price != null && c.price !== '' ? (Number.isNaN(Number(c.price)) ? parseFloat(h.states[c.price]?.state) : Number(c.price)) : NaN; const kwh = (x) => rhWNum(x, x < 10 ? 2 : 1);
    if (D.cur) {
      const s = this._day; const v = s == null ? D.total : D.cur[s] || 0; const o = s == null ? D.oldSame : D.old?.[s]; const partial = s != null && s === D.today; const max = Math.max(0.01, ...D.cur.map((x) => x || 0), ...(D.old || []).map((x) => x || 0)); let dl = '';
      if (o > 0.02 && !partial) { const p = Math.round((v / o - 1) * 100); const than = s == null ? (D.live ? 'als letzte Woche zur gleichen Zeit' : 'als in der Woche davor') : `als am ${RH_WDL[s]} davor`; dl = Math.abs(p) < 3 ? `<div class="dl n"><ha-icon icon="mdi:equal"></ha-icon>etwa so viel ${than.replace(/^als/, 'wie')}</div>` : `<div class="dl ${p < 0 ? 'g' : 'r'}"><ha-icon icon="mdi:arrow-${p < 0 ? 'down' : 'up'}"></ha-icon>${Math.abs(p)} % ${p < 0 ? 'weniger' : 'mehr'} ${than}</div>`; }
      out.push(`<div class="big"><b>${kwh(v)}<small>kWh</small></b><span>${s == null ? 'Strom' : `am ${RH_WDL[s]}`}${Number.isNaN(price) ? '' : `, ${rhWNum(v * price, 2)} €`}</span></div>${dl}<div class="ch">${RH_WD.map((d, i) => `<button data-d="${i}" class="${i === D.today ? 'to' : ''} ${s === i ? 'on' : s != null ? 'dim' : ''}" aria-label="${RH_WDL[i]}: ${kwh(D.cur[i] || 0)} kWh"><div class="co">${D.old ? `<i class="p" style="height:${(((D.old[i] || 0) / max) * 100).toFixed(1)}%"></i>` : ''}<i class="c" style="--n:${i};height:${(((D.cur[i] || 0) / max) * 100).toFixed(1)}%"></i></div><span>${d}</span></button>`).join('')}</div>${D.old ? `<div class="leg"><span><i></i>${D.live ? 'Diese Woche' : D.off === -1 ? 'Letzte Woche' : 'Gewählte Woche'}</span><span><i class="o"></i>Woche davor</span></div>` : ''}`);
      const nm = (id) => (h.states[id]?.attributes.friendly_name || id).replace(/\s*(Energie|Energy)\s*$/i, '').replace(/_/g, ' '); if (D.dev.length > 1) out.push(`<div class="sec"><h4>Das hat am meisten verbraucht</h4>${D.dev.slice(0, 4).map(([id, x]) => `<div class="dv"><span>${rhWEsc(nm(id))}</span><em>${kwh(x)} kWh${Number.isNaN(price) ? '' : `, ${rhWNum(x * price, 2)} €`}</em><u><i style="width:${((x / D.dev[0][1]) * 100).toFixed(0)}%"></i></u></div>`).join('')}</div>`);
    }
    if (D.temp) {
      const W = D.temp; const hi = Math.max(...W.filter(Boolean).map((x) => x.max)); const lo = Math.min(...W.filter(Boolean).map((x) => x.min)); const sp = Math.max(4, hi - lo); const col = (t) => (t < 0 ? '#8FB8FF' : t < 8 ? '#6CC4FF' : t < 16 ? '#5EDCA8' : t < 24 ? '#FFD05C' : '#FF8A5C'); const best = W.findIndex((x) => x && x.max === hi); const cold = W.findIndex((x) => x && x.min === lo);
      out.push(`<div class="sec"><h4>${RH_WDL[best]} war mit ${rhWNum(hi)} °C am wärmsten${cold === best ? '' : `, ${RH_WDL[cold]} am kältesten`}</h4><div class="wx">${RH_WD.map((d, i) => { const x = W[i]; return `<div class="${i === best ? 'hot' : ''}"><b>${x ? `${Math.round(x.max)}°` : '–'}</b><div class="tr">${x ? `<i style="--n:${i};top:${(((hi - x.max) / sp) * 100).toFixed(0)}%;bottom:${(100 - ((hi - x.min) / sp) * 100).toFixed(0)}%;min-height:9px;background:linear-gradient(180deg,${col(x.max)},${col(x.min)})"></i>` : ''}</div><div class="lo">${x ? `${Math.round(x.min)}°` : ''}</div><div class="d">${d}</div></div>`; }).join('')}</div></div>`);
    }
    const t = []; const tile = (ic, l, v, x) => t.push(`<div><p><ha-icon icon="${ic}"></ha-icon>${l}</p><b>${v}</b>${x ? `<i>${x}</i>` : ''}</div>`);
    if (D.rain) tile('mdi:weather-rainy', 'Regen', `${rhWNum(D.rain[0])} <small>mm</small>`, D.rain[0] < 0.2 ? 'Die Woche blieb trocken' : `davor ${rhWNum(D.rain[1])} mm`);
    if (D.wash) { const n = D.wash.reduce((a, b) => a + b, 0); const ds = D.wash.map((x, i) => (x ? RH_WD[i] : '')).filter(Boolean); tile('mdi:washing-machine', 'Wäsche', `${n} <small>${n === 1 ? 'Waschgang' : 'Waschgänge'}</small>`, ds.length ? `am ${ds.join(', ')}` : ''); }
    if (D.cal != null) tile('mdi:calendar-check', 'Termine', D.cal, D.live ? 'in der ganzen Woche' : '');
    if (D.todo != null) tile('mdi:check-circle-outline', 'Aufgaben', `${D.todo} <small>erledigt</small>`, '');
    if (D.rt?.[0] != null) tile('mdi:home-thermometer-outline', 'Im Zimmer', `${rhWNum(D.rt[0])} <small>°C</small>`, `im Schnitt${D.rh?.[0] != null ? `, ${Math.round(D.rh[0])} % Feuchtigkeit` : ''}`);
    if (t.length) out.push(`<div class="tl">${t.join('')}</div>`);
    if (out.length === 1) out.push(`<div class="empty">${rhWArr(c.energy).length || c.temperature ? 'Für diese Woche sind keine Aufzeichnungen mehr da.' : 'Bitte im Editor auswählen, was in den Rückblick soll.'}</div>`);
    const card = this.shadowRoot.querySelector('ha-card'); card.classList.remove('load'); const w = this.shadowRoot.querySelector('.wrap'); w.classList.toggle('calm', !fresh || this._shown === D.off); if (fresh) this._shown = D.off; w.innerHTML = out.join('');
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
rhDefine('rasphome-week', RasphomeWeek, RH_WEEK_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-week')) window.customCards.push({ type: 'rasphome-week', name: 'RaspHome Wochenrückblick', description: 'Strom, Wetter, Wäsche und Termine einer Woche im Vergleich.', preview: true });
console.info(`%c RASPHOME-WEEK %c ${RH_WEEK_VERSION} `, 'background:#7C9CFF;color:#14161c', '');
