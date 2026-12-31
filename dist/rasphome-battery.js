// RaspHome Batterien – Geräte aus Battery Notes mit Einkaufsliste, mit Editor
//   rasphome-battery   Batterien aus Battery Notes als Füllstand, mit Einkaufsliste
const RH_PL_VERSION = '1.1.3';
const rhPEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhPNum = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const rhPRnd = (i, k = 1) => { const x = Math.sin(i * 91.7 + k * 13.3) * 4375.5; return x - Math.floor(x); };
const rhPRep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
const rhPWave = (cls = '') => `<svg class="wv ${cls}" viewBox="0 0 400 200" preserveAspectRatio="none"><path d="M0 12${' q25 -14 50 0 t50 0'.repeat(4)} V200 H0 Z"></path></svg>`;
const RH_PL_CSS = `
  :host { display: block; } * { box-sizing: border-box; }
  ha-card { position: relative; padding: 16px 18px; border-radius: 26px; overflow: hidden; color: var(--primary-text-color); background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); }
  ha-card.bare { background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; padding: 4px; overflow: visible; }
  ha-icon { display: flex; } button { font: inherit; color: inherit; background: none; border: none; padding: 0; margin: 0; cursor: pointer; text-align: left; -webkit-tap-highlight-color: transparent; } button:focus-visible, [tabindex]:focus-visible { outline: 2px solid var(--a, #7FD4FF); outline-offset: 2px; }
  .name { font-size: 14px; font-weight: 600; } .big { font-size: 38px; line-height: 1.1; font-weight: 700; letter-spacing: -1px; font-variant-numeric: tabular-nums; } .big small { font-size: 17px; font-weight: 500; opacity: 0.6; margin-left: 4px; letter-spacing: 0; } .mut { font-size: 13px; line-height: 1.4; opacity: 0.7; }
  .wv { position: absolute; left: 0; top: 0; width: 200%; height: 100%; animation: flow 7s linear infinite; } .wv.b { top: -4%; opacity: 0.5; animation-duration: 11s; animation-direction: reverse; } .wv path { fill: currentColor; }
  @keyframes flow { to { transform: translateX(-50%); } } @keyframes spin { to { transform: rotate(360deg); } }
  .still *, .still *::before, .still *::after { animation: none !important; } @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }`;

// Gemeinsame Bausteine, werden in jede Karte kopiert
class RhPlusBase {
  set hass(hass) { this._hass = hass; if (this._config && !this._built) { this._built = true; this._html = {}; this._build(); } if (this._config) this._update(); }
  _init(config) {
  this._config = config;
  if (!this.shadowRoot) {
  this.attachShadow({ mode: 'open' });
  this.shadowRoot.addEventListener('click', (e) => { const t = e.target.closest('[data-e],[data-a]'); if (!t) return; if (t.dataset.a) this._act(t.dataset.a, t); else if (t.dataset.e) this._info(t.dataset.e); });
  }
  this._built = false;
  if (this._hass) this.hass = this._hass;
  }
  _act() {}
  _q(s) { return this.shadowRoot.querySelector(s); }
  _val(id) { const v = parseFloat(this._hass.states[id]?.state); return Number.isNaN(v) ? null : v; }
  _put(k, html) { if (this._html[k] !== html) { this._html[k] = html; this._q(`[data-s=${k}]`).innerHTML = html; } }
  _fire(type, detail) { this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail })); }
  _info(entityId) { this._fire('hass-more-info', { entityId }); }
  async _call(domain, service, data) { try { await this._hass.callService(domain, service, data); } catch (e) { this._fire('hass-notification', { message: `RaspHome: ${e?.message || e}` }); } }
  _shell(css, body, cls = '') { this.shadowRoot.innerHTML = `<style>${RH_PL_CSS}${css}</style><ha-card class="${this._config.animate === false ? 'still' : ''} ${cls}">${body}</ha-card>`; }
}

