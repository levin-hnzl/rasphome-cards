/* RaspHome Bahn – Kern (v1.8.1), wird von rh-bahn-loader.js immer frisch geladen.
 *
 * custom:rh-bahn-occupancy    Auslastung der nächsten Züge als Zug-Grafik
 *   entity, walk_minutes, count (Std. 3), cars (Std. 5), line_colors
 * custom:rh-bahn-departures   Abfahrtsliste; Antippen zeigt Meldungen + Laufweg
 *   entity, title, max, walk_minutes, directions, auto_direction, line_colors
 *   remember: zuletzt gewählte Richtung merken (an), sonst gilt beim Öffnen wieder die Uhrzeit
 *   directions: name, via, drive (left/right: so fährt der kleine Zug; ohne Angabe die erste nach links)
 * custom:rh-bahn-weather      Wetter für den Fußweg
 *   entity (weather.*), temperature_entity
 * Alle: animate: false schaltet die Animationen aus
 */
const RT_VERSION = '1.8.1';
const RT_WET = ['rainy', 'pouring', 'snowy', 'snowy-rainy', 'hail', 'lightning', 'lightning-rainy'];
const RT_ICONS = {
  'clear-night': 'mdi:weather-night', cloudy: 'mdi:weather-cloudy', exceptional: 'mdi:alert-circle-outline',
  fog: 'mdi:weather-fog', hail: 'mdi:weather-hail', lightning: 'mdi:weather-lightning',
  'lightning-rainy': 'mdi:weather-lightning-rainy', partlycloudy: 'mdi:weather-partly-cloudy',
  pouring: 'mdi:weather-pouring', rainy: 'mdi:weather-rainy', snowy: 'mdi:weather-snowy',
  'snowy-rainy': 'mdi:weather-snowy-rainy', sunny: 'mdi:weather-sunny', windy: 'mdi:weather-windy',
  'windy-variant': 'mdi:weather-windy-variant',
};
const RT_COND = {
  'clear-night': 'Klar', cloudy: 'Bewölkt', exceptional: 'Unwetter', fog: 'Nebel', hail: 'Hagel',
  lightning: 'Gewitter', 'lightning-rainy': 'Gewitter mit Regen', partlycloudy: 'Teils bewölkt',
  pouring: 'Starkregen', rainy: 'Regen', snowy: 'Schnee', 'snowy-rainy': 'Schneeregen', sunny: 'Sonnig',
  windy: 'Windig', 'windy-variant': 'Windig',
};
const RT_OCC = {
  1: { t: 'Wenig besetzt', s: 'Viele freie Sitzplätze', c: '#34C759' },
  2: { t: 'Mäßig besetzt', s: 'Noch genug Sitzplätze frei', c: '#FFD60A' },
  3: { t: 'Stark besetzt', s: 'Sitzplätze werden knapp', c: '#FF9F43' },
  4: { t: 'Sehr voll', s: 'Eventuell nur Stehplätze', c: '#FF5A5F' },
};

/* ---------- Helfer ---------- */
function rtEsc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function rtHm(ms) { return new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }); }
function rtNum(x) { return String(x).replace('.', ','); }
function rtLine(train) { const p = String(train || '').trim().split(/\s+/); return p.length > 1 ? p[p.length - 1] : (p[0] || ''); }
function rtLineColor(line, custom) {
  if (custom && custom[line]) return custom[line];
  const l = String(line).toUpperCase();
  if (l.startsWith('ICE') || l.startsWith('IC') || l.startsWith('EC')) return '#F5F5F5';
  if (l.startsWith('RE')) return '#E30613';
  if (l.startsWith('RB')) return '#7C9CFF';
  if (l.startsWith('S')) return '#34C759';
  if (l.startsWith('U')) return '#1E88E5';
  return '#9E9E9E';
}
function rtBadge(d, custom) {
  const line = rtLine(d.train);
  const c = rtLineColor(line, custom);
  return `<span class="badge" style="background:${c};color:${c === '#F5F5F5' ? '#111' : '#fff'}">${rtEsc(line)}</span>`;
}
function rtMsgText(m) { if (!m) return ''; if (typeof m === 'string') return m; return m.text || m.message || m.msg || ''; }
function rtMsgTime(m) {
  if (!m || typeof m !== 'object') return null;
  const v = m.timestamp != null ? m.timestamp : (m.time != null ? m.time : m.date);
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v < 1e12 ? v * 1000 : v;
  const t = Date.parse(v);
  return isNaN(t) ? null : t;
}
function rtMsgIcon(text) {
  const t = String(text).toLowerCase();
  if (/bau/.test(t)) return 'mdi:hard-hat';
  if (/bereitstellung|verspät|wartezeit|anschluss/.test(t)) return 'mdi:clock-alert-outline';
  if (/ausfall|fällt|entfällt/.test(t)) return 'mdi:cancel';
  if (/störung|defekt|reparatur|technisch|weiche|signal|stellwerk/.test(t)) return 'mdi:wrench-outline';
  if (/wetter|sturm|unwetter|schnee|eis|hitze/.test(t)) return 'mdi:weather-lightning-rainy';
  if (/polizei|notarzt|person|einsatz/.test(t)) return 'mdi:alert-outline';
  if (/ersatz|bus/.test(t)) return 'mdi:bus';
  return 'mdi:information-outline';
}
function rtAfter(dep, station) {
  const r = (dep.route_details || []).map((x) => (x && x.name) || '');
  const i = r.findIndex((n) => n === station || n.startsWith(station));
  return i >= 0 ? r.slice(i + 1) : r;
}
function rtDirection(dep, station, dirs) {
  const after = rtAfter(dep, station);
  for (const d of dirs || []) if (after.some((n) => n.includes(d.via))) return d.name;
  return null;
}
function rtLeft(name, dirs) {
  const l = dirs || []; const i = l.findIndex((d) => d.name === name);
  return i >= 0 && (l[i].drive ? l[i].drive === 'left' : i === 0 && l.length > 1);
}
/* Bleibt gleich, auch wenn sich die Verspätung ändert */
function rtKey(d) { return String(d.trainNumber || d.destination || '') + '_' + String(d.scheduledDeparture || d.departure_timestamp || ''); }
/* Zuletzt gewählte Richtung, je Gerät und Bahnhof */
const RT_PICK = {
  get(e) { try { return localStorage.getItem('rh-bahn-richtung:' + e); } catch (x) { return null; } },
  set(e, v) { try { localStorage.setItem('rh-bahn-richtung:' + e, v); } catch (x) { /* ohne Speicher gilt sie bis zum Neuladen */ } },
};
function rtAutoTab(rules) {
  const h = new Date().getHours();
  for (const r of rules || []) {
    const from = Number(r.from), to = Number(r.to);
    if (from <= to ? (h >= from && h < to) : (h >= from || h < to)) return r.tab;
  }
  return null;
}
function rtTs(d) { return d.departure_timestamp ? d.departure_timestamp * 1000 : null; }
function rtCancelled(d) { return !!(d.is_cancelled || d.isCancelled); }
function rtDelay(d) { return parseInt(d.delay != null ? d.delay : d.delayDeparture, 10) || 0; }
function rtUpcoming(a) {
  const now = Date.now();
  return (a.next_departures || []).filter((d) => { const t = rtTs(d); return !t || t > now - 60000; });
}
/* ok – Losgehzeit in der Zukunft · now – Losgehzeit jetzt · hurry – Losgehzeit vorbei, Zug noch da · gone – abgefahren */
function rtLeave(ts, walk, now) {
  const dep = Math.ceil((ts - now) / 60000);
  if (ts <= now) return { st: 'gone', dep, leave: 0 };
  const leave = Math.round((ts - walk * 60000 - now) / 60000);
  if (leave > 0) return { st: 'ok', dep, leave };
  if (leave >= -1) return { st: 'now', dep, leave };
  return { st: 'hurry', dep, leave };
}
function rtStateError(hass, id) {
  const st = hass.states[id];
  if (!st) return `<div class="empty">Entität ${rtEsc(id)} nicht gefunden</div>`;
  if (st.state === 'unavailable' || st.state === 'unknown') return '<div class="empty">Daten gerade nicht verfügbar</div>';
  return null;
}
function rtUpdated(a) {
  if (!a.last_updated) return '';
  const d = new Date(a.last_updated);
  return isNaN(d) ? '' : 'Stand ' + rtHm(d.getTime());
}
function rtOccLevel(v) {
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v >= 1 && v <= 4 ? Math.round(v) : null;
  if (typeof v === 'string') {
    const n = parseInt(v, 10);
    if (!isNaN(n)) return rtOccLevel(n);
    const s = v.toLowerCase();
    if (/low|gering|niedrig/.test(s)) return 1;
    if (/medium|mittel/.test(s)) return 2;
    if (/very|full|voll|exceptional|ausgebucht/.test(s)) return 4;
    if (/high|hoch|stark/.test(s)) return 3;
  }
  return null;
}
function rtOccupancy(d) {
  let raw = d.occupancy;
  if (raw == null) raw = d.load_factor;
  if (raw == null) raw = d.loadFactor;
  if (raw == null) raw = d.auslastung;
  if (raw == null) return null;
  if (typeof raw === 'object') {
    const pick = (...keys) => { for (const k of keys) { const l = rtOccLevel(raw[k]); if (l != null) return l; } return null; };
    const second = pick('second', '2', 'SECOND', 'class2', 'second_class');
    const first = pick('first', '1', 'FIRST', 'class1', 'first_class');
    if (second == null && first == null) return null;
    return { second: second != null ? second : first, first };
  }
  const l = rtOccLevel(raw);
  return l == null ? null : { second: l, first: null };
}

