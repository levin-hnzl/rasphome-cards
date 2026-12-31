// RaspHome Hintergrund – setzt in den Editor jeder RaspHome-Karte die Schalter „Hintergrund transparent“ und „Karte bis zum Rand“
// Bei transparenten Karten zusätzlich ein Rahmen: border: true, border_width: 1 (Pixel), border_color: [255, 255, 255] (oder ein Farbname), border_opacity: 16 (Prozent, mit eigener Farbe ist der Standard 60)
// Eine Karte kann mit border: true in CARDS den Rahmen ab Werk einschalten (dann speichert der Editor border: false, wenn man ihn ausschaltet)
// Abstand oben und unten für jede RaspHome-Karte (auch ohne Hintergrund-Schalter): space_top: 12, space_bottom: 12 (Pixel)
// In YAML: wide: true | false und transparent: true | false   (bei Lampe, Klima, Waschmaschine und großer Steckdose heißt die Option frame: false | true)
(() => {
  const VERSION = '1.10.6';
  if ((window.__rhBackground || '0').localeCompare(VERSION, undefined, { numeric: true }) >= 0) return;
  window.__rhBackground = VERSION;
  const SEEN = `_rhBg${VERSION}`; // merkt sich je Fassung, was schon gezeichnet ist: hat eine ältere Datei zuerst gezeichnet, zeichnet diese noch einmal

  const NONE = 'background: none !important; border-color: transparent !important; box-shadow: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important;';
  const GLASS = 'background: rgba(var(--rh-ink, 255, 255, 255), 0.07) !important; border: 1px solid rgba(var(--rh-ink, 255, 255, 255), 0.10) !important; border-radius: 26px !important; padding: 16px !important; box-shadow: 0 10px 30px rgba(0,0,0,0.18) !important;';
  const C = ':host([rh-bg=none])'; const P = ':host([rh-pad])'; const L = ':host([rh-line])';
  const LINE = 'border: var(--rh-lw) solid var(--rh-lc) !important; border-radius: var(--rh-lr, 24px) !important; box-sizing: border-box !important;';
  // Je Karte: was sie ohne Einstellung ist und was beim Umschalten sonst noch angepasst werden muss
  //   room: Abstand innen, wenn die Karte bis zum Rand geht (sonst 12)
  //   def false: hat einen Hintergrund   def true: ist schon transparent und breit   own: regelt die Abstände selbst   frame: hat dafür eine eigene Option (Wert = Standard von frame)
  const CARDS = {
    'rasphome-battery': { def: false, css: `${P} .chips { margin-inline: calc(var(--rh-p) * -1) !important; padding-inline: var(--rh-p) !important; }` },
    'rasphome-price': { def: false }, 'rasphome-duo': { def: false }, 'rasphome-power': { def: false }, 'rasphome-rack': { def: false }, 'rasphome-sensor': { def: false }, 'rasphome-server': { def: false },
    'rasphome-forecast': { def: false, room: 17, own: true, css: `${C} .sky { border-radius: 24px; } ${P} .bot { padding-inline: calc(var(--rh-p) - 4px) !important; }` },
    'rasphome-outdoor': { def: false, room: 17, own: true, css: `${C} .box { background: none !important; } ${P} .box { padding-inline: calc(var(--rh-p) - 4px) !important; }` },
    'rasphome-reolink': { def: false, own: true, css: `${C} .view { border-radius: 24px; } ${P} .ctrl { padding-inline: calc(var(--rh-p) - 4px) !important; }` },
    'rh-bahn-weather': { def: false, room: 17, css: `${C} .fx { border-radius: 0; -webkit-mask: linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent) intersect, linear-gradient(transparent, #000 12%, #000 74%, transparent); mask: linear-gradient(90deg, transparent, #000 14%, #000 86%, transparent) intersect, linear-gradient(transparent, #000 12%, #000 74%, transparent); }` }, 'rh-bahn-departures': { def: false }, 'rh-bahn-occupancy': { def: false },
    'rasphome-vent': { def: true, room: 17, border: true }, 'rasphome-week': { def: true, room: 17, border: true }, 'rasphome-schedule': { def: true, room: 17, border: true }, 'rasphome-tv-remote': { def: true, room: 14, border: true }, 'rasphome-updates': { def: true }, 'rasphome-presets': { def: true }, 'rasphome-app-launcher': { def: true }, 'rasphome-dpad': { def: true }, 'rasphome-countdown': { def: true, edge: true, css: `${P} .track { left: var(--rh-p) !important; right: var(--rh-p) !important; }` },
    // Diese beiden bestehen aus einzelnen Kästen, der Schalter gilt für jeden davon
    'rasphome-chips': { def: false, own: true, line: '.c:not(.v):not(.on)', hint: 'Gilt für jeden Chip. Farbverläufe und eingeschaltete Geräte behalten ihre Farbe.', css: `${C} .c:not(.v):not(.on) { ${NONE} } ${P} .r { padding-inline: var(--rh-p) !important; }` },
    'rasphome-hints': { def: false, own: true, line: '.r', css: `${C} .r { ${NONE} } ${P} .r { padding-inline: var(--rh-p) !important; }` }, 'rasphome-calendar': { def: true }, 'rasphome-hearts': { def: true, border: true }, 'rasphome-events': { def: false, own: true, line: '.e', css: `${C} .e { ${NONE} } ${P} .e { padding-inline: var(--rh-p) !important; }` }, 'rasphome-tv': { def: true }, 'rasphome-dns': { def: false }, 'rasphome-claude': { def: false },
    'rasphome-pollen': { def: false, room: 17, css: `${P} .sc { margin-inline: calc(var(--rh-p) * -1) !important; } ${P} .big { left: var(--rh-p) !important; } ${C} .sc { -webkit-mask: linear-gradient(90deg, #000 94%, transparent); mask: linear-gradient(90deg, #000 94%, transparent); } ${C} .sc .gr { -webkit-mask: linear-gradient(90deg, transparent, #000 30%, #000 70%, transparent); mask: linear-gradient(90deg, transparent, #000 30%, #000 70%, transparent); }` }, 'rasphome-lightning': { def: false, room: 17 },
    'rasphome-light': { frame: () => true }, 'rasphome-climate': { frame: () => false }, 'rasphome-washer': { frame: () => false },
    // Kachel: eigener Hintergrund, große Ansicht: Option frame
    'rasphome-socket': { def: false, frame: (c) => (c.layout === 'full' ? false : null), hint: 'Kein eigener Hintergrund und kein Schatten. Ist das Gerät an, bleibt der Farbverlauf.',
      css: `${C} .orbit { display: none !important; } ${C} ha-card.tile.on { background: linear-gradient(145deg, color-mix(in srgb, var(--a) 20%, transparent), color-mix(in srgb, var(--a) 4%, transparent) 75%) !important; }` },
  };
  // Abstand oben und unten. Karten, die nicht oben stehen, bekommen nur diese beiden Regler (only).
  const SK = ['space_top', 'space_bottom']; const SPACE_MAX = 200;
  const spaceOf = (c) => SK.map((k) => Math.max(0, Math.min(SPACE_MAX, Math.round(Number(c?.[k]) || 0))));
  const adopt = () => (window.customCards || []).forEach((x) => { const t = String(x?.type || '').replace(/^custom:/, ''); if (/^(rasphome-|rh-)/.test(t) && !/-editor$/.test(t) && !CARDS[t]) CARDS[t] = { only: true }; });
  const space = (el, c) => {
    const [t, b] = spaceOf(c); el.style.marginBlockStart = t ? `${t}px` : ''; el.style.marginBlockEnd = b ? `${b}px` : '';
    if ((t || b) && getComputedStyle(el).display === 'inline') el.style.display = 'block'; // sonst wirkt der Abstand nicht
  };
  const byFrame = (spec, c) => { const f = spec.frame?.(c); return f == null ? null : f; };
  const isClear = (spec, c) => { const f = byFrame(spec, c); return f != null ? !(c.frame ?? f) : c.transparent ?? spec.def; };

  // Von sich aus transparente Karten sind auch von sich aus breit
  const native = (spec, c) => { const f = byFrame(spec, c); return f != null ? !f : spec.def; };
  const tight = (spec, c) => c.wide ?? (native(spec, c) && isClear(spec, c)); // wenig Abstand innen
  const isWide = (spec, c) => c.wide === true; // die Karte selbst wird breiter

  // Rahmen für transparente Karten
  const LK = ['border', 'border_width', 'border_color', 'border_opacity']; const LD = { border: false, border_width: 1, border_color: [255, 255, 255], border_opacity: 16 };
  const lineDef = (spec) => !!(spec?.border ?? LD.border);
  const lineOf = (c, spec) => ({ on: !!(c.border ?? lineDef(spec)), width: Number(c.border_width ?? LD.border_width) || LD.border_width, color: c.border_color ?? LD.border_color, opacity: Number(c.border_opacity ?? (c.border_color ? 60 : LD.border_opacity)) });
  const hasLine = (spec, c) => !!(c.border ?? lineDef(spec)) && isClear(spec, c);
  const cssColor = (c) => (c === LD.border_color ? 'rgb(var(--rh-ink, 255, 255, 255))' : Array.isArray(c) ? `rgb(${c.map(Number).join(',')})` : String(c).replace(/[;{}]/g, ''));
  const rgbOf = (c) => { if (Array.isArray(c)) return c; const m = /^#([0-9a-f]{6})$/i.exec(c); return m ? [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)) : undefined; };

  // ------------------------------------------------ Heller Modus
  // Festes Weiß in den Karten (Flächen, Linien, Texte) wird zur Theme-Farbe --rh-ink. Ohne diese Farbe, also im dunklen Modus, bleibt es Weiß.
  const WHITE = /rgba\(\s*255\s*,\s*255\s*,\s*255\s*,/g; const INK = 'rgba(var(--rh-ink, 255, 255, 255),';
  const SOLID = /(background[^;{}]*?)rgba\((255\s*,\s*255\s*,\s*255\s*,\s*0?\.[89]\d*\))/g; // fast deckendes Weiß mit dunkler Schrift bleibt weiß
  const ACC = /(^|[;{\s])color:\s*var\(--(a|c)\)/g; // farbige Schrift wird im hellen Modus dunkler, sonst ist sie auf Weiß kaum lesbar
  const inkText = (t) => (t ? t.replace(SOLID, '$1rgb(from white r g b / $2').replace(/rgb\(from white r g b \/ 255\s*,\s*255\s*,\s*255\s*,\s*/g, 'rgb(255 255 255 / ').replace(WHITE, INK).replace(ACC, '$1color: color-mix(in srgb, var(--$2) var(--rh-accent-mix, 100%), #10183a)').replace('var(--a) 75%, #fff)', 'var(--a) 75%, rgb(var(--rh-ink, 255, 255, 255)))') : t);
  // Teile mit eigenem dunklen Bild behalten weiße Schrift, helle Figuren werden im hellen Modus dunkel
  const NIGHT = '--rh-ink: 255, 255, 255; --rh-accent-mix: 100%; --primary-text-color: #ECEDF1; color: var(--primary-text-color);'; const FIG = 'rgb(var(--rh-ink, 255, 255, 255))';
  const FIX = {
    'rasphome-tv': `.scr { ${NIGHT} }`, 'rasphome-forecast': `.sky { ${NIGHT} }`, 'rasphome-reolink': `.view { ${NIGHT} }`, 'rasphome-price': `.m svg { ${NIGHT} }`,
    'rasphome-sensor': `.man circle { fill: ${FIG}; } .man path { stroke: ${FIG}; }`, 'rasphome-events': `svg .rg { stroke: ${FIG}; } svg .cd { stroke: ${FIG}; } .dy { fill: ${FIG}; }`, 'rasphome-lightning': `.last { fill: ${FIG}; }`,
  };
  const inkNode = (n) => {
    if (n.nodeType === 3) n = n.parentNode; if (n?.nodeType !== 1) return;
    [n, ...n.querySelectorAll('*')].forEach((e) => {
      if (e.localName === 'style') { const t = inkText(e.textContent); if (t !== e.textContent) e.textContent = t; return; }
      if (e.closest('[data-ink=no]')) return;
      for (const a of ['style', 'fill', 'stroke', 'stop-color']) { const v = e.getAttribute(a); if (v) { const t = inkText(v); if (t !== v) e.setAttribute(a, t); } }
    });
  };
  const inkRoot = (el) => {
    const r = el.shadowRoot; if (!r || r._rhInk) return; r._rhInk = true;
    [...r.children].forEach(inkNode); if (FIX[el.localName]) { const f = new CSSStyleSheet(); f.replaceSync(FIX[el.localName]); f._rhInk = true; r.adoptedStyleSheets = [...r.adoptedStyleSheets, f]; }
    r.adoptedStyleSheets.forEach((s) => { try { if (s._rhInk) return; s._rhInk = true; const t = [...s.cssRules].map((x) => x.cssText).join('\n'); const n = inkText(t); if (n !== t) s.replaceSync(n); } catch (e) { /* bleibt weiß */ } });
    new MutationObserver((l) => l.forEach((m) => m.addedNodes.forEach(inkNode))).observe(r, { childList: true, subtree: true });
  };

  // ------------------------------------------------ Karte bis zum Rand
  // Zieht die Karte über den Abstand der Seite oder des Pop-ups hinaus. Gemessen wird an der Zelle im Raster, die sich dabei nicht ändert.
  const up = (e) => e.assignedSlot || e.parentElement || e.getRootNode()?.host; const MAX = 48; // größere Abstände gehören zur Aufteilung der Seite (Computer) und bleiben
  const fit = (el) => {
    const w = el._rhWide; if (!w) return;
    if (!w.edge?.isConnected || !w.cell?.isConnected || w.at !== el.parentNode) {
      w.cell = null; w.edge = null; w.at = el.parentNode; w.ro.disconnect(); w.ro.observe(el);
      for (let e = up(el); e; e = up(e)) {
        if (e.localName === 'hui-card-edit-mode') break; // beim Bearbeiten bleibt alles im Raster
        if (!w.cell && e.nodeType === 1 && !/^(inline|contents|none)$/.test(getComputedStyle(e).display)) w.cell = e;
        if (e.localName === 'hui-sections-view' || e.localName === 'hui-masonry-view' || e.classList?.contains('bubble-pop-up-container') || e.classList?.contains('element-preview')) { w.edge = e; break; }
      }
      if (w.cell) w.ro.observe(w.cell); if (w.edge) w.ro.observe(w.edge);
    }
    let l = 0; let r = 0;
    if (w.edge && w.cell?.offsetWidth) {
      const c = w.cell.getBoundingClientRect(); const e = w.edge.getBoundingClientRect(); const z = c.width / w.cell.offsetWidth || 1; const x = e.left + w.edge.clientLeft * z; // z: Pop-ups sind beim Öffnen kurz verkleinert
      const ok = (v) => { const n = Math.round(v / z); return n > 0 && n <= MAX ? n : 0; }; l = ok(c.left - x); r = ok(x + w.edge.clientWidth * z - c.right);
    }
    const k = `${l}/${r}`; if (k === w.k) return; w.k = k;
    el.style.marginInlineStart = l ? `${-l}px` : ''; el.style.marginInlineEnd = r ? `${-r}px` : ''; el.style.width = l || r ? `calc(100% + ${l + r}px)` : ''; el.style.overflowX = l || r ? 'clip' : ''; // Leuchteffekte sollen kein seitliches Scrollen auslösen
  };
  const stretch = (el, on) => {
    if (!on) { if (el._rhWide) { el._rhWide.ro.disconnect(); el._rhWide = null; ['margin-inline-start', 'margin-inline-end', 'width', 'overflow-x'].forEach((p) => el.style.removeProperty(p)); } return; }
    if (!el._rhWide) { el._rhWide = { ro: new ResizeObserver(() => fit(el)) }; el._rhWide.ro.observe(el); }
    if (el.isConnected) requestAnimationFrame(() => fit(el));
  };

  // ------------------------------------------------ Aussehen
  const conf = (el) => el._config || (el.localName === 'rasphome-dpad' ? el._c : null); // das Steuerkreuz nennt es anders
  const sheets = {};
  const paint = (el, c) => {
    const tag = el.localName; const spec = CARDS[tag]; if (!spec || !c) return;
    space(el, c); if (spec.only) { el._rhBg2 = c; el[SEEN] = c; return; }
    const clear = isClear(spec, c); const wide = tight(spec, c); const out = isWide(spec, c); const framed = byFrame(spec, c) != null; const nat = native(spec, c);
    ['rh-clear', 'rh-solid'].forEach((a) => el.removeAttribute(a)); // Reste der ersten Fassung
    // Nur eingreifen, wo die Karte von sich aus anders aussieht
    const bg = framed ? (clear && spec.css ? 'none' : null) : clear && !spec.def ? 'none' : !clear && spec.def ? 'glass' : null;
    const line = hasLine(spec, c); stretch(el, out); const pad = out ? spec.room ?? 12 : line ? (nat || wide || framed ? (wide ? 12 : 16) : null) : clear ? (wide ? (nat && !spec.edge ? null : 4) : nat || framed ? 16 : null) : wide ? 8 : null;
    const set = (a, v) => { if (v == null) el.removeAttribute(a); else if (el.getAttribute(a) !== String(v)) el.setAttribute(a, v); }; set('rh-bg', bg); set('rh-pad', pad); set('rh-line', line ? (nat || framed ? 'tall' : 'on') : null);
    if (!el.shadowRoot) { el._rhBg2 = null; el._rhTry = (el._rhTry || 0) + 1; if (el._rhTry < 20) setTimeout(() => { const k = conf(el); if (k && el[SEEN] !== k) paint(el, k); }, 60); return; } // Inhalt kommt erst noch
    inkRoot(el); if (bg == null && pad == null && !line) { el._rhBg2 = c; el[SEEN] = c; return; }
    el.style.setProperty('--rh-p', `${pad ?? 16}px`);
    if (line) { const l = lineOf(c, spec); el.style.setProperty('--rh-lw', `${l.width}px`); el.style.setProperty('--rh-lc', `color-mix(in srgb, ${cssColor(l.color)} ${l.opacity}%, transparent)`); }
    if (!sheets[tag]) { sheets[tag] = new CSSStyleSheet(); sheets[tag].replaceSync(`${C} ha-card, ${C} .bg { ${NONE} } :host([rh-bg=glass]) ha-card { ${GLASS} } ${spec.own ? '' : `${P} ha-card { padding-inline: var(--rh-p) !important; }`} ${spec.css || ''} ${L} ${spec.line || 'ha-card'} { ${LINE} } :host([rh-line=tall]) ha-card { padding-block: 14px !important; }`); }
    if (!el.shadowRoot.adoptedStyleSheets.includes(sheets[tag])) el.shadowRoot.adoptedStyleSheets = [...el.shadowRoot.adoptedStyleSheets, sheets[tag]];
    el._rhBg2 = c; el[SEEN] = c;
  };

  // ------------------------------------------------ Editor: vorhandener Editor plus zwei Schalter
  class Shell extends HTMLElement {
    connectedCallback() { this.style.display = 'block'; }
    set hass(h) { this._hass = h; if (this._in) this._in.hass = h; if (this._form) this._form.hass = h; this._trim(); }
    get hass() { return this._hass; }
    set lovelace(l) { this._ll = l; if (this._in) this._in.lovelace = l; }
    init(tag, inner) {
      this._spec = CARDS[tag]; this._in = inner; this.append(inner);
      inner.addEventListener('config-changed', (e) => { e.stopPropagation(); this._send(e.detail.config, {}); });
      new MutationObserver(() => this._trim()).observe(inner, { childList: true, subtree: true });
      return this;
    }
    _bare(c) { const n = { ...c }; delete n.transparent; delete n.wide; LK.forEach((k) => delete n[k]); SK.forEach((k) => delete n[k]); if (this._spec.frame) delete n.frame; return n; }
    setConfig(c) {
      this._c = c; const b = this._bare(c); const key = JSON.stringify(b);
      if (key !== this._key) { this._key = key; this._in.setConfig(b); }
      this._toggle();
    }
    // Neue Einstellungen aus dem Editor plus der Stand des Schalters. Gespeichert wird nur, was vom Standard abweicht.
    _send(conf, set) {
      const s = this._spec; const old = this._c; const n = this._bare(conf); const same = byFrame(s, n) === byFrame(s, old);
      const bg = set.bg ?? (same ? isClear(s, old) : null); if (bg != null && bg !== isClear(s, n)) { if (byFrame(s, n) != null) n.frame = !bg; else n.transparent = bg; }
      const wide = set.wide ?? (same ? old.wide : null); if (wide === true && !s.only) n.wide = true;
      SK.forEach((k) => { const v = Math.round(Number(set.space?.[k] ?? old[k]) || 0); if (v > 0) n[k] = Math.min(SPACE_MAX, v); });
      // Der Rahmen gilt nur für transparente Karten. Beim Ausschalten merkt sich der Editor die Werte, falls man es sich anders überlegt.
      const mem = { ...this._line }; LK.forEach((k) => { if (old[k] != null) mem[k] = old[k]; }); Object.assign(mem, set.line); this._line = mem;
      const on = !!(mem.border ?? lineDef(s));
      if (!s.only && isClear(s, n)) { if (on !== lineDef(s)) n.border = on; if (on) LK.forEach((k) => { if (k !== 'border' && mem[k] != null && (k === 'border_opacity' || JSON.stringify(mem[k]) !== JSON.stringify(LD[k]))) n[k] = mem[k]; }); }
      this._c = n; this._key = JSON.stringify(this._bare(n)); this._toggle();
      this.dispatchEvent(new CustomEvent('config-changed', { bubbles: true, composed: true, detail: { config: n } }));
    }
    async _toggle() {
      if (!this._form) {
        if (this._wait) return; this._wait = true; await customElements.whenDefined('ha-form');
        const f = document.createElement('ha-form'); 
        f.computeLabel = (x) => ({ bg: 'Hintergrund transparent', wide: 'Karte bis zum Rand', border: 'Rahmen anzeigen', border_width: 'Breite des Rahmens', border_color: 'Farbe des Rahmens', border_opacity: 'Deckkraft des Rahmens', space_top: 'Abstand oben', space_bottom: 'Abstand unten' })[x.name];
        f.computeHelper = (x) => ({ bg: (byFrame(this._spec, this._c || {}) == null && this._spec.hint) || 'Kein eigener Hintergrund und kein Schatten.', wide: 'Die Karte wird breiter und reicht bis an den Rand von Bildschirm oder Pop-up. Kacheln nebeneinander wachsen nur zur Außenseite.', border: 'Eine Linie um die Karte, damit sie sich vom Hintergrund abhebt.', border_opacity: 'Wenig ist dezent, 100 % ist die volle Farbe.', space_top: 'Platz zur Karte darüber, in Pixeln.', space_bottom: 'Platz zur Karte darunter, in Pixeln.' })[x.name];
        f.style.cssText = 'display:block;margin-top:24px'; f.addEventListener('value-changed', (e) => { e.stopPropagation(); const v = e.detail.value; if (!v || typeof v !== 'object') return; const set = {}; const cur = this._data(); const sp = {}; SK.forEach((k) => { if (v[k] != null && Number(v[k]) !== cur[k]) sp[k] = Number(v[k]); }); if (Object.keys(sp).length) set.space = sp; if (!this._spec.only) { if (!!v.bg !== isClear(this._spec, this._c)) set.bg = !!v.bg; if (!!v.wide !== isWide(this._spec, this._c)) set.wide = !!v.wide; } const line = {}; if (cur.bg && !this._spec.only) LK.forEach((k) => { if (v[k] != null && JSON.stringify(v[k]) !== JSON.stringify(cur[k])) line[k] = v[k]; }); if (Object.keys(line).length) set.line = line; if (Object.keys(set).length) this._send(this._c, set); }); // nicht mit f.data vergleichen, das ändert Home Assistant schon vorher
        f.hass = this._hass; this._form = f; this.append(f);
      }
      if (!this._c) return; const d = this._data(); const m = this._spec.only ? 'only' : d.bg ? (d.border ? 2 : 1) : 0;
      if (this._mode !== m) { this._mode = m; const sw = (name) => ({ name, selector: { boolean: {} } }); const num = (name, min, max, step, unit) => ({ name, selector: { number: { min, max, step, mode: 'slider', unit_of_measurement: unit } } }); const gaps = [num('space_top', 0, 64, 1, 'px'), num('space_bottom', 0, 64, 1, 'px')]; this._form.schema = m === 'only' ? gaps : [sw('bg'), ...(m ? [sw('border')] : []), ...(m === 2 ? [num('border_width', 0.5, 8, 0.5, 'px'), { name: 'border_color', selector: { color_rgb: {} } }, num('border_opacity', 5, 100, 1, '%')] : []), sw('wide'), ...gaps]; }
      this._form.data = d;
    }
    _data() { const c = this._c; const l = lineOf(c, this._spec); const bg = isClear(this._spec, c); const [space_top, space_bottom] = spaceOf(c); return { bg, wide: isWide(this._spec, c), border: bg && l.on, border_width: l.width, border_color: rgbOf(l.color), border_opacity: l.opacity, space_top, space_bottom }; }
    // Der alte Schalter „Als Karte hervorheben“ wäre doppelt
    _trim() {
      const f = this._spec?.frame && this._in.querySelector('ha-form'); if (!f?.schema || f._rhSchema === f.schema) return;
      const cut = (l) => l.filter((x) => x.name !== 'frame').map((x) => (Array.isArray(x.schema) ? { ...x, schema: cut(x.schema) } : x)); f._rhSchema = cut(f.schema); f.schema = f._rhSchema;
    }
  }
  // Eigener Name je Fassung: ein einmal vergebener Name lässt sich im Browser nicht erneuern, sonst bliebe der Editor auf dem Stand der ältesten Datei
  const FRAME = `rasphome-editor-frame-${VERSION.replace(/\./g, '-')}`; if (!customElements.get(FRAME)) customElements.define(FRAME, Shell);

  // ------------------------------------------------ An die Karten hängen
  // Die Haken rufen immer die neueste Fassung auf, auch wenn eine ältere Datei zuerst geladen wurde
  window.__rhBgNow = { paint, edit: (tag, el) => { let inner = el; while (/^rasphome-editor-(shell|frame)/.test(inner?.localName) && inner.localName !== FRAME && inner._in) inner = inner._in; return inner?.localName === FRAME ? inner : document.createElement(FRAME).init(tag, inner); } };
  const now = () => window.__rhBgNow;
  const wrapFn = (box, key, make) => { const d = box[key]; if (d?.value && !d.value._rh2) { const v = make(d.value); v._rh2 = true; box[key] = { ...d, value: v }; } };
  const wrapSet = (d) => { const set = function rhSet(v) { d.set.call(this, v); const k = conf(this); if (k && this._rhBg2 !== k) now().paint(this, k); }; set._rh2 = true; return { ...d, configurable: true, set }; };
  const makeCfg = (f) => function rhCfg(c) { const r = f.call(this, c); now().paint(this, conf(this) || c); return r; };
  const makeEd = (tag) => (f) => async function rhEd(...a) { return now().edit(tag, await f.apply(this, a)); };
  // Karten, die schon vor den Haken auf der Seite waren, sofort nachholen
  const catchUp = (root) => root.querySelectorAll('*').forEach((e) => { const k = CARDS[e.localName] && conf(e); if (k && e[SEEN] !== k) now().paint(e, k); if (e.shadowRoot) catchUp(e.shadowRoot); });
  let soon; const later = () => { clearTimeout(soon); soon = setTimeout(() => catchUp(document), 30); };
  const attach = () => { adopt(); Object.keys(CARDS).forEach((tag) => customElements.whenDefined(tag).then(() => {
    const cls = customElements.get(tag); const P = cls.prototype; const reg = window.__rhCards?.[tag];
    if (reg) { wrapFn(reg.impl[0], 'setConfig', makeCfg); const h = reg.impl[0].hass; if (h?.set && !h.set._rh2) reg.impl[0].hass = wrapSet(h); } else {
      if (!P.setConfig._rh2) { const v = makeCfg(P.setConfig); v._rh2 = true; P.setConfig = v; }
      let o = P; let h; while (o && !(h = Object.getOwnPropertyDescriptor(o, 'hass'))) o = Object.getPrototypeOf(o);
      if (h?.set && !h.set._rh2) Object.defineProperty(P, 'hass', wrapSet(h));
    }
later();
    // Als Zugriff statt als Wert: setzt eine andere Datei den Editor später noch einmal, bleiben die Schalter trotzdem dran
    const d = Object.getOwnPropertyDescriptor(cls, 'getConfigElement'); if (d?.get?._rhV === VERSION) return; const wrap = (f) => { if (!f || f._rh2) return f; const v = makeEd(tag)(f); v._rh2 = true; return v; };
    if (d?.configurable === false) { if (cls.getConfigElement && !cls.getConfigElement._rh2) { try { cls.getConfigElement = wrap(cls.getConfigElement); } catch (e) { /* bleibt ohne Schalter */ } } return; }
    let cur = wrap(cls.getConfigElement); const get = () => cur; get._rhV = VERSION; Object.defineProperty(cls, 'getConfigElement', { configurable: true, get, set: (f) => { cur = wrap(f); } });
  })); };
  attach();
  [300, 1500, 4500, 9000].forEach((t) => setTimeout(attach, t)); // falls eine Karte oder ihr Editor später nachgeladen wird
  console.info(`%c RASPHOME-HINTERGRUND %c ${VERSION} `, 'background:#7C9CFF;color:#14161c', '');
})();


