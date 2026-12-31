// RaspHome Energie – zwei Karten mit Editor
//   type: custom:rasphome-power   Stromverbrauch eines Raums: der Strom fließt vom Zähler zu den Geräten
//     area: wohnzimmer   (oder entities: [sensor.…])   Optional: name, accent, max: 4 (der Rest lässt sich ausklappen, 0 = immer alle), link: /energy, price, animate
//   type: custom:rasphome-rack    Serverschrank mit blinkenden Geräten
//     entity: sensor.serverschrank_power   Optional: name, energy_month, cost, price, accent, animate
const RH_EN_VERSION = '1.4.1';
const rhEEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhENum = (x, d = 1) => Number(x).toFixed(d).replace('.', ',');
const rhEWatt = (w) => (w == null ? '–' : rhENum(w, w < 10 ? 1 : 0));
// Je mehr Watt, desto schneller fließt es (Sekunden je Umlauf, in groben Stufen, damit nichts springt)
const rhESpeed = (w) => Math.max(0.7, Math.round((3.4 - Math.log10(1 + Math.max(0, w)) * 1.05) * 2) / 2);
const RH_EN_ICONS = [[/baum/i, 'pine-tree'], [/girlande|lichterkette/i, 'string-lights'], [/neon/i, 'lightbulb-fluorescent-tube'], [/drucker/i, 'printer-3d-nozzle'], [/laptop|notebook/i, 'laptop'], [/handy|telefon|ladeger/i, 'cellphone-charging'], [/hocker/i, 'stool'], [/schreibtisch/i, 'desk-lamp'], [/nachttisch/i, 'lamp'], [/wandlicht|led/i, 'led-strip-variant'], [/fernseh|tv/i, 'television'], [/tür|aussen|außen/i, 'door'], [/server|pi\b/i, 'server'], [/licht|lampe/i, 'lamp']];
const RH_EN_BASE = `
  :host { display: block; height: 100%; }
  ha-card { position: relative; box-sizing: border-box; height: 100%; padding: 16px 18px; border-radius: 26px; overflow: hidden; color: var(--primary-text-color); cursor: pointer; -webkit-tap-highlight-color: transparent;
    background: linear-gradient(145deg, color-mix(in srgb, var(--a) 10%, transparent), rgba(255,255,255,0.055) 70%); border: 1px solid color-mix(in srgb, var(--a) 20%, transparent); box-shadow: 0 10px 30px rgba(0,0,0,0.18); backdrop-filter: blur(20px) saturate(160%); -webkit-backdrop-filter: blur(20px) saturate(160%); transition: transform .15s ease; }
  ha-card:focus-visible, button:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
  ha-icon { display: flex; } button { font: inherit; color: inherit; background: none; border: none; padding: 0; cursor: pointer; text-align: left; -webkit-tap-highlight-color: transparent; }
  .name { font-size: 14px; font-weight: 600; } .big { font-size: 40px; line-height: 1.1; font-weight: 700; letter-spacing: -1px; font-variant-numeric: tabular-nums; } .big small { font-size: 17px; font-weight: 500; opacity: 0.6; margin-left: 4px; letter-spacing: 0; }
  .still *, .still *::before, .still *::after { animation: none !important; } @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }`;

