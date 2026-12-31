// RaspHome App-Launcher
// Zeigt die in der Integration "Android TV Remote" konfigurierten Apps
// (Einstellungen -> Geraete & Dienste -> Android TV Remote -> Konfigurieren -> Anwendungsliste)
// als Icon-Buttons an und startet sie per Tipp.
//
// Konfiguration:
//   type: custom:rasphome-app-launcher
//   entity: media_player.<android_tv_remote>     (Pflicht)
//   remote: remote.<android_tv_remote>           (optional, sonst aus entity abgeleitet)
//   title: Apps                                  (optional)
//   show_name: true                              (optional)
//
// Sortieren: Icon gedrückt halten und verschieben. Die Reihenfolge gehört zum Home-Assistant-Benutzer
// und gilt damit auf allen seinen Geräten.

const RH_APP_LAUNCHER_VERSION = '1.4.0';

// Deep-Links -> Paketname, damit die laufende App auch bei Deep-Link-IDs erkannt wird
const RH_KNOWN_PACKAGES = {
  'netflix://': 'com.netflix.ninja',
  'https://www.netflix.com': 'com.netflix.ninja',
  'vnd.youtube://': 'com.google.android.youtube.tv',
  'vnd.youtube.launch://': 'com.google.android.youtube.tv',
  'https://www.youtube.com': 'com.google.android.youtube.tv',
  'https://app.primevideo.com': 'com.amazon.amazonvideo.livingroom',
  'https://www.disneyplus.com': 'com.disney.disneyplus',
  'plex://': 'com.plexapp.android',
  'twitch://': 'tv.twitch.android.app',
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const STYLE = `
  :host { display: block; }
  ha-card { background: none; border: none; box-shadow: none; padding: 0; }
  .title {
    font-size: 12px; font-weight: 600; text-transform: uppercase; letter-spacing: 1.5px;
    opacity: 0.55; text-align: center; margin: 6px 0 10px; color: var(--primary-text-color);
  }
  .grid {
    display: grid; gap: 8px; justify-content: center;
    grid-template-columns: repeat(auto-fit, minmax(64px, 80px));
  }
  .app {
    all: unset; box-sizing: border-box; cursor: pointer;
    display: flex; flex-direction: column; align-items: center; gap: 6px;
    padding: 8px 6px 7px; border-radius: 16px;
    background: linear-gradient(160deg, rgba(255, 255, 255, 0.12) 0%, rgba(255, 255, 255, 0.04) 100%);
    border: 1px solid rgba(255, 255, 255, 0.12);
    box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 6px 16px rgba(0, 0, 0, 0.25);
    backdrop-filter: blur(16px); -webkit-backdrop-filter: blur(16px);
    transition: transform 0.12s ease, background 0.2s ease, border-color 0.2s ease, opacity 0.2s ease;
    -webkit-tap-highlight-color: transparent;
  }
  .app:hover { background: rgba(255, 255, 255, 0.12); }
  .app:active { transform: scale(0.94); }
  .app:focus-visible { outline: 2px solid rgba(255, 255, 255, 0.7); outline-offset: 2px; }
  .app.active { border-color: rgba(255, 255, 255, 0.55); box-shadow: 0 0 14px rgba(255, 255, 255, 0.14); }
  .app.busy { opacity: 0.6; }
  .app.error { border-color: rgba(255, 90, 95, 0.85); }
  .tile {
    width: 100%; max-width: 52px; aspect-ratio: 1; border-radius: 13px; overflow: hidden;
    display: flex; align-items: center; justify-content: center;
    background: rgba(255, 255, 255, 0.06);
  }
  .tile img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .fallback { font-size: 26px; font-weight: 700; color: rgba(255, 255, 255, 0.85); }
  .fallback[hidden] { display: none; }
  .name {
    font-size: 11px; opacity: 0.75; max-width: 100%; color: var(--primary-text-color);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .app { position: relative; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .app img { pointer-events: none; -webkit-user-drag: none; }
  .edit .app { touch-action: none; cursor: grab; }
  .edit .app:active { transform: none; }
  .edit .tile { animation: wob 0.5s ease-in-out infinite alternate; }
  .edit .app:nth-child(even) .tile { animation-delay: -0.25s; animation-duration: 0.56s; }
  @keyframes wob { from { transform: rotate(-2.2deg); } to { transform: rotate(2.2deg); } }
  .grid.sorting .app { transition: transform 0.24s cubic-bezier(0.2, 0.8, 0.3, 1); }
  .grid.sorting .app.drag { transition: none; z-index: 5; cursor: grabbing; border-color: rgba(255, 255, 255, 0.45); box-shadow: 0 14px 30px rgba(0, 0, 0, 0.45); }
  .grid.sorting .app.drop { transition: transform 0.2s ease; z-index: 5; }
  .drag .tile { animation: none !important; }
  .bar { display: flex; align-items: center; gap: 8px; margin-top: 12px; font-size: 13px; color: var(--primary-text-color); }
  .bar[hidden] { display: none; }
  .bar span { flex: 1; opacity: 0.7; }
  .bar button { all: unset; box-sizing: border-box; min-height: 44px; padding: 0 16px; border-radius: 22px; display: flex; align-items: center; font-weight: 600; cursor: pointer; background: rgba(255, 255, 255, 0.08); -webkit-tap-highlight-color: transparent; }
  .bar button:focus-visible { outline: 2px solid rgba(255, 255, 255, 0.7); outline-offset: 2px; }
  .bar .ok { background: #E20074; color: #fff; }
  @media (prefers-reduced-motion: reduce) { .edit .tile { animation: none; } .grid.sorting .app { transition: none; } }
  .iconerr { font-size: 11px; opacity: 0.6; text-align: center; margin-top: 8px; word-break: break-all; color: var(--primary-text-color); }
  .iconerr:empty { display: none; }
  .hint { font-size: 13px; opacity: 0.7; text-align: center; padding: 12px; line-height: 1.4; color: var(--primary-text-color); }
`;

class RasphomeAppLauncher extends HTMLElement {
  static rhVersion = RH_APP_LAUNCHER_VERSION;

  static getStubConfig(hass) {
    const mp = Object.keys(hass.states).find((e) => e.startsWith('media_player.')) || '';
    return { entity: mp, title: 'Apps' };
  }

  setConfig(config) {
    if (!config || typeof config.entity !== 'string' || !config.entity.startsWith('media_player.')) {
      throw new Error('Bitte "entity" mit dem media_player der Android-TV-Remote-Integration angeben');
    }
    this._config = { show_name: true, ...config };
    this._apps = undefined;
    this._error = null;
    this._listKey = undefined;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._render();
  }

  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    if (this._ver !== RH_APP_LAUNCHER_VERSION) { this._ver = RH_APP_LAUNCHER_VERSION; this._listKey = undefined; this._readOrder(); } // auch wenn eine ältere Datei die Karte aufgebaut hat
    const remote = this._remoteState();
    // Aendert sich die App-Liste der Integration, wird sie neu geladen.
    const listKey = JSON.stringify(remote?.attributes?.activity_list ?? null);
    if (listKey !== this._listKey) {
      this._listKey = listKey;
      this._load();
    }
    const active = remote?.attributes?.current_activity ?? this._mpState()?.attributes?.app_id ?? null;
    if (first || active !== this._active) {
      this._active = active;
      this._highlight();
    }
  }

  getCardSize() {
    return 2;
  }

  getGridOptions() {
    return { columns: 12, rows: 'auto', min_columns: 3 };
  }

  _remoteId() {
    return this._config.remote || this._config.entity.replace(/^media_player\./, 'remote.');
  }

  _remoteState() {
    return this._hass?.states[this._remoteId()];
  }

  _mpState() {
    return this._hass?.states[this._config.entity];
  }

  async _load() {
    if (!this._hass) return;
    const seq = (this._loadSeq = (this._loadSeq || 0) + 1);
    try {
      const res = await this._hass.callWS({ type: 'media_player/browse_media', entity_id: this._config.entity });
      if (seq !== this._loadSeq) return;
      const apps = await Promise.all(
        (res?.children || []).map(async (c) => ({
          id: c.media_content_id,
          name: c.title || c.media_content_id,
          raw: c.thumbnail || '',
          icon: await this._iconUrl(c.thumbnail),
        }))
      );
      if (seq !== this._loadSeq) return;
      this._default = apps;
      this._apps = this._sorted(apps);
      this._error = null;
    } catch (err) {
      if (seq !== this._loadSeq) return;
      this._apps = [];
      this._error = err?.message || String(err);
    }
    this._render();
  }

  // Wandelt den in der Integration eingetragenen Icon-Pfad in eine ladbare URL um:
  //   https://..., /local/..., /api/...      -> unverändert
  //   /config/www/x, /homeassistant/www/x, www/x, local/x, x -> /local/x
  //   media-source://...                     -> über Home Assistant aufgelöst
  async _iconUrl(raw) {
    let p = String(raw || '').trim().replace(/\\/g, '/');
    if (!p) return '';
    if (/^(https?:|data:|blob:)/i.test(p)) return p;
    if (p.startsWith('media-source://')) {
      try {
        const r = await this._hass.callWS({ type: 'media_source/resolve_media', media_content_id: p });
        return r?.url || '';
      } catch (err) {
        console.warn('[rasphome-app-launcher] media-source nicht auflösbar:', p, err);
        return '';
      }
    }
    const www = p.match(/^\/?(?:(?:config|homeassistant)\/)?www\/(.+)$/i);
    if (www) return '/local/' + www[1];
    if (/^local\//i.test(p)) return '/' + p;
    if (p.startsWith('/')) return p;
    return '/local/' + p;
  }

  // --- Reihenfolge -------------------------------------------------------
  // Gespeichert im Benutzerprofil von Home Assistant, dazu eine Kopie im Browser, damit sie sofort da ist.
  _sorted(apps) {
    const o = this._order || [];
    const pos = (a) => { const i = o.indexOf(a.id); return i < 0 ? 1e6 : i; };
    return apps.map((a, i) => [a, i]).sort((x, y) => pos(x[0]) - pos(y[0]) || x[1] - y[1]).map((x) => x[0]);
  }

  async _readOrder() {
    const key = this._config.entity; const lk = `rasphome-app-order:${this._hass.user?.id || ''}`;
    const use = (all) => { const o = Array.isArray(all?.[key]) ? all[key] : []; if (JSON.stringify(o) === JSON.stringify(this._order || [])) return; this._order = o; if (this._default && !this._drag) { this._apps = this._sorted(this._default); this._render(); } };
    try { use(JSON.parse(localStorage.getItem(lk) || '{}')); } catch (e) { /* ohne Kopie weiter */ }
    try { const res = await this._hass.callWS({ type: 'frontend/get_user_data', key: 'rasphome_app_order' }); if (this._saving) return; if (res?.value) { use(res.value); try { localStorage.setItem(lk, JSON.stringify(res.value)); } catch (e) { /* egal */ } } } catch (e) { /* dann gilt die Kopie im Browser */ }
  }

  async _saveOrder(order) {
    this._order = order; this._saving = true; const key = this._config.entity; const lk = `rasphome-app-order:${this._hass.user?.id || ''}`; let all = {};
    try { all = JSON.parse(localStorage.getItem(lk) || '{}') || {}; } catch (e) { /* neu anlegen */ }
    try { all = { ...all, ...((await this._hass.callWS({ type: 'frontend/get_user_data', key: 'rasphome_app_order' }))?.value || {}) }; } catch (e) { /* nur im Browser */ }
    all = { ...all, [key]: this._order };
    try { localStorage.setItem(lk, JSON.stringify(all)); } catch (e) { /* egal */ }
    try { await this._hass.callWS({ type: 'frontend/set_user_data', key: 'rasphome_app_order', value: all }); } catch (e) { console.warn('[rasphome-app-launcher] Reihenfolge nur auf diesem Gerät gespeichert', e); }
  }

  _edit(on) {
    if (!!this._editing === on) return; this._editing = on;
    this.shadowRoot.querySelector('ha-card')?.classList.toggle('edit', on); const bar = this.shadowRoot.querySelector('.bar'); if (bar) bar.hidden = !on;
    // Tippen neben die Karte beendet das Sortieren
    if (!this._out) this._out = (e) => { if (!e.composedPath().includes(this)) this._edit(false); };
    document[on ? 'addEventListener' : 'removeEventListener']('pointerdown', this._out, true);
  }

  disconnectedCallback() { clearTimeout(this._hold); this._drag = null; this._edit(false); }

  _bindSort(grid) {
    const buzz = (t) => this.dispatchEvent(new CustomEvent('haptic', { detail: t, bubbles: true, composed: true }));
    let down = null; const stop = () => { clearTimeout(this._hold); down = null; };
    const begin = () => {
      const { btn, x, y, id } = down; const all = [...grid.children]; const from = all.indexOf(btn);
      this._drag = { btn, all, from, to: from, x, y, id, slots: all.map((b) => [b.offsetLeft, b.offsetTop]) };
      grid.classList.add('sorting'); btn.classList.add('drag'); btn.style.transform = 'scale(1.1)'; try { grid.setPointerCapture(id); } catch (e) { /* Finger schon weg */ }
    };
    const place = () => { const d = this._drag; const order = d.all.map((_, i) => i).filter((i) => i !== d.from); order.splice(d.to, 0, d.from); order.forEach((i, slot) => { if (i !== d.from) d.all[i].style.transform = slot === i ? '' : `translate(${d.slots[slot][0] - d.slots[i][0]}px, ${d.slots[slot][1] - d.slots[i][1]}px)`; }); return order; };
    grid.addEventListener('pointerdown', (e) => {
      const btn = e.target.closest('.app'); if (!btn || e.button || this._drag) return; this._moved = false; down = { btn, x: e.clientX, y: e.clientY, id: e.pointerId };
      if (this._editing) return; clearTimeout(this._hold);
      this._hold = setTimeout(() => { if (!down) return; this._moved = true; this._edit(true); buzz('medium'); begin(); }, 450);
    });
    grid.addEventListener('pointermove', (e) => {
      if (!this._drag) { if (!down || e.pointerId !== down.id) return; const far = Math.hypot(e.clientX - down.x, e.clientY - down.y); if (this._editing ? far > 5 : false) begin(); else if (!this._editing && far > 10) stop(); if (!this._drag) return; }
      const d = this._drag; if (e.pointerId !== d.id) return; this._moved = true; const dx = e.clientX - d.x; const dy = e.clientY - d.y; d.btn.style.transform = `translate(${dx}px, ${dy}px) scale(1.1)`;
      const cx = d.slots[d.from][0] + dx; const cy = d.slots[d.from][1] + dy; let best = d.to; let min = Infinity; d.slots.forEach(([l, t], i) => { const q = Math.hypot(l - cx, t - cy); if (q < min) { min = q; best = i; } });
      if (best !== d.to) { d.to = best; buzz('selection'); place(); }
    });
    const end = (e) => {
      stop(); const d = this._drag; if (!d || e.pointerId !== d.id) return; if (e.type === 'pointercancel') d.to = d.from;
      const order = place(); d.btn.classList.replace('drag', 'drop'); d.btn.style.transform = d.to === d.from ? '' : `translate(${d.slots[d.to][0] - d.slots[d.from][0]}px, ${d.slots[d.to][1] - d.slots[d.from][1]}px)`;
      setTimeout(() => {
        if (this._drag !== d) return; this._drag = null; grid.classList.remove('sorting'); d.btn.classList.remove('drop'); d.all.forEach((b) => { b.style.transform = ''; });
        if (d.to !== d.from) this._reorder(order);
      }, 210);
    };
    grid.addEventListener('pointerup', end); grid.addEventListener('pointercancel', end);
    // Beim Ziehen weder scrollen noch das Pop-up zuschieben
    grid.addEventListener('touchstart', (e) => { if (this._editing) e.stopPropagation(); }, { passive: true });
    grid.addEventListener('touchmove', (e) => { if (this._drag || this._editing) { if (e.cancelable) e.preventDefault(); e.stopPropagation(); } }, { passive: false });
    grid.addEventListener('contextmenu', (e) => e.preventDefault()); grid.addEventListener('dragstart', (e) => e.preventDefault());
    // Tastatur: Umschalt + Pfeiltaste verschiebt das Icon
    grid.addEventListener('keydown', (e) => { const s = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; const btn = e.target.closest('.app'); if (!s || !btn || !(e.shiftKey || this._editing)) return; e.preventDefault(); const all = [...grid.children]; const i = all.indexOf(btn); const j = i + s; if (j < 0 || j >= all.length) return; const o = all.map((_, k) => k); [o[i], o[j]] = [o[j], o[i]]; this._reorder(o); btn.focus(); });
  }

  // order: neue Reihenfolge als Liste der bisherigen Plätze. Die Knöpfe werden nur umgehängt, nicht neu gebaut.
  _reorder(order) {
    const grid = this.shadowRoot.querySelector('.grid'); const all = [...grid.children]; const apps = this._apps;
    this._apps = order.map((i) => apps[i]); order.forEach((i, n) => { all[i].dataset.i = n; grid.append(all[i]); });
    this._saveOrder(this._apps.map((a) => a.id)); this._highlight();
  }

  _render() {
    if (!this.shadowRoot || !this._config) return;
    if (this._drag) { this._drag = null; clearTimeout(this._hold); }
    const cfg = this._config;
    const apps = this._apps;
    let body;
    if (apps === undefined) {
      body = '<div class="hint">Apps werden geladen …</div>';
    } else if (this._error) {
      body = `<div class="hint">Apps konnten nicht geladen werden: ${esc(this._error)}</div>`;
    } else if (!apps.length) {
      body =
        '<div class="hint">Keine Apps konfiguriert.<br>Einstellungen → Geräte &amp; Dienste → Android TV Remote → Konfigurieren → Anwendungsliste</div>';
    } else {
      body = `<div class="grid">${apps
        .map(
          (a, i) => `
        <button class="app" data-i="${i}" title="${esc(a.name)}" aria-label="${esc(a.name)} starten">
          <span class="tile">
            ${a.icon ? `<img src="${esc(a.icon)}" alt="" loading="lazy">` : ''}
            <span class="fallback"${a.icon ? ' hidden' : ''}>${esc(a.name.charAt(0).toUpperCase())}</span>
          </span>
          ${cfg.show_name === false ? '' : `<span class="name">${esc(a.name)}</span>`}
        </button>`
        )
        .join('')}</div><div class="bar"${this._editing ? '' : ' hidden'}><span>Zum Sortieren ziehen</span><button class="rs">Zurücksetzen</button><button class="ok">Fertig</button></div><div class="iconerr"></div>`;
    }
    const title = cfg.title ? `<div class="title">${esc(cfg.title)}</div>` : '';
    this.shadowRoot.innerHTML = `<style>${STYLE}</style><ha-card${this._editing ? ' class="edit"' : ''}>${title}${body}</ha-card>`;

    // Icon nicht ladbar -> Anfangsbuchstabe anzeigen
    this.shadowRoot.querySelectorAll('.tile img').forEach((img) => {
      img.addEventListener('error', () => {
        const btn = img.closest('.app');
        const app = this._apps?.[Number(btn?.dataset.i)];
        const fb = img.nextElementSibling;
        const tried = img.getAttribute('src');
        img.remove();
        if (fb) fb.hidden = false;
        console.warn('[rasphome-app-launcher] Icon nicht ladbar:', app?.name, 'konfiguriert:', app?.raw, 'versucht:', tried);
        const box = this.shadowRoot.querySelector('.iconerr');
        if (box && app) {
          const line = document.createElement('div');
          line.textContent = `Icon für ${app.name} nicht ladbar: ${app.raw}` + (tried !== app.raw ? ` (versucht: ${tried})` : '');
          box.appendChild(line);
        }
      });
    });
    const box = this.shadowRoot.querySelector('.iconerr');
    (this._apps || []).forEach((app) => {
      if (box && app.raw && !app.icon) {
        const line = document.createElement('div');
        line.textContent = `Icon für ${app.name} nicht auflösbar: ${app.raw}`;
        box.appendChild(line);
      }
    });
    this.shadowRoot.querySelectorAll('.app').forEach((btn) => {
      btn.addEventListener('click', () => { if (this._editing || this._moved) { this._moved = false; return; } this._launch(this._apps?.[Number(btn.dataset.i)], btn); });
    });
    const grid = this.shadowRoot.querySelector('.grid');
    if (grid) {
      this._bindSort(grid);
      this.shadowRoot.querySelector('.ok').addEventListener('click', () => this._edit(false));
      this.shadowRoot.querySelector('.rs').addEventListener('click', () => { this._saveOrder([]); this._apps = this._sorted(this._default); this._render(); });
    }
    this._highlight();
  }

  _highlight() {
    if (!this.shadowRoot || !this._apps) return;
    this.shadowRoot.querySelectorAll('.app').forEach((btn) => {
      const app = this._apps[Number(btn.dataset.i)];
      btn.classList.toggle('active', !!app && this._isActive(app));
    });
  }

  // Läuft diese App gerade? Paket-ID direkt, bekannter Deep-Link oder App-Name im Paketnamen.
  _isActive(app) {
    const cur = String(this._active || '').toLowerCase();
    if (!cur) return false;
    const id = String(app.id || '').toLowerCase();
    if (id === cur) return true;
    const extra = this._config.packages || {};
    const mapped = extra[app.id] || Object.entries(RH_KNOWN_PACKAGES).find(([k]) => id.startsWith(k))?.[1];
    if (mapped && mapped.toLowerCase() === cur) return true;
    if (id.includes('://')) {
      const word = String(app.name || '').toLowerCase().split(/[^a-z0-9]+/).find((w) => w.length >= 3);
      if (word && cur.split('.').includes(word)) return true;
    }
    return false;
  }

  _launch(app, btn) {
    if (!app || !this._hass) return;
    this.dispatchEvent(new CustomEvent('haptic', { detail: 'light', bubbles: true, composed: true }));
    btn.classList.add('busy');
    this._hass
      .callService('media_player', 'play_media', {
        entity_id: this._config.entity,
        media_content_type: String(app.id).includes('://') ? 'url' : 'app',
        media_content_id: app.id,
      })
      .catch((err) => {
        console.error('[rasphome-app-launcher]', err);
        btn.classList.add('error');
        setTimeout(() => btn.classList.remove('error'), 1500);
      })
      .finally(() => setTimeout(() => btn.classList.remove('busy'), 400));
  }
}

// Ist schon eine ältere Version geladen (Browser-Cache), wird sie auf diesen Stand gebracht.
const RH_EXISTING = customElements.get('rasphome-app-launcher');
if (!RH_EXISTING) {
  customElements.define('rasphome-app-launcher', RasphomeAppLauncher);
} else if (RH_EXISTING !== RasphomeAppLauncher && (RH_EXISTING.rhVersion || '0') < RH_APP_LAUNCHER_VERSION) {
  for (const key of Object.getOwnPropertyNames(RasphomeAppLauncher.prototype)) {
    if (key === 'constructor') continue;
    Object.defineProperty(RH_EXISTING.prototype, key, Object.getOwnPropertyDescriptor(RasphomeAppLauncher.prototype, key));
  }
  RH_EXISTING.rhVersion = RH_APP_LAUNCHER_VERSION;
}
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-app-launcher')) {
  window.customCards.push({
    type: 'rasphome-app-launcher',
    name: 'RaspHome App-Launcher',
    description: 'Startet die in Android TV Remote konfigurierten Apps per Icon-Button.',
  });
}
console.info(`%c RASPHOME-APP-LAUNCHER %c ${RH_APP_LAUNCHER_VERSION} `, 'background:#E20074;color:#fff;font-weight:700', '');
