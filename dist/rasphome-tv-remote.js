// RaspHome TV-Fernbedienung – zeigt, was gerade läuft, und steuert den Fernseher
//   type: custom:rasphome-tv-remote
//   entity: media_player.x   (Android TV Remote: an/aus und offene App)
//   remote: remote.x         (Android TV Remote: Tasten)
//   cast: media_player.y     (optional, Google Cast: Titel, Bild, Fortschritt, Pause)
//   Optional: accent: '#E20074', show_now: true, show_channel: true, animate: true
const RH_TVR_VERSION = '1.0.1';
const rhTvEsc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const rhTvTime = (s) => { const t = Math.max(0, Math.round(s)); const h = Math.floor(t / 3600); const m = Math.floor((t % 3600) / 60); const x = String(t % 60).padStart(2, '0'); return h ? `${h}:${String(m).padStart(2, '0')}:${x}` : `${m}:${x}`; };
const RH_TV_DIR = { up: 'DPAD_UP', down: 'DPAD_DOWN', left: 'DPAD_LEFT', right: 'DPAD_RIGHT' };
const RH_TV_LIVE = ['playing', 'paused', 'buffering'];

const RH_TVR_CSS = `
  :host { display: block; } * { box-sizing: border-box; } [hidden] { display: none !important; }
  ha-card { --i: var(--rh-ink, 255, 255, 255); background: none; border: none; box-shadow: none; backdrop-filter: none; -webkit-backdrop-filter: none; color: var(--primary-text-color); padding: 0; }
  button { font: inherit; color: inherit; border: none; padding: 0; margin: 0; background: none; cursor: pointer; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none; } button:focus-visible, input:focus-visible { outline: 2px solid var(--a); outline-offset: 2px; }
  /* Läuft gerade */
  .np { position: relative; isolation: isolate; overflow: hidden; border-radius: 28px; padding: 16px; margin-bottom: 14px; background: rgba(var(--i), .07); border: 1px solid rgba(var(--i), .10); }
  .np.cov { --i: 255, 255, 255; color: #fff; background: #15161a; } .bg { position: absolute; inset: -30px; z-index: -1; background-size: cover; background-position: center; filter: blur(26px) saturate(1.35) brightness(.5); opacity: 0; transition: opacity .5s; } .cov .bg { opacity: 1; }
  .head { display: flex; align-items: center; gap: 14px; min-height: 72px; } .art { position: relative; flex: none; width: 72px; height: 72px; display: grid; place-items: center; border-radius: 18px; background: rgba(var(--i), .09); --mdc-icon-size: 34px; } .cov .art { width: 118px; height: 68px; } .art img { width: 100%; height: 100%; object-fit: cover; border-radius: inherit; display: block; } .cov .art .cv { box-shadow: 0 8px 22px rgba(0,0,0,.45); }
  .cov .art .ap { position: absolute; right: -7px; bottom: -7px; width: 30px; height: 30px; border-radius: 9px; border: 2px solid rgba(20,21,25,.9); }
  .tx { min-width: 0; flex: 1; } .ti { font-size: 17px; line-height: 1.25; font-weight: 650; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; } .su { font-size: 13.5px; line-height: 1.35; opacity: .76; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .pr { margin-top: 12px; } .pr input { -webkit-appearance: none; appearance: none; display: block; width: 100%; height: 28px; margin: 0; background: none; cursor: pointer; touch-action: none; } .pr input:disabled { cursor: default; }
  .pr input::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, rgb(var(--i)) var(--p, 0%), rgba(var(--i), .22) var(--p, 0%)); } .pr input::-moz-range-track { height: 6px; border-radius: 3px; background: linear-gradient(90deg, rgb(var(--i)) var(--p, 0%), rgba(var(--i), .22) var(--p, 0%)); }
  .pr input::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; margin-top: -6px; border-radius: 50%; background: rgb(var(--i)); box-shadow: 0 2px 8px rgba(0,0,0,.35); } .pr input::-moz-range-thumb { width: 18px; height: 18px; border: none; border-radius: 50%; background: rgb(var(--i)); } .pr input:disabled::-webkit-slider-thumb { opacity: 0; } .pr input:disabled::-moz-range-thumb { opacity: 0; }
  .ts { display: flex; justify-content: space-between; font-size: 12px; opacity: .74; font-variant-numeric: tabular-nums; }
  .tr { display: flex; align-items: center; justify-content: center; gap: 22px; margin-top: 10px; } .tr button { width: 52px; height: 52px; border-radius: 50%; display: grid; place-items: center; --mdc-icon-size: 28px; touch-action: none; transition: transform .14s, background .2s; } .tr button:active, .tr .dn { transform: scale(.92); background: rgba(var(--i), .14); }
  .tr .pp { width: 66px; height: 66px; --mdc-icon-size: 34px; color: #fff; background: var(--a); box-shadow: 0 8px 22px color-mix(in srgb, var(--a) 38%, transparent); } .tr .pp:active { background: var(--a); filter: brightness(1.12); }
  /* Tasten */
  .keys { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; } .k { height: 52px; border-radius: 26px; display: grid; place-items: center; --mdc-icon-size: 23px; background: rgba(var(--i), .08); border: 1px solid rgba(var(--i), .09); transition: transform .14s, background .2s; } .k:active { transform: scale(.95); background: rgba(var(--i), .18); } .pw { color: #ff6b70; background: rgba(255, 90, 95, .15); border-color: rgba(255, 90, 95, .30); } .pw.is { color: #34c759; background: rgba(52, 199, 89, .15); border-color: rgba(52, 199, 89, .32); }
  .mid { display: flex; align-items: center; justify-content: space-between; gap: 14px; } .rk { flex: none; width: 58px; height: 198px; display: flex; flex-direction: column; align-items: stretch; border-radius: 29px; background: rgba(var(--i), .08); border: 1px solid rgba(var(--i), .09); overflow: hidden; touch-action: none; } .rk button { flex: 1; display: grid; place-items: center; --mdc-icon-size: 24px; touch-action: none; transition: background .15s; } .rk .dn { background: rgba(var(--i), .18); } .rk span { text-align: center; font-size: 12px; font-weight: 600; opacity: .7; line-height: 26px; }
  .pad { position: relative; flex: 0 1 232px; min-width: 0; aspect-ratio: 1; margin: 0 auto; border-radius: 50%; touch-action: none; user-select: none; -webkit-user-select: none; cursor: pointer; background: radial-gradient(circle at 50% 22%, rgba(var(--i), .17), rgba(var(--i), .06) 75%); border: 1px solid rgba(var(--i), .12); box-shadow: 0 14px 34px rgba(0,0,0,.24); }
  .gl { position: absolute; inset: 0; border-radius: 50%; opacity: 0; transition: opacity .16s; pointer-events: none; background: radial-gradient(circle at var(--gx, 50%) var(--gy, 0%), color-mix(in srgb, var(--a) 70%, transparent), transparent 46%); } .gl.on { opacity: 1; }
  .ar { position: absolute; width: 44px; height: 44px; display: grid; place-items: center; --mdc-icon-size: 28px; opacity: .85; pointer-events: none; border-radius: 22px; transform: translate(-50%, -50%); } .ar[data-d=up] { left: 50%; top: 13.5%; } .ar[data-d=down] { left: 50%; top: 86.5%; } .ar[data-d=left] { left: 13.5%; top: 50%; } .ar[data-d=right] { left: 86.5%; top: 50%; }
  .ok { position: absolute; left: 27%; top: 27%; width: 46%; height: 46%; border-radius: 50%; font-size: 17px; font-weight: 700; letter-spacing: .5px; background: var(--rh-tv-ok, #2b2e35); color: #fff; border: 1px solid rgba(255,255,255,.14); box-shadow: 0 6px 18px rgba(0,0,0,.35); pointer-events: none; transition: transform .16s, background .16s; } .ok.dn { background: var(--a); } .ok.mv { transition: background .16s; }
  .off .mid, .off .k:not(.pw) { opacity: .45; }
  .eq { display: inline-flex; gap: 2px; align-items: flex-end; height: 11px; margin-right: 7px; } .eq i { width: 3px; height: 100%; border-radius: 1px; background: currentColor; transform-origin: bottom; animation: eq 1s ease-in-out infinite alternate; } .eq i:nth-child(2) { animation-delay: -.45s; } .eq i:nth-child(3) { animation-delay: -.8s; } @keyframes eq { from { transform: scaleY(.25); } to { transform: scaleY(1); } }
  .still *, .still *::before { animation: none !important; transition: none !important; } @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } } @media (max-width: 345px) { .rk { width: 48px; } .mid { gap: 8px; } }
`;
// Apps der Android-TV-Integration (Name und Symbol)
const rhTvIcon = async (h, raw) => {
  const p = String(raw || '').trim().replace(/\\/g, '/'); if (!p || /^(https?:|data:|blob:)/i.test(p)) return p;
  if (p.startsWith('media-source://')) return (await h.callWS({ type: 'media_source/resolve_media', media_content_id: p }).catch(() => null))?.url || '';
  const w = p.match(/^\/?(?:(?:config|homeassistant)\/)?www\/(.+)$/i); return w ? `/local/${w[1]}` : /^local\//i.test(p) ? `/${p}` : p.startsWith('/') ? p : `/local/${p}`;
};