class RasphomePower extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-power-editor'); }
  static getStubConfig(hass) { return { area: Object.keys(hass?.areas || {})[0] || '' }; }

  setConfig(config) {
    if (!config) throw new Error('Bitte einen Raum auswählen');
    this._config = { name: 'Stromverbrauch', accent: '#FFD60A', max: 4, animate: true, ...config };
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this._rows = {}; this._total = null; this._bv = RH_EN_VERSION; this._build();
    if (this._hass) this._update();
  }

  set hass(hass) { this._hass = hass; if (this._config && !this._an) this._update(); } // während des Klappens warten, danach kommt der neue Stand
  disconnectedCallback() { cancelAnimationFrame(this._raf); if (this._an) this._foldEnd(); }

  _ids() {
    const h = this._hass; const c = this._config;
    if (c.entities?.length) return c.entities.map((e) => e.entity || e).filter((id) => h.states[id]);
    const area = (id) => { const r = h.entities?.[id]; return r?.area_id || h.devices?.[r?.device_id]?.area_id; };
    return Object.keys(h.states).filter((id) => id.startsWith('sensor.') && h.states[id].attributes.device_class === 'power' && c.area && area(id) === c.area);
  }

  _build() {
    const c = this._config;
    this.shadowRoot.innerHTML = `<style>${RH_EN_BASE}
      .top { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; } .cnt { font-size: 12px; opacity: 0.6; white-space: nowrap; }
      .big { margin-top: 4px; }
      /* Kein Glas-Effekt: hinter der Karte liegt nur der Seitenverlauf, und beim Ausklappen würde er jedes Bild neu berechnet */
      ha-card { backdrop-filter: none; -webkit-backdrop-filter: none; }
      .tree { position: relative; margin-top: 10px; transition: height .6s ease; }
      .tw { margin-top: -6px; padding-top: 6px; } .inner { position: relative; } .bgl { display: none; }
      .anim .tw { overflow: hidden; } .anim .clip { position: relative; overflow: hidden; } .anim .bgl { display: block; position: absolute; inset: 0; box-sizing: border-box; pointer-events: none; }
      .anim .clip, .anim .inner, .anim .tw, .anim .tree, .anim .foot { will-change: transform; } .anim .tree, .anim .trunk, .anim .row { transition: none; } .anim .trunk::after, .anim .br .p { animation-play-state: paused; }
      /* Hauptleitung vom Zähler nach unten, davon zweigen die Geräte ab */
      .trunk { position: absolute; left: 14px; top: -4px; width: 3px; border-radius: 3px; background: rgba(255,255,255,0.14); overflow: hidden; transition: height .6s ease; }
      .trunk::after { content: ''; position: absolute; left: 0; right: 0; top: -24px; height: calc(100% + 48px); background: repeating-linear-gradient(180deg, var(--a) 0 9px, transparent 9px 24px); animation: down var(--ts, 2s) linear infinite; }
      .row { position: absolute; left: 0; right: 0; top: 0; height: 46px; display: flex; align-items: center; gap: 11px; transition: transform .7s cubic-bezier(.3,.8,.3,1), opacity .4s ease; }
      .br { position: absolute; left: 14px; top: 0; width: 32px; height: 46px; overflow: visible; } .br path { fill: none; stroke-width: 3; stroke-linecap: round; } .br .l { stroke: rgba(255,255,255,0.14); } .br .p { stroke: var(--a); stroke-dasharray: 9 15; animation: out var(--s, 2s) linear infinite; }
      .ic { position: relative; flex: none; width: 34px; height: 34px; margin-left: 46px; border-radius: 50%; display: flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--a) 20%, rgba(255,255,255,0.06)); color: color-mix(in srgb, var(--a) 75%, #fff); } .ic ha-icon { --mdc-icon-size: 19px; }
      .tx { flex: 1; min-width: 0; } .tx div { display: flex; justify-content: space-between; gap: 10px; font-size: 13.5px; line-height: 1.35; } .tx span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tx b { font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .share { display: block; height: 4px; margin-top: 5px; border-radius: 4px; background: rgba(255,255,255,0.09); overflow: hidden; } .share i { display: block; height: 100%; border-radius: 4px; background: var(--a); transform-origin: 0 50%; transition: transform 1s cubic-bezier(.3,.8,.3,1); }
      .more { position: relative; display: flex; align-items: center; justify-content: center; gap: 6px; width: 100%; min-height: 44px; margin-top: 8px; padding: 0 14px; box-sizing: border-box; border-radius: 16px; background: rgba(255,255,255,0.07); font-size: 13px; font-weight: 600; transition: background .2s ease; } .more[hidden] { display: none; } .more:active { background: rgba(255,255,255,0.14); } .more ha-icon { --mdc-icon-size: 20px; transition: transform .4s ease; } .more[aria-expanded=true] ha-icon { transform: rotate(180deg); }
      .rest { font-size: 12px; opacity: 0.6; margin-top: 8px; }
      @keyframes down { to { transform: translateY(24px); } } @keyframes out { to { stroke-dashoffset: -24; } }
    </style><ha-card class="${c.animate ? '' : 'still'}" role="button" tabindex="0" style="--a:${rhEEsc(c.accent)}"><div class="clip"><div class="inner"><div class="bgl"></div><div class="top"><span class="name">${rhEEsc(c.name)}</span><span class="cnt"></span></div><div class="big"><span class="w">–</span><small>W</small></div><div class="tw"><div class="tree"><div class="trunk"></div></div></div><div class="foot"><button class="more" hidden><span></span><ha-icon icon="mdi:chevron-down"></ha-icon></button><div class="rest"></div></div></div><div class="bgl edge"></div></div></ha-card>`;
    const card = this.shadowRoot.querySelector('ha-card');
    const go = (e) => {
      if (e.target.closest?.('.more')) { this.dispatchEvent(new CustomEvent('haptic', { bubbles: true, composed: true, detail: 'light' })); this._fold(); return; }
      const id = e.target.closest?.('[data-e]')?.dataset.e;
      if (id) { this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: id } })); return; }
      if (!this._config.link) return;
      window.history.pushState(null, '', this._config.link);
      window.dispatchEvent(new CustomEvent('location-changed', { bubbles: true, composed: true, detail: { replace: false } }));
    };
    card.addEventListener('click', go);
    card.addEventListener('keydown', (e) => { if (e.target === card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); go(e); } });
  }

  // Alle Dashboard-Karten derselben Seite, die beim Klappen mitrutschen können
  _others() {
    const up = new Set(); let view = null;
    for (let n = this; n; n = n.parentNode || n.host) { up.add(n); if (/^HUI-(VIEW|[A-Z]+-VIEW)$/.test(n.tagName || '')) view = n; if (n.tagName === 'HUI-VIEW') break; }
    const out = []; const skip = (c) => /navbar|kiosk/.test(c?.type || '') || c?.card_type === 'pop-up';
    const walk = (n) => { [...(n.shadowRoot?.children || []), ...n.children].forEach((e) => { if (e.tagName === 'STYLE') return; if (e.tagName === 'HUI-CARD' && !up.has(e)) { if (!skip(e.config || e._config) && e.offsetHeight) out.push(e); } else walk(e); }); };
    if (view) walk(view);
    // hui-card selbst ist „inline“ und lässt sich nicht verschieben, deshalb den Kasten darum nehmen
    return [...new Set(out.map((e) => { let b = e; while (b.parentElement && /^(inline|contents)$/.test(getComputedStyle(b).display)) b = b.parentElement; return b; }))].filter((e) => !up.has(e));
  }

  // Aus- und einklappen: Die Seite wird nur einmal neu angeordnet, danach verschiebt der Grafikchip fertige Ebenen (wie beim Scrollen)
  _fold() {
    if (this._an) this._foldEnd();
    const $ = (q) => this.shadowRoot.querySelector(q); const card = $('ha-card'); this._open = !this._open;
    if (!this._config.animate || !card.animate || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { this._update(); return; }
    const open = this._open; const others = this._others(); const top = (e) => e.getBoundingClientRect().top; const y0 = others.map(top);
    const H = card.offsetHeight; const had = new Set(Object.keys(this._rows)); const q = getComputedStyle(card);
    const look = { background: `${q.backgroundImage === 'none' ? '' : `${q.backgroundImage}, `}${q.backgroundColor}`, border: `${q.borderBottomWidth} ${q.borderBottomStyle} ${q.borderBottomColor}`, radius: q.borderRadius };
    const pad = ['Top', 'Right', 'Bottom', 'Left'].map((k) => parseFloat(q[`padding${k}`]) + parseFloat(q[`border${k}Width`]));
    card.classList.add('anim'); this._closing = !open; this._update();
    const d = open ? card.offsetHeight - H : $('.tree').offsetHeight - this._goal;
    const px = (a) => a.map((v) => `${v}px`).join(' ');
    Object.assign(card.style, { background: 'none', border: 'none', boxShadow: 'none', padding: px(pad) }); if (!open) Object.assign(card.style, { height: `${H}px`, marginBottom: `${-d}px` });
    Object.assign($('.clip').style, { margin: px(pad.map((v) => -v)), borderRadius: look.radius }); $('.inner').style.padding = px(pad);
    this.shadowRoot.querySelectorAll('.bgl').forEach((b) => Object.assign(b.style, { border: look.border, borderRadius: look.radius, background: b.classList.contains('edge') ? 'none' : look.background }));
    const T = (e, a, b, t = 320) => e.animate([{ transform: `translate3d(0, ${a}px, 0)` }, { transform: `translate3d(0, ${b}px, 0)` }], { duration: t, easing: 'cubic-bezier(.3, 0, .1, 1)', fill: 'both' });
    const y1 = others.map(top); const vh = window.innerHeight; const [a, b] = open ? [d, 0] : [0, d];
    const an = this._an = [T($('.clip'), -a, -b), T($('.inner'), a, b), T($('.tw'), -a, -b), T($('.tree'), a, b), T($('.foot'), -a, -b)];
    others.forEach((e, i) => { const m = y0[i] - y1[i]; if (Math.abs(m) >= 1 && Math.min(y0[i], y1[i]) < vh) an.push(T(e, m, 0)); });
    Object.entries(this._rows).forEach(([id, row]) => { if (open ? !had.has(id) : row._i * 46 >= this._goal) an.push(row.animate([{ opacity: open ? 0 : 1 }, { opacity: open ? 1 : 0 }], { duration: open ? 240 : 180, delay: open ? 50 : 0, easing: 'ease-out', fill: 'both' })); });
    an[0].onfinish = () => { if (this._an === an) this._foldEnd(); };
  }

  _foldEnd() {
    const $ = (q) => this.shadowRoot.querySelector(q); const card = $('ha-card'); const an = this._an; this._an = null; this._closing = false;
    this._now = true; this._update(); this._now = false; an.forEach((x) => { x.onfinish = null; x.cancel(); });
    ['background', 'border', 'boxShadow', 'padding', 'height', 'marginBottom'].forEach((k) => { card.style[k] = ''; }); $('.clip').removeAttribute('style'); $('.inner').removeAttribute('style'); this.shadowRoot.querySelectorAll('.bgl').forEach((b) => b.removeAttribute('style'));
    card.offsetWidth; card.classList.remove('anim'); // eslint-disable-line no-unused-expressions
  }

  // Zahl läuft weich zum neuen Wert
  _count(to) {
    const el = this.shadowRoot.querySelector('.w'); const from = this._total; this._total = to; cancelAnimationFrame(this._raf);
    if (from == null || !this._config.animate || Math.abs(to - from) < 1) { el.textContent = rhEWatt(to); return; }
    const t0 = performance.now();
    const step = (t) => { const k = Math.min(1, (t - t0) / 700); el.textContent = rhEWatt(from + (to - from) * (1 - (1 - k) ** 3)); if (k < 1) this._raf = requestAnimationFrame(step); };
    this._raf = requestAnimationFrame(step);
  }

  _update() {
    // Von einer älteren Datei aufgebaut: neu aufbauen, deren Standard (0) nicht übernehmen
    if (this._bv !== RH_EN_VERSION) { if (this._bv === '1.2.0' && this._config.max === 0) this._config = { ...this._config, max: 4 }; this._bv = RH_EN_VERSION; this._rows = {}; this._an = null; this._closing = false; this._build(); this._total = null; }
    const h = this._hass; const c = this._config; const $ = (s) => this.shadowRoot.querySelector(s);
    const all = this._ids().map((id) => ({ id, w: Math.max(0, parseFloat(h.states[id].state) || 0), name: String(h.states[id].attributes.friendly_name || id).replace(/ (Leistung|Power)$/i, '') }));
    const sum = all.reduce((a, x) => a + x.w, 0); const act = all.filter((x) => x.w >= 1).sort((a, b) => b.w - a.w); const lim = Number(c.max) > 0 ? Number(c.max) : act.length; const show = this._open || this._closing ? act : act.slice(0, lim); this._goal = (this._open ? act.length : Math.min(lim, act.length)) * 46;
    if (sum !== this._total) this._count(sum);
    $('.cnt').textContent = all.length ? `${act.length} von ${all.length} aktiv` : '';
    const tree = $('.tree'); const trunk = $('.trunk');
    tree.style.height = `${show.length * 46}px`; if (this._now) { tree.style.transition = 'none'; tree.offsetWidth; tree.style.transition = ''; } trunk.style.height = `${show.length ? show.length * 46 - 32 : 0}px`; trunk.style.setProperty('--ts', `${rhESpeed(sum)}s`);
    const keep = new Set(show.map((x) => x.id));
    Object.keys(this._rows).forEach((id) => { if (!keep.has(id)) { const r = this._rows[id]; delete this._rows[id]; if (this._now) { r.remove(); return; } r.style.opacity = 0; setTimeout(() => r.remove(), 420); } });
    show.forEach((x, i) => {
      let r = this._rows[x.id];
      if (!r) {
        r = this._rows[x.id] = document.createElement('button'); r.className = 'row'; r.dataset.e = x.id; r.style.opacity = 0;
        const icon = RH_EN_ICONS.find(([re]) => re.test(x.name))?.[1] || 'power-socket-de';
        r.innerHTML = `<svg class="br" viewBox="0 0 32 46" aria-hidden="true"><path class="l" d="M1.5 0 V11 Q1.5 23 13 23 H30"></path><path class="p" d="M1.5 0 V11 Q1.5 23 13 23 H30"></path></svg><span class="ic"><ha-icon icon="mdi:${icon}"></ha-icon></span><span class="tx"><div><span></span><b></b></div><i class="share"><i></i></i></span>`;
        r.querySelector('.tx span').textContent = x.name; r.querySelector('.share i').style.transform = 'scaleX(0)'; r.style.transform = `translateY(${i * 46}px)`; tree.append(r); r.offsetWidth; // eslint-disable-line no-unused-expressions
      }
      r._i = i; r.style.opacity = 1; r.style.transform = `translateY(${i * 46}px)`;
      const s = `${rhESpeed(x.w)}s`; if (r._s !== s) { r._s = s; r.style.setProperty('--s', s); }
      r.querySelector('b').textContent = `${rhEWatt(x.w)} W`; r.querySelector('.share i').style.transform = `scaleX(${Math.max(0.02, x.w / (sum || 1))})`;
    });
    const more = act.slice(lim); const btn = $('.more'); btn.hidden = !more.length; btn.setAttribute('aria-expanded', !!this._open);
    if (more.length) btn.firstElementChild.textContent = this._open ? 'Weniger anzeigen' : `${more.length} ${more.length === 1 ? 'weiteres' : 'weitere'} mit ${rhEWatt(more.reduce((a, x) => a + x.w, 0))} W anzeigen`;
    const price = c.price ? parseFloat(h.states[c.price]?.state) : NaN;
    $('.rest').textContent = !all.length ? 'Keine Leistungs-Sensoren in diesem Raum gefunden' : [!act.length && 'Alle Steckdosen im Standby', act.length && !Number.isNaN(price) && `Kostet gerade ${rhENum(sum / 1000 * price * 100, 1)} ct pro Stunde`].filter(Boolean).join(' · ');
  }

  getCardSize() { return 5; }
  getGridOptions() { return { columns: 'full', rows: 'auto', min_columns: 6 }; }
}