const RT_CSS = `
  :host { display: block; }
  ha-card {
    padding: 18px 20px; border-radius: 24px;
    background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(255, 255, 255, 0.09);
    backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
    color: var(--primary-text-color); overflow: hidden;
  }
  .kicker {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    font-size: 12px; font-weight: 600; letter-spacing: 0.6px; text-transform: uppercase;
    opacity: 0.6; margin-bottom: 14px;
  }
  .kicker .l { display: flex; align-items: center; gap: 6px; }
  .kicker .r { text-transform: none; letter-spacing: 0; font-weight: 400; }
  .kicker ha-icon { --mdc-icon-size: 16px; }
  .badge {
    display: inline-block; flex-shrink: 0; font-size: 12px; font-weight: 700; padding: 4px 8px;
    border-radius: 9px; letter-spacing: 0.3px; line-height: 1.2; min-width: 34px; text-align: center;
  }
  .pill { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; padding: 3px 10px; border-radius: 999px; background: rgba(255, 255, 255, 0.10); white-space: nowrap; }
  .pill.red { background: rgba(255, 90, 95, 0.20); color: #FF7A7E; }
  .pill.amber { background: rgba(255, 181, 71, 0.22); color: #FFB547; }
  .pill.green { background: rgba(52, 199, 89, 0.20); color: #4ADE80; }
  .pill.pulse { animation: rt-pulse 1.4s ease-in-out infinite; font-weight: 700; }
  .pill ha-icon { --mdc-icon-size: 14px; }
  .empty { font-size: 13px; opacity: 0.6; padding: 8px 2px; text-align: center; }
  ha-card { position: relative; }
  .body { position: relative; }
  .fx { position: absolute; inset: 0; overflow: hidden; border-radius: inherit; pointer-events: none; }
  .still *, .still *::before, .still *::after { animation: none !important; }
  @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } }
  @keyframes rt-pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }
`;

/* ---------- Basis ---------- */
class RtBase extends HTMLElement {
  setConfig(config) {
    if (!config || !config.entity) throw new Error('Bitte eine entity angeben');
    this._config = Object.assign({ line_colors: {}, directions: [], auto_direction: [] }, this._defaults(), config);
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (ev) => this._onClick(ev));
    }
    this._render();
  }
  _defaults() { return {}; }
  _watch() { return [this._config.entity]; }
  set hass(hass) {
    const ids = this._config ? this._watch() : [];
    const changed = !this._hass || !this._sig || ids.some((id, i) => this._sig[i] !== hass.states[id]);
    this._sig = ids.map((id) => hass.states[id]);
    this._hass = hass;
    this._afterHass();
    if (changed) this._render();
  }
  connectedCallback() {
    if (!this._timer) this._timer = setInterval(() => this._render(), 30000);
    this._afterHass();
  }
  disconnectedCallback() {
    clearInterval(this._timer);
    this._timer = null;
    this._teardown();
  }
  _afterHass() {}
  _teardown() {}
  _onClick() {}
  _css() { return ''; }
  _body() { return ''; }
  getCardSize() { return 3; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 6 }; }
  _render() {
    if (!this.shadowRoot || !this._config) return;
    this._cls = '';
    const body = this._hass ? this._body() : '';
    const fx = this._hass && this._config.animate !== false ? this._fx() : '';
    let card = this.shadowRoot.querySelector('ha-card');
    if (!card) {
      this.shadowRoot.innerHTML = `<style>${RT_CSS}${this._css()}</style><ha-card><div class="fx" aria-hidden="true"></div><div class="body"></div></ha-card>`;
      card = this.shadowRoot.querySelector('ha-card');
      this._was = {};
    }
    // Nur ersetzen, was sich geändert hat, sonst springen die Animationen
    card.className = this._cls + (this._config.animate === false ? ' still' : '');
    if (this._was.fx !== fx) { this._was.fx = fx; card.querySelector('.fx').innerHTML = fx; }
    if (this._was.body !== body) { this._was.body = body; card.querySelector('.body').innerHTML = body; }
  }
  _fx() { return ''; }
}

// Vorschlag beim Hinzufügen: der erste Sensor mit Abfahrten
const rtStub = (h) => Object.keys(h?.states || {}).find((id) => id.startsWith('sensor.') && Array.isArray(h.states[id].attributes.next_departures)) || 'sensor.bahnhof';