// App zum Paketnamen finden. Einträge mit Link (vnd.youtube://…, https://www.netflix.com) passen, wenn ein Wort aus Link oder Name im Paketnamen steht.
const appFind = (l, id) => {
  if (l?.[id] || !l || !id) return l?.[id] || null; const p = String(id).toLowerCase().split('.'); const no = ['http', 'https', 'www', 'com', 'android', 'google', 'launch', 'intent', 'app']; const as = { primevideo: 'amazonvideo', plex: 'plexapp' };
  return Object.entries(l).find(([k, a]) => k.toLowerCase() === p.join('.') || (k.includes('://') && `${k.split(/[?#]/)[0]} ${a.name || ''}`.toLowerCase().split(/[^a-z0-9]+/).some((w) => w.length > 2 && !no.includes(w) && p.includes(as[w] || w))))?.[1] || null;
};

class RasphomeTvRemote extends HTMLElement {
  setConfig(config) {
    if (!config) throw new Error('Einstellungen fehlen');
    this._c = { accent: '#E20074', show_now: true, show_channel: true, animate: true, ...config }; this._apps = null; this._build(); if (this._hass) this._update();
  }

  set hass(h) { this._hass = h; if (this._c) { if (!this._apps) this._loadApps(); this._update(); } }
  get hass() { return this._hass; }
  connectedCallback() { clearInterval(this._t); this._t = setInterval(() => { if (this._hass) this._progress(); }, 1000); }
  disconnectedCallback() { clearInterval(this._t); this._stop(); }
  getCardSize() { return 9; }
  getGridOptions() { return { columns: 12, rows: 'auto', min_columns: 9 }; }