class RasphomeRack extends HTMLElement {
  static getConfigElement() { return document.createElement('rasphome-rack-editor'); }
  static getStubConfig(hass) { const p = Object.keys(hass?.states || {}).filter((id) => id.startsWith('sensor.') && hass.states[id].attributes.device_class === 'power'); return { entity: p.find((id) => /server|rack/.test(id)) || p[0] || 'sensor.serverschrank_power' }; }

  setConfig(config) {
    if (!config?.entity) throw new Error('Bitte einen Leistungs-Sensor auswählen (entity: sensor.…)');
    this._config = { name: 'Serverschrank', accent: '#30D5C8', animate: true, ...config };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      const info = () => this.dispatchEvent(new CustomEvent('hass-more-info', { bubbles: true, composed: true, detail: { entityId: this._config.entity } }));
      this.shadowRoot.addEventListener('click', info);
      this.shadowRoot.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); info(); } });
    }
    this._build(); if (this._hass) this._update();
  }

  set hass(hass) { this._hass = hass; if (this._config) this._update(); }

  _build() {
    const c = this._config; const rep = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('');
    const led = (x, y, i, col) => `<circle class="led ${col || ''}" cx="${x}" cy="${y}" r="1.9" style="animation-duration:${(1.4 + ((i * 7) % 5) * 0.28).toFixed(2)}s;animation-delay:-${((i * 13) % 9) / 6}s"></circle>`;
    const unit = (y, h) => `<rect class="u" x="13" y="${y}" width="46" height="${h}" rx="3.5"></rect>`;
    const fan = (x) => `<g transform="translate(${x} 61)"><circle class="well" r="8.5"></circle><g class="fan"><path d="M0 0 C-4 -4 -3 -8 1 -8 C4 -7 3 -3 0 0 M0 0 C4 -4 8 -3 8 1 C7 4 3 3 0 0 M0 0 C4 4 3 8 -1 8 C-4 7 -3 3 0 0 M0 0 C-4 4 -8 3 -8 -1 C-7 -4 -3 -3 0 0"></path></g></g>`;
    this.shadowRoot.innerHTML = `<style>${RH_EN_BASE}
      ha-card { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 18px; min-height: 140px; } ha-card:active { transform: scale(0.98); }
      .l { min-width: 0; } .l { flex: 1; } .name { font-size: 15px; } .big { margin: 6px 0 6px; font-size: 46px; } .big small { font-size: 20px; } .c { font-size: 15px; line-height: 1.4; opacity: 0.85; } .c b { font-weight: 600; opacity: 1; }
      svg { height: 84px; width: 72px; flex: none; overflow: visible; opacity: 0.75; }
      .case { fill: #20252f; stroke: rgba(255,255,255,0.20); stroke-width: 1.5; } .u { fill: #323947; } .slot { fill: #232935; } .well { fill: #161a22; } .fan { animation: spin var(--f, 2s) linear infinite; } .fan path { fill: #8b95a8; }
      .led { fill: #4ADE80; animation: led 1s steps(2, jump-none) infinite; } .led.b { fill: #7FD4FF; } .off .led { animation: none; opacity: 0.15; } .off .fan { animation: none; }
      .cab { fill: none; stroke-width: 3; stroke-linecap: round; } .cab.g { stroke: rgba(255,255,255,0.16); } .cab.p { stroke: var(--a); stroke-dasharray: 9 15; animation: out var(--s, 2s) linear infinite; } .off .cab.p { opacity: 0; }
      @keyframes led { 0% { opacity: 1; } 100% { opacity: 0.18; } } @keyframes spin { to { transform: rotate(360deg); } } @keyframes out { to { stroke-dashoffset: -24; } }
    </style><ha-card class="${c.animate ? '' : 'still'}" role="button" tabindex="0" style="--a:${rhEEsc(c.accent)}"><div class="l"><div class="name">${rhEEsc(c.name)}</div><div class="big"><span class="w">–</span><small>W</small></div><div class="c"></div></div>
      <svg viewBox="0 0 72 84" aria-hidden="true"><path class="cab g" d="M-22 74 H-6 Q0 74 6 74 H10"></path><path class="cab p" d="M-22 74 H-6 Q0 74 6 74 H10"></path>
        <rect class="case" x="8" y="2" width="56" height="78" rx="7"></rect>
        ${unit(9, 15)}${led(20, 16.5, 0)}${led(27, 16.5, 3, 'b')}<rect class="slot" x="36" y="14.5" width="18" height="4" rx="2"></rect>
        ${unit(29, 15)}${led(20, 36.5, 7, 'b')}${led(27, 36.5, 11)}<rect class="slot" x="36" y="34.5" width="18" height="4" rx="2"></rect>
        ${unit(49, 24)}${fan(27)}${led(48, 61, 5)}</svg></ha-card>`;
  }

  _update() {
    const h = this._hass; const c = this._config; const $ = (s) => this.shadowRoot.querySelector(s); const card = $('ha-card');
    const num = (id) => { const v = parseFloat(h.states[id]?.state); return Number.isNaN(v) ? null : v; };
    const base = c.entity.replace(/_(power|leistung)$/, ''); const find = (k, ...n) => c[k] || n.map((x) => base + x).find((id) => h.states[id]);
    const w = num(c.entity); const kwh = num(find('energy_month', '_energy_month')); const cost = num(find('cost', '_energy_cost')); const price = c.price ? num(c.price) : null;
    $('.w').textContent = rhEWatt(w); card.classList.toggle('off', !(w >= 1));
    const s = `${rhESpeed(w || 0)}s`; if (this._s !== s) { this._s = s; card.style.setProperty('--s', s); card.style.setProperty('--f', `${Math.max(0.6, rhESpeed(w || 0) * 0.9).toFixed(1)}s`); }
    $('.c').innerHTML = kwh != null ? `Diesen Monat ${price != null ? `<b>${rhENum(kwh * price, 2)} €</b> · ` : ''}${rhENum(kwh, kwh < 100 ? 1 : 0)} kWh` : cost != null ? `Bisher <b>${rhENum(cost, 2)} €</b>` : w == null ? 'Nicht erreichbar' : '';
  }

  getCardSize() { return 3; }
  getGridOptions() { return { columns: 'full', rows: 2.5, min_columns: 6, min_rows: 2 }; }
}

class RasphomePowerEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  get _def() { return { name: 'Stromverbrauch', accent: '#FFD60A', max: 4, animate: true }; }

  _schema() {
    const s = (name, label, help, f = { device_class: 'power' }) => ({ name, label, help, selector: { entity: { filter: { domain: 'sensor', ...f } } } }); const price = { name: 'price', label: 'Strompreis je kWh', selector: { entity: { filter: { domain: ['input_number', 'sensor', 'number'] } } } };
    const col = { name: 'accent', label: 'Farbe', selector: { select: { mode: 'dropdown', custom_value: true, options: [['#FFD60A', 'Gelb'], ['#FF9F43', 'Orange'], ['#FF7AB6', 'Pink'], ['#A78BFA', 'Lila'], ['#7C9CFF', 'Blau'], ['#7FD4FF', 'Hellblau'], ['#30D5C8', 'Türkis'], ['#4ADE80', 'Grün']].map(([value, label]) => ({ value, label })) } } };
    return [
      { name: 'area', label: 'Raum', help: 'Alle Leistungs-Sensoren in diesem Raum werden gezeigt.', selector: { area: {} } }, { name: 'name', label: 'Name', selector: { text: {} } }, col,
      { name: 'max', label: 'So viele Geräte zeigen', help: 'Der Rest lässt sich auf der Karte ausklappen. 0 = immer alle.', selector: { number: { min: 0, max: 20, mode: 'slider' } } }, price, { name: 'link', label: 'Antippen öffnet', help: 'Zum Beispiel /energy oder ein Pop-up wie #strom.', selector: { text: {} } },
      { name: 'entities', label: 'Stattdessen nur diese Sensoren', selector: { entity: { multiple: true, filter: { domain: 'sensor', device_class: 'power' } } } }, { name: 'animate', label: 'Animationen', selector: { boolean: {} } }];
  }

  async _load() {
    if (this._loading) return;
    this._loading = true;
    if (!customElements.get('ha-form')) {
      const card = (await window.loadCardHelpers()).createCardElement({ type: 'button' });
      await card.constructor.getConfigElement?.();
      await customElements.whenDefined('ha-form');
    }
    const info = {};
    const walk = (list) => list.forEach((x) => { info[x.name] = x; if (x.schema) walk(x.schema); });
    const schema = this._schema(); walk(schema);
    const f = document.createElement('ha-form');
    f.computeLabel = (s) => info[s.name]?.label || s.title || s.name;
    f.computeHelper = (s) => info[s.name]?.help;
    f.schema = schema;
    f.addEventListener('value-changed', (e) => { e.stopPropagation(); this._changed(e.detail.value); });
    this._form = f;
    this.replaceChildren(f);
    this._sync();
  }

  _sync() {
    if (!this._hass || !this._config) return;
    if (!this._form) { this._load(); return; }
    this._form.hass = this._hass;
    if (this._shown !== this._config) { this._shown = this._config; this._form.data = { ...this._def, ...this._config }; }
  }

  // Nur speichern, was ausgefüllt ist und vom Standard abweicht
  _changed(value) {
    const v = { ...value }; const def = this._def;
    Object.keys(v).forEach((k) => { if (v[k] === def[k] || v[k] === '' || v[k] == null) delete v[k]; });
    this._config = v;
    this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config: v } }));
    this._sync();
  }
}