// ------------------------------------------------------------------ Batterien
class RasphomeBattery extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-battery-editor'); }
  static getStubConfig() { return {}; }
  setConfig(config) { this._init({ name: 'Batterien', low: 20, first: 6, phones: false, animate: true, ...config }); }

  // Nur neu rechnen, wenn sich an einer der Batterien etwas geändert hat
  _list() {
  const h = this._hass; const m = this._memo;
  if (m && m.c === this._config && m.e === h.entities && m.d === h.devices && m.dep.every(([id, st]) => h.states[id] === st)) return m.l;
  const l = this._scan(); const dep = l.flatMap((x) => x.dep).map((id) => [id, h.states[id]]);
  this._memo = { c: this._config, e: h.entities, d: h.devices, dep, l }; return l;
  }

  _scan() {
  const h = this._hass; const c = this._config; const skip = new Set(c.exclude || []); const sib = {};
  Object.values(h.entities || {}).forEach((e) => { if (e.device_id) (sib[e.device_id] = sib[e.device_id] || []).push(e.entity_id); });
  // Nur Geräte aus Battery Notes: die haben dort einen Sensor für den Batterietyp
  const noted = (id) => (sib[h.entities?.[id]?.device_id] || []).some((x) => /_battery_type$/.test(x) && (h.entities[x].platform || 'battery_notes') === 'battery_notes');
  const bat = Object.keys(h.states).filter((id) => { const a = h.states[id].attributes; return id.startsWith('sensor.') && a.device_class === 'battery' && a.unit_of_measurement === '%'; });
  const own = new Set(bat.filter((id) => !/_battery_plus$/.test(id)).map((id) => h.entities?.[id]?.device_id).filter(Boolean));
  const ids = c.entities?.length ? c.entities : bat.filter((id) => (/_battery_plus$/.test(id) ? noted(id) && !own.has(h.entities[id].device_id) : c.all || noted(id) || (c.phones && /_battery_level$/.test(id))));
  return ids.filter((id) => h.states[id] && !skip.has(id)).map((id) => {
  const s = h.states[id]; const mine = sib[h.entities?.[id]?.device_id] || []; const v = parseFloat(s.state);
  const type = h.states[mine.find((x) => /_battery_type$/.test(x))]?.state; const area = h.entities?.[id]?.area_id || h.devices?.[h.entities?.[id]?.device_id]?.area_id;
  const load = h.states[mine.find((x) => /_battery_state$/.test(x))]?.state;
  return { id, dep: [id, ...mine.filter((x) => /_battery_(type|state)$/.test(x))], v: Number.isNaN(v) ? null : v, dev: h.devices?.[h.entities?.[id]?.device_id]?.name_by_user || h.devices?.[h.entities?.[id]?.device_id]?.name || '', type: type && !['unknown', 'unavailable'].includes(type) ? type : /_battery_level$/i.test(id) ? 'Akku' : '', charge: /^charging$/i.test(load || ''), area: h.areas?.[area]?.name || '', name: String(s.attributes.friendly_name || id).replace(/\s+(Batterie\+?|Battery( level)?)$/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ') };
  }).sort((a, b) => (a.v ?? 999) - (b.v ?? 999) || a.name.localeCompare(b.name));
  }

  // ---- Einkaufsliste: gleiche Schreibweise wie die Automation „Batterien nachkaufen“, z. B. „1× CR2032 – Fenster“
  _todo() { const l = this._config.list; if (l === 'none') return null; return l || Object.keys(this._hass.states).find((id) => /^todo\..*batterie/.test(id)) || null; }
  _entry(x) { const t = !x.type || x.type === 'Akku' ? '' : /^\d+\s*[×x]/.test(x.type) ? x.type.replace(/^(\d+)\s*[×x]\s*/, '$1× ') : `1× ${x.type}`; return `${t || '1× Batterie'} – ${x.dev || x.name}`; }
  _on(x) { const e = this._entry(x); const names = [x.dev, x.name].filter(Boolean); return (this._items || []).find((i) => i.status !== 'completed' && (i.summary === e || names.some((n) => i.summary.endsWith(`– ${n}`)))); }
  _watch() {
  const id = this._todo();
  if (this._sub?.id === id || !this._hass?.connection?.subscribeMessage || !this.isConnected) return;
  this._unwatch(); if (!id) { this._items = null; return; }
  const sub = this._sub = { id };
  sub.off = this._hass.connection.subscribeMessage((m) => {
  if (this._sub !== sub) return;
  if (!this.isConnected) { this._unwatch(); return; }
  this._items = m.items || []; this._wait = null; if (this._built) this._update();
  }, { type: 'todo/item/subscribe', entity_id: id });
  Promise.resolve(sub.off).catch(() => { this._items = null; });
  }
  _unwatch() { const o = this._sub; this._sub = null; if (o?.off) Promise.resolve(o.off).then((f) => f?.()).catch(() => {}); }

  _add(list) {
  const id = this._todo(); const desc = (this._hass.states[id]?.attributes.supported_features || 0) & 64; this._wait = new Set(list.map((x) => x.id)); clearTimeout(this._waitT); this._waitT = setTimeout(() => { this._wait = null; this._update(); }, 5000);
  list.forEach((x) => { this._fly(x.id); this._call('todo', 'add_item', { entity_id: id, item: this._entry(x), ...(desc && x.v != null ? { description: `Akkustand: ${Math.round(x.v)} %` } : {}) }); });
  }

  // Bewegung nur über fertige Ebenen (transform, clip-path), das Layout ändert sich genau einmal
  _play(list, ms, done) {
  this._moves?.forEach((x) => x.finish()); const card = this._q('ha-card');
  if (this._config.animate === false || !card.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { done?.(); return; }
  card.classList.add('busy'); const mine = this._moves = list.map(([el, k]) => el.animate(k, { duration: ms, easing: 'cubic-bezier(.25,.8,.25,1)', fill: 'both' }));
  mine[0].onfinish = () => { if (this._moves === mine) this._moves = null; done?.(); mine.forEach((x) => x.cancel()); card.classList.remove('busy'); if (this._late && !this._moves) { this._late = false; this._update(); } };
  }
  _fold() {
    const cart = this._q('.cart'); cart.classList.toggle('sel', this._show); cart.setAttribute('aria-expanded', this._show);
    const wrap = this._q('.wrap'); const bg = this._q('.bg'); const open = !!this._show; const S = document.scrollingElement;
    this._moves?.forEach((x) => x.finish());
    // Beide Endzustände einmal ausmessen, auch ob die Seite unten kürzer wird und deshalb mitrollen muss
    const st0 = S.scrollTop; wrap.classList.remove('open'); const h0 = bg.offsetHeight; const y0 = this._q('.below').offsetTop; const st1 = open ? st0 : S.scrollTop;
    wrap.classList.add('open'); const h1 = bg.offsetHeight; const d = this._q('.below').offsetTop - y0; const jump = (y) => S.scrollTo({ top: y, behavior: 'instant' }); if (S.scrollTop !== st0) jump(st0);
    const go = (a, b) => (open ? [a, b] : [b, a]);
    this._play([[this._q('.below'), go({ transform: `translateY(${-d}px)` }, { transform: 'translateY(0)' })], [wrap, go({ clipPath: 'inset(0 0 100% 0)', opacity: 0 }, { clipPath: 'inset(0 0 0% 0)', opacity: 1 })], [bg, go({ height: `${h0}px` }, { height: `${h1}px` })]], 300, () => { wrap.classList.toggle('open', !!this._show); if (st1 !== st0) jump(st1); });
    if (st1 !== st0 && this._moves) { const mine = this._moves; const step = () => { if (this._moves !== mine) return; jump(st0 + (st1 - st0) * (mine[0].effect.getComputedTiming().progress ?? 1)); requestAnimationFrame(step); }; requestAnimationFrame(step); }
  }

  // Kleiner Wagen fährt von der Batterie nach oben in die Ecke
  _fly(id) {
  const a = this._cells[id]?.querySelector('.pic')?.getBoundingClientRect(); const cart = this._q('.cart'); const b = cart?.getBoundingClientRect(); const k = this._q('ha-card'); const c = k.getBoundingClientRect();
  if (!a || !b || this._config.animate === false || !k.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('div'); el.className = 'fly'; el.innerHTML = '<ha-icon icon="mdi:cart"></ha-icon>'; el.style.left = `${a.left + a.width / 2 - c.left - 17}px`; el.style.top = `${a.top + a.height / 2 - c.top - 17}px`; k.append(el);
  const dx = b.left + b.width / 2 - a.left - a.width / 2; const dy = b.top + b.height / 2 - a.top - a.height / 2;
  el.animate([{ transform: 'none', opacity: 1 }, { transform: `translate(${dx * 0.45}px, ${dy * 0.75 - 24}px) rotate(-10deg)`, opacity: 1, offset: 0.55 }, { transform: `translate(${dx}px, ${dy}px) scale(0.5)`, opacity: 0.2 }], { duration: 750, easing: 'cubic-bezier(.4,0,.3,1)' }).onfinish = () => { el.remove(); cart.animate([{ transform: 'none' }, { transform: 'scale(1.18) rotate(-6deg)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' }); };
  }

  _build() {
  this._f = this._f || ''; this._cells = {}; this._pick = ''; this._seen = null; this._moves = null;
  if (!this._held) {
  this._held = { on: false }; const H = this._held; const R = this.shadowRoot; const stop = () => clearTimeout(H.t);
  R.addEventListener('contextmenu', (e) => { if (e.target.closest('.cell')) e.preventDefault(); });
  R.addEventListener('pointerdown', (e) => { const el = e.target.closest('.cell'); H.on = false; stop(); if (!el) return; H.x = e.clientX; H.y = e.clientY; H.t = setTimeout(() => { H.on = true; this._fire('haptic', 'medium'); this._info(el.dataset.v); }, 500); });
  R.addEventListener('pointermove', (e) => { if (Math.hypot(e.clientX - H.x, e.clientY - H.y) > 10) stop(); }); ['pointerup', 'pointercancel'].forEach((t) => R.addEventListener(t, stop));
  }
  this._shell(`
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; } .big { margin-top: 2px; }
  .cart { position: relative; flex: none; width: 46px; height: 46px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); transition: background .3s, color .3s; } .cart.sel { background: rgba(255,255,255,0.88); color: #17191f; } .cart i { position: absolute; right: -3px; top: -3px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 10px; font: 700 12px/20px Roboto, sans-serif; text-align: center; background: #34C759; color: #0c2413; }
  :host { overflow-anchor: none; } ha-card { background: none; border: none; box-shadow: none; overflow: visible; backdrop-filter: none; -webkit-backdrop-filter: none; } ha-card > :not(.bg) { position: relative; } .bg { position: absolute; left: 0; right: 0; top: 0; height: 100%; border-radius: 26px; background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); box-shadow: 0 10px 30px rgba(0,0,0,0.18); pointer-events: none; } ha-card > .fly { position: absolute; } .wrap { display: none; } .wrap.open { display: flow-root; } .below { will-change: transform; } .busy .wv, .busy .b { animation-play-state: paused !important; } .list { margin-top: 14px; padding: 12px 14px; border-radius: 20px; background: rgba(255,255,255,0.07); } .lh { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 13px; font-weight: 600; min-height: 28px; } .lh button { opacity: 0.7; padding: 6px 0; font-weight: 500; }
  .it { display: flex; align-items: center; gap: 4px; border-top: 1px solid rgba(255,255,255,0.08); } .it .ok, .it .del { flex: none; width: 40px; height: 46px; display: flex; align-items: center; justify-content: center; opacity: 0.75; } .it .ok { margin-left: -9px; } .it .del { margin-right: -9px; opacity: 0.5; } .it ha-icon { --mdc-icon-size: 21px; } .it div { flex: 1; min-width: 0; font-size: 14px; line-height: 1.3; } .it small { display: block; font-size: 12px; opacity: 0.6; }
  .tag { position: absolute; left: calc(50% + 15px); bottom: -3px; width: 25px; height: 25px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #34C759; color: #0c2413; transform: scale(0); transition: transform .35s cubic-bezier(.4,1.6,.5,1); } .tag ha-icon { --mdc-icon-size: 15px; } .listed .tag { transform: none; }
  .add { position: absolute; left: 50%; top: 50%; width: 58px; height: 58px; margin: -29px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #fff; color: #17191f; opacity: 0; transform: scale(0.5); transition: opacity .2s, transform .3s cubic-bezier(.4,1.6,.5,1); } .add ha-icon { --mdc-icon-size: 28px; } .pick .add { opacity: 1; transform: none; } .pick .tag, .pick .pc { opacity: 0; } .pick .ty { opacity: 1; font-weight: 600; }
  .cell { touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; } .fly { position: absolute; z-index: 3; width: 34px; height: 34px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: #34C759; color: #0c2413; pointer-events: none; } .fly ha-icon { --mdc-icon-size: 19px; }
  .buy { text-align: left; } .buy { display: inline-flex; align-items: center; gap: 7px; margin-top: 10px; padding: 7px 12px; border-radius: 14px; font-size: 13px; line-height: 1.35; background: rgba(255,90,95,0.16); } .buy ha-icon { --mdc-icon-size: 18px; flex: none; color: #FF8A8E; }
  .chips { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; margin: 14px -18px 0; padding: 0 18px; } .chips::-webkit-scrollbar { display: none; } .chips button { flex: none; min-height: 34px; padding: 0 12px; border-radius: 17px; font-size: 13px; background: rgba(255,255,255,0.08); } .chips .sel { background: rgba(255,255,255,0.88); color: #17191f; font-weight: 600; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); gap: 16px 8px; margin-top: 18px; align-items: start; }
  .cell { text-align: center; min-width: 0; } .cell > * { display: block; } .pic { position: relative; height: 66px; margin-bottom: 8px; }
  .b { position: absolute; left: 50%; overflow: hidden; background: rgba(255,255,255,0.07); border: 2px solid rgba(255,255,255,0.26); transform: translateX(-50%); }
  .coin .b { top: 1px; width: 64px; height: 64px; border-radius: 50%; } .rod .b { top: 6px; width: 36px; height: 60px; border-radius: 9px; } .rod .pic::before { content: ''; position: absolute; left: 50%; top: 1px; width: 14px; height: 5px; margin-left: -7px; border-radius: 3px 3px 0 0; background: rgba(255,255,255,0.30); }
  .lv { position: absolute; left: 0; right: 0; top: 0; height: 112%; color: var(--c); transform: translateY(var(--y, 100%)); transition: transform 1.6s cubic-bezier(.3,.8,.3,1); } .lv .wv { opacity: 0.78; } .lv .wv.b { opacity: 0.4; }
  .pc { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; font-size: 15px; font-weight: 700; font-variant-numeric: tabular-nums; text-shadow: 0 1px 3px rgba(0,0,0,0.55); } .rod .pc { top: 6px; font-size: 12px; }
  .low .b { border-color: #FF5A5F; animation: warn 1.8s ease-in-out infinite; } .none { opacity: 0.4; }
  .bub { position: absolute; bottom: 4px; width: 4px; height: 4px; border-radius: 50%; background: #fff; opacity: 0; animation: bub 2.4s ease-in infinite; }
  .nm { font-size: 12.5px; line-height: 1.25; font-weight: 600; overflow: hidden; display: -webkit-box !important; -webkit-line-clamp: 2; -webkit-box-orient: vertical; } .ty { margin-top: 2px; font-size: 11px; opacity: 0.6; }
  .more { display: block; width: 100%; min-height: 42px; margin-top: 16px; border-radius: 18px; text-align: center; font-size: 14px; font-weight: 600; background: rgba(255,255,255,0.08); }
  @keyframes warn { 50% { border-color: rgba(255,90,95,0.35); } } @keyframes bub { 20% { opacity: 0.6; } 100% { transform: translateY(-46px); opacity: 0; } }`,
  '<div class="bg"></div><div data-s="top"></div><div class="wrap"><div data-s="list"></div></div><div class="below"><div data-s="buy"></div><div data-s="chips"></div><div class="grid"></div><div data-s="more"></div></div>');
  }

  _act(a, t) {
  const v = t.dataset.v; const id = this._todo();
  if (a === 'cell') {
  if (this._held?.on) { this._held.on = false; return; }
  if (!this._items) { this._info(v); return; }
  clearTimeout(this._pickT);
  if (this._pick === v) {
  this._pick = ''; const x = this._list().find((y) => y.id === v); const has = x && this._on(x); this._fire('haptic', 'success');
  if (has) this._call('todo', 'remove_item', { entity_id: id, item: [has.uid] }); else if (x && !this._wait?.has(v)) this._add([x]);
  } else { this._pick = v; this._fire('haptic', 'light'); this._pickT = setTimeout(() => { this._pick = ''; this._update(); }, 6000); }
  } else if (a === 'type') this._f = this._f === v ? '' : v;
  else if (a === 'all') this._open = !this._open;
  else if (a === 'cart') { this._show = !this._show; this._fire('haptic', 'light'); this._fold(); return; }
  else if (a === 'todo') { this._info(id); return; }
  else if (a === 'done') { this._fire('haptic', 'success'); this._call('todo', 'update_item', { entity_id: id, item: v, status: 'completed' }); }
  else if (a === 'del') { this._fire('haptic', 'light'); this._call('todo', 'remove_item', { entity_id: id, item: [v] }); }
  else if (a === 'low') { this._fire('haptic', 'success'); this._add(this._need || []); }
  this._update();
  }

  _update() {
  this._watch();
  if (this._moves) { this._late = true; return; }
  const c = this._config; const all = this._list(); const now = [all, this._items, this._pick, this._open, this._show, this._f, this._wait];
  if (this._seen && now.every((x, k) => x === this._seen[k])) return;
  this._seen = now; const low = all.filter((x) => x.v != null && x.v <= c.low); const shopOn = !!this._items; const open = (this._items || []).filter((x) => x.status !== 'completed');
  // Stückzahlen je Batterietyp zusammenzählen
  const count = (l) => { const n = {}; l.forEach((t) => { const m = t.match(/^(\d+)\s*[×x]\s*(.+)$/); const k = m ? m[2] : t; n[k] = (n[k] || 0) + (m ? +m[1] : 1); }); return Object.entries(n).map(([k, x]) => `${x}× ${rhPEsc(k)}`).join(', '); };
  this._put('top', `<div class="top"><div><div class="name">${rhPEsc(c.name)}</div><div class="big">${low.length || 'Alles gut'}${low.length ? `<small>${low.length === 1 ? 'ist' : 'sind'} fast leer</small>` : ''}</div><div class="mut">${all.length} Geräte</div></div>${shopOn ? `<button class="cart" data-a="cart" aria-label="Einkaufsliste, ${open.length} Einträge"><ha-icon icon="mdi:cart-outline"></ha-icon>${open.length ? `<i>${open.length}</i>` : ''}</button>` : ''}</div>`);
  const cart = this._q('.cart'); if (cart) { cart.classList.toggle('sel', !!this._show); cart.setAttribute('aria-expanded', !!this._show); }
  const wrap = this._q('.wrap'); if (!this._moves) wrap.classList.toggle('open', shopOn && !!this._show); const h0 = this._show && !this._moves ? wrap.offsetHeight : 0;
  if (shopOn) { const sum = count(open.map((x) => x.summary.split(' – ')[0])); this._put('list', `<div class="list"><div class="lh"><span>${open.length ? `Zu kaufen: ${sum}` : 'Einkaufswagen ist leer'}</span><button data-a="todo">Öffnen</button></div>${open.map((x) => `<div class="it"><button class="ok" data-a="done" data-v="${rhPEsc(x.uid)}" aria-label="Gekauft"><ha-icon icon="mdi:circle-outline"></ha-icon></button><div>${rhPEsc(x.summary)}${x.description ? `<small>${rhPEsc(x.description)}</small>` : ''}</div><button class="del" data-a="del" data-v="${rhPEsc(x.uid)}" aria-label="Entfernen"><ha-icon icon="mdi:close"></ha-icon></button></div>`).join('')}</div>`); }
  if (h0) { const d = h0 - wrap.offsetHeight; if (d) this._play([[this._q('.below'), [{ transform: `translateY(${d}px)` }, { transform: 'none' }]]], 240); }
  this._need = low.filter((x) => x.type && x.type !== 'Akku' && !(shopOn && (this._on(x) || this._wait?.has(x.id)))); const shop = count(this._need.map((x) => x.type));
  this._put('buy', shop ? (shopOn ? `<button class="buy" data-a="low"><ha-icon icon="mdi:cart-plus"></ha-icon><span>${shop} auf die Liste setzen</span></button>` : `<div class="buy"><ha-icon icon="mdi:cart-outline"></ha-icon><span>Du brauchst ${shop}</span></div>`) : '');
  const kind = (x) => (x.type || 'Andere').replace(/^\d+\s*[×x]\s*/, ''); const types = {}; all.forEach((x) => { types[kind(x)] = (types[kind(x)] || 0) + 1; });
  if (this._f && !types[this._f]) this._f = '';
  this._put('chips', Object.keys(types).length > 1 ? `<div class="chips">${Object.entries(types).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<button data-a="type" data-v="${rhPEsc(k)}" class="${this._f === k ? 'sel' : ''}">${rhPEsc(k)} · ${n}</button>`).join('')}</div>` : '');
  const hit = all.filter((x) => !this._f || kind(x) === this._f); const n = this._open || this._f ? hit.length : Math.max(Number(c.first) || 6, low.length); const show = hit.slice(0, n);
  const grid = this._q('.grid'); const keep = new Set(show.map((x) => x.id));
  Object.keys(this._cells).forEach((id) => { if (!keep.has(id)) { this._cells[id].remove(); delete this._cells[id]; } });
  show.forEach((x, i) => {
  let el = this._cells[x.id];
  if (!el) {
  el = this._cells[x.id] = document.createElement('button'); el.dataset.a = 'cell'; el.dataset.v = x.id;
  el.innerHTML = `<span class="pic"><span class="b"><span class="lv">${rhPWave('b')}${rhPWave()}</span></span><span class="pc"></span><span class="tag"><ha-icon icon="mdi:cart-check"></ha-icon></span><span class="add"><ha-icon></ha-icon></span></span><span class="nm"></span><span class="ty"></span>`;
  el.querySelectorAll('.wv').forEach((w, k) => { w.style.animationDelay = `-${(rhPRnd(i + 1, k) * 7).toFixed(1)}s`; });
  }
  const has = this._on(x); const listed = has || this._wait?.has(x.id); const pick = this._pick === x.id;
  if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null);
  el.className = `cell ${/AA|Akku|C\b|D\b/.test(x.type) ? 'rod' : 'coin'} ${x.v == null ? 'none' : x.v <= c.low ? 'low' : ''} ${listed ? 'listed' : ''} ${pick ? 'pick' : ''}`; const ic = `mdi:cart-${has ? 'remove' : 'plus'}`; const ai = el.querySelector('.add ha-icon'); if (ai.getAttribute('icon') !== ic) ai.setAttribute('icon', ic);
  const y = `${x.v == null ? 100 : Math.round(86 - x.v * 0.86)}%`; const set = () => el.style.setProperty('--y', y); if (el._y == null) requestAnimationFrame(() => requestAnimationFrame(set)); else set(); el._y = y;
  el.style.setProperty('--c', x.v <= c.low ? '#FF5A5F' : x.v <= 45 ? '#FFB547' : '#34C759');
  if (!!el._ch !== x.charge) { el._ch = x.charge; el.querySelectorAll('.bub').forEach((b) => b.remove()); if (x.charge) el.querySelector('.b').insertAdjacentHTML('beforeend', rhPRep(4, (k) => `<i class="bub" style="left:${18 + k * 20}%;animation-delay:-${k * 0.7}s"></i>`)); }
  el.querySelector('.pc').textContent = x.v == null ? '?' : `${Math.round(x.v)} %`; el.querySelector('.nm').textContent = x.name; el.querySelector('.ty').textContent = pick ? (has ? 'Runternehmen' : 'Auf die Liste') : x.v == null ? 'meldet nichts' : [x.type, x.area].filter(Boolean)[0] || '';
  });
  this._put('more', !this._f && hit.length > Math.max(Number(c.first) || 6, low.length) ? `<button class="more" data-a="all">${this._open ? 'Weniger zeigen' : `Alle ${hit.length} zeigen`}</button>` : '');
  }
  getCardSize() { return 6; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
}

// ------------------------------------------------------------------ Editoren
const rhPEnt = (domain, more = {}, multiple = false) => ({ entity: { ...(multiple ? { multiple: true } : {}), filter: { domain, ...more } } });
const RH_PL_ANIM = { name: 'animate', label: 'Animationen', selector: { boolean: {} } }; const RH_PL_NAME = { name: 'name', label: 'Name', selector: { text: {} } };
const rhPMax = (name, label) => ({ name, label, selector: { number: { min: 1, max: 500, mode: 'box', unit_of_measurement: 'mm' } } });
const RH_PL_EDIT = {
  battery: [{ name: 'Batterien', low: 20, first: 6, phones: false, all: false, animate: true }, [RH_PL_NAME, { name: 'list', label: 'Einkaufsliste', help: 'Leer lassen, dann nimmt die Karte die Liste mit „Batterie“ im Namen.', selector: rhPEnt('todo') }, { name: 'low', label: 'Fast leer ab', selector: { number: { min: 5, max: 50, mode: 'slider', unit_of_measurement: '%' } } }, { name: 'first', label: 'So viele gleich zeigen', selector: { number: { min: 3, max: 30, mode: 'slider' } } }, { name: 'phones', label: 'Auch Handys und Uhren zeigen', selector: { boolean: {} } }, { name: 'all', label: 'Auch Geräte ohne Battery Notes zeigen', selector: { boolean: {} } }, { name: 'exclude', label: 'Diese ausblenden', selector: rhPEnt('sensor', { device_class: 'battery' }, true) }, { name: 'entities', label: 'Stattdessen nur diese zeigen', help: 'Leer lassen, dann findet die Karte alle selbst.', selector: rhPEnt('sensor', { device_class: 'battery' }, true) }, RH_PL_ANIM]],
};
const rhPEditor = (kind) => class extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  get _def() { return RH_PL_EDIT[kind][0]; }
  async _load() {
  if (this._loading) return;
  this._loading = true;
  if (!customElements.get('ha-form')) { const card = (await window.loadCardHelpers()).createCardElement({ type: 'button' }); await card.constructor.getConfigElement?.(); await customElements.whenDefined('ha-form'); }
  const info = {}; const walk = (l) => l.forEach((x) => { info[x.name] = x; if (x.schema) walk(x.schema); }); walk(RH_PL_EDIT[kind][1]);
  const f = document.createElement('ha-form'); f.computeLabel = (s) => info[s.name]?.label || s.title || s.name; f.computeHelper = (s) => info[s.name]?.help; f.schema = RH_PL_EDIT[kind][1];
  f.addEventListener('value-changed', (e) => { e.stopPropagation(); this._changed(e.detail.value); });
  this._form = f; this.replaceChildren(f); this._sync();
  }
  _sync() {
  if (!this._hass || !this._config) return;
  if (!this._form) { this._load(); return; }
  this._form.hass = this._hass;
  if (this._shown !== this._config) { this._shown = this._config; this._form.data = { ...this._def, ...this._config }; }
  }
  // Nur speichern, was ausgefüllt ist und vom Standard abweicht
  _changed(value) {
  const v = { ...value }; const def = this._def; const empty = (x) => x === '' || x == null || (typeof x === 'object' && !Object.keys(x).length);
  Object.keys(v).forEach((k) => { if (v[k] === def[k] || empty(v[k])) delete v[k]; });
  this._config = v; this._fire(v); this._sync();
  }
  _fire(config) { this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config } })); }
};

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
// Gemeinsame Bausteine übernehmen, ohne eigene Methoden zu überschreiben
const rhPlus = (tag, cls) => { Object.getOwnPropertyNames(RhPlusBase.prototype).forEach((k) => { if (k !== 'constructor' && !Object.getOwnPropertyDescriptor(cls.prototype, k)) Object.defineProperty(cls.prototype, k, Object.getOwnPropertyDescriptor(RhPlusBase.prototype, k)); }); rhDefine(tag, cls, RH_PL_VERSION); };
[['battery', RasphomeBattery, 'Batterien', 'Alle Batterien als Füllstand, die leersten zuerst.']].forEach(([k, cls, name, description]) => {
  rhPlus(`rasphome-${k}`, cls); rhDefine(`rasphome-${k}-editor`, rhPEditor(k), RH_PL_VERSION); window.customCards = window.customCards || [];
  if (!window.customCards.some((c) => c.type === `rasphome-${k}`)) window.customCards.push({ type: `rasphome-${k}`, name: `RaspHome ${name}`, description, preview: true });
});
console.info(`%c RASPHOME-BATTERIEN %c ${RH_PL_VERSION} `, 'background:#7FD4FF;color:#14161c', '');