  async _loadApps() {
    const id = this._c.entity; const s = this._hass.states[id]; if (!s || !(s.attributes.supported_features & 131072)) return; this._apps = {};
    try { const r = await this._hass.callWS({ type: 'media_player/browse_media', entity_id: id }); const l = {}; await Promise.all((r?.children || []).map(async (a) => { l[a.media_content_id] = { name: a.title, url: await rhTvIcon(this._hass, a.thumbnail) }; })); this._apps = l; this._update(); }
    catch (e) { setTimeout(() => { this._apps = null; }, 60000); }
  }

  _haptic(t = 'light') { this.dispatchEvent(new CustomEvent('haptic', { detail: t, bubbles: true, composed: true })); }
  _send(cmd) { if (this._hass) this._hass.callService('remote', 'send_command', { entity_id: this._c.remote, command: cmd })?.catch?.((e) => console.warn('[rasphome-tv-remote]', e)); }
  _stop() { clearTimeout(this._d); clearInterval(this._r); }
  _repeat(cmd, delay, every) { this._stop(); this._d = setTimeout(() => { this._send(cmd); this._r = setInterval(() => this._send(cmd), every); }, delay); }

  // Was läuft: Google Cast, solange es Wiedergabe oder Pause meldet
  _live() { const s = this._hass.states[this._c.cast]; return s && RH_TV_LIVE.includes(s.state) ? s : null; }
  _paused() { const l = this._live(); const h = this._held; if (h && Date.now() - h.at < 5000) return h.paused; return l ? l.state === 'paused' : this._hass.states[this._c.entity]?.state === 'paused'; }
  _play() {
    const p = !this._paused(); this._held = { paused: p, at: Date.now() }; this._haptic(); this._update(); setTimeout(() => this._update(), 5100);
    this._hass.callService('media_player', 'media_play_pause', { entity_id: this._c.entity });
  }