/* ---------- Auslastung ---------- */
class RhBahnOccupancy extends RtBase {
  _defaults() { return { walk_minutes: 0, count: 3, cars: 5 }; }
  static getStubConfig(h) { return { entity: rtStub(h), walk_minutes: 0 }; }
  _onClick(ev) {
    const b = ev.target.closest('[data-pick]');
    if (b) { this._pick = b.dataset.pick; this._render(); }
  }
  _id(d) { return String(d.trainNumber || '') + '_' + String(d.departure_timestamp || d.scheduledDeparture || ''); }
  _body() {
    const hass = this._hass;
    const err = rtStateError(hass, this._config.entity);
    if (err !== null) return err;
    const a = hass.states[this._config.entity].attributes || {};
    const walk = Number(this._config.walk_minutes) || 0;
    const now = Date.now();
    const list = rtUpcoming(a)
      .filter((d) => !rtCancelled(d) && rtTs(d) && rtTs(d) > now)
      .slice(0, Number(this._config.count) || 3);
    const kickerL = '<span class="l"><ha-icon icon="mdi:account-group"></ha-icon>Auslastung</span>';
    if (!list.length) return `<div class="kicker">${kickerL}</div><div class="empty">Gerade kein Zug in Sicht</div>`;

    const sel = list.find((d) => this._id(d) === this._pick) || list[0];
    const ts = rtTs(sel);
    const occ = rtOccupancy(sel);
    const lvl = occ ? occ.second : null;
    const info = lvl ? RT_OCC[lvl] : null;

    let n = Number(this._config.cars) || 5;
    if (Array.isArray(sel.wagon_order) && sel.wagon_order.length) n = Math.min(sel.wagon_order.length, 12);
    const firstLvl = occ && occ.first ? occ.first : null;
    const cars = [];
    for (let i = 0; i < n; i++) {
      const isFirst = firstLvl && i === 0;
      const l = isFirst ? firstLvl : lvl;
      const c = l ? RT_OCC[l].c : 'transparent';
      const pct = l ? l * 25 : 0;
      cars.push(`<div class="car ${i === n - 1 ? 'end' : ''}">
        <div class="fill" style="height:${pct}%;background:linear-gradient(180deg, ${c}CC 0%, ${c}66 100%)"></div>
        <div class="wins"><i></i><i></i><i></i><i></i></div>
        <div class="wins"><i></i><i></i><i></i><i></i></div>
        ${isFirst ? '<span class="cls">1</span>' : ''}
      </div>`);
    }

    const people = [1, 2, 3, 4].map((i) => `<ha-icon icon="mdi:account" class="${lvl && i <= lvl ? 'on' : ''}" style="${lvl && i <= lvl ? 'color:' + info.c : ''}"></ha-icon>`).join('');
    const plat = sel.platform || sel.scheduledPlatform || '';
    const sectors = sel.platform_sectors ? ' · Abschnitt ' + rtEsc(sel.platform_sectors) : '';
    const delay = rtDelay(sel);
    let leave = '';
    if (walk > 0) {
      const lv = rtLeave(ts, walk, now);
      if (lv.st === 'ok') leave = `<span class="pill ${lv.leave <= 5 ? 'amber' : ''}">los in ${lv.leave} min</span>`;
      else if (lv.st === 'now') leave = '<span class="pill green pulse">Jetzt los</span>';
      else if (lv.st === 'hurry') leave = `<span class="pill red pulse">knapp · Abfahrt in ${lv.dep} min</span>`;
    }

    const picker = list.length > 1
      ? `<div class="pick">${list.map((d) => `<button class="pk ${d === sel ? 'active' : ''}" data-pick="${rtEsc(this._id(d))}">${rtHm(rtTs(d))}<span>${rtEsc(String(d.destination || '').replace(/\(.*\)/, ''))}</span></button>`).join('')}</div>`
      : '';

    if (info) this._cls = 'lvl' + lvl;
    const arrive = this._shownTrain !== this._id(sel);
    this._shownTrain = this._id(sel);
    return `
      <div class="kicker">${kickerL}<span class="r">${plat ? 'Gleis ' + rtEsc(plat) + sectors : ''}</span></div>
      ${picker}
      <div class="train">${rtBadge(sel, this._config.line_colors)}<span class="t">${rtHm(ts)}</span><span class="dest">${rtEsc(sel.destination)}</span>${delay > 0 ? `<span class="pill ${delay >= 6 ? 'red' : 'amber'}">+${delay}</span>` : ''}${leave}</div>
      <div class="tg ${arrive ? 'arrive' : ''}">
        <div class="loco"><div class="lw"></div><div class="beam"></div></div>
        ${cars.join('')}
      </div>
      <div class="rail ${arrive ? 'roll' : ''}"></div>
      <div class="lv">
        <div class="people">${people}</div>
        <div class="lt">
          <div class="ln" style="${info ? 'color:' + info.c : ''}">${info ? info.t : 'Keine Auslastungsdaten'}</div>
          <div class="ls">${info ? info.s + (firstLvl && firstLvl !== lvl ? ' · 1. Klasse: ' + RT_OCC[firstLvl].t.toLowerCase() : '') : 'Die DB liefert für diesen Zug gerade keine Prognose'}</div>
        </div>
      </div>`;
  }
  _css() {
    return `
      .pick { display: flex; gap: 8px; margin-bottom: 16px; overflow-x: auto; scrollbar-width: none; }
      .pick::-webkit-scrollbar { display: none; }
      .pk {
        display: flex; flex-direction: column; align-items: flex-start; gap: 1px; flex-shrink: 0;
        border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.05); color: inherit;
        border-radius: 14px; padding: 7px 12px; font-family: inherit; font-size: 14px; font-weight: 700; cursor: pointer;
        font-variant-numeric: tabular-nums; transition: background 0.2s ease, border-color 0.2s ease;
      }
      .pk span { font-size: 11px; font-weight: 400; opacity: 0.6; max-width: 110px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .pk.active { background: rgba(255, 214, 0, 0.18); border-color: rgba(255, 214, 0, 0.5); }
      .train { display: flex; align-items: center; gap: 10px; min-width: 0; margin-bottom: 18px; flex-wrap: wrap; }
      .train .t { font-size: 18px; font-weight: 700; font-variant-numeric: tabular-nums; }
      .train .dest { flex: 1; min-width: 80px; font-size: 15px; opacity: 0.85; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .tg { display: flex; align-items: flex-end; gap: 4px; }
      .loco {
        position: relative; flex: 0 0 40px; height: 50px; border-radius: 22px 8px 6px 6px;
        background: linear-gradient(180deg, #F0313B 0%, #B5000A 100%); box-shadow: 0 0 14px rgba(227, 6, 19, 0.25);
      }
      .tg.arrive { animation: rt-arrive 2.4s cubic-bezier(.12, .75, .2, 1) both; }
      .tg.arrive .car, .tg.arrive .loco { animation: rt-shake .22s ease-in-out 9 alternate; }
      .rail.roll { animation: rt-roll 2.4s cubic-bezier(.12, .75, .2, 1) both; }
      .beam { position: absolute; left: -26px; bottom: 7px; width: 30px; height: 14px; background: radial-gradient(closest-side at 100% 50%, rgba(255, 244, 200, 0.85), transparent); animation: rt-beam 2.6s ease-in-out infinite; }
      @keyframes rt-arrive { from { transform: translateX(110%); } to { transform: none; } }
      @keyframes rt-shake { from { translate: 0 0; } to { translate: 0 -1px; } }
      @keyframes rt-roll { from { background-position: 400px 0; } to { background-position: 0 0; } }
      @keyframes rt-beam { 0%, 100% { opacity: 0.55; } 50% { opacity: 1; } }
      .lw { position: absolute; top: 9px; left: 7px; width: 16px; height: 12px; border-radius: 8px 3px 3px 3px; background: rgba(20, 22, 28, 0.85); }
      .car {
        position: relative; flex: 1; min-width: 0; height: 56px; border-radius: 6px; overflow: hidden;
        background: rgba(255, 255, 255, 0.07); border: 1px solid rgba(255, 255, 255, 0.14);
        display: flex; flex-direction: column; justify-content: center; gap: 7px; padding: 0 5px;
      }
      .car.end { border-radius: 6px 16px 6px 6px; }
      .fill { position: absolute; left: 0; right: 0; bottom: 0; transition: height 0.8s cubic-bezier(.2, .8, .2, 1); }
      .wins { position: relative; display: flex; gap: 3px; }
      .wins i { flex: 1; height: 8px; border-radius: 2px; background: rgba(20, 22, 28, 0.55); }
      .cls { position: absolute; top: 3px; right: 4px; font-size: 10px; font-weight: 800; color: #FFD60A; }
      .rail { height: 3px; margin-top: 5px; border-radius: 2px; background: repeating-linear-gradient(90deg, rgba(255,255,255,.18) 0 14px, rgba(255,255,255,.06) 14px 20px); }
      .lv { display: flex; align-items: center; gap: 14px; margin-top: 18px; }
      .people { display: flex; flex-shrink: 0; }
      .people ha-icon { --mdc-icon-size: 22px; opacity: 0.2; margin-right: -4px; }
      .people ha-icon.on { opacity: 1; }
      .ln { font-size: 17px; font-weight: 700; }
      .ls { font-size: 12px; opacity: 0.6; margin-top: 1px; }
      ha-card.lvl1 { border-color: rgba(52, 199, 89, 0.35); }
      ha-card.lvl2 { border-color: rgba(255, 214, 10, 0.35); }
      ha-card.lvl3 { border-color: rgba(255, 159, 67, 0.4); }
      ha-card.lvl4 { border-color: rgba(255, 90, 95, 0.45); }
    `;
  }
}

