// RaspHome Navigationsleiste – custom:rasphome-navbar
// Eine Karte genügt für alle Seiten eines Dashboards, eingestellt wird alles im Editor.
//   items: Tasten, menu: Einträge unter „Mehr“, mini: Anzeigen über der Leiste (Fernseher, Timer, Geräte)
//   Taste: name, icon, icon_active, action (page, toggle, info, menu), path, entity, color,
//          live_entity, badge (dot, count), badge_source, badge_entities, badge_states, badge_color, show_entity, show_states, show_else_menu, menu_pos (Platz unter „Mehr“, 0 = oben), users, users_mode, admin_only
const VERSION = '1.3.2';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const num = (x, d = 0) => Number(x).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const bad = (s) => !s || ['unavailable', 'unknown', ''].includes(s.state);
const fire = (el, type, detail) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, detail }));
const info = (el, id) => fire(el, 'hass-more-info', { entityId: id });
const go = (to) => { window.history.pushState(null, '', to); window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true, detail: { replace: false } })); };
const clock = (d) => new Date(d).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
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
// ------------------------------------------------ Seite, Personen, Zustände
const N = 'rasphome-navbar'; const VIEW = 'rasphome-navbar-view';
const DEF = { all_views: true, look: 'glass', color: [124, 156, 255], labels: 'all', height: 62, full_width: false, border: true, border_width: 1, border_color: [255, 255, 255], border_opacity: 12, desktop: 'right', swipe: true, haptic: true, hide_popup: true, auto_hide: 0, mini_seconds: 6 };
// Tasten, die zeitweise unter „Mehr“ stehen, und das ganze Menü in seiner Reihenfolge (feste Einträge und zeitweise)
const temps = (c) => arr(c.items).filter((it) => it.show_entity && it.show_else_menu !== false && it.action !== 'menu');
const whole = (c) => { const out = [...arr(c.menu)]; let k = 0; temps(c).map((it) => [it, it.menu_pos == null ? k++ : Number(it.menu_pos) || 0]).sort((a, b) => a[1] - b[1]).forEach(([it, p]) => out.splice(Math.min(p, out.length), 0, it)); return out; };
const ordered = (c, list) => { const t = temps(c); if (!t.length) return { ...c, menu: list }; return { ...c, menu: list.filter((x) => !t.includes(x)), items: c.items.map((it) => { const p = t.includes(it) ? list.indexOf(it) : -1; return p < 0 || it.menu_pos === p ? it : { ...it, menu_pos: p }; }) }; };
// Nach dem Hinzufügen, Löschen oder Bearbeiten behalten alle übrigen Einträge ihren Platz
const settle = (o, n) => {
  if (!temps(n).length) return n; const sw = new Map(); ['items', 'menu'].forEach((k) => { const a = arr(o[k]); const b = arr(n[k]); if (a.length === b.length) a.forEach((x, i) => { if (x !== b[i] && !b.includes(x)) sw.set(x, b[i]); }); });
  const t = temps(n); const m = arr(n.menu); const list = whole(o).map((x) => sw.get(x) || x).filter((x) => m.includes(x) || t.includes(x));
  m.forEach((x, i) => { if (!list.includes(x)) list.splice(i && i < m.length - 1 ? list.indexOf(m[i - 1]) + 1 : list.length, 0, x); }); [...t].reverse().forEach((x) => { if (!list.includes(x)) list.unshift(x); }); return ordered(n, list);
};
const ITEM = { action: 'page', badge: 'none', badge_source: 'entities', show_else_menu: true, users_mode: 'only' };
const arr = (x) => (Array.isArray(x) ? x : x == null || x === '' ? [] : [x]);
const rgb = (c, d) => { if (Array.isArray(c) && c.length === 3) return c.map(Number).join(', '); const m = /^#([0-9a-f]{6})$/i.exec(c || ''); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)).join(', ') : d; };
const root = () => document.querySelector('home-assistant')?.shadowRoot?.querySelector('home-assistant-main')?.shadowRoot?.querySelector('ha-panel-lovelace')?.shadowRoot?.querySelector('hui-root');
// Welche Seite ist gemeint? "/dashboard/0" und "/dashboard/home" können dieselbe sein.
const page = (path, ll) => {
  const [, dash = '', v = ''] = String(path || '').split(/[?#]/)[0].split('/'); const views = ll?.views || []; if (!dash) return null;
  let i = v === '' ? 0 : views.findIndex((x) => x.path === decodeURIComponent(v)); if (i < 0) i = /^\d+$/.test(v) ? Number(v) : -1; return { dash, i };
};
const findCards = (o, out = []) => { if (Array.isArray(o)) o.forEach((x) => findCards(x, out)); else if (o && typeof o === 'object') { if (o.type === `custom:${N}`) out.push(o); else Object.values(o).forEach((x) => { if (x && typeof x === 'object') findCards(x, out); }); } return out; };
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
const badge = (h, it) => {
  const m = it.badge || 'none'; if (m === 'none') return null; const src = it.badge_source || 'entities'; let n;
  if (SRC[src]) n = SRC[src](h).length;
  else { const l = arr(it.badge_entities); const s = l.length === 1 && h.states[l[0]]; if (m === 'count' && s && !bad(s) && !it.badge_states && s.state.trim() !== '' && !Number.isNaN(Number(s.state))) n = Math.round(Number(s.state)); else n = l.filter((id) => match(h.states[id], it.badge_states)).length; }
  return n > 0 ? { text: m === 'count' ? (n > 99 ? '99+' : String(n)) : '', color: rgb(it.badge_color, src === 'windows' || src === 'battery' ? '255, 159, 10' : '255, 69, 58') } : null;
};
const WORD = { playing: 'Läuft', buffering: 'Lädt', paused: 'Pausiert', on: 'An', idle: 'Bereit' };
// Pop-up dieses Dashboards, in dem die TV-Fernbedienung für das Gerät liegt
const tvPop = (ll, id) => {
  const has = (c) => c && typeof c === 'object' && ((c.type === 'custom:rasphome-tv-remote' && c.entity === id) || arr(c.cards).some(has)); let out = null;
  const walk = (c, v, i) => { if (out || !c) return; if (c.card_type === 'pop-up' && c.hash && has(c)) out = `/${location.pathname.split('/')[1]}/${v.path || i}${c.hash}`; else arr(c.cards).forEach((x) => walk(x, v, i)); };
  arr(ll?.views).forEach((v, i) => { walk(v, v, i); arr(v.sections).forEach((x) => walk(x, v, i)); }); return out;
};
// Apps aus der Android-TV-Integration (Name und Symbol), je Gerät einmal geladen und alle 10 Minuten aufgefrischt
const APPS = {};
const iconUrl = async (h, raw) => {
  const p = String(raw || '').trim().replace(/\\/g, '/'); if (!p || /^(https?:|data:|blob:)/i.test(p)) return p;
  if (p.startsWith('media-source://')) return (await h.callWS({ type: 'media_source/resolve_media', media_content_id: p }).catch(() => null))?.url || '';
  const w = p.match(/^\/?(?:(?:config|homeassistant)\/)?www\/(.+)$/i); return w ? `/local/${w[1]}` : /^local\//i.test(p) ? `/${p}` : p.startsWith('/') ? p : `/local/${p}`;
};
// App zum Paketnamen finden. Einträge mit Link (vnd.youtube://…, https://www.netflix.com) passen, wenn ein Wort aus Link oder Name im Paketnamen steht.
const appFind = (l, id) => {
  if (l?.[id] || !l || !id) return l?.[id] || null; const p = String(id).toLowerCase().split('.'); const no = ['http', 'https', 'www', 'com', 'android', 'google', 'launch', 'intent', 'app']; const as = { primevideo: 'amazonvideo', plex: 'plexapp' };
  return Object.entries(l).find(([k, a]) => k.toLowerCase() === p.join('.') || (k.includes('://') && `${k.split(/[?#]/)[0]} ${a.name || ''}`.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length > 2 && !no.includes(w) && p.includes(as[w] || w))))?.[1] || null;
};
const appOf = (h, s, id) => {
  if (!id || !(s.attributes.supported_features & 131072) || !h.callWS) return null; const c = APPS[s.entity_id] = APPS[s.entity_id] || { at: 0, list: {} };
  if (Date.now() - c.at > 6e5) { c.at = Date.now(); h.callWS({ type: 'media_player/browse_media', entity_id: s.entity_id }).then(async (r) => { const l = {}; await Promise.all((r?.children || []).map(async (a) => { l[a.media_content_id] = { name: a.title, url: await iconUrl(h, a.thumbnail) }; })); c.list = l; }).catch(() => { c.at = Date.now() - 54e4; }); }
  return appFind(c.list, id);
};
// held: gerade gedrückte Pause oder Wiedergabe. Mit state_entity (z. B. Google Cast) gilt sie nur, bis das Gerät antwortet, ohne echte Rückmeldung bis zum nächsten App-Wechsel oder Ausschalten.
const mini = (h, it, held) => {
  const s = h.states[it.entity]; if (!s || bad(s) || !allowed(it, h)) return null; const dom = it.entity.split('.')[0]; const name = it.name || s.attributes.friendly_name || it.entity; const o = { id: it.entity, title: name, path: it.path };
  if (dom === 'media_player') {
    if (!(it.states ? match(s, it.states) : ['playing', 'paused', 'buffering', 'on'].includes(s.state))) return null; const r = it.state_entity && h.states[it.state_entity]; const live = r && ['playing', 'paused', 'buffering'].includes(r.state) ? r : null; const t = live || s; const a = t.attributes; const f = s.attributes.supported_features || 0;
    const key = `${s.state}|${s.attributes.app_id || ''}|${live ? 1 : 0}`; const real = t.state === 'paused'; const pa = held && held.key === key && (t.state === 'on' || Date.now() - held.at < 5000) ? held.paused : real;
    const app = appOf(h, s, s.attributes.app_id); const what = [a.media_title, a.app_name, app?.name].find((x) => x && !/^[a-z0-9_]+(\.[a-z0-9_]+)+$/i.test(x)); // Paketnamen von Apps sagen niemandem etwas
    const p = a.media_duration > 0 && a.media_position != null ? ((a.media_position + (t.state === 'playing' ? (Date.now() - Date.parse(a.media_position_updated_at)) / 1000 : 0)) / a.media_duration) * 100 : null;
    return { ...o, key, paused: pa, img: it.app_icon !== false && app?.url, go: !it.path_live || !!live || ['playing', 'paused', 'buffering'].includes(s.state), info: live ? it.state_entity : it.entity, icon: it.icon || 'mdi:television-play', sub: what ? `${what}${pa ? ' · Pausiert' : ''}` : pa ? WORD.paused : real ? WORD.playing : WORD[t.state] || t.state, pct: p, btn: f & 1 || f & 16384 ? [pa ? 'mdi:play' : 'mdi:pause', 'media_player', 'media_play_pause', pa ? 'Weiter' : 'Pause'] : null };
  }
  if (dom === 'timer') {
    if (!['active', 'paused'].includes(s.state)) return null; const l = until(s) || 0; const d = secs(s.attributes.duration) * 1000; const pa = s.state === 'paused';
    return { ...o, icon: it.icon || 'mdi:timer-outline', sub: `${pa ? 'Angehalten, noch' : 'Noch'} ${l < 6e5 ? `${Math.floor(l / 6e4)}:${String(Math.floor(l / 1000) % 60).padStart(2, '0')} min` : span(l)}`, pct: d ? 100 - (l / d) * 100 : null, btn: [pa ? 'mdi:play' : 'mdi:pause', 'timer', pa ? 'start' : 'pause', pa ? 'Weiter' : 'Anhalten'], tick: !pa };
  }
  const end = it.end && until(h.states[it.end]); const own = until(s); if (!(it.states ? match(s, it.states) : own != null || (s.attributes.device_class !== 'timestamp' && isOn(s)))) return null; const l = end ?? own; const pv = it.progress ? parseFloat(h.states[it.progress]?.state) : NaN;
  return { ...o, icon: it.icon || s.attributes.icon || 'mdi:information-outline', sub: l != null ? `Noch ${span(l)}, fertig um ${clock(Date.now() + l)}` : h.formatEntityState?.(s) ?? s.state, pct: Number.isNaN(pv) ? null : pv };
};

// ------------------------------------------------ Die Leiste selbst
const CSS = `
  :host { --a: 124, 156, 255; --ink: var(--rh-ink, 255, 255, 255); position: fixed; left: var(--l, 0px); right: 0; bottom: 0; z-index: 5; pointer-events: none; display: block; font-family: var(--ha-font-family-body, var(--paper-font-body1_-_font-family, Roboto, sans-serif)); -webkit-user-select: none; user-select: none; }
  :host([inline]) { position: relative; left: 0; z-index: 0; } * { box-sizing: border-box; } button { font: inherit; color: inherit; border: none; background: none; padding: 0; margin: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; } ha-icon { display: flex; }
  .w { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 0 12px calc(max(18px, var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)) + 10px) + var(--sb, 0px)); transition: transform .42s cubic-bezier(.3, .9, .3, 1), visibility 0s; color: rgba(var(--ink), 0.94); }
  :host([inline]) .w { padding: 4px 0; } .w.down { transform: translateY(calc(100% + 20px)); visibility: hidden; transition: transform .35s cubic-bezier(.5, 0, .8, .4), visibility 0s .35s; }
  .g { pointer-events: auto; background: var(--rh-nav-bg, rgba(22, 22, 28, 0.55)); -webkit-backdrop-filter: blur(24px) saturate(170%); backdrop-filter: blur(24px) saturate(170%); border: var(--bw) solid rgba(var(--bc), var(--bo)); box-shadow: 0 14px 36px rgba(0, 0, 0, 0.30); }
  .solid .g { background: var(--rh-nav-solid, color-mix(in srgb, rgb(var(--ink)) 8%, var(--primary-background-color, #16181f))); -webkit-backdrop-filter: none; backdrop-filter: none; } .clear .bar { background: none; -webkit-backdrop-filter: none; backdrop-filter: none; box-shadow: none; }
  .bar { position: relative; display: flex; width: min(100%, 560px); height: var(--h); padding: 5px; border-radius: 30px; touch-action: none; } .full .bar { width: 100%; }
  .m { position: absolute; left: 0; top: 0; width: 0; height: 0; border-radius: 25px; background: rgba(var(--a), 0.26); box-shadow: inset 0 0 0 1px rgba(var(--a), 0.42), 0 4px 18px rgba(var(--a), 0.28); opacity: 0; transition: transform .5s cubic-bezier(.3, 1.35, .5, 1), width .4s ease, height .4s ease, opacity .25s, background .3s; } .m.i { transition: none; } .drag .m { transition: width .2s, background .2s; }
  .b { position: relative; flex: 1 1 0; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; border-radius: 25px; opacity: 0.66; transition: opacity .25s, transform .18s; } .b.on, .b.near, .b.lit { opacity: 1; } .drag .b.on:not(.near) { opacity: 0.66; } .b:active { transform: scale(0.93); } .b:focus-visible, .x:focus-visible, .mt:focus-visible, .mb:focus-visible { outline: 2px solid rgb(var(--a)); outline-offset: -3px; }
  .ic { position: relative; display: grid; place-items: center; --mdc-icon-size: 24px; height: 24px; } .on .ic ha-icon, .near .ic ha-icon, .b.lit .ic ha-icon { color: color-mix(in srgb, rgb(var(--c, var(--a))) var(--rh-accent-mix, 78%), rgb(var(--ink))); }
  .t { max-width: 100%; padding: 0 3px; font-size: 11px; line-height: 13px; font-weight: 550; letter-spacing: 0.1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; } .t.v { font-weight: 700; opacity: 1; } .t:empty { display: none; } .none .t { display: none; } .act .b:not(.on) .t:not(.v) { display: none; }
  .bd { position: absolute; left: calc(50% + 7px); top: -4px; min-width: 9px; height: 9px; border-radius: 9px; background: rgb(var(--bg)); color: #fff; font-size: 10px; line-height: 16px; font-weight: 700; font-style: normal; text-align: center; box-shadow: 0 0 0 2px rgba(20, 22, 28, 0.35); animation: pop .4s cubic-bezier(.3, 1.6, .5, 1) both; } .bd.n { min-width: 16px; height: 16px; padding: 0 4.5px; top: -6px; } .bd[hidden] { display: none; }
  .mini { width: min(100%, 420px); display: flex; align-items: center; position: relative; overflow: hidden; border-radius: 22px; min-height: 48px; } .mini[hidden], .menu[hidden], .bk[hidden] { display: none; } .mini.in { animation: up .45s cubic-bezier(.3, 1.2, .5, 1) both; }
  .mt { flex: 1; min-width: 0; min-height: 48px; display: flex; align-items: center; gap: 11px; text-align: left; padding: 6px 14px; border-radius: 22px; } .mt > ha-icon { --mdc-icon-size: 22px; color: color-mix(in srgb, rgb(var(--a)) var(--rh-accent-mix, 85%), rgb(var(--ink))); } .mx { min-width: 0; flex: 1; } .mx b, .mx span { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 13px; line-height: 17px; } .mx b { font-weight: 650; } .mx span { opacity: 0.72; font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
  .mb { flex: none; width: 48px; height: 48px; display: grid; place-items: center; --mdc-icon-size: 24px; border-radius: 22px; } .mb[hidden] { display: none; } .dt { display: flex; gap: 4px; padding-right: 14px; } .dt i { width: 5px; height: 5px; border-radius: 5px; background: rgba(var(--ink), 0.28); transition: background .3s; } .dt i.o { background: rgb(var(--a)); } .pg { position: absolute; left: 16px; right: 16px; bottom: 3px; height: 2.5px; border-radius: 3px; background: rgba(var(--ink), 0.12); overflow: hidden; } .pg[hidden] { display: none; } .pg i { display: block; height: 100%; border-radius: 3px; background: rgb(var(--a)); transition: width .8s linear; }
  .bk { position: fixed; inset: 0; pointer-events: auto; background: rgba(0, 0, 0, 0.28); animation: fade .25s both; } :host([inline]) .bk { display: none; }
  .menu { position: relative; width: min(100%, 420px); border-radius: 28px; padding: 12px; display: grid; grid-template-columns: repeat(auto-fill, minmax(96px, 1fr)); gap: 6px; max-height: 60vh; overflow-y: auto; transform-origin: 85% 100%; animation: open .34s cubic-bezier(.3, 1.25, .5, 1) both; }
  .x { display: flex; flex-direction: column; align-items: center; gap: 7px; min-width: 0; padding: 11px 4px 9px; border-radius: 20px; transition: background .2s, transform .18s; } .x:active { transform: scale(0.95); } .x:hover, .x.on { background: rgba(var(--ink), 0.07); } .x .ic { width: 46px; height: 46px; border-radius: 17px; background: rgba(var(--c, var(--a)), 0.20); --mdc-icon-size: 23px; } .x .ic ha-icon { color: color-mix(in srgb, rgb(var(--c, var(--a))) var(--rh-accent-mix, 80%), rgb(var(--ink))); } .x .t { font-size: 12px; line-height: 15px; } .x .bd { left: auto; right: -3px; top: -3px; }
  .side .w { position: fixed; right: 0; top: 0; bottom: 0; flex-direction: row; align-items: center; padding: 12px; } .side.lft .w { right: auto; left: var(--l, 0px); flex-direction: row-reverse; } .side .w.down { transform: translateX(110%); } .side.lft .w.down { transform: translateX(-110%); }
  .side .bar { flex-direction: column; width: 78px; height: auto; } .side .b { flex: none; height: 60px; } .side .menu { width: 330px; transform-origin: 100% 80%; } .side .mini { position: fixed; bottom: 18px; left: calc(50% + var(--l, 0px) / 2); translate: -50% 0; width: 400px; }
  @keyframes pop { from { transform: scale(0); } } @keyframes up { from { transform: translateY(26px) scale(0.96); opacity: 0; } } @keyframes open { from { transform: scale(0.86) translateY(20px); opacity: 0; } } @keyframes fade { from { opacity: 0; } }
  @media (prefers-reduced-motion: reduce) { *, .m { animation: none !important; transition: none !important; } }`;
const cell = (it, k, i, cls) => `<button class="${cls}" data-k="${k}" data-i="${i}" ${it.color ? `style="--c:${rgb(it.color, '124, 156, 255')}"` : ''} aria-label="${esc(it.name || '')}"><span class="ic"><ha-icon></ha-icon><i class="bd" hidden></i></span><span class="t"></span></button>`;
class Bar extends HTMLElement {
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => this._tick(), 1000); this._wake(); this._key = null; this._placed = false; this._paint(); }
  disconnectedCallback() { clearInterval(this._t); clearTimeout(this._z); this._menu = false; }
  setConfig(c) { this._c = { ...DEF, ...c, items: arr(c.items), menu: arr(c.menu), mini: arr(c.mini) }; this._key = null; this._mk = null; this._placed = false; this._shell(); this._paint(); }
  set hass(h) { this._hass = h; if (!this._q1) { this._q1 = true; setTimeout(() => { this._q1 = false; this._paint(); }, this._drawn ? 200 : 0); } } get hass() { return this._hass; }
  set ll(l) { if (this._ll !== l) { this._ll = l; this._key = null; } } get inline() { return this.hasAttribute('inline'); }
  _shell() {
    const c = this._c; if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style><div class="r"><div class="bk" hidden></div><div class="w"><div class="menu g" role="menu" hidden></div><div class="mini g" hidden><button class="mt"><ha-icon></ha-icon><span class="mx"><b></b><span></span></span></button><span class="dt"></span><button class="mb"><ha-icon></ha-icon></button><div class="pg"><i></i></div></div><nav class="bar g" aria-label="Seiten"><i class="m"></i><span class="bs" style="display:contents"></span></nav></div></div>`;
      const s = this.shadowRoot; this._e = Object.fromEntries(['r', 'bk', 'w', 'menu', 'mini', 'mt', 'mb', 'dt', 'pg', 'bar', 'm', 'bs'].map((k) => [k, s.querySelector(`.${k}`)]));
      s.addEventListener('click', (e) => this._click(e)); this._e.bar.addEventListener('pointerdown', (e) => this._down(e)); s.addEventListener('keydown', (e) => this._keys(e)); new ResizeObserver(() => this._mark(true)).observe(this._e.bar);
    }
    const st = this.style; const set = (k, v) => st.setProperty(k, v); set('--a', rgb(c.color, '124, 156, 255')); set('--h', `${c.height}px`); const bc = rgb(c.border_color, '255, 255, 255'); set('--bw', c.border ? `${c.border_width}px` : '0px'); set('--bc', bc === '255, 255, 255' ? 'var(--ink)' : bc); set('--bo', c.border_opacity / 100); set('--sb', `${Math.max(0, Number(c.space_bottom) || 0)}px`); this._side();
  }
  _side() { const c = this._c; const s = !this.inline && window.innerWidth >= 768 && c.desktop !== 'bottom' ? c.desktop : ''; const cls = `r ${c.look} ${c.full_width ? 'full' : ''} ${c.labels === 'none' ? 'none' : c.labels === 'active' ? 'act' : ''} ${s ? 'side' : ''} ${s === 'left' ? 'lft' : ''}`; if (this._e.r.className !== cls) { this._e.r.className = cls; this._placed = false; } this._v = s; }
  // Platz, den die Seite frei lassen soll
  room() { if (this._c.auto_hide > 0) return {}; const g = Math.max(0, Number(this._c.space_top) || 0); if (this._v) return { [this._v]: 100 + g }; return { bottom: this._c.height + 34 + g + Math.max(0, Number(this._c.space_bottom) || 0) + (this._minis?.length ? 56 : 0) }; }
  _ok(it) { return !it.show_entity || match(this._hass.states[it.show_entity], it.show_states); }
  _here(it) { if ((it.action || 'page') !== 'page' || !it.path) return false; if (this.inline) return this._fake != null ? this._fake === it : this._c.items.find((x) => (x.action || 'page') === 'page') === it; if (it.path.startsWith('#')) return location.hash === it.path; const a = page(it.path, this._ll); const b = page(location.pathname, this._ll); if (!a || !b || a.dash !== b.dash) return false; return a.i < 0 ? location.pathname.startsWith(it.path) : a.i === b.i; }
  _paint() {
    if (!this._hass || !this._c || !this._e || !this.isConnected) return; const h = this._hass; const c = this._c; this._side();
    const mine = c.items.filter((it) => allowed(it, h)); const hidden = mine.filter((it) => !this._ok(it) && !this._here(it)); let more = whole(c).filter((it) => (c.menu.includes(it) ? allowed(it, h) && this._ok(it) : hidden.includes(it)));
    const nav = mine.filter((it) => !hidden.includes(it) && (it.action !== 'menu' || more.length)); if (!nav.some((it) => it.action === 'menu')) more = [];
    this._nav = nav; this._more = more; const key = [...nav.map((x) => c.items.indexOf(x)), '|', ...more.map((x) => (c.menu.includes(x) ? 'm' + c.menu.indexOf(x) : 'i' + c.items.indexOf(x)))].join();
    if (key !== this._key) { this._key = key; this._e.bs.innerHTML = nav.map((it, i) => cell(it, 'n', i, 'b')).join(''); this._e.menu.innerHTML = more.map((it, i) => cell(it, 'x', i, 'x')).join(''); if (!more.length) this._toggle(false); }
    this._fill([...this._e.bs.children], nav, true); this._fill([...this._e.menu.children], more, false); this._mark(); this._mini(); this._hide(); this._drawn = true;
  }
  _fill(els, list, bar) {
    els.forEach((b, i) => {
      const it = list[i]; const h = this._hass; const on = !!this._here(it) || (it.action === 'menu' && !!this._menu); b.classList.toggle('on', on); b.classList.toggle('lit', it.action === 'toggle' && isOn(h.states[it.entity])); if (on && it.action !== 'menu') b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
      const ic = b.querySelector('ha-icon'); const want = (on && it.icon_active) || it.icon || h.states[it.entity]?.attributes.icon || 'mdi:circle-outline'; if (ic.icon !== want) ic.icon = want;
      const v = bar && it.live_entity ? live(h, it.live_entity) : ''; const t = b.querySelector('.t'); const tx = v || it.name || ''; if (t.textContent !== tx) t.textContent = tx; t.classList.toggle('v', !!v); const al = `${it.name || ''}${v ? ` ${v}` : ''}`; if (b.getAttribute('aria-label') !== al) b.setAttribute('aria-label', al); if (b.title !== al) b.title = al;
      let bd = badge(h, it); if (!bd && it.action === 'menu' && (it.badge || 'none') === 'none') { const x = this._more.map((m) => badge(h, m)).find(Boolean); if (x) bd = x; } // Hinweis an „Mehr“, wenn darin etwas wartet
      const e = b.querySelector('.bd'); e.hidden = !bd; if (bd) { if (e.textContent !== bd.text) e.textContent = bd.text; e.classList.toggle('n', !!bd.text); e.style.setProperty('--bg', bd.color); }
    });
  }
  _mark(jump) {
    const el = this._e?.bs.querySelector('.on[aria-current]'); const m = this._e?.m; if (!m || this._drag) return; if (!el || !el.offsetWidth) { m.style.opacity = 0; this._placed = false; return; }
    const still = jump || !this._placed; if (still) m.classList.add('i'); this._to(el); m.style.opacity = 1; if (still) { m.offsetWidth; requestAnimationFrame(() => m.classList.remove('i')); } this._placed = true;
  }
  _to(el) { const m = this._e.m; m.style.width = `${el.offsetWidth}px`; m.style.height = `${el.offsetHeight}px`; m.style.transform = `translate(${el.offsetLeft}px, ${el.offsetTop}px)`; const c = el.style.getPropertyValue('--c'); if (c) m.style.setProperty('--a', c); else m.style.removeProperty('--a'); }
  // Mini-Anzeige
  _mini() {
    const h = this._hass; const l = this._c.mini.map((x) => x.entity && mini(h, x, this._held?.[x.entity])).filter(Boolean); this._minis = l; const e = this._e; const k = l.map((x) => x.id).join(); const old = this._mk;
    if (k !== old) { this._mk = k; if (l.length && l.length > (old || '').split(',').filter(Boolean).length) { this._mi = Math.max(0, l.findIndex((x) => !(old || '').split(',').includes(x.id))); if (old != null) this._wake(); } e.dt.innerHTML = l.length > 1 ? l.map(() => '<i></i>').join('') : ''; e.dt.style.display = l.length > 1 ? '' : 'none'; e.mini.hidden = !l.length; if (l.length && !old) { e.mini.classList.add('in'); setTimeout(() => e.mini.classList.remove('in'), 600); } }
    if (!l.length) return; this._mi = (this._mi || 0) % l.length; const x = l[this._mi]; const set = (n, t) => { if (n.textContent !== t) n.textContent = t; }; const ic = e.mt.querySelector('ha-icon'); if (ic.icon !== x.icon) ic.icon = x.icon;
    let im = e.mt.querySelector('img'); if (!im && x.img) { im = document.createElement('img'); im.alt = ''; im.style.cssText = 'width:30px;height:30px;margin:0 -4px;border-radius:8px;object-fit:cover;flex:none'; im.onerror = () => { this._noImg = im.getAttribute('src'); this._mini(); }; e.mt.prepend(im); }
    const pic = x.img && x.img !== this._noImg ? x.img : ''; if (im) { if (pic && im.getAttribute('src') !== pic) im.src = pic; im.style.display = pic ? '' : 'none'; } ic.style.display = pic ? 'none' : '';
    set(e.mt.querySelector('b'), x.title); set(e.mt.querySelector('.mx span'), x.sub);
    e.mb.hidden = !x.btn; if (x.btn) { const b = e.mb.querySelector('ha-icon'); if (b.icon !== x.btn[0]) b.icon = x.btn[0]; e.mb.setAttribute('aria-label', x.btn[3]); } e.pg.hidden = x.pct == null; if (x.pct != null) e.pg.firstElementChild.style.width = `${Math.max(0, Math.min(100, x.pct))}%`; [...e.dt.children].forEach((d, i) => d.classList.toggle('o', i === this._mi));
  }
  _tick() { this._n = (this._n || 0) + 1; if (!this._hass || !this._e) return; if (this._minis?.length > 1 && this._n % Math.max(2, this._c.mini_seconds) === 0) { this._mi += 1; this._mini(); } else if (this._minis?.length) this._mini(); if (this._n % 15 === 0) this._paint(); }
  // Ausblenden: Pop-up offen oder eine Weile nicht berührt
  _wake() { clearTimeout(this._z); this._sleep = false; const s = Number(this._c?.auto_hide) || 0; if (s && !this.inline) this._z = setTimeout(() => { if (this._menu) return this._wake(); this._sleep = true; this._hide(); return null; }, s * 1000); if (this._e) this._hide(); }
  _hide() { const d = !this.inline && ((this._c.hide_popup && location.hash.length > 1) || this._sleep); if (d && this._menu) this._toggle(false); this._e.w.classList.toggle('down', !!d); }
  _toggle(on) { if (!!this._menu === on) return; this._menu = on; this._e.menu.hidden = !on; this._e.bk.hidden = !on; this._fill([...this._e.bs.children], this._nav, true); if (on) this._e.menu.scrollTop = 0; }
  // Bedienung
  _buzz(k = 'light') { if (this._c.haptic) fire(this, 'haptic', k); }
  _click(e) {
    if (e.target.classList?.contains('bk')) { this._toggle(false); return; } if (this._skip) { this._skip = false; return; } const p = e.composedPath(); const mt = p.includes(this._e.mt); const mb = p.includes(this._e.mb);
    if (mt || mb) { const x = this._minis[this._mi]; if (!x) return; this._buzz(); if (this.inline) return; if (mb) { if (x.btn[2] === 'media_play_pause') { this._held = { ...this._held, [x.id]: { key: x.key, paused: !x.paused, at: Date.now() } }; this._mini(); } this._hass.callService(x.btn[1], x.btn[2], { entity_id: x.id }); } else { const to = x.path ? x.go !== false && x.path : tvPop(this._ll, x.id); if (to) this._go(to); else info(this, x.info || x.id); } return; }
    const b = e.target.closest?.('[data-k]'); if (b) this._run((b.dataset.k === 'n' ? this._nav : this._more)[b.dataset.i]);
  }
  _run(it) {
    if (!it) return; this._buzz(); const a = it.action || 'page'; if (a === 'menu') { this._toggle(!this._menu); return; } this._toggle(false); if (this.inline) { if (a === 'page') { this._fake = it; this._paint(); } return; }
    if (a === 'page') { if (this._here(it) && !it.path.startsWith('#')) window.scrollTo({ top: 0, behavior: 'smooth' }); else if (it.path) this._go(it.path); return; }
    if (!it.entity) return; if (a === 'info') { info(this, it.entity); return; } const d = it.entity.split('.')[0]; const [dm, sv] = { scene: ['scene', 'turn_on'], script: ['script', 'turn_on'], button: ['button', 'press'], input_button: ['input_button', 'press'], automation: ['automation', 'trigger'] }[d] || ['homeassistant', 'toggle']; this._hass.callService(dm, sv, { entity_id: it.entity });
  }
  _go(to) { if (/^https?:/.test(to)) { window.open(to, '_blank', 'noopener'); return; } go(to); if (to.startsWith('#')) window.dispatchEvent(new HashChangeEvent('hashchange')); this._paint(); }
  // Wischen: Die Markierung folgt dem Finger und rastet auf der nächsten Seite ein.
  _down(e) {
    if (!this._c.swipe || e.button) return; const v = !!this._v; const bar = this._e.bar; const cur = this._e.bs.querySelector('.on[aria-current]'); const pages = [...this._e.bs.children].filter((b) => (this._nav[b.dataset.i].action || 'page') === 'page'); if (pages.length < 2) return; const P = (x) => (v ? x.clientY : x.clientX); const from = P(e); const O = v ? 'offsetTop' : 'offsetLeft'; const L = v ? 'offsetHeight' : 'offsetWidth'; const start = cur || null; let near = null; let d = 0; this._skip = false;
    const move = (x) => {
      if (x.pointerId !== e.pointerId) return; d = P(x) - from; if (!this._drag) { if (Math.abs(d) < 10) return; this._drag = true; bar.setPointerCapture?.(e.pointerId); this._e.r.classList.add('drag'); this._toggle(false); if (!start) { this._to(pages[0]); this._e.m.style.opacity = 1; } }
      const s = start || pages[0]; const first = pages[0][O]; const last = pages[pages.length - 1][O]; const at = Math.max(first, Math.min(last, s[O] + d)); const mid = at + s[L] / 2; let n = pages.reduce((a, b) => (Math.abs(b[O] + b[L] / 2 - mid) < Math.abs(a[O] + a[L] / 2 - mid) ? b : a)); if (n === start && Math.abs(d) > 28) n = pages[pages.indexOf(start) + Math.sign(d)] || n;
      this._e.m.style.transform = v ? `translate(${s.offsetLeft}px, ${at}px)` : `translate(${at}px, ${s.offsetTop}px)`; if (n !== near) { if (near) this._buzz('selection'); near?.classList.remove('near'); near = n; n.classList.add('near'); }
    };
    const end = (x) => {
      if (x.pointerId !== e.pointerId) return; ['pointermove', 'pointerup', 'pointercancel'].forEach((t) => window.removeEventListener(t, t === 'pointermove' ? move : end, true)); if (!this._drag) return; this._drag = false; this._skip = true; setTimeout(() => { this._skip = false; }, 60); this._e.r.classList.remove('drag'); near?.classList.remove('near');
      if (x.type === 'pointerup' && near && near !== cur) { this._to(near); const it = this._nav[near.dataset.i]; this._buzz(); if (this.inline) { this._fake = it; this._paint(); } else this._go(it.path); } else this._mark();
    };
    window.addEventListener('pointermove', move, true); window.addEventListener('pointerup', end, true); window.addEventListener('pointercancel', end, true);
  }
  _keys(e) {
    if (e.key === 'Escape') { this._toggle(false); return; } const f = this.shadowRoot.activeElement; const b = f?.closest('[data-k]'); if (!b) return; const s = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!s) return; const n = [...b.parentElement.children]; e.preventDefault();
    if (e.key === 'ArrowUp' && b.dataset.k === 'n' && this._menu && !this._v) { this._e.menu.lastElementChild?.focus(); return; } if (e.key === 'ArrowDown' && b.dataset.k === 'x' && !this._v) { this._e.bs.lastElementChild?.focus(); return; } n[(n.indexOf(b) + s + n.length) % n.length].focus();
  }
  first() { (this._e.bs.querySelector('.on') || this._e.bs.firstElementChild)?.focus(); }
}

// ------------------------------------------------ Einmal für das ganze Dashboard
const ctrl = () => {
  let bar = null; let cfg = ''; let boxed = null; let dead = false;
  const room = (r) => {
    const v = r?.shadowRoot?.querySelector('hui-view-container') || r?.shadowRoot?.querySelector('#view'); const want = bar?.isConnected ? bar.room() : {}; if (boxed && boxed !== v) { ['bottom', 'left', 'right'].forEach((s) => boxed.style.removeProperty(`padding-${s}`)); boxed._rhNav = ''; } if (!v) return; const k = JSON.stringify(want); if (v._rhNav === k) return; v._rhNav = k; boxed = v;
    ['bottom', 'left', 'right'].forEach((s) => { if (want[s]) v.style.setProperty(`padding-${s}`, `calc(${want[s]}px + var(--view-container-inset-${s}, 0px))`, 'important'); else v.style.removeProperty(`padding-${s}`); });
  };
  // Liegt noch eine alte navbar-card auf der Seite, wird sie ausgeblendet, solange diese Leiste da ist.
  const gone = new Set(); const old = (r, view, on) => {
    if (!on) { gone.forEach((e) => { e.hidden = false; fire(e, 'card-visibility-changed', { value: true }); }); gone.clear(); return; }
    if (!view || !JSON.stringify(view).includes('"custom:navbar-card"')) return; const walk = (n) => n.querySelectorAll('*').forEach((e) => { if (e.localName === 'navbar-card' && !e.hidden) { e.hidden = true; gone.add(e); fire(e, 'card-visibility-changed', { value: false }); } else if (e.shadowRoot && /^(hui|ha)-/.test(e.localName)) walk(e.shadowRoot); }); const v = r.shadowRoot.querySelector('hui-view'); if (v) walk(v);
  };
  const sync = () => {
    if (dead) return true;
    const r = root(); const ll = r?.lovelace; const c = ll?.config; r?.shadowRoot?.querySelectorAll(VIEW).forEach((e) => { if (e !== bar) e.remove(); }); // Leiste einer älteren Fassung, die noch geladen war
    if (!r?.shadowRoot || !c?.views) { if (bar?.isConnected) bar.remove(); return false; }
    const at = page(location.pathname, c); const here = findCards(c.views[Math.max(0, at?.i ?? 0)] || {})[0]; const use = here || findCards(c.views).find((x) => x.all_views !== false); if (!use || ll.editMode) { if (bar?.isConnected) bar.remove(); old(r, null, false); room(r); return true; }
    if (!bar) { bar = document.createElement(VIEW); const ha = document.querySelector('home-assistant'); if (ha.provideHass) ha.provideHass(bar); }
    if (ha() && !bar.hass) bar.hass = ha(); bar.ll = c; const k = JSON.stringify(use); if (k !== cfg) { cfg = k; bar.setConfig(use); } if (bar.parentNode !== r.shadowRoot) r.shadowRoot.append(bar);
    const l = `${Math.round(r.getBoundingClientRect().left)}px`; if (bar.style.getPropertyValue('--l') !== l) bar.style.setProperty('--l', l); bar._paint(); old(r, c.views[Math.max(0, at?.i ?? 0)], true); room(r); return true;
  };
  const ha = () => document.querySelector('home-assistant')?.hass; const soon = () => [0, 80, 250, 600].forEach((t) => setTimeout(sync, t)); const wake = (e) => { if (!bar?.isConnected || !(bar._c?.auto_hide > 0)) return; const was = bar._sleep; bar._wake(); if (was && e.type === 'keydown' && /^Arrow|^Enter/.test(e.key)) bar.first(); };
  ['location-changed', 'popstate', 'hashchange', 'resize'].forEach((t) => window.addEventListener(t, soon)); ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach((t) => window.addEventListener(t, wake, { passive: true, capture: true }));
  const t = setInterval(sync, 1000); let n = 0; const quick = () => { if (!sync() && n < 100) { n += 1; setTimeout(quick, 100); } }; quick();
  return { sync, stop() { dead = true; clearInterval(t); ['location-changed', 'popstate', 'hashchange', 'resize'].forEach((x) => window.removeEventListener(x, soon)); ['pointerdown', 'pointermove', 'keydown', 'wheel'].forEach((x) => window.removeEventListener(x, wake, { capture: true })); bar?.remove(); } };
};

// Die Karte im Dashboard: hält nur die Einstellungen, sichtbar ist sie nur beim Bearbeiten.
class Card extends HTMLElement {
  static getConfigElement() { return document.createElement(`${N}-editor`); }
  static getStubConfig() { const c = root()?.lovelace?.config; const d = location.pathname.split('/')[1]; return { items: [...(c?.views || []).map((v, i) => [v, i]).filter(([v]) => !v.subview).slice(0, 5).map(([v, i]) => fromView(v, i, d)), { name: 'Mehr', icon: 'mdi:dots-horizontal', action: 'menu' }], menu: [{ name: 'Einstellungen', icon: 'mdi:cog', path: '/config/dashboard' }, { name: 'Profil', icon: 'mdi:account-cog', path: '/profile/general' }] }; }
  get connectedWhileHidden() { return true; }
  setConfig(c) { if (c.items && !Array.isArray(c.items)) throw new Error('„items“ muss eine Liste sein.'); this._config = c; this._show(); window.__rhNav?.sync?.(); }
  set hass(h) { this._hass = h; if (this._bar) this._bar.hass = h; } get hass() { return this._hass; }
  set preview(p) { this._pre = p; this._show(); } get preview() { return this._pre; } set editMode(p) { this.preview = p; } get editMode() { return this._pre; }
  connectedCallback() { this._show(); }
  _show() {
    const see = !!this._pre || !!this.closest?.('.element-preview'); if (this.hidden === see || this.style.display === '') { this.hidden = !see; this.style.display = see ? 'block' : 'none'; fire(this, 'card-visibility-changed', { value: see }); } if (!see || !this._config) return;
    if (!this._bar) { this.attachShadow({ mode: 'open' }).innerHTML = '<style>:host{display:block} p{margin:0 4px 8px;font-size:12px;line-height:16px;opacity:.7;color:var(--primary-text-color)}</style><p></p>'; this._bar = document.createElement(VIEW); this._bar.setAttribute('inline', ''); this.shadowRoot.append(this._bar); }
    this.shadowRoot.querySelector('p').textContent = this._config.all_views === false ? 'Leiste nur für diese Seite' : 'Leiste für alle Seiten dieses Dashboards'; this._bar.ll = root()?.lovelace?.config; this._bar.setConfig(this._config); if (this._hass) this._bar.hass = this._hass;
  }
  getCardSize() { return 1; } getGridOptions() { return { columns: 'full', rows: 'auto' }; }
}
const fromView = (v, i, d) => ({ name: v.title || (i ? `Seite ${i + 1}` : 'Home'), icon: v.icon || 'mdi:view-dashboard-outline', path: `/${d}/${v.path || i}` });
// ------------------------------------------------ Editor
const O = (o, mode) => ({ select: { mode: mode || 'dropdown', options: Object.entries(o).map(([value, label]) => ({ value, label })) } });
const num0 = (min, max, unit, step = 1) => ({ number: { min, max, step, mode: 'slider', unit_of_measurement: unit } }); const T_ = { text: {} }; const B_ = { boolean: {} }; const C_ = { color_rgb: {} }; const ent = (domain, multiple) => ({ entity: { ...(domain && { filter: { domain } }), ...(multiple && { multiple: true }) } });
const fold = (name, title, icon, schema) => ({ type: 'expandable', name, title, icon, flatten: true, schema });
const STATES = 'Leer lassen: an, offen oder läuft. Sonst Zustände mit Komma, z. B. „run, pause“. „erreichbar“ geht auch.';
const people = [{ name: 'users', label: 'Personen', selector: ent('person', true), help: 'Leer lassen: alle sehen sie.' }, { name: 'users_mode', label: 'Diese Personen', selector: O({ only: 'sehen sie als Einzige', hide: 'sehen sie nicht' }) }, { name: 'admin_only', label: 'Nur für Administratoren', selector: B_ }];
const itemSchema = (it, menu) => [
  { name: 'name', label: 'Name', selector: T_ }, { name: 'icon', label: 'Symbol', selector: { icon: {} } },
  { name: 'action', label: 'Beim Tippen', selector: O({ page: 'Seite, Pop-up oder Adresse öffnen', toggle: 'Schalten oder ausführen', info: 'Details eines Geräts öffnen', ...(menu ? {} : { menu: 'Menü „Mehr“ öffnen' }) }) },
  ...((it.action || 'page') === 'page' ? [{ name: 'path', label: 'Ziel', selector: { navigation: {} }, help: 'Seite auswählen oder eintippen. Ein Pop-up beginnt mit #, z. B. #licht.' }] : it.action === 'menu' ? [] : [{ name: 'entity', label: 'Gerät, Szene oder Skript', selector: ent() }]),
  ...(menu || it.action === 'menu' ? [] : [fold('lv', 'Live-Wert statt Text', 'mdi:gauge', [{ name: 'live_entity', label: 'Sensor, Timer oder Thermostat', selector: ent(), help: 'Steht unter dem Symbol. Eine Endzeit wird als Restzeit gezeigt. Ohne Wert steht dort wieder der Name.' }])]),
  fold('bg', 'Zähler oder Punkt', 'mdi:numeric-1-circle-outline', [{ name: 'badge', label: 'Anzeige', selector: O({ none: 'Nichts', dot: 'Punkt', count: 'Zähler' }) }, ...((it.badge || 'none') === 'none' ? [] : [{ name: 'badge_source', label: 'Wofür', selector: O({ entities: 'Eigene Auswahl', updates: 'Offene Updates', windows: 'Offene Fenster und Türen', lights: 'Eingeschaltete Lichter', battery: 'Leere Batterien (unter 20 %)' }) }, ...((it.badge_source || 'entities') === 'entities' ? [{ name: 'badge_entities', label: 'Geräte und Sensoren', selector: ent(null, true) }, { name: 'badge_states', label: 'Zählt bei Zustand', selector: T_, help: STATES }] : []), { name: 'badge_color', label: 'Farbe', selector: C_ }])]),
  ...(it.action === 'menu' ? [] : [fold('sh', 'Nur bei Bedarf zeigen', 'mdi:eye-outline', [{ name: 'show_entity', label: 'Abhängig von', selector: ent() }, ...(it.show_entity ? [{ name: 'show_states', label: 'Zeigen bei Zustand', selector: T_, help: STATES }, ...(menu ? [] : [{ name: 'show_else_menu', label: 'Sonst im Menü „Mehr“ zeigen', selector: B_ }])] : [])])]),
  fold('pe', 'Personen', 'mdi:account-multiple-outline', people), fold('lk', 'Aussehen', 'mdi:palette-outline', [...(menu ? [] : [{ name: 'icon_active', label: 'Symbol, wenn ausgewählt', selector: { icon: {} } }]), { name: 'color', label: 'Eigene Farbe', selector: C_ }]),
];
const miniSchema = (it) => {
  const d = String(it.entity || '').split('.')[0]; const own = !['media_player', 'timer', ''].includes(d);
  return [{ name: 'entity', label: 'Fernseher, Timer oder Sensor', selector: ent(), help: 'Erscheint über der Leiste, solange etwas läuft.' }, { name: 'name', label: 'Name (optional)', selector: T_ }, { name: 'icon', label: 'Symbol (optional)', selector: { icon: {} } },
    ...(d === 'media_player' ? [{ name: 'app_icon', label: 'Symbol der laufenden App zeigen', selector: B_, help: 'Für Apps, die in der Android-TV-Integration mit Symbol eingetragen sind.' }, { name: 'state_entity', label: 'Pause und Titel melden von (optional)', selector: ent('media_player'), help: 'Zum Beispiel das Google-Cast-Gerät. Eine Android-TV-Fernbedienung meldet selbst nicht, ob pausiert ist. Läuft dort etwas, öffnet Tippen dieses Gerät, sonst das obere.' }] : []),
    ...(d && d !== 'timer' ? [{ name: 'states', label: 'Zeigen bei Zustand', selector: T_, help: STATES }] : []), ...(own ? [{ name: 'end', label: 'Endzeit für die Restzeit (optional)', selector: ent('sensor') }, { name: 'progress', label: 'Fortschritt in % (optional)', selector: ent('sensor') }] : []),
    { name: 'path', label: 'Beim Tippen öffnen (optional)', selector: { navigation: {} }, help: d === 'media_player' ? 'Leer lassen: das Pop-up mit der TV-Fernbedienung, falls es eins gibt, sonst die Details des Geräts.' : 'Leer lassen: die Details des Geräts.' }, ...(d === 'media_player' && it.path ? [{ name: 'path_live', label: 'Nur öffnen, wenn etwas läuft', selector: B_, help: 'Sonst öffnen sich die Details des Geräts.' }] : []), fold('pe', 'Personen', 'mdi:account-multiple-outline', people)];
};
const lookSchema = (c) => [
  { name: 'look', label: 'Hintergrund', selector: O({ glass: 'Glas', clear: 'Transparent', solid: 'Deckend' }) }, { name: 'color', label: 'Farbe der Markierung', selector: C_ }, { name: 'labels', label: 'Text unter den Symbolen', selector: O({ all: 'Immer', active: 'Nur bei der offenen Seite', none: 'Nie' }), help: 'Live-Werte bleiben sichtbar, außer bei „Nie“.' },
  { name: 'height', label: 'Höhe', selector: num0(52, 84, 'px', 2) }, { name: 'full_width', label: 'Bis zum Rand (volle Breite)', selector: B_ }, { name: 'border', label: 'Rahmen anzeigen', selector: B_ },
  ...(c.border !== false ? [{ name: 'border_width', label: 'Rahmenbreite', selector: num0(1, 6, 'px') }, { name: 'border_color', label: 'Rahmenfarbe', selector: C_ }, { name: 'border_opacity', label: 'Deckkraft des Rahmens', selector: num0(5, 100, '%', 1) }] : []),
  { name: 'desktop', label: 'Am Computer und Tablet', selector: O({ right: 'Rechts', left: 'Links', bottom: 'Unten' }) },
];
const doSchema = [
  { name: 'all_views', label: 'Für alle Seiten dieses Dashboards', selector: B_, help: 'Die Karte muss dann nur auf einer Seite liegen.' }, { name: 'swipe', label: 'Über die Leiste wischen wechselt die Seite', selector: B_ }, { name: 'hide_popup', label: 'Bei offenen Pop-ups ausblenden', selector: B_ }, { name: 'haptic', label: 'Beim Tippen kurz vibrieren', selector: B_ },
  { name: 'auto_hide', label: 'Ausblenden nach', selector: num0(0, 60, 's'), help: '0 = immer da. Eine Berührung oder Taste holt sie zurück.' }, { name: 'mini_seconds', label: 'Mini-Anzeige wechselt nach', selector: num0(3, 20, 's') },
];
const PART = { items: ['Tasten', 'mdi:gesture-tap-button', 'Taste'], menu: ['Menü „Mehr“', 'mdi:dots-grid', 'Eintrag'], mini: ['Mini-Anzeige darüber', 'mdi:play-box-outline', 'Anzeige'], look: ['Aussehen', 'mdi:palette-outline'], act: ['Verhalten', 'mdi:tune-variant'] };
const ECSS = `
  :host { display: block; color: var(--primary-text-color); } * { box-sizing: border-box; } button { font: inherit; color: inherit; background: none; border: none; padding: 0; cursor: pointer; text-align: left; } ha-icon { display: flex; }
  .s { border: 1px solid var(--divider-color, rgba(127,127,140,.3)); border-radius: 16px; margin-bottom: 10px; } .sh { width: 100%; min-height: 52px; display: flex; align-items: center; gap: 12px; padding: 8px 14px; font-weight: 600; font-size: 15px; } .sh ha-icon { color: var(--primary-color); } .sh .n { margin-left: auto; font-weight: 500; font-size: 13px; opacity: .65; } .sh .c { color: inherit; opacity: .6; transition: rotate .2s; } .open > .sh .c { rotate: 180deg; } .sb { padding: 0 10px 12px; } .f { padding: 4px 4px 6px; }
  .i { border-radius: 14px; background: rgba(127,127,140,.12); margin-bottom: 7px; } .ih { display: flex; align-items: center; } .it { flex: 1; min-width: 0; min-height: 48px; display: flex; align-items: center; gap: 12px; padding: 6px 4px 6px 12px; } .it span { min-width: 0; } .it b, .it i { display: block; font-style: normal; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .it b { font-size: 14px; font-weight: 600; } .it i { font-size: 12px; opacity: .65; }
  .tmp { background: none; border: 1px dashed rgba(127,127,140,.5); } .tmp .it { opacity: .6; } .tmp em { margin-left: 8px; padding: 1px 8px; border-radius: 9px; font-style: normal; font-size: 11px; font-weight: 600; background: rgba(127,127,140,.28); }
  .k { flex: none; width: 38px; height: 44px; display: grid; place-items: center; border-radius: 12px; --mdc-icon-size: 21px; opacity: .75; } .k:disabled { opacity: .2; cursor: default; } .ib { padding: 4px 12px 12px; } .tl { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 14px; } .p { min-height: 40px; display: inline-flex; align-items: center; gap: 7px; padding: 6px 13px; border-radius: 20px; font-size: 13.5px; font-weight: 550; background: rgba(127,127,140,.18); --mdc-icon-size: 18px; } .p.main { background: var(--primary-color); color: var(--text-primary-color, #fff); } .p.del { color: var(--error-color, #ff5a5f); } .p.sure { background: var(--error-color, #ff5a5f); color: #fff; }
  .q { font-size: 13px; opacity: .7; margin: 10px 4px 7px; line-height: 18px; } button:focus-visible { outline: 2px solid var(--primary-color); outline-offset: -2px; border-radius: 14px; }`;
class Editor extends HTMLElement {
  connectedCallback() { if (!this.shadowRoot) this.attachShadow({ mode: 'open' }); this._open = this._open || 'items'; this._draw(); }
  set hass(h) { const first = !this._hass; this._hass = h; if (first) this._draw(); (this._forms || []).forEach((f) => { f.hass = h; }); } get hass() { return this._hass; }
  setConfig(c) { if (JSON.stringify(c) === this._sent) { this._config = c; return; } this._config = c; this._draw(); }
  _emit(c, draw) { this._config = c; this._sent = JSON.stringify(c); fire(this, 'config-changed', { config: c }); if (draw) this._draw(); }
  _list(k, l, draw = true) { this._emit(k === 'mini' ? { ...this._config, [k]: l } : settle(this._config, { ...this._config, [k]: l }), draw); }
  async _ready() { if (customElements.get('ha-form')) return true; if (!Editor._w) Editor._w = (async () => { const c = (await window.loadCardHelpers()).createCardElement({ type: 'button' }); await c.constructor.getConfigElement?.(); await customElements.whenDefined('ha-form'); })(); await Editor._w; return true; }
  _form(host, schema, data, def, change) {
    const f = document.createElement('ha-form'); const all = {}; const learn = (l) => l.forEach((x) => { all[x.name] = x; if (x.schema) learn(x.schema); }); let s = schema(data); learn(s); f.computeLabel = (x) => all[x.name]?.label || x.title || x.name; f.computeHelper = (x) => all[x.name]?.help; f.hass = this._hass; f.schema = s; f.data = { ...def, ...data };
    f.addEventListener('value-changed', (e) => { e.stopPropagation(); const v = { ...e.detail.value }; Object.keys(v).forEach((k) => { const x = v[k]; if (x === '' || x == null || (Array.isArray(x) && !x.length) || JSON.stringify(x) === JSON.stringify(def[k])) delete v[k]; }); const n = schema(v); if (JSON.stringify(n) !== JSON.stringify(s)) { s = n; learn(s); f.schema = s; } f.data = { ...def, ...v }; change(v); });
    host.append(f); this._forms.push(f);
  }
  _sub(k, it) {
    if (k === 'mini') return this._hass.states[it.entity]?.attributes.friendly_name || it.entity || 'Noch kein Gerät gewählt'; const p = []; if (it.action === 'menu') p.push('öffnet das Menü'); else p.push((it.action || 'page') === 'page' ? it.path || 'Noch kein Ziel' : it.entity || 'Noch kein Gerät'); if (it.live_entity) p.push('Live-Wert'); if (it.badge && it.badge !== 'none') p.push(it.badge === 'dot' ? 'Punkt' : 'Zähler'); if (it.show_entity) p.push('bei Bedarf'); if (arr(it.users).length || it.admin_only) p.push('nicht für alle'); return p.join(' · ');
  }
  _title(k, it) { return it.name || (k === 'mini' && this._hass.states[it.entity]?.attributes.friendly_name) || `Neue ${k === 'items' ? 'Taste' : k === 'menu' ? 'Menütaste' : 'Anzeige'}`; }
  _el(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }
  _draw() {
    if (!this._hass || !this._config || !this.shadowRoot) return; if (!customElements.get('ha-form')) { this._ready().then(() => this._draw()); return; } this._forms = []; const c = this._config; const r = this.shadowRoot; r.innerHTML = `<style>${ECSS}</style>`;
    Object.entries(PART).forEach(([k, [title, icon, one]]) => {
      const open = this._open === k; const l = one ? [...arr(c[k])] : null; const s = this._el(`<div class="s ${open ? 'open' : ''}"><button class="sh" aria-expanded="${open}"><ha-icon icon="${icon}"></ha-icon>${title}<span class="n">${l ? (k === 'menu' ? whole(c) : l).length : ''}</span><ha-icon class="c" icon="mdi:chevron-down"></ha-icon></button></div>`); r.append(s);
      s.querySelector('.sh').onclick = () => { this._open = open ? '-' : k; this._at = null; this._draw(); }; if (!open) return; const b = this._el('<div class="sb"></div>'); s.append(b);
      if (!l) { const h = this._el('<div class="f"></div>'); b.append(h); this._form(h, k === 'look' ? lookSchema : () => doSchema, c, DEF, (v) => this._emit(v)); return; }
      if (k === 'menu') this._menu(b, l); else l.forEach((it, i) => this._row(b, k, l, it, i)); this._adds(b, k, l);
    });
  }
  // Menü „Mehr“: feste Einträge und grau die Tasten, die nur zeitweise hier stehen
  _menu(b, l) {
    const c = this._config; const all = whole(c); if (all.length > l.length) b.append(this._el('<div class="q">Grau: Tasten aus der Leiste, die nur zeitweise hier stehen. Mit den Pfeilen legst du ihren Platz fest, Antippen öffnet ihre Einstellungen.</div>'));
    all.forEach((it, p) => {
      const go = (d) => { const n = [...all]; [n[p], n[p + d]] = [n[p + d], n[p]]; const was = this._at == null ? null : l[this._at]; const next = ordered(c, n); this._at = was ? next.menu.indexOf(was) : null; this._emit(next, true); }; const ord = { up: p > 0, down: p < all.length - 1, go };
      if (l.includes(it)) { this._row(b, 'menu', l, it, l.indexOf(it), ord); return; }
      const w = this._el(`<div class="i tmp"><div class="ih"><button class="it"><ha-icon icon="${esc(it.icon || 'mdi:circle-outline')}"></ha-icon><span><b>${esc(this._title('items', it))}<em>zeitweise</em></b><i>Nur hier, wenn nicht in der Leiste</i></span></button><button class="k u" aria-label="Nach oben" ${ord.up ? '' : 'disabled'}><ha-icon icon="mdi:arrow-up"></ha-icon></button><button class="k d" aria-label="Nach unten" ${ord.down ? '' : 'disabled'}><ha-icon icon="mdi:arrow-down"></ha-icon></button></div></div>`); b.append(w);
      w.querySelector('.u').onclick = () => go(-1); w.querySelector('.d').onclick = () => go(1); w.querySelector('.it').onclick = () => { this._open = 'items'; this._at = arr(c.items).indexOf(it); this._draw(); };
    });
  }
  _row(b, k, l, it, i, ord = { up: i > 0, down: i < l.length - 1 }) {
    const open = this._at === i; const w = this._el(`<div class="i"><div class="ih"><button class="it" aria-expanded="${open}"><ha-icon icon="${esc(it.icon || this._hass.states[it.entity]?.attributes.icon || (k === 'mini' ? 'mdi:play-box-outline' : 'mdi:circle-outline'))}"></ha-icon><span><b></b><i></i></span></button><button class="k u" aria-label="Nach oben" ${ord.up ? '' : 'disabled'}><ha-icon icon="mdi:arrow-up"></ha-icon></button><button class="k d" aria-label="Nach unten" ${ord.down ? '' : 'disabled'}><ha-icon icon="mdi:arrow-down"></ha-icon></button></div></div>`); b.append(w); let cur = it;
    const text = () => { w.querySelector('.it b').textContent = this._title(k, cur); w.querySelector('.it i').textContent = this._sub(k, cur); const ic = w.querySelector('.it ha-icon'); if (cur.icon) ic.icon = cur.icon; }; text();
    const swap = ord.go || ((d) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; this._at = this._at === i ? i + d : this._at === i + d ? i : this._at; this._list(k, n); }); w.querySelector('.u').onclick = () => swap(-1); w.querySelector('.d').onclick = () => swap(1); w.querySelector('.it').onclick = () => { this._at = open ? null : i; this._draw(); }; if (!open) return;
    const h = this._el('<div class="ib"></div>'); w.append(h); this._form(h, (x) => (k === 'mini' ? miniSchema(x) : itemSchema(x, k === 'menu')), it, k === 'mini' ? { users_mode: 'only', app_icon: true } : ITEM, (v) => { cur = v; const n = [...arr(this._config[k])]; n[i] = v; l[i] = v; text(); this._list(k, n, false); });
    const tl = this._el(`<div class="tl"><button class="p cp"><ha-icon icon="mdi:content-copy"></ha-icon>Kopieren</button>${k !== 'mini' && it.action !== 'menu' ? `<button class="p mv"><ha-icon icon="mdi:swap-vertical"></ha-icon>${k === 'items' ? 'Ins Menü' : 'In die Leiste'}</button>` : ''}<button class="p del"><ha-icon icon="mdi:trash-can-outline"></ha-icon><span>Löschen</span></button></div>`); h.append(tl); const L = () => [...arr(this._config[k])];
    tl.querySelector('.cp').onclick = () => { const n = L(); n.splice(i + 1, 0, JSON.parse(JSON.stringify(n[i]))); this._at = i + 1; this._list(k, n); };
    const mv = tl.querySelector('.mv'); if (mv) mv.onclick = () => { const n = L(); const [x] = n.splice(i, 1); const to = k === 'items' ? 'menu' : 'items'; const m = [...arr(this._config[to])]; const at = to === 'items' ? m.findIndex((y) => y.action === 'menu') : -1; m.splice(at < 0 ? m.length : at, 0, x); this._at = null; this._emit(settle(this._config, { ...this._config, [k]: n, [to]: m }), true); };
    const del = tl.querySelector('.del'); del.onclick = () => { if (!del.classList.contains('sure')) { del.classList.add('sure'); del.querySelector('span').textContent = 'Wirklich löschen?'; setTimeout(() => { del.classList.remove('sure'); del.querySelector('span').textContent = 'Löschen'; }, 3500); return; } const n = L(); n.splice(i, 1); this._at = null; this._list(k, n); };
  }
  _adds(b, k, l) {
    const h = this._hass; const S = h.states; const ll = root()?.lovelace?.config; const dash = location.pathname.split('/')[1]; const add = []; const all = [...arr(this._config.items), ...arr(this._config.menu)];
    if (k !== 'mini') { (ll?.views || []).forEach((v, i) => { const x = fromView(v, i, dash); if (!all.some((y) => { const p = page(y.path, ll); return p && p.dash === dash && p.i === i; })) add.push([x.name, x.icon, x]); }); if (k === 'items' && !l.some((x) => x.action === 'menu')) add.push(['Menü „Mehr“', 'mdi:dots-horizontal', { name: 'Mehr', icon: 'mdi:dots-horizontal', action: 'menu' }]); }
    else Object.keys(S).filter((id) => /^(media_player|timer)\./.test(id) && !l.some((x) => x.entity === id) && !h.entities?.[id]?.hidden).slice(0, 8).forEach((id) => add.push([S[id].attributes.friendly_name || id, id.startsWith('timer') ? 'mdi:timer-outline' : 'mdi:television-play', { entity: id }]));
    if (k === 'menu' && !arr(this._config.items).some((x) => x.action === 'menu')) b.append(this._el('<div class="q">Das Menü erscheint, sobald eine Taste „Menü „Mehr“ öffnen“ hat.</div>'));
    if (add.length) b.append(this._el('<div class="q">Schnell hinzufügen</div>')); const t = this._el(`<div class="tl" style="margin-top:4px">${add.map(([n, i], x) => `<button class="p" data-x="${x}"><ha-icon icon="${esc(i)}"></ha-icon>${esc(n)}</button>`).join('')}<button class="p main"><ha-icon icon="mdi:plus"></ha-icon>${k === 'menu' ? 'Neuer' : 'Neue'} ${PART[k][2]}</button></div>`); b.append(t);
    const put = (x) => { const n = [...l]; const at = k === 'items' && x.action !== 'menu' ? n.findIndex((y) => y.action === 'menu') : -1; const p = at < 0 ? n.length : at; n.splice(p, 0, x); this._at = p; this._list(k, n); }; t.querySelectorAll('[data-x]').forEach((x) => { x.onclick = () => put(add[x.dataset.x][2]); }); t.querySelector('.main').onclick = () => put(k === 'mini' ? {} : { icon: 'mdi:star-outline' });
  }
}
rhDefine(VIEW, Bar, VERSION); rhDefine(N, Card, VERSION); rhDefine(`${N}-editor`, Editor, VERSION); window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === N)) window.customCards.push({ type: N, name: 'RaspHome Navigationsleiste', description: 'Leiste für alle Seiten: Live-Werte, Zähler, Menü, Mini-Anzeige und Tasten je Person.', preview: true });
if (!window.__rhNav || window.__rhNav.version.localeCompare(VERSION, undefined, { numeric: true }) < 0) { window.__rhNav?.stop(); window.__rhNav = { version: VERSION, ...ctrl() }; }
console.info(`%c RASPHOME-NAVBAR %c ${VERSION} `, 'background:#7C9CFF;color:#14161c', '');