  _build() {
    this._bv = RH_TVR_VERSION; if (!this.shadowRoot) this.attachShadow({ mode: 'open' }); const c = this._c; const ic = (n) => `<ha-icon icon="mdi:${n}"></ha-icon>`; const b = (cls, cmd, icon, label, rep) => `<button class="${cls}" data-cmd="${cmd}"${rep ? ' data-rep' : ''} aria-label="${label}">${ic(icon)}</button>`;
    this.shadowRoot.innerHTML = `<style>${RH_TVR_CSS}</style><ha-card style="--a:${rhTvEsc(c.accent)}" class="${c.animate === false ? 'still' : ''}">
      <div class="np"${c.show_now === false ? ' hidden' : ''}><div class="bg"></div><div class="head"><div class="art">${ic('television')}<img class="cv" alt="" hidden><img class="ap" alt="" hidden></div><div class="tx"><div class="ti"></div><div class="su"></div></div></div>
        <div class="pr" hidden><input type="range" min="0" max="1000" step="1" aria-label="Stelle im Video"><div class="ts"><span></span><span></span></div></div>
        <div class="tr">${b('', 'MEDIA_REWIND', 'rewind', 'Zurückspulen', 1)}<button class="pp">${ic('play-pause')}</button>${b('', 'MEDIA_FAST_FORWARD', 'fast-forward', 'Vorspulen', 1)}</div></div>
      <div class="keys">${b('k pw', 'POWER', 'power', 'Ein und aus')}${b('k', 'BACK', 'arrow-u-left-top', 'Zurück')}${b('k', 'HOME', 'home-variant-outline', 'Startseite')}${b('k', 'VOLUME_MUTE', 'volume-off', 'Stumm')}</div>
      <div class="mid"><div class="rk">${b('', 'VOLUME_UP', 'plus', 'Lauter', 1)}<span>Ton</span>${b('', 'VOLUME_DOWN', 'minus', 'Leiser', 1)}</div>
        <div class="pad"><div class="gl"></div>${Object.keys(RH_TV_DIR).map((d) => `<button class="ar" data-d="${d}" aria-label="${{ up: 'Hoch', down: 'Runter', left: 'Links', right: 'Rechts' }[d]}">${ic(`chevron-${d}`)}</button>`).join('')}<button class="ok">OK</button></div>
        ${c.show_channel === false ? '' : `<div class="rk">${b('', 'CHANNEL_UP', 'chevron-up', 'Nächster Sender', 1)}<span>Sender</span>${b('', 'CHANNEL_DOWN', 'chevron-down', 'Vorheriger Sender', 1)}</div>`}</div></ha-card>`;
    this._bind();
  }

  _bind() {
    const r = this.shadowRoot; const $ = (q) => r.querySelector(q);
    r.querySelectorAll('[data-cmd]').forEach((b) => {
      const cmd = b.dataset.cmd;
      if (b.dataset.rep == null) { b.onclick = () => { this._haptic(); this._send(cmd); }; return; }
      // Halten wiederholt
      b.onpointerdown = (e) => { if (e.button) return; b.setPointerCapture?.(e.pointerId); b.classList.add('dn'); this._haptic(); this._send(cmd); this._repeat(cmd, 450, 260); };
      b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => { this._stop(); b.classList.remove('dn'); };
      b.onclick = (e) => { if (e.detail === 0) this._send(cmd); }; b.oncontextmenu = (e) => e.preventDefault();
    });
    $('.pp').onclick = () => this._play();
    // Ziehen und Halten darf das Pop-up nicht verschieben
    ['.pad', '.pr', '.tr', ...[...r.querySelectorAll('.rk')]].forEach((q) => { const el = typeof q === 'string' ? $(q) : q; ['touchstart', 'touchmove'].forEach((t) => el.addEventListener(t, (e) => { e.stopPropagation(); if (t === 'touchmove' && e.cancelable && q !== '.pr') e.preventDefault(); }, { passive: false })); });
    const rg = $('.pr input'); rg.oninput = () => { this._seek = rg.value / 1000; this._progress(); };
    rg.onchange = () => { const s = this._live(); const d = s?.attributes.media_duration; if (d) { const at = (rg.value / 1000) * d; this._jump = { at, t: Date.now() }; this._haptic(); this._hass.callService('media_player', 'media_seek', { entity_id: s.entity_id, seek_position: Math.round(at) }); } this._seek = null; this._progress(); };
    this._padBind($('.pad'), $('.ok'), $('.gl'));
  }