/* ---------- Wetter für den Weg ---------- */
class RhBahnWeather extends RtBase {
  _defaults() { return { title: 'Wetter für den Weg', temperature_entity: null }; }
  static getStubConfig() { return { entity: 'weather.home' }; }
  _watch() { return [this._config.entity, this._config.temperature_entity].filter(Boolean); }
  _afterHass() {
    if (!this._config || !this._hass || !this._hass.connection || this._wxSub || !this.isConnected) return;
    try {
      this._wxSub = this._hass.connection.subscribeMessage(
        (msg) => { this._forecast = (msg && msg.forecast) || []; this._render(); },
        { type: 'weather/subscribe_forecast', forecast_type: 'hourly', entity_id: this._config.entity }
      );
      this._wxSub.catch(() => { this._wxSub = null; this._forecast = []; });
    } catch (e) { this._wxSub = null; }
  }
  _teardown() {
    if (this._wxSub) {
      this._wxSub.then((u) => { if (typeof u === 'function') u(); }).catch(() => {});
      this._wxSub = null;
    }
  }
  /* Wetterszene hinter dem Text */
  _fx() {
    const wx = this._hass.states[this._config.entity];
    const c = wx ? wx.state : '';
    // feste „Zufallswerte“, damit die Szene bei jedem Aufbau gleich ist
    const r = (i, k) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
    const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
    const rain = (n) => many(n, (i) => { const t = 0.65 + r(i, 1) * 0.5; return `<i class="drop" style="left:${(r(i, 2) * 112).toFixed(1)}%;height:${(12 + r(i, 3) * 14).toFixed(0)}px;opacity:${(0.25 + r(i, 4) * 0.45).toFixed(2)};animation-duration:${t.toFixed(2)}s;animation-delay:-${(r(i, 5) * t).toFixed(2)}s"></i>`; });
    const snow = (n) => many(n, (i) => { const t = 5 + r(i, 1) * 6; const z = 3 + r(i, 2) * 4; return `<i class="flake" style="left:${(r(i, 3) * 100).toFixed(1)}%;width:${z.toFixed(1)}px;height:${z.toFixed(1)}px;opacity:${(0.35 + r(i, 4) * 0.5).toFixed(2)};--w:${(r(i, 6) * 40 - 20).toFixed(0)}px;animation-duration:${t.toFixed(1)}s;animation-delay:-${(r(i, 5) * t).toFixed(1)}s"></i>`; });
    const clouds = (n) => many(n, (i) => { const t = 38 + r(i, 1) * 26; return `<i class="cloud" style="top:${(r(i, 2) * 45 - 12).toFixed(0)}%;scale:${(0.8 + r(i, 3) * 0.8).toFixed(2)};animation-duration:${t.toFixed(0)}s;animation-delay:-${((i + r(i, 4)) / n * t).toFixed(0)}s"></i>`; });
    const sun = '<i class="halo"></i><i class="rays"></i>';
    const flash = '<i class="flash"></i>';
    const wind = many(7, (i) => { const t = 2.2 + r(i, 1) * 2; return `<i class="gust" style="top:${(8 + i * 13).toFixed(0)}%;width:${(60 + r(i, 2) * 90).toFixed(0)}px;animation-duration:${t.toFixed(1)}s;animation-delay:-${(r(i, 3) * t).toFixed(1)}s"></i>`; });
    switch (c) {
      case 'sunny': return sun;
      case 'clear-night': return many(22, (i) => `<i class="star" style="left:${(r(i, 1) * 100).toFixed(1)}%;top:${(r(i, 2) * 90).toFixed(1)}%;scale:${(0.5 + r(i, 3)).toFixed(2)};animation-duration:${(2 + r(i, 4) * 3).toFixed(1)}s;animation-delay:-${(r(i, 5) * 5).toFixed(1)}s"></i>`) + '<i class="shoot"></i>';
      case 'partlycloudy': return sun + clouds(3);
      case 'cloudy': return clouds(6);
      case 'fog': return many(5, (i) => `<i class="mist" style="top:${i * 21 - 6}%;animation-duration:${(9 + r(i, 1) * 7).toFixed(0)}s;animation-direction:${i % 2 ? 'alternate-reverse' : 'alternate'}"></i>`);
      case 'rainy': return clouds(3) + rain(26);
      case 'pouring': return clouds(4) + rain(48);
      case 'lightning': return clouds(4) + flash;
      case 'lightning-rainy': return clouds(4) + rain(34) + flash;
      case 'snowy': return snow(28);
      case 'snowy-rainy': return rain(14) + snow(16);
      case 'hail': return many(24, (i) => { const t = 0.55 + r(i, 1) * 0.3; return `<i class="ball" style="left:${(r(i, 2) * 100).toFixed(1)}%;animation-duration:${t.toFixed(2)}s;animation-delay:-${(r(i, 3) * t).toFixed(2)}s"></i>`; });
      case 'windy': return wind;
      case 'windy-variant': return clouds(3) + wind;
      default: return '';
    }
  }
  _body() {
    const hass = this._hass;
    const err = rtStateError(hass, this._config.entity);
    if (err !== null) return err;
    const wx = hass.states[this._config.entity];
    const wa = wx.attributes || {};
    const tmp = this._config.temperature_entity ? hass.states[this._config.temperature_entity] : null;
    let temp = tmp ? parseFloat(tmp.state) : NaN;
    if (isNaN(temp)) temp = parseFloat(wa.temperature);
    const cond = wx.state;
    const now = Date.now();
    const fc = Array.isArray(this._forecast) ? this._forecast : [];
    const in3h = fc.filter((f) => { const t = Date.parse(f.datetime); return !isNaN(t) && t >= now - 30 * 60000 && t <= now + 3 * 3600000; });

    let tip = { icon: 'mdi:check-circle-outline', text: 'Keine Vorhersage verfügbar', tone: '' };
    const wet = in3h.find((f) => RT_WET.includes(f.condition) || Number(f.precipitation_probability) >= 50 || Number(f.precipitation) >= 0.3);
    if (RT_WET.includes(cond) && (!wet || Date.parse(wet.datetime) > now)) {
      tip = { icon: 'mdi:umbrella-outline', text: 'Gerade Niederschlag – Schirm mitnehmen', tone: 'rain' };
    } else if (wet) {
      const t = Date.parse(wet.datetime);
      const snow = String(wet.condition || '').startsWith('snow');
      tip = {
        icon: snow ? 'mdi:weather-snowy' : 'mdi:umbrella-outline',
        text: t <= now ? (snow ? 'Es schneit gerade' : 'Es regnet gerade') + ' – Schirm mitnehmen'
          : (snow ? 'Schnee' : 'Regen') + ' ab ' + rtHm(t) + ' – Schirm mitnehmen',
        tone: 'rain',
      };
    } else if (in3h.length) {
      tip = { icon: 'mdi:weather-sunny', text: 'Trocken in den nächsten 3 Stunden', tone: 'dry' };
    }
    const ice = !isNaN(temp) && temp <= 1;
    const unit = wa.temperature_unit || '°C';
    const subs = [];
    if (wa.apparent_temperature != null) subs.push('gefühlt ' + rtNum(Math.round(wa.apparent_temperature)) + '°');
    if (wa.wind_speed != null) subs.push('Wind ' + Math.round(wa.wind_speed) + ' ' + (wa.wind_speed_unit || 'km/h'));

    return `
      <div class="kicker"><span class="l"><ha-icon icon="mdi:weather-partly-cloudy"></ha-icon>${rtEsc(this._config.title)}</span></div>
      <div class="now">
        <ha-icon class="ci" icon="${RT_ICONS[cond] || 'mdi:weather-cloudy'}"></ha-icon>
        <div class="tmp">${isNaN(temp) ? '–' : rtNum(temp.toFixed(1))}<span>${rtEsc(unit)}</span></div>
        <div class="cond"><div class="cn">${rtEsc(RT_COND[cond] || cond)}</div>${subs.length ? `<div class="cs">${rtEsc(subs.join(' · '))}</div>` : ''}</div>
      </div>
      <div class="tip ${tip.tone}"><ha-icon icon="${tip.icon}"></ha-icon><span>${rtEsc(tip.text)}</span></div>
      ${ice ? '<div class="tip ice"><ha-icon icon="mdi:snowflake-alert"></ha-icon><span>Glättegefahr – Vorsicht auf dem Weg</span></div>' : ''}`;
  }
  _css() {
    return `
      .fx i { position: absolute; display: block; }
      .drop { top: -30px; width: 1.5px; border-radius: 2px; background: linear-gradient(180deg, transparent, #8FD3FF); rotate: 9deg; animation: wx-drop linear infinite; }
      .flake { top: -10px; border-radius: 50%; background: #fff; animation: wx-flake linear infinite; }
      .ball { top: -10px; width: 5px; height: 5px; border-radius: 50%; background: rgba(225, 240, 255, 0.75); animation: wx-drop linear infinite; }
      .cloud { left: 0; width: 150px; height: 56px; background: radial-gradient(closest-side, rgba(255,255,255,0.17), transparent) 0 14px / 90px 42px no-repeat, radial-gradient(closest-side, rgba(255,255,255,0.20), transparent) 34px 0 / 80px 52px no-repeat, radial-gradient(closest-side, rgba(255,255,255,0.15), transparent) 68px 16px / 82px 40px no-repeat; animation: wx-cloud linear infinite; }
      .halo, .rays { left: 22px; top: 52px; width: 0; height: 0; }
      .halo::before { content: ''; position: absolute; width: 240px; height: 240px; margin: -120px; border-radius: 50%; background: radial-gradient(closest-side, rgba(255, 205, 80, 0.32), transparent); animation: wx-halo 5s ease-in-out infinite; }
      .rays::before { content: ''; position: absolute; width: 380px; height: 380px; margin: -190px; border-radius: 50%; background: repeating-conic-gradient(rgba(255, 213, 79, 0) 0deg, rgba(255, 213, 79, 0.15) 6deg, rgba(255, 213, 79, 0) 12deg 30deg); -webkit-mask: radial-gradient(closest-side, transparent 15%, #000 24%, transparent 92%); mask: radial-gradient(closest-side, transparent 15%, #000 24%, transparent 92%); animation: wx-spin 60s linear infinite; }
      .star { width: 3px; height: 3px; border-radius: 50%; background: #fff; box-shadow: 0 0 5px rgba(255,255,255,0.8); animation: wx-star ease-in-out infinite; }
      .shoot { top: 12%; left: 78%; width: 70px; height: 1.5px; border-radius: 2px; background: linear-gradient(90deg, #fff, transparent); rotate: -24deg; opacity: 0; animation: wx-shoot 11s ease-in infinite 3s; }
      .mist { left: -25%; width: 150%; height: 34%; background: radial-gradient(50% 50% at 50% 50%, rgba(255,255,255,0.13), transparent); animation: wx-mist ease-in-out infinite; }
      .gust { left: 0; height: 1.5px; border-radius: 2px; background: linear-gradient(90deg, transparent, rgba(255,255,255,0.45), transparent); animation: wx-gust ease-in-out infinite; }
      .flash { inset: 0; background: radial-gradient(70% 90% at 70% 0%, rgba(220, 230, 255, 0.75), transparent); opacity: 0; animation: wx-flash 8s linear infinite; }
      @keyframes wx-drop { to { transform: translateY(340px); } }
      @keyframes wx-flake { 0% { transform: translate(0, 0); } 50% { transform: translate(var(--w), 150px); } 100% { transform: translate(0, 300px); } }
      @keyframes wx-cloud { from { transform: translateX(-190px); } to { transform: translateX(100cqw); } }
      @keyframes wx-halo { 0%, 100% { transform: scale(0.92); opacity: 0.8; } 50% { transform: scale(1.1); opacity: 1; } }
      @keyframes wx-spin { to { transform: rotate(360deg); } }
      @keyframes wx-star { 0%, 100% { opacity: 0.15; } 50% { opacity: 0.9; } }
      @keyframes wx-shoot { 0%, 93% { opacity: 0; transform: translateX(0); } 94% { opacity: 1; } 100% { opacity: 0; transform: translateX(-260px); } }
      @keyframes wx-mist { from { transform: translateX(-9%); } to { transform: translateX(9%); } }
      @keyframes wx-gust { 0% { transform: translateX(-170px); opacity: 0; } 30%, 70% { opacity: 1; } 100% { transform: translateX(105cqw); opacity: 0; } }
      @keyframes wx-flash { 0%, 71%, 74.5%, 79%, 100% { opacity: 0; } 72% { opacity: 0.9; } 73% { opacity: 0.15; } 73.8% { opacity: 0.7; } }
      .fx { container-type: inline-size; }
      .now { display: flex; align-items: center; gap: 14px; margin-bottom: 14px; }
      .ci { --mdc-icon-size: 44px; color: #FFD54F; flex-shrink: 0; }
      .tmp { font-size: 36px; font-weight: 800; letter-spacing: -1px; line-height: 1; font-variant-numeric: tabular-nums; }
      .tmp span { font-size: 16px; font-weight: 500; opacity: 0.6; margin-left: 2px; }
      .cond { min-width: 0; margin-left: auto; text-align: right; }
      .cn { font-size: 15px; font-weight: 600; }
      .cs { font-size: 12px; opacity: 0.6; margin-top: 2px; }
      .tip { display: flex; align-items: center; gap: 10px; font-size: 14px; padding: 10px 14px; border-radius: 16px; background: rgba(255, 255, 255, 0.06); }
      .tip + .tip { margin-top: 8px; }
      .tip ha-icon { --mdc-icon-size: 20px; flex-shrink: 0; }
      .tip.rain { background: rgba(79, 195, 247, 0.14); }
      .tip.rain ha-icon { color: #4FC3F7; }
      .tip.dry ha-icon { color: #FFD54F; }
      .tip.ice { background: rgba(127, 212, 255, 0.14); }
      .tip.ice ha-icon { color: #7FD4FF; }
    `;
  }
}

