// RaspHome Chips – Reihe runder Knöpfe für Pop-ups, Seiten, Assist und Geräte
//   type: custom:rasphome-chips
//   items: je Chip name, icon, action (page, toggle, info, assist), path, entity, live_entity, color, color2 (Verlauf), text (Name zeigen),
//          badge (none, dot, count), badge_source (entities, updates, windows, lights, battery, train), badge_entities, badge_states, badge_color, train, train_min,
//          show_entity, show_states, users, users_mode, admin_only
//   Dazu: height: 48, width: 0 (Pixel, 0 = passt sich dem Platz an), gap: 8, align: center | left | right, animate: true, haptic: true. Alles einstellbar im Editor.
const VERSION = '1.1.0';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (x, d = 0) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const bad = (s) => !s || ['unavailable', 'unknown', ''].includes(s.state);
const fire = (el, type, detail) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
const info = (el, id) => fire(el, 'hass-more-info', { entityId: id });
const go = (to) => { window.history.pushState(null, '', to); window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true, detail: { replace: false } })); };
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
const arr = (x) => (Array.isArray(x) ? x : x == null || x === '' ? [] : [x]);
const rgb = (c, d) => { if (Array.isArray(c) && c.length === 3) return c.map(Number).join(', '); const m = /^#([0-9a-f]{6})$/i.exec(c || ''); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(', ') : d; };
const root = () => document.querySelector('home-assistant')?.shadowRoot?.querySelector('home-assistant-main')?.shadowRoot?.querySelector('ha-panel-lovelace')?.shadowRoot?.querySelector('hui-root');
const allowed = (it, h) => { if (it.admin_only && !h.user?.is_admin) return false; const l = arr(it.users); if (!l.length) return true; const hit = l.some((p) => h.states[p]?.attributes.user_id === h.user?.id); return it.users_mode === 'hide' ? !hit : hit; };
const OFF = new Set(['off', 'idle', 'standby', 'closed', 'not_home', 'none', 'no', 'docked', 'disarmed', 'locked', 'inactive', 'ready', 'finished', 'paused']);
const isOn = (s) => !bad(s) && !OFF.has(String(s.state).toLowerCase()) && !(s.state.trim() !== '' && !Number.isNaN(Number(s.state)) && Number(s.state) <= 0);
const match = (s, want) => { const l = String(want ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean); if (!l.length) return isOn(s); return l.some((x) => (x === 'erreichbar' ? !bad(s) : x === 'an' ? isOn(s) : x === 'aus' ? !isOn(s) : String(s?.state).toLowerCase() === x)); };
const span = (ms) => { const t = Math.max(0, Math.round(ms / 1000)); const m = Math.ceil(t / 60); return t < 60 ? `${t} s` : m < 60 ? `${m} min` : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')} h`; };
const secs = (x) => String(x || '').split(':').reduce((a, v) => a * 60 + Number(v), 0);
const until = (s) => { if (bad(s)) return null; if (s.entity_id.startsWith('timer.')) return s.state === 'active' ? Date.parse(s.attributes.finishes_at) - Date.now() : s.state === 'paused' ? secs(s.attributes.remaining) * 1000 : null; if (s.attributes.device_class !== 'timestamp') return null; const d = Date.parse(s.state) - Date.now(); return d > 0 ? d : null; };
const live = (h, id) => {
  const s = h.states[id]; if (bad(s)) return ''; const left = until(s); if (left != null) return span(left); if (s.entity_id.startsWith('timer.') || s.attributes.device_class === 'timestamp') return '';
  if (s.entity_id.startsWith('climate.')) return s.attributes.current_temperature == null ? '' : `${num(s.attributes.current_temperature, 1)}°`;
  const v = Number(s.state); if (s.state.trim() === '' || Number.isNaN(v)) return h.formatEntityState?.(s) ?? s.state;
  const u = s.attributes.unit_of_measurement || ''; const big = Math.abs(v) >= 100; const cash = /€|EUR/.test(u); return `${v.toLocaleString('de-DE', cash ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: big || Number.isInteger(v) ? 0 : 1 })}${/^°/.test(u) ? '°' : u ? ` ${u}` : ''}`;
};
const SRC = {
  updates: (h) => Object.keys(h.states).filter((id) => id.startsWith('update.') && h.states[id].state === 'on' && !h.entities?.[id]?.hidden),
  lights: (h) => Object.keys(h.states).filter((id) => id.startsWith('light.') && h.states[id].state === 'on' && !h.states[id].attributes.entity_id && !h.entities?.[id]?.hidden),
  windows: (h) => Object.keys(h.states).filter((id) => id.startsWith('binary_sensor.') && h.states[id].state === 'on' && ['window', 'door', 'opening', 'garage_door'].includes(h.states[id].attributes.device_class) && !h.entities?.[id]?.hidden),
  battery: (h) => Object.keys(h.states).filter((id) => id.startsWith('sensor.') && h.states[id].attributes.device_class === 'battery' && h.states[id].state !== '' && Number(h.states[id].state) < 20 && !h.entities?.[id]?.hidden),
};
const N = 'rasphome-chips';
const DEF = { height: 48, width: 0, gap: 8, align: 'center', animate: true, haptic: true };
const ITEM = { action: 'page', badge: 'none', badge_source: 'entities', users_mode: 'only', train_min: 5 };
const updating = (h) => Object.keys(h.states).some((id) => { const p = id.startsWith('update.') && h.states[id].attributes.in_progress; return p !== false && p != null; });
const trains = (h, id) => { const s = h.states[id]; return arr(s?.attributes.next_departures); };
const badge = (h, it) => {
  const m = it.badge || 'none'; if (m === 'none') return null; const src = it.badge_source || 'entities'; const col = (d) => rgb(it.badge_color, d); let n;
  if (src === 'train') { const t = trains(h, it.train)[0]; if (!t) return null; if (t.is_cancelled || t.isCancelled) return { text: m === 'count' ? '!' : '', label: 'Zug fällt aus', color: col('255, 69, 58') }; const d = Number(t.delay) || 0; return d >= Number(it.train_min ?? 5) && d > 0 ? { text: m === 'count' ? `+${d}` : '', label: `${d} Minuten Verspätung`, color: col('255, 159, 10') } : null; }
  if (src === 'updates' && updating(h)) return null; // läuft gerade, dann dreht sich das Symbol
  if (SRC[src]) n = SRC[src](h).length;
  else { const l = arr(it.badge_entities); const s = l.length === 1 && h.states[l[0]]; if (m === 'count' && s && !bad(s) && !it.badge_states && s.state.trim() !== '' && !Number.isNaN(Number(s.state))) n = Math.round(Number(s.state)); else n = l.filter((id) => match(h.states[id], it.badge_states)).length; }
  return n > 0 ? { text: m === 'count' ? (n > 99 ? '99+' : String(n)) : '', label: `${n}`, color: col(src === 'windows' || src === 'battery' ? '255, 159, 10' : '255, 69, 58') } : null;
};
const CSS = `
  :host { display: block; } * { box-sizing: border-box; } ha-card { --i: var(--rh-ink, 255, 255, 255); background: none; border: none; box-shadow: none; padding: 0; overflow: visible; backdrop-filter: none; -webkit-backdrop-filter: none; color: var(--primary-text-color); }
  .r { display: flex; flex-wrap: wrap; gap: var(--g); justify-content: var(--al); padding: 6px 2px; }
  .c { position: relative; flex: 1 1 calc(var(--h) + 4px); min-width: var(--h); max-width: calc(var(--h) * 1.7); height: var(--h); padding: 0; margin: 0; display: inline-flex; align-items: center; justify-content: center; gap: 8px; border: 1px solid transparent; border-radius: calc(var(--h) / 2); font: inherit; font-size: 14px; font-weight: 600; color: inherit; background: rgba(var(--i), .11); --mdc-icon-size: calc(var(--h) * .46); cursor: pointer; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; transition: transform .16s cubic-bezier(.3,1.4,.5,1), background .25s, box-shadow .25s; }
  .w .c { flex: 0 0 var(--w); min-width: 0; max-width: 100%; } .w .c.t { flex: 0 1 auto; min-width: min(var(--w), 100%); }
  .b .c { border-color: rgba(var(--i), .10); } .c.t { flex: 0 1 auto; max-width: 100%; padding: 0 calc(var(--h) * .36); } .c:active { transform: scale(.93); } .c:focus-visible { outline: 2px solid rgb(var(--c, 124, 156, 255)); outline-offset: 2px; }
  .c.k ha-icon { color: rgb(var(--c)); } .c.on { background: rgba(var(--c, 255, 181, 71), .30); border-color: rgba(var(--c, 255, 181, 71), .55); } .c.on ha-icon { color: rgb(var(--c, 255, 181, 71)); }
  .c.v { background: linear-gradient(135deg, rgba(var(--c), .5), rgba(var(--d), .5)); border-color: rgba(var(--d), .45); box-shadow: 0 0 18px rgba(var(--d), .38); } .c.v ha-icon { color: inherit; }
  .x { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; } .x[hidden], .n[hidden], .c[hidden] { display: none; } ha-icon { flex: none; display: flex; } .turn ha-icon { animation: turn 1.6s linear infinite; } @keyframes turn { to { transform: rotate(360deg); } }
  .n { position: absolute; top: -6px; right: -2px; min-width: 21px; height: 21px; padding: 0 6px; display: grid; place-items: center; border-radius: 11px; font-size: 12px; font-weight: 700; line-height: 1; color: #fff; background: rgb(var(--bc)); box-shadow: 0 2px 8px rgba(0,0,0,.3); animation: pop .35s cubic-bezier(.3,1.6,.5,1); font-variant-numeric: tabular-nums; } .n.p { top: 0; right: 4px; min-width: 12px; width: 12px; height: 12px; padding: 0; } @keyframes pop { from { transform: scale(0); } }
  .e { padding: 14px; font-size: 14px; opacity: .75; text-align: center; } .still *, .still { animation: none !important; transition: none !important; } @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }`;

class Card extends HTMLElement {
  static async getConfigElement() { return document.createElement(`${N}-editor`); }
  static getStubConfig() { const p = popups().slice(0, 4).map((x) => x[2]); return { transparent: true, border: true, items: p.length ? p : [{ icon: 'mdi:home', action: 'page', path: '/' }] }; }
  setConfig(c) { if (!c) throw new Error('Einstellungen fehlen'); this._c = { ...DEF, ...c, items: arr(c.items) }; if (!this.shadowRoot) this.attachShadow({ mode: 'open' }); this._build(); if (this._hass) this._update(); }
  set hass(h) { this._hass = h; if (this._c) this._update(); } get hass() { return this._hass; }
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => { if (this._hass && this._c?.items.some((x) => x.live_entity)) this._update(); }, 1000); } disconnectedCallback() { clearInterval(this._t); }
  getCardSize() { return 1; } getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
  _build() {
    this._bv = VERSION; const c = this._c; const w = Number(c.width) > 0 ? Math.max(36, Number(c.width)) : 0; const al = { left: 'flex-start', right: 'flex-end' }[c.align] || 'center';
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card class="${c.animate === false ? 'still' : ''}" style="--h:${Number(c.height) || 48}px;--g:${Number(c.gap ?? 8)}px;${w ? `--w:${w}px;` : ''}--al:${al}"><div class="r b${w ? ' w' : ''}">${c.items.map((it) => `<button class="c"><ha-icon icon="${esc(it.icon || 'mdi:circle-outline')}"></ha-icon><span class="x" hidden></span><span class="n" hidden></span></button>`).join('')}</div>${c.items.length ? '' : '<div class="e">Noch keine Chips. Füge im Editor welche hinzu.</div>'}</ha-card>`;
    this._els = [...this.shadowRoot.querySelectorAll('.c')]; this._els.forEach((b, i) => { b.onclick = () => this._tap(c.items[i]); });
  }
  _update() {
    if (this._bv !== VERSION) this._build(); const h = this._hass; const run = updating(h);
    this._c.items.forEach((it, i) => {
      const b = this._els[i]; const see = allowed(it, h) && (!it.show_entity || match(h.states[it.show_entity], it.show_states)); b.hidden = !see; if (!see) return; const s = h.states[it.entity];
      const val = it.live_entity ? live(h, it.live_entity) : ''; const text = val || (it.text ? it.name || s?.attributes.friendly_name || '' : ''); const x = b.children[1]; x.hidden = !text; if (x.textContent !== text) x.textContent = text;
      const c1 = rgb(it.color); const c2 = rgb(it.color2); const on = it.action === 'toggle' && isOn(s); const cls = `c${text ? ' t' : ''}${c1 && c2 ? ' v' : c1 ? ' k' : ''}${on ? ' on' : ''}${run && it.badge_source === 'updates' ? ' turn' : ''}`; if (b.className !== cls) b.className = cls; const css = (c1 ? `--c:${c1};` : '') + (c2 ? `--d:${c2};` : ''); if (b._css !== css) { b._css = css; b.style.cssText = css; }
      const n = b.children[2]; const g = badge(h, it); const sig = g ? `${g.text}|${g.color}` : ''; if (n._sig !== sig) { n._sig = sig; n.hidden = !g; if (g) { n.textContent = g.text; n.className = `n${g.text ? '' : ' p'}`; n.style.setProperty('--bc', g.color); } }
      const name = it.name || s?.attributes.friendly_name || (it.action === 'assist' ? 'Assist' : String(it.path || 'Chip').replace(/^.*[#/]/, '')); const lab = [name, val, g?.label].filter(Boolean).join(', '); if (b.getAttribute('aria-label') !== lab) b.setAttribute('aria-label', lab);
    });
  }
  _tap(it) {
    if (this._c.haptic) fire(this, 'haptic', 'light'); if (this.closest?.('.element-preview')) return; const a = it.action || 'page';
    if (a === 'assist') fire(this, 'hass-action', { config: { tap_action: { action: 'assist', pipeline_id: it.pipeline_id || 'preferred', start_listening: !!it.listen } }, action: 'tap' });
    else if (a === 'page') { if (/^https?:/i.test(it.path || '')) window.open(it.path, '_blank', 'noopener'); else if (it.path) go(it.path); }
    else if (!it.entity) return; else if (a === 'info') info(this, it.entity); else { const d = it.entity.split('.')[0]; const [dom, srv] = d === 'scene' || d === 'script' ? [d, 'turn_on'] : ['button', 'input_button'].includes(d) ? [d, 'press'] : d === 'lock' ? [d, isOn(this._hass.states[it.entity]) ? 'lock' : 'unlock'] : ['homeassistant', 'toggle']; this._hass.callService(dom, srv, { entity_id: it.entity }); }
  }
}
// Pop-ups dieses Dashboards zum schnellen Hinzufügen
const popups = () => { const out = []; const walk = (o) => { if (Array.isArray(o)) o.forEach(walk); else if (o && typeof o === 'object') { if (o.card_type === 'pop-up' && o.hash) { if (!out.some((x) => x[2].path === o.hash)) out.push([o.name || o.hash, o.icon || 'mdi:open-in-app', { name: o.name || o.hash.slice(1), icon: o.icon || 'mdi:open-in-app', path: o.hash }]); } else Object.values(o).forEach((x) => { if (x && typeof x === 'object') walk(x); }); } }; walk(root()?.lovelace?.config?.views); return out; };
const O = (o, mode) => ({ select: { mode: mode || 'dropdown', options: Object.entries(o).map(([value, label]) => ({ value, label })) } });
const num0 = (min, max, unit, step = 1) => ({ number: { min, max, step, mode: 'slider', unit_of_measurement: unit } }); const T_ = { text: {} }; const B_ = { boolean: {} }; const C_ = { color_rgb: {} }; const ent = (domain, multiple) => ({ entity: { ...(domain && { filter: { domain } }), ...(multiple && { multiple: true }) } });
const fold = (name, title, icon, schema) => ({ type: 'expandable', name, title, icon, flatten: true, schema });
const STATES = 'Leer lassen: an, offen oder läuft. Sonst Zustände mit Komma, z. B. „run, pause“. „erreichbar“ geht auch.';
const people = [{ name: 'users', label: 'Personen', selector: ent('person', true), help: 'Leer lassen: alle sehen sie.' }, { name: 'users_mode', label: 'Diese Personen', selector: O({ only: 'sehen sie als Einzige', hide: 'sehen sie nicht' }) }, { name: 'admin_only', label: 'Nur für Administratoren', selector: B_ }];
const ECSS = `
  :host { display: block; color: var(--primary-text-color); } * { box-sizing: border-box; } button { font: inherit; color: inherit; background: none; border: none; padding: 0; cursor: pointer; text-align: left; } ha-icon { display: flex; }
  .s { border: 1px solid var(--divider-color, rgba(127,127,140,.3)); border-radius: 16px; margin-bottom: 10px; } .sh { width: 100%; min-height: 52px; display: flex; align-items: center; gap: 12px; padding: 8px 14px; font-weight: 600; font-size: 15px; } .sh ha-icon { color: var(--primary-color); } .sh .n { margin-left: auto; font-weight: 500; font-size: 13px; opacity: .65; } .sh .c { color: inherit; opacity: .6; transition: rotate .2s; } .open > .sh .c { rotate: 180deg; } .sb { padding: 0 10px 12px; } .f { padding: 4px 4px 6px; }
  .i { border-radius: 14px; background: rgba(127,127,140,.12); margin-bottom: 7px; } .ih { display: flex; align-items: center; } .it { flex: 1; min-width: 0; min-height: 48px; display: flex; align-items: center; gap: 12px; padding: 6px 4px 6px 12px; } .it span { min-width: 0; } .it b, .it i { display: block; font-style: normal; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .it b { font-size: 14px; font-weight: 600; } .it i { font-size: 12px; opacity: .65; }
  .tmp { background: none; border: 1px dashed rgba(127,127,140,.5); } .tmp .it { opacity: .6; } .tmp em { margin-left: 8px; padding: 1px 8px; border-radius: 9px; font-style: normal; font-size: 11px; font-weight: 600; background: rgba(127,127,140,.28); }
  .k { flex: none; width: 38px; height: 44px; display: grid; place-items: center; border-radius: 12px; --mdc-icon-size: 21px; opacity: .75; } .k:disabled { opacity: .2; cursor: default; } .ib { padding: 4px 12px 12px; } .tl { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 14px; } .p { min-height: 40px; display: inline-flex; align-items: center; gap: 7px; padding: 6px 13px; border-radius: 20px; font-size: 13.5px; font-weight: 550; background: rgba(127,127,140,.18); --mdc-icon-size: 18px; } .p.main { background: var(--primary-color); color: var(--text-primary-color, #fff); } .p.del { color: var(--error-color, #ff5a5f); } .p.sure { background: var(--error-color, #ff5a5f); color: #fff; }
  .q { font-size: 13px; opacity: .7; margin: 10px 4px 7px; line-height: 18px; } button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; border-radius: 14px; }`;
const itemSchema = (it) => { const a = it.action || 'page'; const src = it.badge_source || 'entities'; return [
  { name: 'name', label: 'Name', selector: T_ }, { name: 'icon', label: 'Symbol', selector: { icon: {} } }, { name: 'text', label: 'Name neben dem Symbol zeigen', selector: B_ },
  { name: 'action', label: 'Beim Tippen', selector: O({ page: 'Pop-up, Seite oder Adresse öffnen', toggle: 'Schalten oder ausführen', info: 'Details eines Geräts öffnen', assist: 'Assist öffnen' }) },
  ...(a === 'page' ? [{ name: 'path', label: 'Ziel', selector: { navigation: {} }, help: 'Ein Pop-up beginnt mit #, z. B. #kalender.' }] : a === 'assist' ? [{ name: 'listen', label: 'Gleich zuhören', selector: B_ }] : [{ name: 'entity', label: 'Gerät, Szene oder Skript', selector: ent() }]),
  fold('bg', 'Zähler oder Punkt', 'mdi:numeric-1-circle-outline', [{ name: 'badge', label: 'Anzeige', selector: O({ none: 'Nichts', dot: 'Punkt', count: 'Zähler' }) }, ...((it.badge || 'none') === 'none' ? [] : [{ name: 'badge_source', label: 'Wofür', selector: O({ entities: 'Eigene Auswahl', updates: 'Offene Updates', train: 'Zugverspätung', windows: 'Offene Fenster und Türen', lights: 'Eingeschaltete Lichter', battery: 'Leere Batterien (unter 20 %)' }), help: src === 'updates' ? 'Während ein Update läuft, dreht sich das Symbol.' : undefined },
    ...(src === 'entities' ? [{ name: 'badge_entities', label: 'Geräte und Sensoren', selector: ent(null, true) }, { name: 'badge_states', label: 'Zählt bei Zustand', selector: T_, help: STATES }] : src === 'train' ? [{ name: 'train', label: 'Abfahrten', selector: ent('sensor'), help: 'Sensor von DB Infoscreen. Es zählt der nächste Zug.' }, { name: 'train_min', label: 'Zeigen ab', selector: num0(1, 30, 'min') }] : []), { name: 'badge_color', label: 'Farbe', selector: C_ }])]),
  fold('lv', 'Live-Wert', 'mdi:gauge', [{ name: 'live_entity', label: 'Sensor, Timer oder Thermostat', selector: ent(), help: 'Steht neben dem Symbol. Eine Endzeit wird als Restzeit gezeigt.' }]),
  fold('sh', 'Nur bei Bedarf zeigen', 'mdi:eye-outline', [{ name: 'show_entity', label: 'Abhängig von', selector: ent() }, ...(it.show_entity ? [{ name: 'show_states', label: 'Zeigen bei Zustand', selector: T_, help: STATES }] : [])]),
  fold('pe', 'Personen', 'mdi:account-multiple-outline', people), fold('lk', 'Farbe', 'mdi:palette-outline', [{ name: 'color', label: 'Farbe des Symbols', selector: C_ }, { name: 'color2', label: 'Zweite Farbe (Verlauf als Hintergrund)', selector: C_ }]),
]; };
const lookSchema = () => [{ name: 'height', label: 'Größe (Höhe und Symbol)', selector: num0(40, 68, 'px', 2) }, { name: 'width', label: 'Breite', selector: num0(0, 160, 'px', 2), help: '0 = automatisch, die Chips teilen sich den Platz. Sonst mindestens 36. Passen sie nicht nebeneinander, entsteht eine zweite Zeile.' }, { name: 'gap', label: 'Abstand zwischen den Chips', selector: num0(0, 24, 'px') }, { name: 'align', label: 'Ausrichtung', selector: O({ center: 'Mitte', left: 'Links', right: 'Rechts' }) }, { name: 'animate', label: 'Animationen', selector: B_ }, { name: 'haptic', label: 'Beim Tippen kurz vibrieren', selector: B_ }];
const PART = { items: ['Chips', 'mdi:gesture-tap-button', 1], look: ['Aussehen', 'mdi:palette-outline'] };
class Editor extends HTMLElement {
  connectedCallback() { if (!this.shadowRoot) this.attachShadow({ mode: 'open' }); this._open = this._open || 'items'; this._draw(); }
  set hass(h) { const first = !this._hass; this._hass = h; if (first) this._draw(); (this._forms || []).forEach((f) => { f.hass = h; }); } get hass() { return this._hass; }
  setConfig(c) { if (JSON.stringify(c) === this._sent) { this._config = c; return; } this._config = c; this._draw(); }
  _emit(c, draw) { this._config = c; this._sent = JSON.stringify(c); fire(this, 'config-changed', { config: c }); if (draw) this._draw(); }
  _list(l, draw = true) { this._emit({ ...this._config, items: l }, draw); }
  async _ready() { if (customElements.get('ha-form')) return true; if (!Editor._w) Editor._w = (async () => { const c = (await window.loadCardHelpers()).createCardElement({ type: 'button' }); await c.constructor.getConfigElement?.(); await customElements.whenDefined('ha-form'); })(); await Editor._w; return true; }
  _form(host, schema, data, def, change) {
    const f = document.createElement('ha-form'); const all = {}; const learn = (l) => l.forEach((x) => { all[x.name] = x; if (x.schema) learn(x.schema); }); let s = schema(data); learn(s); f.computeLabel = (x) => all[x.name]?.label || x.title || x.name; f.computeHelper = (x) => all[x.name]?.help; f.hass = this._hass; f.schema = s; f.data = { ...def, ...data };
    f.addEventListener('value-changed', (e) => { e.stopPropagation(); const v = { ...e.detail.value }; Object.keys(v).forEach((k) => { const x = v[k]; if (x === '' || x == null || (Array.isArray(x) && !x.length) || JSON.stringify(x) === JSON.stringify(def[k])) delete v[k]; }); const n = schema(v); if (JSON.stringify(n) !== JSON.stringify(s)) { s = n; learn(s); f.schema = s; } f.data = { ...def, ...v }; change(v); });
    host.append(f); this._forms.push(f);
  }
  _el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  _sub(it) { const p = [it.action === 'assist' ? 'öffnet Assist' : (it.action || 'page') === 'page' ? it.path || 'Noch kein Ziel' : it.entity || 'Noch kein Gerät']; if (it.live_entity) p.push('Live-Wert'); if (it.badge && it.badge !== 'none') p.push(it.badge === 'dot' ? 'Punkt' : 'Zähler'); if (it.show_entity) p.push('bei Bedarf'); if (arr(it.users).length || it.admin_only) p.push('nicht für alle'); return p.join(' · '); }
  _title(it) { return it.name || this._hass.states[it.entity]?.attributes.friendly_name || (it.action === 'assist' ? 'Assist' : 'Neuer Chip'); }
  _draw() {
    if (!this._hass || !this._config || !this.shadowRoot) return; if (!customElements.get('ha-form')) { this._ready().then(() => this._draw()); return; } this._forms = []; const c = this._config; const r = this.shadowRoot; r.innerHTML = `<style>${ECSS}</style>`;
    Object.entries(PART).forEach(([k, [title, icon, one]]) => {
      const open = this._open === k; const l = one ? [...arr(c.items)] : null; const s = this._el(`<div class="s ${open ? 'open' : ''}"><button class="sh" aria-expanded="${open}"><ha-icon icon="${icon}"></ha-icon>${title}<span class="n">${l ? l.length : ''}</span><ha-icon class="c" icon="mdi:chevron-down"></ha-icon></button></div>`); r.append(s);
      s.querySelector('.sh').onclick = () => { this._open = open ? '-' : k; this._at = null; this._draw(); }; if (!open) return; const b = this._el('<div class="sb"></div>'); s.append(b);
      if (!l) { const h = this._el('<div class="f"></div>'); b.append(h); this._form(h, lookSchema, c, DEF, (v) => this._emit(v)); return; } l.forEach((it, i) => this._row(b, l, it, i)); this._adds(b, l);
    });
  }
  _row(b, l, it, i) {
    const open = this._at === i; const w = this._el(`<div class="i"><div class="ih"><button class="it" aria-expanded="${open}"><ha-icon icon="${esc(it.icon || 'mdi:circle-outline')}"></ha-icon><span><b></b><i></i></span></button><button class="k u" aria-label="Nach vorn" ${i ? '' : 'disabled'}><ha-icon icon="mdi:arrow-up"></ha-icon></button><button class="k d" aria-label="Nach hinten" ${i < l.length - 1 ? '' : 'disabled'}><ha-icon icon="mdi:arrow-down"></ha-icon></button></div></div>`); b.append(w); let cur = it;
    const text = () => { w.querySelector('.it b').textContent = this._title(cur); w.querySelector('.it i').textContent = this._sub(cur); const ic = w.querySelector('.it ha-icon'); if (cur.icon) ic.icon = cur.icon; }; text();
    const swap = (d) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; this._at = this._at === i ? i + d : this._at === i + d ? i : this._at; this._list(n); }; w.querySelector('.u').onclick = () => swap(-1); w.querySelector('.d').onclick = () => swap(1); w.querySelector('.it').onclick = () => { this._at = open ? null : i; this._draw(); }; if (!open) return;
    const h = this._el('<div class="ib"></div>'); w.append(h); this._form(h, itemSchema, it, ITEM, (v) => { cur = v; const n = [...arr(this._config.items)]; n[i] = v; l[i] = v; text(); this._list(n, false); }); const L = () => [...arr(this._config.items)];
    const tl = this._el('<div class="tl"><button class="p cp"><ha-icon icon="mdi:content-copy"></ha-icon>Kopieren</button><button class="p del"><ha-icon icon="mdi:trash-can-outline"></ha-icon><span>Löschen</span></button></div>'); h.append(tl);
    tl.querySelector('.cp').onclick = () => { const n = L(); n.splice(i + 1, 0, JSON.parse(JSON.stringify(n[i]))); this._at = i + 1; this._list(n); };
    const del = tl.querySelector('.del'); del.onclick = () => { if (!del.classList.contains('sure')) { del.classList.add('sure'); del.querySelector('span').textContent = 'Wirklich löschen?'; setTimeout(() => { del.classList.remove('sure'); del.querySelector('span').textContent = 'Löschen'; }, 3500); return; } const n = L(); n.splice(i, 1); this._at = null; this._list(n); };
  }
  _adds(b, l) {
    const add = popups().filter((x) => !l.some((y) => y.path === x[2].path)); if (!l.some((x) => x.action === 'assist')) add.push(['Assist', 'mdi:creation', { name: 'Assist', icon: 'mdi:creation', action: 'assist', color: [124, 156, 255], color2: [167, 139, 250] }]); if (add.length) b.append(this._el('<div class="q">Schnell hinzufügen</div>'));
    const t = this._el(`<div class="tl" style="margin-top:4px">${add.map(([n, i], x) => `<button class="p" data-x="${x}"><ha-icon icon="${esc(i)}"></ha-icon>${esc(n)}</button>`).join('')}<button class="p main"><ha-icon icon="mdi:plus"></ha-icon>Neuer Chip</button></div>`); b.append(t);
    const put = (x) => { this._at = l.length; this._list([...l, x]); }; t.querySelectorAll('[data-x]').forEach((x) => { x.onclick = () => put(add[x.dataset.x][2]); }); t.querySelector('.main').onclick = () => put({ icon: 'mdi:star-outline' });
  }
}
rhDefine(N, Card, VERSION); rhDefine(`${N}-editor`, Editor, VERSION); window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === N)) window.customCards.push({ type: N, name: 'RaspHome Chips', description: 'Runde Knöpfe für Pop-ups, Seiten, Assist und Geräte, mit Zähler.', preview: true });
console.info(`%c RASPHOME-CHIPS %c ${VERSION} `, 'background:#A78BFA;color:#14161c', '');