  // Steuerkreuz: der ganze Ring ist Taste. OK antippen bestätigt, OK festhalten und ziehen läuft in diese Richtung.
  _padBind(pad, ok, gl) {
    let st = null; const G = { up: ['50%', '0%'], down: ['50%', '100%'], left: ['0%', '50%'], right: ['100%', '50%'] };
    const dirOf = (x, y) => (Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up');
    const glow = (d) => { gl.classList.toggle('on', !!d); if (d) { gl.style.setProperty('--gx', G[d][0]); gl.style.setProperty('--gy', G[d][1]); } };
    const go = (d, delay, every) => { st.dir = d; glow(d); this._send(RH_TV_DIR[d]); this._repeat(RH_TV_DIR[d], delay, every); };
    pad.onpointerdown = (e) => {
      if (e.button || st) return; e.preventDefault(); const b = pad.getBoundingClientRect(); const x = e.clientX - b.left - b.width / 2; const y = e.clientY - b.top - b.height / 2; const q = Math.hypot(x, y) / (b.width / 2); if (q > 1.04) return; pad.setPointerCapture?.(e.pointerId); this._haptic();
      if (q < 0.47) { st = { ok: true, x: e.clientX, y: e.clientY }; ok.classList.add('dn'); } else { st = {}; go(dirOf(x, y), 400, 220); }
    };
    pad.onpointermove = (e) => {
      if (!st?.ok) return; const x = e.clientX - st.x; const y = e.clientY - st.y; const d = Math.hypot(x, y); const k = Math.min(1, 18 / (d || 1)); ok.classList.add('mv'); ok.style.transform = `translate(${x * k}px, ${y * k}px)`;
      if (d >= 22) { st.moved = true; const n = dirOf(x, y); if (n !== st.dir) { this._haptic('selection'); go(n, 300, 130); } } else if (st.dir && d < 13) { st.dir = null; this._stop(); glow(null); }
    };
    const end = (e) => { if (!st) return; const tap = st.ok && !st.moved && e.type === 'pointerup'; st = null; this._stop(); glow(null); ok.classList.remove('dn', 'mv'); ok.style.transform = ''; if (tap) this._send('DPAD_CENTER'); };
    pad.onpointerup = pad.onpointercancel = pad.onlostpointercapture = end; pad.oncontextmenu = (e) => e.preventDefault();
    pad.onclick = (e) => { if (e.detail !== 0) return; const d = e.target.closest?.('.ar')?.dataset.d; this._send(d ? RH_TV_DIR[d] : 'DPAD_CENTER'); }; // Tastatur
  }

  _img(el, url) { const ok = !!url && this._bad?.[url] !== true; if (ok && el.getAttribute('src') !== url) { el.onerror = () => { (this._bad = this._bad || {})[url] = true; this._update(); }; el.src = url; } el.hidden = !ok; return ok; }

  _update() {
    if (this._bv !== RH_TVR_VERSION) this._build(); const c = this._c; const S = this._hass.states; const $ = (q) => this.shadowRoot.querySelector(q); const tv = S[c.entity]; const set = (n, t) => { if (n.textContent !== t) n.textContent = t; };
    if (!tv || !S[c.remote]) { set($('.ti'), 'Noch nicht eingerichtet'); set($('.su'), 'Wähle Fernseher und Fernbedienung im Editor der Karte aus.'); $('.su').style.whiteSpace = 'normal'; return; } $('.su').style.whiteSpace = '';
    const off = ['off', 'unavailable', 'unknown'].includes(tv.state); const l = off ? null : this._live(); const a = l?.attributes || {}; const app = appFind(this._apps, tv.attributes.app_id); const pkg = (x) => x && !/^[a-z0-9_]+(\.[a-z0-9_]+)+$/i.test(x); const appName = [app?.name, a.app_name, tv.attributes.app_name].find(pkg); const pa = this._paused();
    $('ha-card').classList.toggle('off', off); const pw = $('.pw'); pw.classList.toggle('is', off); pw.setAttribute('aria-label', off ? 'Einschalten' : 'Ausschalten');
    const pic = l && a.entity_picture ? (this._hass.hassUrl ? this._hass.hassUrl(a.entity_picture) : a.entity_picture) : ''; const cov = this._img($('.cv'), pic); $('.np').classList.toggle('cov', cov); if (cov && this._bgs !== pic) { this._bgs = pic; $('.bg').style.backgroundImage = `url("${pic.replace(/"/g, '%22')}")`; }
    const hasApp = this._img($('.ap'), off ? '' : app?.url); const i = $('.art > ha-icon'); const icon = off ? 'mdi:television-off' : 'mdi:television'; i.hidden = cov || hasApp; if (i.icon !== icon) i.icon = icon;
    const ep = a.media_season && a.media_episode ? `S${a.media_season} E${a.media_episode}` : ''; const who = [a.media_series_title, ep, a.media_artist, a.media_channel].filter((x) => x && x !== a.media_title).slice(0, 2).join(' · ');
    set($('.ti'), off ? (tv.state === 'off' ? 'Fernseher ist aus' : 'Fernseher nicht erreichbar') : a.media_title || appName || 'Fernseher ist an');
    const sub = off ? (tv.state === 'off' ? 'Die grüne Taste schaltet ihn ein' : 'Ist der Stick mit Strom und WLAN verbunden?') : l ? [pa ? 'Pausiert' : '', who, a.media_title ? appName : ''].filter(Boolean).join(' · ') || (l.state === 'buffering' ? 'Lädt' : 'Läuft') : appName ? 'App ist geöffnet' : 'Gerade läuft nichts';
    const eq = !!l && !pa && l.state === 'playing'; const k = `${eq}|${sub}`; if (this._sk !== k) { this._sk = k; $('.su').innerHTML = `${eq ? '<span class="eq"><i></i><i></i><i></i></span>' : ''}${rhTvEsc(sub)}`; }
    $('.tr').hidden = off; const pp = $('.pp'); const pi = pp.querySelector('ha-icon'); const n = l || this._held && Date.now() - this._held.at < 5000 ? (pa ? 'mdi:play' : 'mdi:pause') : 'mdi:play-pause'; if (pi.icon !== n) pi.icon = n; pp.setAttribute('aria-label', n === 'mdi:play' ? 'Weiter' : n === 'mdi:pause' ? 'Pause' : 'Wiedergabe oder Pause');
    this._progress();
  }

  _progress() {
    const $ = (q) => this.shadowRoot.querySelector(q); const tv = this._hass.states[this._c.entity]; const l = tv && !['off', 'unavailable', 'unknown'].includes(tv.state) ? this._live() : null; const a = l?.attributes || {}; const d = Number(a.media_duration) || 0; const show = d > 0 && a.media_position != null; $('.pr').hidden = !show; if (!show) return;
    const run = l.state === 'playing' && !this._paused(); if (this._jump && Date.now() - this._jump.t > 6000) this._jump = null; const base = this._jump && !(Date.parse(a.media_position_updated_at) > this._jump.t + 300) ? { p: this._jump.at, t: this._jump.t } : { p: Number(a.media_position), t: Date.parse(a.media_position_updated_at) || Date.now() };
    const pos = this._seek != null ? this._seek * d : Math.max(0, Math.min(d, base.p + (run ? (Date.now() - base.t) / 1000 : 0))); const i = $('.pr input'); const q = pos / d; if (this._seek == null) i.value = Math.round(q * 1000); i.style.setProperty('--p', `${q * 100}%`); i.disabled = !(a.supported_features & 2); i.setAttribute('aria-valuetext', `${rhTvTime(pos)} von ${rhTvTime(d)}`); const t = this.shadowRoot.querySelectorAll('.ts span'); t[0].textContent = rhTvTime(pos); t[1].textContent = `−${rhTvTime(d - pos)}`;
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
rhDefine('rasphome-tv-remote', RasphomeTvRemote, RH_TVR_VERSION);
window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === 'rasphome-tv-remote')) window.customCards.push({ type: 'rasphome-tv-remote', name: 'RaspHome TV-Fernbedienung', description: 'Zeigt, was gerade läuft, und steuert den Fernseher.', preview: true });
console.info(`%c RASPHOME-TV-FERNBEDIENUNG %c ${RH_TVR_VERSION} `, 'background:#E20074;color:#fff', '');
