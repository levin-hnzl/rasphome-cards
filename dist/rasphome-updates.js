// RaspHome Updates – Übersicht aller Updates mit „Alle installieren“
// Konfiguration:
//   type: custom:rasphome-updates
//   script: script.alle_updates_installieren   (installiert alles nacheinander auf dem Server)
//   accent: "#7C9CFF"
//   animate: true
//   layout: hint   (kleiner Hinweis, der nur erscheint, wenn es Updates gibt; Tippen öffnet link, z. B. '#update')
const RH_UPDATES_VERSION = '1.5.0';
const RH_SYSTEM = {
  'update.home_assistant_core_update': 'Startet Home Assistant neu',
  'update.home_assistant_operating_system_update': 'Startet den Server neu',
};
const rhEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Gleicht vorhandenes HTML an neues an und fasst nur an, was sich unterscheidet. So laufen Ladekreis und Balken ohne Neustart weiter.
const rhMorph = (old, next) => {
  const key = (n) => n?.dataset?.key; const keep = new Set([...next.childNodes].map(key).filter(Boolean));
  [...old.childNodes].forEach((n) => { if (key(n) && !keep.has(key(n))) n.remove(); });
  [...next.childNodes].forEach((n, i) => {
    let o = old.childNodes[i];
    if (key(n) && key(o) !== key(n)) { const x = [...old.childNodes].find((c) => key(c) === key(n)); if (x) old.insertBefore(x, o || null); else old.insertBefore(n.cloneNode(true), o || null); o = old.childNodes[i]; }
    if (!o) { old.append(n.cloneNode(true)); return; }
    if (o.nodeName !== n.nodeName) { o.replaceWith(n.cloneNode(true)); return; }
    if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
    [...o.attributes].forEach((a) => { if (!n.hasAttribute(a.name)) o.removeAttribute(a.name); });
    [...n.attributes].forEach((a) => { if (o.getAttribute(a.name) !== a.value) o.setAttribute(a.name, a.value); });
    rhMorph(o, n);
  });
  while (old.childNodes.length > next.childNodes.length) old.lastChild.remove();
};