class RasphomeRackEditor extends HTMLElement {
  setConfig(config) { this._config = config; this._sync(); }
  set hass(hass) { this._hass = hass; this._sync(); }
  get _def() { return { name: 'Serverschrank', accent: '#30D5C8', animate: true }; }

  _schema() {
    const s = (name, label, help, f = { device_class: 'power' }) => ({ name, label, help, selector: { entity: { filter: { domain: 'sensor', ...f } } } }); const price = { name: 'price', label: 'Strompreis je kWh', selector: { entity: { filter: { domain: ['input_number', 'sensor', 'number'] } } } };
    const col = { name: 'accent', label: 'Farbe', selector: { select: { mode: 'dropdown', custom_value: true, options: [['#FFD60A', 'Gelb'], ['#FF9F43', 'Orange'], ['#FF7AB6', 'Pink'], ['#A78BFA', 'Lila'], ['#7C9CFF', 'Blau'], ['#7FD4FF', 'Hellblau'], ['#30D5C8', 'Türkis'], ['#4ADE80', 'Grün']].map(([value, label]) => ({ value, label })) } } };
    return [
      { ...s('entity', 'Leistungs-Sensor'), required: true }, { name: 'name', label: 'Name', selector: { text: {} } }, col, price,
      s('energy_month', 'Verbrauch diesen Monat', 'Leer lassen, dann sucht die Karte selbst.', { device_class: 'energy' }), s('cost', 'Kosten bisher', undefined, {}), { name: 'animate', label: 'Animationen', selector: { boolean: {} } }];
  }

