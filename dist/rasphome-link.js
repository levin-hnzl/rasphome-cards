// RaspHome Verbund – die RaspHome-Karten wissen voneinander. Jede Verbindung lässt sich im Editor der Karte abschalten und einstellen.
//   Für alle Karten:  calm (ruhiger beim Fernsehen), rights (Rechte aus RaspWard)
//   Lüften: rain   Licht: dim   Bahn: trip   Waschmaschine: power
// In YAML unter link, gespeichert wird nur, was vom Standard abweicht:  link: { calm: { on: false }, rain: { km: 10 } }
// „Für alle Karten übernehmen“ legt den gemeinsamen Standard in Home Assistant ab (frontend system data, Schlüssel rasphome-link)
(() => {
  const VERSION = '1.2.2'; const KEY = 'rasphome-link';
  if ((window.__rhLink?.version || '0').localeCompare(VERSION, undefined, { numeric: true }) >= 0) return;
  window.__rhLink?.stop?.();
  const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []); const num = (x) => { const v = parseFloat(x); return Number.isFinite(v) ? v : null; };
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null); const hm = (t) => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
  const root = () => document.querySelector('home-assistant'); const H = () => root()?.hass; const st = (id) => H()?.states[id]; const nameOf = (id) => st(id)?.attributes.friendly_name || id;

  // ------------------------------------------------ Einstellungen
  const BASE = {
    calm: { on: true, players: [], when: 'playing' },
    rights: { on: true, lock: true, pin: true, time: true, ask: true, minutes: 30 },
    rain: { on: true, lightning: [], km: 20, rain: true, weather: '', hours: 1, closed: false },
    dim: { on: true, players: [], when: 'playing', level: 20, back: true },
    trip: { on: true, calendars: [], hours: 12, walk: 15, ride: 40, places: [], buffer: 10 },
    power: { on: true, sensors: [], high: 800, low: 150, price: '', cheap: 0, running: false },
  };
  const COMMON = ['calm', 'rights']; const SPECIAL = { 'rasphome-vent': 'rain', 'rasphome-light': 'dim', 'rh-bahn-departures': 'trip', 'rasphome-washer': 'power' };
  const NAV = 'rasphome-navbar'; const SKIP = /^(rasphome-screen|rasphome-navbar)$|-editor$|-config$|-view$/;
  let shared = {};
  const kinds = (tag) => [...(SPECIAL[tag] ? [SPECIAL[tag]] : []), ...COMMON];
  const std = (tag, k) => ({ ...BASE[k], ...(k === 'trip' || !shared[k] ? {} : shared[k]) });
  const opt = (tag, c, k) => ({ ...std(tag, k), ...(c?.link?.[k] || {}) });

  // ------------------------------------------------ Was gerade los ist
  // Je Takt nur einmal rechnen, auch wenn viele Karten dasselbe fragen
  const memo = new Map(); const once = (name, f) => (o) => { const k = name + JSON.stringify(o); if (!memo.has(k)) memo.set(k, f(o)); return memo.get(k); };
  const isTv = (s) => s && s.entity_id.startsWith('media_player.') && (s.attributes.device_class === 'tv' || /(^|[_.])(tv|fernseh|magenta)/.test(s.entity_id));
  const cinema = once('tv', (o) => { const h = H(); if (!h) return null; const l = o.players.length ? o.players.map(st).filter(Boolean) : Object.values(h.states).filter(isTv); return l.find((s) => (o.when === 'on' ? !['off', 'standby', 'unavailable', 'unknown'].includes(s.state) : s.state === 'playing')) || null; });
  const firstOf = (d) => Object.keys(H().states).filter((e) => e.startsWith(`${d}.`)).sort()[0];

  // Vorhersage, Termine und Rechte holen: einmal für alle Karten, nicht je Karte
  const cast = {}; const forecast = (id) => { if (!id || !st(id)) return null; if (!cast[id]) { const e = cast[id] = { l: null }; H().connection.subscribeMessage((m) => { e.l = m.forecast || []; }, { type: 'weather/subscribe_forecast', entity_id: id, forecast_type: 'hourly' }).catch(() => { e.l = []; }); } return cast[id].l; };
  const cals = {}; const events = (id, hours) => {
    const k = `${id}|${hours}`; const e = cals[k] = cals[k] || { at: 0, l: [] };
    if (Date.now() - e.at > 6e5) { e.at = Date.now(); const a = new Date(); const b = new Date(Date.now() + hours * 36e5); H().callApi('GET', `calendars/${id}?start=${encodeURIComponent(a.toISOString())}&end=${encodeURIComponent(b.toISOString())}`).then((l) => { e.l = arr(l).filter((x) => x.location && x.start?.dateTime).map((x) => ({ t: new Date(x.start.dateTime).getTime(), name: x.summary || 'Termin', place: x.location })); }, () => { e.l = []; }); }
    return e.l;
  };
  const R = { want: new Set(), got: {}, info: {}, at: 0, off: false, busy: false, sent: '' };
  const CONTROL = /^(alarm_control_panel|automation|button|climate|cover|fan|humidifier|input_boolean|input_button|input_number|input_select|lawn_mower|light|lock|media_player|number|remote|scene|script|select|siren|switch|vacuum|valve|water_heater)\./;
  const rightsLoad = async (force) => {
    const h = H(); if (!h || h.user?.is_admin || R.off || R.busy || !R.want.size) return; const key = [...R.want].sort().join(); if (!force && key === R.sent && Date.now() - R.at < 60000) return;
    R.busy = true; try { const r = await h.connection.sendMessagePromise({ type: 'raspward/cards', entities: [...R.want] }); R.got = r.entities; R.info = r; R.sent = key; R.at = Date.now(); if (!R.sub) { R.sub = true; h.connection.subscribeMessage(() => rightsLoad(true).then(tick), { type: 'raspward/subscribe' }).catch(() => { R.sub = false; }); } } catch (e) { if (['unknown_command', 'not_loaded'].includes(e?.code)) { R.off = true; setTimeout(() => { R.off = false; }, 3e5); } R.at = Date.now(); R.sent = key; } finally { R.busy = false; }
  };
  const mainOf = (el, c) => { const l = [c.entity, c.remote, ...arr(c.entities)].map((x) => (typeof x === 'string' ? x : x?.entity)).filter((x) => x && CONTROL.test(x)); return l[0]; };

  // ------------------------------------------------ Hinweise einzelner Karten: Symbol, Farbe, Titel, Text und ein Knopf
  const WET = /rain|pour|hail|snow|lightning/;
  const TIP = {
    rain(c, o) {
      const ids = o.lightning.length ? o.lightning : Object.keys(H().states).filter((e) => /^sensor\..*lightning_distance$/.test(e)).sort().slice(0, 1);
      const near = ids.map((id) => st(id)).filter((s) => s && num(s.state) != null && Date.now() - new Date(s.last_updated) < 45 * 6e4).map((s) => num(s.state)).sort((a, b) => a - b)[0]; const storm = near != null && near <= o.km;
      const wid = o.weather || firstOf('weather'); const now = WET.test(st(wid)?.state || ''); const soon = o.rain ? (forecast(wid) || []).find((f) => { const t = new Date(f.datetime).getTime(); return t > Date.now() - 36e5 && t < Date.now() + o.hours * 36e5 && (WET.test(f.condition) || f.precipitation >= 0.3); }) : null; const wet = o.rain && (now || soon);
      if (!storm && !wet) return null; const open = arr(c.rooms).filter((r) => st(r.window)?.state === 'on'); if (!open.length && !o.closed) return null;
      const why = storm ? `Gewitter in ${Math.round(near)} km` : now ? 'Es regnet gerade' : `Regen ${new Date(soon.datetime).getTime() <= Date.now() ? 'in dieser Stunde' : `ab etwa ${hm(soon.datetime)}`} möglich`;
      return open.length ? { icon: storm ? 'mdi:weather-lightning' : 'mdi:weather-pouring', color: storm ? '#FF8A5C' : '#5BA8FF', title: open.length === 1 ? `Fenster zu: ${open[0].name || nameOf(open[0].window)}` : `${open.length} Fenster zumachen`, text: why, pulse: true } : { icon: 'mdi:window-closed-variant', color: '#5BA8FF', title: 'Mit dem Lüften warten', text: why };
    },
    dim(c, o, el) {
      const s = st(c.entity); if (!s) return null; const tv = cinema(o); const key = `rl-dim-${c.entity}`; let was = null; try { was = num(sessionStorage.getItem(key)); } catch (e) { /* ohne Merken */ }
      const mem = (v) => { try { if (v == null) sessionStorage.removeItem(key); else sessionStorage.setItem(key, v); } catch (e) { /* ohne Merken */ } }; const set = (p) => H().callService('light', 'turn_on', { entity_id: c.entity, brightness_pct: p });
      const pct = s.state === 'on' && s.attributes.brightness != null ? Math.round(s.attributes.brightness / 2.55) : null;
      if (s.state === 'off') { mem(null); return null; }
      if (tv && pct != null && pct > o.level + 4) return { icon: 'mdi:movie-open-outline', color: '#A78BFA', title: `${nameOf(tv.entity_id)} läuft`, text: `Licht steht auf ${pct} %`, btn: `Auf ${o.level} %`, act: () => { mem(pct); return set(o.level); } };
      if (!tv && o.back && was && pct != null && pct <= o.level + 4) return { icon: 'mdi:lightbulb-on-outline', color: '#FFC861', title: 'Der Film ist aus', text: `Vorher waren es ${was} %`, btn: 'Wieder heller', act: () => { mem(null); return set(was); } };
      return null;
    },
    trip(c, o) {
      if (!o.calendars.length) return null; const ev = o.calendars.flatMap((id) => events(id, o.hours)).filter((e) => e.t > Date.now()).sort((a, b) => a.t - b.t)[0]; if (!ev) return null;
      const norm = (x) => String(x || '').toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); const where = ` ${norm(ev.place)} `;
      const fits = (stop) => { const w = norm(stop).split(' ').filter((x) => x.length > 2); if (!w.length) return 0; if (w.every((x) => where.includes(` ${x} `))) return 2; return w[0].length > 3 && where.includes(` ${w[0]} `) && w[0] === 'berlin' ? 1 : 0; };
      let ride = o.ride; for (const p of o.places) { const m = /^(.*?)[\s:=,]+(\d+)\s*(min\.?)?$/i.exec(String(p).trim()); if (m && where.includes(` ${norm(m[1])} `)) { ride = Number(m[2]); break; } }
      const walk = o.walk * 6e4; const need = ev.t - (ride + o.buffer) * 6e4; const all = arr(st(c.entity)?.attributes.next_departures).filter((d) => !d.is_cancelled && !d.isCancelled && d.departure_timestamp).map((d) => ({ d, t: d.departure_timestamp * 1000, f: Math.max(fits(d.destination), ...arr(d.route_details).map((x) => fits(x?.name)), 0) })).sort((a, b) => a.t - b.t);
      const top = Math.max(0, ...all.map((x) => x.f)); const fit = all.filter((x) => x.f && x.f === top && x.t - walk > Date.now() - 6e4); const ok = fit.filter((x) => x.t <= need).at(-1); const title = `${ev.name}, ${hm(ev.t)}`; const mins = (t) => Math.round((t - Date.now()) / 6e4);
      const more = ok && fit.some((x) => x.t > need); // erst wenn auch ein späterer Zug in der Liste steht, ist es sicher der letzte passende
      if (ok && (more || need - ok.t < 20 * 6e4)) { const go = ok.t - walk; const n = mins(go); return { icon: 'mdi:walk', color: n <= 5 ? '#FF8A5C' : '#4ADE80', title, text: `${ok.d.train} um ${hm(ok.t)}, losgehen ${n <= 0 ? 'jetzt' : n < 60 ? `in ${n} Min.` : `um ${hm(go)}`}`, pulse: n <= 5 }; }
      if (need - walk > Date.now()) return { icon: 'mdi:calendar-clock', color: '#7C9CFF', title, text: top || !all.length ? `Losgehen spätestens gegen ${hm(need - walk)}. Der Zug steht noch nicht in der Liste` : `Losgehen spätestens gegen ${hm(need - walk)}. Kein Halt passt zum Ort` };
      if (fit.length) return { icon: 'mdi:clock-alert-outline', color: '#FF8A5C', title, text: `Wird knapp: nächster Zug ${hm(fit[0].t)}, am Ziel etwa ${hm(fit[0].t + ride * 6e4)}` }; return null;
    },
    power(c, o, el) {
      const run = (() => { try { return /run|lauft|läuft|delayed|pause|aborting/i.test(String(el._v?.('state') || '')); } catch (e) { return false; } })(); if (run && !o.running) return null;
      const l = (o.sensors.length ? o.sensors.map(st).filter(Boolean) : Object.values(H().states).filter((s) => s.attributes.device_class === 'power' && s.attributes.unit_of_measurement === 'W')).filter((s) => num(s.state) != null);
      const w = l.length ? l.reduce((a, s) => a + num(s.state), 0) : null; const p = num(st(o.price)?.state); const cheap = o.cheap > 0 && p != null; const sub = [w != null ? `Gerade ${Math.round(w).toLocaleString('de-DE')} W` : '', p != null ? `${p.toLocaleString('de-DE', { maximumFractionDigits: 2 })} ${st(o.price).attributes.unit_of_measurement || ''}`.trim() : ''].filter(Boolean).join(' · ');
      if (w == null && !cheap) return null; if (w != null && w >= o.high) return { icon: 'mdi:transmission-tower', color: '#FF8A5C', title: 'Lieber später waschen', text: `${sub}, es läuft schon viel` }; if (cheap && p > o.cheap) return { icon: 'mdi:cash-clock', color: '#FFC861', title: 'Strom ist gerade teurer', text: sub };
      if ((w == null || w <= o.low) && (!o.cheap || cheap)) return { icon: 'mdi:leaf', color: '#4ADE80', title: 'Guter Moment zum Waschen', text: sub }; return null;
    },
  };

  // ------------------------------------------------ Aussehen
  const CSS = `
    :host([rl]) { position: relative; }
    .rl-tip { display: flex; align-items: center; gap: 12px; margin: 8px 0 0; padding: 11px 12px 11px 14px; border-radius: 20px; font-family: var(--ha-font-family-body, Roboto, sans-serif); color: var(--primary-text-color); background: color-mix(in srgb, var(--rl-c) 15%, transparent); border: 1px solid color-mix(in srgb, var(--rl-c) 38%, transparent); animation: rl-in .45s cubic-bezier(.2,1.2,.4,1); }
    .rl-tip > ha-icon { flex: none; --mdc-icon-size: 24px; color: color-mix(in srgb, var(--rl-c) var(--rh-accent-mix, 100%), #10183a); } .rl-tip.pulse > ha-icon { animation: rl-p 1.8s ease-in-out infinite; } .rl-tip span { flex: 1; min-width: 0; display: grid; gap: 1px; } .rl-tip b { font-size: 15px; font-weight: 650; line-height: 1.3; } .rl-tip small { font-size: 13px; line-height: 1.35; opacity: .75; }
    .rl-tip button { flex: none; min-height: 40px; padding: 0 15px; border: 0; border-radius: 20px; font: inherit; font-size: 14px; font-weight: 650; cursor: pointer; color: #14161c; background: var(--rl-c); transition: transform .12s; } .rl-tip button:active, .rl-key:active { transform: scale(.94); }
    .rl-key { position: absolute; z-index: 3; right: 10px; bottom: -9px; display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 10px 0 8px; border: 1px solid rgba(255,255,255,.16); border-radius: 13px; font: 600 12px/1 var(--ha-font-family-body, Roboto, sans-serif); color: #fff; background: #262b3b; box-shadow: 0 4px 12px rgba(0,0,0,.3); --mdc-icon-size: 15px; } .rl-key ha-icon { display: flex; color: var(--rl-c); } button.rl-key { cursor: pointer; } button.rl-key::before { content: ""; position: absolute; inset: -9px -6px; }
    .rl-tip button:focus-visible, .rl-key:focus-visible { outline: 2px solid var(--rl-c); outline-offset: 2px; }
    @keyframes rl-in { from { opacity: 0; transform: translateY(-6px); } } @keyframes rl-p { 50% { transform: scale(1.18); } } @media (prefers-reduced-motion: reduce) { .rl-tip, .rl-tip > ha-icon { animation: none !important; } }`;
  const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS);
  const attr = (el, a, v) => { if (v == null || v === false) { if (el.hasAttribute(a)) el.removeAttribute(a); } else { const t = v === true ? '' : String(v); if (el.getAttribute(a) !== t) el.setAttribute(a, t); } };
  const prop = (el, p, v) => { if (el.style.getPropertyValue(p) !== String(v)) el.style.setProperty(p, v); };
  const wear = (el, s) => { if (!el.shadowRoot.adoptedStyleSheets.includes(s)) el.shadowRoot.adoptedStyleSheets = [...el.shadowRoot.adoptedStyleSheets, s]; };
  // Nur Dauerbewegungen anhalten. Einmalige Bewegungen blenden etwas ein und müssen zu Ende laufen, sonst bliebe es unsichtbar
  const still = (el, on) => {
    attr(el, 'rl-calm', on); if (!on && !el._rlStill) return; el._rlStill = on;
    (el.shadowRoot.getAnimations?.() || []).forEach((a) => { if (on) { if (a.playState === 'running' && a.effect?.getTiming().iterations === Infinity && !a.effect.target?.closest?.('.rl-tip')) { a.pause(); a._rl = true; } } else if (a._rl) { a._rl = false; a.play(); } });
  };
  const icon = (n) => { const i = document.createElement('ha-icon'); i.setAttribute('icon', n); return i; };
  const tip = (el, t) => {
    let e = [...el.shadowRoot.children].find((x) => x.classList.contains('rl-tip')); const key = t ? JSON.stringify([t.icon, t.color, t.title, t.text, t.btn, t.pulse]) : ''; if (!t) { e?.remove(); return; } if (e && e._k === key) { e._act = t.act; return; }
    const n = e || document.createElement('div'); n._k = key; n._act = t.act; n.className = `rl-tip${t.pulse ? ' pulse' : ''}`; n.setAttribute('role', 'status'); n.style.setProperty('--rl-c', t.color); const s = document.createElement('span'); const b = document.createElement('b'); b.textContent = t.title; const m = document.createElement('small'); m.textContent = t.text; s.append(b, m); n.replaceChildren(icon(t.icon), s);
    if (t.btn) { const k = document.createElement('button'); k.type = 'button'; k.textContent = t.btn; k.addEventListener('click', (x) => { x.stopPropagation(); k.disabled = true; Promise.resolve(n._act?.()).catch(() => {}).finally(() => { k.disabled = false; setTimeout(tick, 400); }); }); n.append(k); }
    if (!e) el.shadowRoot.append(n);
  };
  const chip = (el, t) => {
    let e = [...el.shadowRoot.children].find((x) => x.classList.contains('rl-key')); const key = t ? JSON.stringify([t.icon, t.color, t.text, !!t.act]) : ''; if (!t) { e?.remove(); return; } if (e?._k === key) return; e?.remove();
    e = document.createElement(t.act ? 'button' : 'div'); e._k = key; e.className = 'rl-key'; e.style.setProperty('--rl-c', t.color); e.append(icon(t.icon)); if (t.text) e.append(document.createTextNode(t.text)); if (t.label) { e.setAttribute('aria-label', t.label); e.title = t.label; } if (t.act) { e.type = 'button'; e.addEventListener('click', (x) => { x.stopPropagation(); t.act(); }); } el.shadowRoot.append(e);
  };
  const keyOf = (id, o) => {
    const r = R.got[id]; if (!r) return null; const left = r.left == null ? null : Math.max(0, Math.round(r.left / 60)); const time = (m) => (m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} Std.` : `${m} Min.`);
    if (r.away && r.level !== 'read') return o.lock ? { icon: 'mdi:home-lock', color: '#FF8A8E', text: 'Nur zu Hause', label: 'Lässt sich nur im Heimnetz steuern' } : null;
    if (r.level === 'control' && !r.pin) return left != null && o.time ? { icon: 'mdi:timer-sand', color: left > 10 ? '#FF8FC0' : '#FF8A5C', text: time(left), label: 'So viel Zeit ist heute noch übrig' } : null;
    if (r.pin) return o.pin ? { icon: r.level === 'control' ? 'mdi:lock-open-variant-outline' : 'mdi:lock-outline', color: '#C59BFF', text: 'PIN', label: r.level === 'control' ? 'Mit PIN freigeschaltet' : 'Verlangt eine PIN' } : null;
    if (R.info.ask && o.ask) return r.wait ? { icon: 'mdi:clock-outline', color: '#FFC861', text: 'Gefragt' } : { icon: left === 0 ? 'mdi:timer-sand-empty' : 'mdi:hand-wave-outline', color: '#FFC861', text: 'Fragen', label: `Um ${o.minutes} Minuten bitten`, act: () => { r.wait = true; tick(); H().connection.sendMessagePromise({ type: 'raspward/ask', kind: 'entity', target: id, minutes: o.minutes }).then(() => rightsLoad(true).then(tick), (e) => { r.wait = false; tick(); root().dispatchEvent(new CustomEvent('hass-notification', { detail: { message: e?.message || 'Das hat nicht geklappt' } })); }); } };
    return o.lock ? { icon: left === 0 ? 'mdi:timer-sand-empty' : 'mdi:lock', color: '#FF8A8E', text: left === 0 ? 'Zeit um' : '', label: 'Lässt sich gerade nicht steuern' } : null;
  };

  // ------------------------------------------------ Takt: einmal je Sekunde alles nachziehen, nur Änderungen werden gezeichnet
  const cards = new Set(); const confOf = (el) => el._config || el._c || el._rlc || {};
  const one = (el) => {
    const c = confOf(el); const tag = el.localName; if (!el.shadowRoot) return; const edit = !!el.closest?.('.element-preview, hui-card-preview'); wear(el, sheet); attr(el, 'rl', true);
    ['rl-fill', 'rl-line', 'rl-acc', 'rl-soft', 'rl-back'].forEach((a) => attr(el, a, null)); // Reste der ersten Fassung
    const k = opt(tag, c, 'calm'); still(el, k.on && !edit && !!cinema(k));
    const s = SPECIAL[tag]; if (s) { const o = opt(tag, c, s); let t = null; if (o.on) { try { t = TIP[s](c, o, el); } catch (e) { t = null; } } tip(el, t); }
    const r = opt(tag, c, 'rights'); const id = r.on && mainOf(el, c); if (id) R.want.add(id); chip(el, id && !H().user?.is_admin ? keyOf(id, r) : null);
  };
  // Die erste Fassung hat auch die Navbar eingefärbt. Liegt sie noch im Zwischenspeicher, bliebe die Farbe sonst stehen
  const clean = () => { const b = root()?.shadowRoot?.querySelector('home-assistant-main')?.shadowRoot?.querySelector('ha-panel-lovelace')?.shadowRoot?.querySelector('hui-root')?.shadowRoot?.querySelector(`${NAV}-view`); if (b) { attr(b, 'rl-nav', null); b.style.removeProperty('--rl-m'); } };
  const tick = () => {
    const h = H(); if (!h?.states || document.hidden) return; join(h);
    memo.clear(); R.want.clear(); cards.forEach((el) => { if (!el.isConnected) { if (!el._rlGone) el._rlGone = Date.now(); else if (Date.now() - el._rlGone > 6e5) cards.delete(el); return; } el._rlGone = 0; try { one(el); } catch (e) { /* eine Karte darf die anderen nicht stören */ } }); clean(); rightsLoad(); known.forEach(edits);
  };
  let conn = null; const join = (h) => { if (conn === h.connection) return; conn = h.connection; conn.subscribeMessage((m) => { shared = m.value || {}; editors.forEach((e) => e.again()); tick(); }, { type: 'frontend/subscribe_system_data', key: KEY }).catch(() => {}); };

  // ------------------------------------------------ Editor
  const L = {
    calm: ['Ruhiger beim Fernsehen', 'mdi:television-ambient-light'], rights: ['Rechte aus RaspWard', 'mdi:shield-lock-outline'],
    rain: ['Warnung bei Regen und Gewitter', 'mdi:weather-lightning-rainy'], dim: ['Kinomodus', 'mdi:movie-open-outline'], trip: ['Losgehen zum Termin', 'mdi:walk'], power: ['Guter Moment zum Waschen', 'mdi:leaf'],
  };
  const bool = { boolean: {} }; const slide = (min, max, step, unit) => ({ number: { min, max, step, mode: 'slider', unit_of_measurement: unit } }); const ent = (domain, multiple = true, extra = {}) => ({ entity: { multiple, filter: [].concat(domain).map((d) => ({ domain: d, ...extra })) } }); const pick = (o) => ({ select: { mode: 'dropdown', options: Object.entries(o).map(([value, label]) => ({ value, label })) } });
  const PLAY = pick({ playing: 'Nur wenn etwas läuft', on: 'Sobald das Gerät an ist' });
  // [Feld, Beschriftung, Auswahl, Hilfe, nur wenn]
  const F = {
    calm: [['on', 'Bewegungen anhalten', bool, 'Solange der Fernseher läuft, stehen die Animationen dieser Karte still.'], ['players', 'Fernseher', ent('media_player'), 'Leer: wird selbst gefunden.'], ['when', 'Wann?', PLAY]],
    rights: [['on', 'Rechte anzeigen', bool, 'Nur für Personen ohne Administratorrechte und nur mit RaspWard.'], ['lock', 'Schloss bei Gesperrtem', bool], ['pin', 'Hinweis auf PIN', bool], ['time', 'Restzeit vom Zeitbudget', bool], ['ask', 'Knopf „Fragen“', bool, 'Erscheint, wenn „Darf ich?“ für die Person erlaubt ist.'], ['minutes', 'Um wie viele Minuten bitten', slide(5, 240, 5, 'Min.')]],
    rain: [['on', 'Warnung zeigen', bool, 'Erinnert ans Fenster, wenn Regen oder Gewitter kommt.'], ['lightning', 'Entfernung der Blitze', ent('sensor'), 'Leer: wird selbst gefunden.'], ['km', 'Gewitter ab', slide(1, 100, 1, 'km')], ['rain', 'Auch bei Regen', bool], ['weather', 'Wetter', ent('weather', false), 'Leer: das erste Wetter.', (v) => v.rain], ['hours', 'So weit vorausschauen', slide(1, 12, 1, 'Std.'), '', (v) => v.rain], ['closed', 'Auch wenn alle Fenster zu sind', bool, 'Rät dann, mit dem Lüften zu warten.']],
    dim: [['on', 'Dimmen anbieten', bool, 'Läuft der Fernseher, erscheint ein Knopf zum Dimmen.'], ['players', 'Fernseher', ent('media_player'), 'Leer: wird selbst gefunden.'], ['when', 'Wann?', PLAY], ['level', 'Dimmen auf', slide(1, 80, 1, '%')], ['back', 'Danach „Wieder heller“ anbieten', bool]],
    trip: [['on', 'Hinweis zeigen', bool, 'Nimmt den nächsten Termin mit Ort und sucht den passenden Zug.'], ['calendars', 'Kalender', ent('calendar'), 'Ohne Auswahl erscheint nichts.'], ['hours', 'So weit vorausschauen', slide(1, 48, 1, 'Std.')], ['walk', 'Fußweg zum Bahnhof', slide(0, 60, 1, 'Min.')], ['ride', 'Übliche Fahrzeit', slide(5, 180, 5, 'Min.'), 'Die Bahn liefert keine Ankunftszeiten, deshalb geschätzt.'], ['places', 'Fahrzeit für einzelne Orte', { text: { multiple: true } }, 'Ort und Minuten, zum Beispiel: Berlin 45'], ['buffer', 'Zeit am Ziel', slide(0, 60, 5, 'Min.'), 'Vom Zug bis zum Termin.']],
    power: [['on', 'Hinweis zeigen', bool, 'Nicht, während schon gewaschen wird.'], ['sensors', 'Leistung von', ent('sensor', true, { device_class: 'power' }), 'Leer: alle Leistungssensoren zusammen.'], ['low', 'Wenig Strom unter', { number: { min: 0, max: 20000, step: 10, mode: 'box', unit_of_measurement: 'W' } }], ['high', 'Viel Strom ab', { number: { min: 0, max: 20000, step: 10, mode: 'box', unit_of_measurement: 'W' } }], ['price', 'Strompreis', ent(['sensor', 'input_number'], false), 'Freiwillig.'], ['cheap', 'Günstig bis', { number: { min: 0, max: 200, step: 0.1, mode: 'box' } }, 'In der Einheit des Strompreises, 0: Preis nicht beachten.', (v) => v.price], ['running', 'Auch während des Waschens zeigen', bool]],
  };
  const editors = new Set();
  class Shell extends HTMLElement {
    connectedCallback() { this.style.display = 'block'; this.dataset.rhl = '1'; editors.add(this); } disconnectedCallback() { editors.delete(this); }
    set hass(h) { this._hass = h; if (this._in) this._in.hass = h; if (this._form) this._form.hass = h; } get hass() { return this._hass; } set lovelace(l) { this._ll = l; if (this._in) this._in.lovelace = l; }
    init(tag, inner) { this._tag = tag; this._in = inner; this.append(inner); inner.addEventListener('config-changed', (e) => { e.stopPropagation(); const c = { ...e.detail.config }; delete c.link; if (this._c?.link) c.link = this._c.link; this._send(c); }); return this; }
    setConfig(c) { this._c = c; const b = { ...c }; delete b.link; const k = JSON.stringify(b); if (k !== this._key) { this._key = k; this._in.setConfig(b); } this._draw(); }
    _send(c) { this._c = c; const b = { ...c }; delete b.link; this._key = JSON.stringify(b); this._draw(); this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config: c } })); }
    _kinds() { return kinds(this._tag).filter((k) => k !== 'rights' || this._c?.link?.rights || mainOf(null, this._c || {})); } // Rechte gibt es nur bei Karten, die etwas steuern
    again() { if (this._c) this._draw(); }
    _values() { return Object.fromEntries(this._kinds().map((k) => [k, opt(this._tag, this._c, k)])); }
    // Nur Abweichungen vom Standard kommen in die Karte
    _store(v) { const link = {}; this._kinds().forEach((k) => { const s = std(this._tag, k); const d = Object.fromEntries(Object.keys(BASE[k]).filter((x) => !same(v[k]?.[x] ?? (Array.isArray(s[x]) ? [] : typeof s[x] === 'string' ? '' : s[x]), s[x])).map((x) => [x, v[k][x] ?? (Array.isArray(s[x]) ? [] : '')])); if (Object.keys(d).length) link[k] = d; }); const c = { ...this._c }; delete c.link; if (Object.keys(link).length) c.link = link; this._send(c); }
    async _draw() {
      if (!this._form) {
        if (this._wait) return; this._wait = true; await customElements.whenDefined('ha-form'); const f = document.createElement('ha-form'); f.style.cssText = 'display:block;margin-top:24px';
        const at = (x, o) => { const p = (o?.path || []).find?.((y) => F[y]); return p || this._of?.get(x); }; const find = (x, o) => { const k = at(x, o); return k && F[k].find((y) => y[0] === x.name); };
        f.computeLabel = (x, d, o) => x.title || find(x, o)?.[1] || x.name; f.computeHelper = (x, o) => find(x, o)?.[3] || undefined;
        f.addEventListener('value-changed', (e) => { e.stopPropagation(); const v = e.detail.value?.link; if (v) this._store(v); }); f.hass = this._hass; this._form = f; this.append(f);
        if (COMMON.some((k) => this._kinds().includes(k))) { const b = this._all = document.createElement('div'); b.style.cssText = 'margin-top:12px'; b.innerHTML = '<button type="button" style="min-height:44px;padding:0 18px;border:0;border-radius:22px;font:inherit;font-size:14px;font-weight:600;cursor:pointer;color:var(--primary-text-color);background:color-mix(in srgb,var(--primary-color) 22%,transparent)">Für alle Karten übernehmen</button><p style="margin:8px 2px 0;font-size:13px;line-height:1.45;color:var(--secondary-text-color)"></p>'; b.firstChild.addEventListener('click', () => this._share()); this.append(b); }
      }
      if (!this._c) return; const v = this._values(); const shape = []; this._of = new Map();
      this._kinds().forEach((k) => { const l = F[k].filter((x) => (x[0] === 'on' || v[k].on) && (!x[4] || x[4](v[k]))).map(([name, , selector]) => ({ name, selector })); l.forEach((x) => this._of.set(x, k)); shape.push({ type: 'expandable', name: k, title: `${L[k][0]}${v[k].on ? '' : ' (aus)'}`, icon: L[k][1], schema: l }); });
      const sig = JSON.stringify(shape); if (sig !== this._sig) { this._sig = sig; this._form.schema = [{ type: 'expandable', name: 'link', title: 'Verbindungen', icon: 'mdi:connection', schema: shape }]; } this._form.data = { link: v };
      if (this._all) { this._all.hidden = !this._hass?.user?.is_admin; if (!this._said) this._all.lastChild.textContent = `Speichert ${this._kinds().filter((k) => COMMON.includes(k)).map((k) => `„${L[k][0]}“`).join(', ')} als Standard für alle RaspHome-Karten. Karten mit eigener Einstellung behalten sie.`; }
    }
    async _share() { const v = this._values(); const next = { ...shared }; this._kinds().filter((k) => COMMON.includes(k)).forEach((k) => { next[k] = Object.fromEntries(Object.entries(v[k]).filter(([x, y]) => !same(y, BASE[k][x]))); }); const p = this._all.lastChild; this._said = true; try { await this._hass.callWS({ type: 'frontend/set_system_data', key: KEY, value: next }); shared = next; this._store(v); p.textContent = 'Gespeichert. Gilt jetzt für alle RaspHome-Karten.'; tick(); } catch (e) { p.textContent = `Das hat nicht geklappt: ${e?.message || e}`; } }
  }
  const FRAME = `rasphome-link-editor-${VERSION.replace(/\./g, '-')}`; if (!customElements.get(FRAME)) customElements.define(FRAME, Shell);
  const edit = (tag, el) => { if (!el || tag === NAV || el.dataset?.rhl || el.localName?.startsWith('rasphome-link-editor') || [...(el.querySelectorAll?.('*') || [])].some((x) => x.localName.startsWith('rasphome-link-editor'))) return el; return document.createElement(FRAME).init(tag, el); };

  // ------------------------------------------------ An die Karten hängen (wie „Hintergrund transparent“)
  window.__rhLink = { version: VERSION, add: (el, c) => { if (el.localName !== NAV) { el._rlc = c; cards.add(el); } }, edit, tick, stop() { clearInterval(timer); } };
  const now = () => window.__rhLink; const mark = (v, f) => { v._rhl = true; v._rh2 = f._rh2; return v; };
  const cfg = (f) => mark(function rlCfg(c) { const r = f.call(this, c); now().add(this, c); return r; }, f);
  const tags = () => [...new Set([...(window.customCards || []).map((x) => String(x?.type || '').replace(/^custom:/, '')), ...Object.keys(window.__rhCards || {})])].filter((t) => /^(rasphome-|rh-)/.test(t) && !SKIP.test(t));
  const found = (r) => r.querySelectorAll('*').forEach((e) => { if (known.has(e.localName) && (e._config || e._c)) now().add(e, e._config || e._c); if (e.shadowRoot) found(e.shadowRoot); });
  const known = new Set(); let soon;
  // Eine andere Datei kann den Editor später noch einmal setzen, deshalb wird das im Takt nachgesehen
  const edits = (tag) => { const cls = customElements.get(tag); const g = cls?.getConfigElement; if (g && !g._rhl) { try { cls.getConfigElement = mark(async function rlEd(...a) { return now().edit(tag, await g.apply(this, a)); }, g); } catch (e) { /* ohne Verbindungen im Editor */ } } };
  const attach = () => tags().forEach((tag) => customElements.whenDefined(tag).then(() => {
    known.add(tag); const cls = customElements.get(tag); const reg = window.__rhCards?.[tag]; const d = reg?.impl[0].setConfig;
    if (d?.value) { if (!d.value._rhl) reg.impl[0].setConfig = { ...d, value: cfg(d.value) }; } else if (cls.prototype.setConfig && !cls.prototype.setConfig._rhl) cls.prototype.setConfig = cfg(cls.prototype.setConfig);
    edits(tag);
    clearTimeout(soon); soon = setTimeout(() => { found(document); tick(); }, 60);
  }));
  const timer = setInterval(tick, 1000); attach(); [300, 1500, 4500, 9000].forEach((t) => setTimeout(attach, t));
  console.info(`%c RASPHOME-VERBUND %c ${VERSION} `, 'background:#7C9CFF;color:#14161c', '');
})();