/* ---------- Abfahrten (Antippen = Meldungen + Laufweg) ---------- */
class RhBahnDepartures extends RtBase {
  _defaults() { return { max: 6, title: null, walk_minutes: 0 }; }
  static getStubConfig(h) { return { entity: rtStub(h) }; }
  _onClick(ev) {
    const tab = ev.target.closest('[data-tab]');
    if (tab) { this._stop(); this._filter = tab.dataset.tab; this._userPicked = true; if (this._config.remember !== false) RT_PICK.set(this._config.entity, this._filter); this._render(); return; }
    const row = ev.target.closest('[data-row]');
    if (row) {
      this._open = this._open || new Set();
      const id = row.dataset.row;
      if (this._open.has(id)) this._open.delete(id); else this._open.add(id);
      this._render();
    }
  }
  /* Abfahrt: Der Zug fährt erst aus dem Bild, dann klappt seine Zeile zu. So lange wird nichts neu gezeichnet. */
  _render() {
    if (this._leaving) return;
    const out = this._due();
    if (out.length) { this._depart(out); return; }
    super._render();
    this._arm();
  }
  connectedCallback() { super.connectedCallback(); this._arm(); }
  /* Weckt die Karte genau zur nächsten Abfahrt */
  _arm() {
    clearTimeout(this._nextT);
    const next = Math.min(...(this._shown || []).map((x) => x.ts || Infinity)) - Date.now();
    if (this.isConnected && next < 36e5) this._nextT = setTimeout(() => this._render(), Math.max(0, next) + 50);
  }
  _teardown() { clearTimeout(this._nextT); this._stop(); this._sig = null; }
  _stop() { clearTimeout(this._leaveT); this._leaving = false; this._was = Object.assign({}, this._was, { body: null }); this._shown = []; }
  _due() {
    if (!this._shown || !this._shown.length || !this._hass || !this.getClientRects().length) return [];
    const st = this._hass.states[this._config.entity];
    const list = st && st.attributes.next_departures;
    if (!list) return [];
    const now = Date.now();
    const rows = [...this.shadowRoot.querySelectorAll('.row')];
    return this._shown.filter((x) => {
      const d = list.find((y) => rtKey(y) === x.key);
      if (d) return rtTs(d) && rtTs(d) <= now; // eine neue Verspätung hält den Zug noch fest
      return x.ts && x.ts - now < 90000; // aus den Daten verschwunden, weil er gerade abfährt
    }).map((x) => rows.find((el) => el.dataset.row === x.key)).filter(Boolean);
  }
  _depart(rows) {
    this._leaving = true;
    const calm = this._config.animate === false || matchMedia('(prefers-reduced-motion: reduce)').matches;
    let wait = 0;
    rows.forEach((row) => {
      row.classList.add('out');
      if (row.classList.contains('is-cancelled')) return;
      const cd = row.querySelector('.cd');
      if (cd) { cd.className = 'cd'; cd.textContent = 'fährt ab'; }
      const ride = row.querySelector('.ride');
      if (ride && !calm) { ride.getBoundingClientRect(); ride.classList.remove('here'); ride.classList.add('go'); ride.style.setProperty('--n', '1.5'); wait = 3000; }
    });
    const old = new Set(this._shown.map((x) => x.key));
    const done = () => {
      this._stop();
      this._render();
      if (calm) return;
      this.shadowRoot.querySelectorAll('.row').forEach((el) => {
        if (!old.has(el.dataset.row)) el.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
        const ride = el.querySelector('.ride');
        if (ride) ride.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
      });
    };
    this._leaveT = setTimeout(() => {
      if (calm) { done(); return; }
      rows.forEach((row) => {
        const c = getComputedStyle(row);
        row.animate([
          { height: c.height, opacity: 1, paddingTop: c.paddingTop, paddingBottom: c.paddingBottom, marginBottom: '0px' },
          { opacity: 0, offset: 0.55 },
          { height: '0px', opacity: 0, paddingTop: '0px', paddingBottom: '0px', marginBottom: '-10px' },
        ], { duration: 650, easing: 'cubic-bezier(.4, 0, .2, 1)', fill: 'forwards' });
      });
      this._leaveT = setTimeout(done, 650);
    }, wait);
  }
  _body() {
    const hass = this._hass;
    const err = rtStateError(hass, this._config.entity);
    if (err !== null) return err;
    this._open = this._open || new Set();
    if (!this._filter) this._filter = 'all';
    if (!this._userPicked) {
      const last = this._config.remember !== false ? RT_PICK.get(this._config.entity) : null;
      const known = last === 'all' || (this._config.directions || []).some((d) => d.name === last);
      const t = known ? last : rtAutoTab(this._config.auto_direction);
      if (t) this._filter = t;
    }

    const a = hass.states[this._config.entity].attributes || {};
    const station = a.station || '';
    const title = this._config.title || station || 'Abfahrten';
    const walk = Number(this._config.walk_minutes) || 0;
    const dirs = this._config.directions || [];
    const tabs = dirs.length
      ? '<div class="tabs">' + [{ id: 'all', name: 'Alle' }].concat(dirs.map((d) => ({ id: d.name, name: d.name })))
          .map((t) => `<button class="tab ${this._filter === t.id ? 'active' : ''}" data-tab="${rtEsc(t.id)}">${rtEsc(t.name)}</button>`).join('') + '</div>'
      : '';

    /* Bahnhofshinweise, die keinem Zug zugeordnet sind */
    const seen = new Set();
    (a.next_departures || []).forEach((d) => (d.messages || []).forEach((m) => seen.add(rtMsgText(m))));
    const orphans = (a.station_messages || []).map((m) => rtMsgText(m)).filter((t) => t && !seen.has(t));
    const stationBox = orphans.length
      ? `<div class="station"><ha-icon icon="mdi:bullhorn-outline"></ha-icon><span>${orphans.map(rtEsc).join(' · ')}</span></div>`
      : '';

    const now = Date.now();
    let deps = rtUpcoming(a);
    if (this._filter !== 'all') deps = deps.filter((d) => rtDirection(d, station, dirs) === this._filter);
    deps = deps.filter((d) => !rtTs(d) || rtTs(d) > now).slice(0, Number(this._config.max) || 6);
    this._shown = deps.map((d) => ({ key: rtKey(d), ts: rtTs(d) }));

    let bestMarked = false;
    const rows = deps.map((d) => {
      const id = rtKey(d);
      const canc = rtCancelled(d);
      const delay = rtDelay(d);
      const ts = rtTs(d);
      const cur = ts ? rtHm(ts) : (d.scheduledDeparture || '');
      const sched = d.scheduledDeparture || '';

      let leave = '';
      let best = false;
      if (!canc && ts) {
        const lv = rtLeave(ts, walk, now);
        if (!bestMarked) { best = true; bestMarked = true; }
        if (walk <= 0) {
          if (lv.dep < 60) leave = `<span class="cd">in ${lv.dep} min</span>`;
        } else if (lv.st === 'ok') {
          leave = lv.leave < 60
            ? `<span class="cd ${lv.leave <= 5 ? 'soon' : ''}">los in ${lv.leave} min</span>`
            : `<span class="cd">los ${rtHm(ts - walk * 60000)}</span>`;
        } else if (lv.st === 'now') {
          leave = '<span class="cd now">Jetzt los</span>';
        } else {
          leave = `<span class="cd hurry">knapp · ${lv.dep} min</span>`;
        }
      }
      const dClass = delay >= 6 ? 'late' : (delay > 0 ? 'slight' : 'ontime');
      const timeHtml = canc
        ? `<div class="time cancelled"><s>${rtEsc(sched)}</s></div><div class="status cancel">Fällt aus</div>`
        : `<div class="time ${dClass}">${rtEsc(cur)}</div>` +
          (delay > 0 ? `<div class="status ${dClass}"><s>${rtEsc(sched)}</s> +${delay}</div>` : '');
      const platform = d.platform || d.scheduledPlatform || '';
      const after = rtAfter(d, station);
      const via = after.length > 1 ? 'über ' + after.slice(0, 2).map(rtEsc).join(', ') : '';
      const msgs = (d.messages || []).map((m) => ({ text: rtMsgText(m), ts: rtMsgTime(m) })).filter((m) => m.text);
      const open = this._open.has(id);

      const tags = [];
      if (d.is_replacement) tags.push('<span class="tag warn">Ersatzverkehr</span>');
      if (d.changed_platform) tags.push('<span class="tag warn">Gleiswechsel</span>');
      if (msgs.length) tags.push(`<span class="tag"><ha-icon icon="mdi:information-outline"></ha-icon>${msgs.length === 1 ? '1 Meldung' : msgs.length + ' Meldungen'}<ha-icon class="chev" icon="mdi:chevron-${open ? 'up' : 'down'}"></ha-icon></span>`);

      let detail = '';
      if (open) {
        const parts = [];
        if (msgs.length) {
          parts.push(`<div class="reasons">${msgs.map((m) => `<span class="reason"><ha-icon icon="${rtMsgIcon(m.text)}"></ha-icon>${rtEsc(m.text)}${m.ts ? `<span class="rt">${rtHm(m.ts)}</span>` : ''}</span>`).join('')}</div>`);
        }
        if (d.trainNumber) parts.push(`<div class="meta">Zug ${rtEsc(d.trainNumber)}</div>`);
        if (after.length) {
          parts.push(`<div class="route">${after.map((x) => `<span>${rtEsc(x)}</span>`).join('<ha-icon icon="mdi:chevron-right"></ha-icon>')}</div>`);
        }
        detail = parts.length ? `<div class="detail">${parts.join('')}</div>` : '';
      }

      // Kleiner Zug, der in der letzten Stunde auf den Bahnhof zufährt
      let ride = '';
      if (best && this._config.animate !== false) {
        const min = Math.max(0, (ts - now) / 60000);
        if (min <= 60) {
          const at = Math.round((1 - min / 60) * 1000) / 1000;
          ride = `<div class="ride ${min <= 1.5 ? 'here' : ''} ${rtLeft(rtDirection(d, station, dirs), dirs) ? 'left' : ''}" style="--n:${at};--lc:${rtLineColor(rtLine(d.train), this._config.line_colors)}"><div class="sleepers"></div><div class="mini"><b></b><b></b><b></b></div><ha-icon icon="mdi:map-marker"></ha-icon></div>`;
        }
      }

      const cls = ['row'];
      if (canc) cls.push('is-cancelled');
      if (best) cls.push('is-best');
      if (open) cls.push('is-open');
      return `<div class="${cls.join(' ')}" data-row="${rtEsc(id)}">
          ${rtBadge(d, this._config.line_colors)}
          <div class="main">
            <div class="dest">${rtEsc(d.destination)}</div>
            <div class="sub">${platform ? `<span class="plat ${d.changed_platform ? 'changed' : ''}">Gl. ${rtEsc(platform)}</span>` : ''}${via ? `<span class="via">${via}</span>` : ''}</div>
            ${tags.length ? `<div class="tags">${tags.join('')}</div>` : ''}
          </div>
          <div class="right">${timeHtml}${leave}</div>
          ${ride}
          ${detail}
        </div>`;
    }).join('');

    return `
      <div class="kicker"><span class="l"><ha-icon icon="mdi:train"></ha-icon>${rtEsc(title)}</span><span class="r">${rtEsc(rtUpdated(a))}</span></div>
      ${tabs}
      ${stationBox}
      <div class="list">${rows || '<div class="empty">Keine Abfahrten</div>'}</div>`;
  }
  _css() {
    return `
      .tabs { display: flex; gap: 8px; margin-bottom: 14px; flex-wrap: wrap; }
      .tab {
        border: 1px solid rgba(255, 255, 255, 0.12); background: rgba(255, 255, 255, 0.05); color: inherit;
        border-radius: 999px; padding: 7px 16px; font-size: 13px; cursor: pointer; font-family: inherit;
        transition: background 0.2s ease, border-color 0.2s ease;
      }
      .tab.active { background: rgba(255, 214, 0, 0.20); border-color: rgba(255, 214, 0, 0.55); }
      .station {
        display: flex; align-items: flex-start; gap: 8px; font-size: 13px; padding: 10px 12px; margin-bottom: 12px;
        border-radius: 14px; background: rgba(255, 159, 67, 0.12); border: 1px solid rgba(255, 159, 67, 0.3);
      }
      .station ha-icon { color: #FFB547; --mdc-icon-size: 18px; flex-shrink: 0; }
      .list { display: flex; flex-direction: column; gap: 10px; }
      .row {
        display: grid; grid-template-columns: auto 1fr auto; gap: 14px; align-items: center;
        padding: 14px; border-radius: 18px; background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.06); cursor: pointer; transition: background 0.2s ease, opacity 0.3s ease;
      }
      .row:hover { background: rgba(255, 255, 255, 0.08); }
      .row.is-best { border-color: rgba(52, 199, 89, 0.5); background: linear-gradient(145deg, rgba(52, 199, 89, 0.12) 0%, rgba(255, 255, 255, 0.03) 70%); }
      .row.is-cancelled { opacity: 0.6; }
      .row.is-cancelled.is-open { opacity: 0.9; }
      .row.out { overflow: hidden; pointer-events: none; }
      .ride { grid-column: 1 / -1; position: relative; height: 18px; margin: 0 0 -2px; padding-right: 20px; }
      .ride.left { transform: scaleX(-1); }
      .sleepers { position: absolute; left: 0; right: 20px; bottom: 1px; height: 3px; border-radius: 2px; overflow: hidden; background: rgba(255,255,255,0.10); }
      .sleepers::before { content: ''; position: absolute; inset: 0 -20px 0 0; background: repeating-linear-gradient(90deg, rgba(255,255,255,0.28) 0 6px, transparent 6px 12px); animation: rt-sleep 0.7s linear infinite; }
      .ride .mini { position: absolute; left: 0; bottom: 5px; width: calc(100% - 20px); height: 10px; animation: rt-bob 0.5s ease-in-out infinite alternate; }
      .ride .mini b { position: absolute; bottom: 0; width: 15px; height: 9px; border-radius: 2px; background: linear-gradient(180deg, color-mix(in srgb, var(--lc) 80%, #fff), var(--lc)); }
      .ride .mini b::after { content: ''; position: absolute; left: 2px; right: 2px; top: 2px; height: 3px; border-radius: 1px; background: repeating-linear-gradient(90deg, rgba(15,17,22,0.75) 0 3px, transparent 3px 4.5px); }
      .ride .mini b:nth-child(1) { left: calc((100% - 47px) * var(--n)); } .ride .mini b:nth-child(2) { left: calc((100% - 47px) * var(--n) + 16px); }
      .ride .mini b:nth-child(3) { left: calc((100% - 47px) * var(--n) + 32px); border-radius: 2px 7px 2px 2px; box-shadow: 6px 1px 9px rgba(255, 240, 190, 0.55); }
      .ride ha-icon { position: absolute; right: -2px; bottom: 0; --mdc-icon-size: 18px; color: #4ADE80; animation: rt-pin 2.2s ease-in-out infinite; }
      .ride.here .sleepers::before, .ride.here .mini { animation: none; } .ride.here ha-icon { animation-duration: 0.8s; }
      .ride.go .mini b { transition: left 2.9s cubic-bezier(.55, 0, .85, .55); } .ride.go ha-icon { opacity: 0; transition: opacity .5s 2s; }
      @keyframes rt-sleep { to { transform: translateX(-12px); } }
      @keyframes rt-bob { to { transform: translateY(-1px); } }
      @keyframes rt-pin { 0%, 100% { transform: none; } 50% { transform: translateY(-3px); } }
      .main { min-width: 0; }
      .dest { font-size: 15px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sub { display: flex; gap: 8px; align-items: center; font-size: 12px; opacity: 0.65; margin-top: 3px; min-width: 0; }
      .via { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .plat { flex-shrink: 0; padding: 1px 7px; border-radius: 6px; background: rgba(255, 255, 255, 0.10); }
      .plat.changed { background: rgba(255, 159, 67, 0.3); color: #FFB547; }
      .tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 7px; }
      .tag { display: inline-flex; align-items: center; gap: 4px; font-size: 11px; padding: 2px 6px 2px 9px; border-radius: 999px; background: rgba(255, 181, 71, 0.16); color: #FFB547; }
      .tag ha-icon { --mdc-icon-size: 13px; }
      .tag .chev { --mdc-icon-size: 14px; opacity: 0.8; }
      .tag.warn { background: rgba(255, 159, 67, 0.25); padding-right: 9px; }
      .right { text-align: right; display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
      .time { font-size: 19px; font-weight: 700; font-variant-numeric: tabular-nums; }
      .time.slight { color: #FFB547; }
      .time.late, .time.cancelled { color: #FF5A5F; }
      .status { font-size: 11px; opacity: 0.85; }
      .status.slight { color: #FFB547; }
      .status.late, .status.cancel { color: #FF5A5F; }
      .status.cancel { font-weight: 600; }
      .cd { font-size: 11px; padding: 2px 9px; border-radius: 999px; background: rgba(255, 255, 255, 0.08); white-space: nowrap; opacity: 0.85; }
      .cd.soon { background: rgba(255, 181, 71, 0.25); color: #FFB547; font-weight: 600; opacity: 1; }
      .cd.now { background: rgba(52, 199, 89, 0.3); color: #4ADE80; font-weight: 700; opacity: 1; animation: rt-pulse 1.4s ease-in-out infinite; }
      .cd.hurry { background: rgba(255, 90, 95, 0.25); color: #FF7A7E; font-weight: 700; opacity: 1; animation: rt-pulse 1.4s ease-in-out infinite; }
      .detail {
        grid-column: 1 / -1; display: flex; flex-direction: column; gap: 10px;
        padding-top: 12px; border-top: 1px solid rgba(255, 255, 255, 0.08);
      }
      .reasons { display: flex; flex-wrap: wrap; gap: 6px; }
      .reason { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; padding: 5px 11px; border-radius: 999px; background: rgba(255, 181, 71, 0.14); }
      .reason ha-icon { --mdc-icon-size: 16px; color: #FFB547; }
      .rt { font-size: 11px; opacity: 0.55; margin-left: 2px; }
      .meta { font-size: 12px; opacity: 0.5; }
      .route { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; font-size: 12px; opacity: 0.7; }
      .route ha-icon { --mdc-icon-size: 14px; opacity: 0.5; }
    `;
  }
}

/* ---------- Registrierung ---------- */
window.customCards = window.customCards || [];
[
  ['rh-bahn-occupancy', RhBahnOccupancy, 'RaspHome Bahn – Auslastung', 'Auslastung der nächsten Züge als Zug-Grafik'],
  ['rh-bahn-weather', RhBahnWeather, 'RaspHome Bahn – Wetter', 'Wetter und Schirm-/Glättehinweis für den Fußweg'],
  ['rh-bahn-departures', RhBahnDepartures, 'RaspHome Bahn – Abfahrten', 'Abfahrtsliste; Antippen zeigt Meldungen und Laufweg'],
].forEach(([tag, cls, name, description]) => {
  if (!customElements.get(tag)) {
    customElements.define(tag, cls);
    window.customCards.push({ type: tag, name, description, preview: false });
  }
});
console.info(`%c RASPHOME-BAHN %c ${RT_VERSION} `, 'background:#FFD600;color:#111;font-weight:700', 'background:#333;color:#fff');