  async _load() {
    if (this._loading) return;
    this._loading = true;
    if (!customElements.get('ha-form')) {
      const card = (await window.loadCardHelpers()).createCardElement({ type: 'button' });
      await card.constructor.getConfigElement?.();
      await customElements.whenDefined('ha-form');
    }
    const info = {};
    const walk = (list) => list.forEach((x) => { info[x.name] = x; if (x.schema) walk(x.schema); });
    const schema = this._schema(); walk(schema);
    const f = document.createElement('ha-form');
    f.computeLabel = (s) => info[s.name]?.label || s.title || s.name;
    f.computeHelper = (s) => info[s.name]?.help;
    f.schema = schema;
    f.addEventListener('value-changed', (e) => { e.stopPropagation(); this._changed(e.detail.value); });
    this._form = f;
    this.replaceChildren(f);
    this._sync();
  }

  _sync() {
    if (!this._hass || !this._config) return;
    if (!this._form) { this._load(); return; }
    this._form.hass = this._hass;
    if (this._shown !== this._config) { this._shown = this._config; this._form.data = { ...this._def, ...this._config }; }
  }

  // Nur speichern, was ausgefüllt ist und vom Standard abweicht
  _changed(value) {
    const v = { ...value }; const def = this._def;
    Object.keys(v).forEach((k) => { if (v[k] === def[k] || v[k] === '' || v[k] == null) delete v[k]; });
    this._config = v;
    this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config: v } }));
    this._sync();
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
rhDefine('rasphome-power', RasphomePower, RH_EN_VERSION);
rhDefine('rasphome-power-editor', RasphomePowerEditor, RH_EN_VERSION);
rhDefine('rasphome-rack', RasphomeRack, RH_EN_VERSION);
rhDefine('rasphome-rack-editor', RasphomeRackEditor, RH_EN_VERSION);
window.customCards = window.customCards || [];
[['rasphome-power', 'RaspHome Stromverbrauch', 'Der Strom fließt vom Zähler zu den Geräten eines Raums.'], ['rasphome-rack', 'RaspHome Serverschrank', 'Serverschrank mit Lüftern, Lämpchen und Kosten.']].forEach(([type, name, description]) => {
  if (!window.customCards.some((c) => c.type === type)) window.customCards.push({ type, name, description, preview: true });
});
console.info(`%c RASPHOME-ENERGIE %c ${RH_EN_VERSION} `, 'background:#FFD60A;color:#14161c', '');