class RasphomeUpdates extends HTMLElement {
  setConfig(config) {
    this._config = { script: 'script.alle_updates_installieren', accent: '#7C9CFF', animate: true, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => this._click(e));
    }
    this._sig = null; this._part = null; this.connectedWhileHidden = true; if (this._config.layout !== 'hint') this._show(true);
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config || !this.shadowRoot) return;
    const list = this._list();
    const script = hass.states[this._config.script];
    const sig = JSON.stringify([
      list.map((u) => [u.id, u.busy, u.pct, u.from, u.to, u.name]),
      script?.state, this._confirm, [...(this._sent || [])],
    ]);
    if (sig === this._sig) return;
    this._sig = sig;
    if (this._config.layout === 'hint') this._hint(list, script); else this._render(list, script);
  }

  _show(on) { if (this.hidden === !on) return; this.hidden = !on; this.style.display = on ? '' : 'none'; this.dispatchEvent(new CustomEvent('card-visibility-changed', { detail: { value: on }, bubbles: true, composed: true })); }

  _hint(list, script) {
    const n = list.length; const on = script?.state === 'on' || list.some((u) => u.busy); const first = list.find((u) => u.busy) || list[0];
    this._show(n > 0 || on || !!this.preview || !!this.closest?.('.element-preview, hui-card-preview')); this.style.setProperty('--a', this._config.accent);
    const title = on ? 'Update wird installiert' : !n ? 'Alles aktuell' : n === 1 ? 'Update verfügbar' : `${n} Updates verfügbar`; const sub = on ? first?.name || 'Nächstes Update wird vorbereitet' : n === 1 ? `${first.name} ${first.to ?? ''}` : n ? list.slice(0, 3).map((u) => u.name).join(', ') : 'Keine Updates verfügbar';
    this.shadowRoot.innerHTML = `<style>:host { display: block; } ha-card { background: none; border: none; box-shadow: none; padding: 0; backdrop-filter: none; -webkit-backdrop-filter: none; color: var(--primary-text-color); }
      .h { box-sizing: border-box; width: 100%; min-height: 60px; padding: 10px 14px; display: flex; align-items: center; gap: 12px; border-radius: 20px; font: inherit; color: inherit; text-align: left; background: linear-gradient(135deg, color-mix(in srgb, var(--a) 22%, transparent), rgba(var(--rh-ink, 255, 255, 255), .05) 80%); border: 1px solid color-mix(in srgb, var(--a) 40%, transparent); backdrop-filter: blur(18px); -webkit-backdrop-filter: blur(18px); } button.h { cursor: pointer; -webkit-tap-highlight-color: transparent; }
      .c { flex: none; width: 40px; height: 40px; display: grid; place-items: center; border-radius: 50%; background: var(--a); color: #1b1b1f; --mdc-icon-size: 20px; box-shadow: 0 0 14px color-mix(in srgb, var(--a) 53%, transparent); } .on ha-icon { animation: s 1.6s linear infinite; } @keyframes s { to { transform: rotate(360deg); } } .still ha-icon { animation: none; } @media (prefers-reduced-motion: reduce) { ha-icon { animation: none !important; } }
      .x { min-width: 0; } .x b, .x span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .x b { font-size: 14px; font-weight: 600; } .x span { font-size: 12px; opacity: .8; margin-top: 1px; }</style>
      <ha-card class="${this._config.animate === false ? 'still' : ''}"><${this._config.link ? 'button' : 'div'} class="h ${on ? 'on' : ''}"><div class="c"><ha-icon icon="mdi:update"></ha-icon></div><div class="x"><b>${title}</b><span>${rhEsc(sub)}</span></div></${this._config.link ? 'button' : 'div'}></ha-card>`;
    const b = this.shadowRoot.querySelector('button.h'); if (b) b.onclick = () => { const l = this._config.link; history.pushState(null, '', l.startsWith('#') ? location.pathname + l : l); window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } })); };
  }

  _list() {
    this._sent = this._sent || new Set();
    const rows = Object.keys(this._hass.states)
      .filter((id) => id.startsWith('update.'))
      .map((id) => {
        const s = this._hass.states[id];
        const a = s.attributes;
        return {
          id, state: s.state,
          name: String(a.friendly_name || id).replace(/ (Update|Firmware)$/, ''),
          from: a.installed_version, to: a.latest_version, pic: a.entity_picture,
          busy: a.in_progress !== false && a.in_progress != null,
          pct: a.update_percentage ?? (typeof a.in_progress === 'number' ? a.in_progress : null),
          can: ((a.supported_features || 0) & 1) === 1,
          fw: a.device_class === 'firmware',
          prog: ((a.supported_features || 0) & 4) === 4,
        };
      })
      .map((u) => this._start(u))
      .filter((u) => u.state === 'on' || u.busy);
    // Merker „angetippt“ aufheben, sobald das Update läuft oder fertig ist
    this._sent.forEach((id) => { const r = rows.find((u) => u.id === id); if (!r || r.busy) this._sent.delete(id); });
    const rank = (u) => (RH_SYSTEM[u.id] ? 2 : u.fw ? 1 : 0);
    return rows.sort((x, y) => (y.busy - x.busy) || (rank(x) - rank(y)) || x.name.localeCompare(y.name, 'de'));
  }

  // Der Balken beginnt bei null: Ein voller Wert ganz am Anfang stammt noch vom letzten Mal, und solange kein Wert da ist, bleibt er leer
  _start(u) {
    this._runs = this._runs || new Map();
    if (!u.busy) { this._runs.delete(u.id); return { ...u, run: 0 }; }
    const m = this._runs.get(u.id) || { last: 0, run: 0, real: false }; this._runs.set(u.id, m);
    let pct = u.pct; if (pct != null && pct < 99) m.real = true;
    if (!m.real && (pct != null || u.prog)) pct = 0;
    if (pct == null && m.real) pct = m.last;
    if (pct != null) { if (pct < m.last) m.run += 1; m.last = pct; }
    return { ...u, pct, run: m.run };
  }

  _refresh() { this._sig = null; this.hass = this._hass; }

  _ask(on) {
    clearTimeout(this._timer);
    this._confirm = on;
    if (on) this._timer = setTimeout(() => { this._confirm = false; this._refresh(); }, 8000);
    this._refresh();
  }

  async _call(domain, service, data) {
    try { await this._hass.callService(domain, service, data); } catch (e) {
      this._sent.clear();
      this.dispatchEvent(new CustomEvent('hass-notification', { bubbles: true, composed: true, detail: { message: `Update fehlgeschlagen: ${e?.message || e}` } }));
      this._refresh();
    }
  }

  _click(e) {
    const el = e.target.closest('[data-act]');
    if (!el) return;
    const id = el.dataset.id;
    this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'light' }));
    switch (el.dataset.act) {
      case 'all': this._ask(true); break;
      case 'no': this._ask(false); break;
      case 'yes': this._ask(false); this._call('script', 'turn_on', { entity_id: this._config.script }); break;
      case 'stop': this._call('script', 'turn_off', { entity_id: this._config.script }); break;
      case 'one': this._sent.add(id); this._refresh(); this._call('update', 'install', { entity_id: id }); break;
      case 'info': this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } })); break;
    }
  }

  _head(list, script) {
    const running = script?.state === 'on';
    const busy = list.filter((u) => u.busy);
    const on = running || busy.length > 0;
    const title = on ? 'Wird installiert …' : !list.length ? 'Alles aktuell' : list.length === 1 ? '1 Update verfügbar' : `${list.length} Updates verfügbar`;
    const sub = busy.length ? `${rhEsc(busy[0].name)}${list.length > 1 ? ` · noch ${list.length} offen` : ''}`
      : running ? 'Nächstes Update wird vorbereitet' : !list.length ? 'Keine Updates verfügbar' : 'Bereit zur Installation';
    return `<div class="head"><div class="ring ${on ? 'busy' : list.length ? 'load' : 'ok'}">${list.length || on
      ? '<i class="orbit"></i><span class="slot"><ha-icon icon="mdi:arrow-down-bold"></ha-icon></span><i class="tray"></i>'
      : '<i class="halo"></i><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 L10 17.5 L19 7.5" pathLength="1"></path></svg>'}</div>
      <div class="txt"><div class="title">${title}</div><div class="sub">${sub}</div></div></div>`;
  }

  _actions(list, script) {
    const n = list.filter((u) => u.can).length;
    if (script?.state === 'on') return '<div class="actions"><button class="btn" data-act="stop"><ha-icon icon="mdi:stop"></ha-icon>Nach diesem Update stoppen</button></div>';
    if (!n) return '';
    if (!script) return `<div class="actions"><div class="note">Das Skript ${rhEsc(this._config.script)} fehlt noch.</div></div>`;
    if (this._confirm) {
      const restart = list.some((u) => u.can && RH_SYSTEM[u.id]);
      return `<div class="actions"><div class="note">${n === 1 ? 'Update' : `Alle ${n} Updates`} jetzt installieren?${restart ? ' Dabei startet Home Assistant neu.' : ''}</div>
        <div class="two"><button class="btn" data-act="no">Abbrechen</button><button class="btn on" data-act="yes">Installieren</button></div></div>`;
    }
    return '<div class="actions"><button class="btn on" data-act="all"><ha-icon icon="mdi:download-multiple"></ha-icon>Alle installieren</button></div>';
  }

  _row(u, running) {
    const wait = this._sent.has(u.id); const pic = u.pic && !this._bad?.has(u.pic);
    const tag = RH_SYSTEM[u.id];
    const right = u.busy ? `<span class="pct">${u.pct != null ? Math.round(u.pct) + ' %' : 'läuft'}</span>`
      : wait ? '<span class="pct">startet</span>'
        : running && u.can ? '<span class="pct dim">wartet</span>'
          : u.can ? `<button class="one" data-act="one" data-id="${rhEsc(u.id)}" aria-label="${rhEsc(u.name)} aktualisieren"><ha-icon icon="mdi:download"></ha-icon></button>`
            : '<span class="pct dim">manuell</span>';
    const icon = u.fw ? 'mdi:chip' : tag ? 'mdi:home-assistant' : 'mdi:package-variant';
    return `<div class="row" data-key="${rhEsc(u.id)}"><div class="info" data-act="info" data-id="${rhEsc(u.id)}" role="button">
        <div class="pic ${pic ? 'img' : ''} ${u.busy ? 'work' : ''}"><ha-icon icon="${icon}"></ha-icon>${pic ? `<img src="${rhEsc(u.pic)}" alt="">` : ''}</div>
        <div class="txt"><div class="name">${rhEsc(u.name)}</div>
        <div class="ver"><span>${rhEsc(u.from ?? '?')}</span><ha-icon icon="mdi:arrow-right"></ha-icon><b>${rhEsc(u.to ?? '?')}</b></div>
        ${tag ? `<div class="tag">${tag}</div>` : ''}</div></div>${right}
        ${u.busy || wait ? (u.pct == null && !(wait && u.prog) ? '<div class="bar any" data-key="any"><i></i></div>' : `<div class="bar" data-key="p${u.run}"><i style="width:${u.busy ? Math.max(0, Math.min(100, u.pct)) : 0}%"></i></div>`) : ''}</div>`;
  }

  _render(list, script) {
    const running = script?.state === 'on';
    const accent = list.length || running ? this._config.accent : '#34C759';
    if (!this._part) {
      this._part = {}; this._bad = this._bad || new Set();
      // Fehlt ein Bild, bleibt das Symbol stehen
      this.shadowRoot.addEventListener('error', (e) => { if (e.target.localName === 'img' && !this._bad.has(e.target.getAttribute('src'))) { this._bad.add(e.target.getAttribute('src')); this._refresh(); } }, true);
      this.shadowRoot.innerHTML = `<style>
      :host { display: block; }
      ha-card { display: block; padding: 4px 4px 8px; color: var(--primary-text-color); background: none; border: none; border-radius: 0; box-shadow: none; overflow: visible; backdrop-filter: none; -webkit-backdrop-filter: none; }
      ha-icon { display: flex; }
      .head, .row, .info { display: flex; align-items: center; gap: 12px; }
      .txt { min-width: 0; flex: 1; }
      /* Text mittig in der Karte: rechts bleibt so viel frei, wie links Symbol und Abstand brauchen */
      .head { padding: 0 80px 0 16px; } .head .txt { text-align: center; }
      .ring { width: 44px; height: 44px; flex: none; border-radius: 50%; display: flex; align-items: center; justify-content: center;
        background: var(--a); color: #1b1b1f; box-shadow: 0 0 18px color-mix(in srgb, var(--a) 53%, transparent); }
      .ring ha-icon { --mdc-icon-size: 24px; }
      .ring { position: relative; width: 52px; height: 52px; }
      .slot { position: absolute; left: 14px; top: 10px; width: 24px; height: 25px; overflow: hidden; }
      .slot ha-icon { animation: drop 2.4s cubic-bezier(.5,0,.6,1) infinite; }
      .tray { position: absolute; left: 15px; top: 33px; width: 22px; height: 7px; box-sizing: border-box; border: 2.5px solid #1b1b1f; border-top: none; border-radius: 0 0 5px 5px; animation: tray 2.4s ease-out infinite; }
      .orbit { position: absolute; inset: -6px; border-radius: 50%; opacity: 0; background: conic-gradient(transparent 0 55%, var(--a)); -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px)); mask: radial-gradient(closest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px)); }
      .busy .orbit { opacity: 1; animation: s 1.3s linear infinite; }
      .busy .slot ha-icon, .busy .tray { animation-duration: 1.1s; }
      .ok svg { width: 30px; height: 30px; } .ok path { fill: none; stroke: #1b1b1f; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 1; animation: draw .7s .2s ease-out both; }
      .halo { position: absolute; inset: 0; border-radius: 50%; border: 2px solid var(--a); animation: halo 3s ease-out infinite; }
      .work::after { content: ''; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(transparent 0 50%, var(--a)); -webkit-mask: radial-gradient(closest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px)); mask: radial-gradient(closest-side, transparent calc(100% - 3px), #000 calc(100% - 2.5px)); animation: s 1.1s linear infinite; }
      @keyframes drop { 0% { transform: translateY(-26px); } 45%, 60% { transform: none; opacity: 1; } 78%, 100% { transform: translateY(16px); opacity: 0; } }
      @keyframes tray { 0%, 62%, 100% { transform: none; } 74% { transform: translateY(2.5px); } }
      @keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
      @keyframes halo { 0% { transform: scale(1); opacity: 0.7; } 70%, 100% { transform: scale(1.5); opacity: 0; } }
      .still *, .still *::before, .still *::after { animation: none !important; }
      /* Ladekreise und Haken ruhen nie, auch wenn die Karte gerade als unsichtbar gilt */
      .head .ring.busy .orbit, .head .ring.ok svg path, .list .row .pic.work::after { animation-play-state: running !important; }
      @keyframes s { to { transform: rotate(360deg); } }
      .title { font-size: 17px; line-height: 1.3; font-weight: 600; letter-spacing: 0.2px; }
      .sub { font-size: 12px; opacity: 0.6; margin-top: 1px; }
      .sub, .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .list { margin-top: 16px; }
      .row { position: relative; padding: 12px 0; border-top: 1px solid rgba(255,255,255,0.08); }
      .info { flex: 1; min-width: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      .pic { position: relative; width: 44px; height: 44px; flex: none; border-radius: 50%; overflow: hidden; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); }
      .pic ha-icon { --mdc-icon-size: 22px; }
      .pic.img ha-icon { visibility: hidden; }
      .pic img { position: absolute; inset: 9px; width: 26px; height: 26px; object-fit: contain; }
      .name { font-size: 14px; line-height: 1.35; font-weight: 600; }
      .ver { display: flex; align-items: center; gap: 4px; font-size: 12px; margin-top: 1px; }
      .ver span, .ver b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 400; }
      .ver span, .ver ha-icon { opacity: 0.55; } .ver b { opacity: 0.9; }
      .ver ha-icon { --mdc-icon-size: 12px; flex: none; }
      .tag { font-size: 11px; color: #FFB547; margin-top: 1px; }
      button { font: inherit; color: inherit; cursor: pointer; -webkit-tap-highlight-color: transparent; transition: transform .15s ease, filter .15s ease; }
      button:active { transform: scale(0.97); filter: brightness(1.25); }
      button:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
      .one { width: 44px; height: 44px; flex: none; padding: 0; border: none; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: rgba(255,255,255,0.10); }
      .one ha-icon { --mdc-icon-size: 20px; }
      .actions { margin-top: 16px; }
      .btn { width: 100%; min-height: 46px; border-radius: 20px; font-size: 14px; font-weight: 600; letter-spacing: 0.2px; display: flex; align-items: center; justify-content: center; gap: 8px;
        background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10); }
      .btn.on { background: linear-gradient(145deg, color-mix(in srgb, var(--a) 42%, transparent), color-mix(in srgb, var(--a) 20%, transparent)); border-color: color-mix(in srgb, var(--a) 45%, transparent); }
      .btn ha-icon { --mdc-icon-size: 20px; }
      .two { display: flex; gap: 10px; }
      .note { font-size: 13px; line-height: 1.45; opacity: 0.85; margin-bottom: 12px; }
      .pct { font-size: 12px; font-weight: 600; flex: none; font-variant-numeric: tabular-nums; }
      .dim { opacity: 0.5; font-weight: 400; }
      .bar { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; border-radius: 3px; background: rgba(255,255,255,0.08); overflow: hidden; }
      .bar i { display: block; height: 100%; border-radius: 2px; background: var(--a); transition: width .4s ease; position: relative; overflow: hidden; }
      .any i { width: 35%; animation: m 1.4s ease-in-out infinite; }
      @keyframes m { 0% { transform: translateX(-100%); } 100% { transform: translateX(290%); } }
      @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; } }
    </style><ha-card class="${this._config.animate === false ? 'still' : ''}"><div data-s="head"></div><div data-s="actions"></div><div data-s="list"></div></ha-card>`;
    }
    this.style.setProperty('--a', accent);
    // Nur geänderte Teile ersetzen, damit die Animationen weiterlaufen
    const put = (k, html) => { if (this._part[k] !== html) { this._part[k] = html; const t = document.createElement('template'); t.innerHTML = html; rhMorph(this.shadowRoot.querySelector(`[data-s=${k}]`), t.content); } };
    put('head', this._head(list, script));
    put('actions', this._actions(list, script));
    put('list', list.length ? `<div class="list">${list.map((u) => this._row(u, running)).join('')}</div>` : '');
  }

  getCardSize() { return this._config?.layout === 'hint' ? 1 : 4; }
  getGridOptions() { return { columns: 12, rows: 'auto' }; }
  static getStubConfig() { return {}; }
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
rhDefine('rasphome-updates', RasphomeUpdates, RH_UPDATES_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-updates')) {
  window.customCards.push({ type: 'rasphome-updates', name: 'RaspHome Updates', description: 'Alle Updates mit „Alle installieren“' });
}
console.info(`%c RASPHOME-UPDATES %c ${RH_UPDATES_VERSION} `, 'background:#7C9CFF;color:#14161c', '');
