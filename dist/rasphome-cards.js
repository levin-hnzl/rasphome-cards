// RaspHome Cards – Sammlung eigener Dashboard-Karten für Home Assistant
// https://github.com/levin-hnzl/rasphome-cards
// Nur diese Datei gehört in die Ressourcen, sie lädt alle anderen aus demselben Ordner.
const VERSION = '1.2.0';
const FILES = [
  'rasphome-background', 'rasphome-motion', 'rasphome-editors', 'rasphome-app-launcher',
  'rasphome-around', 'rasphome-battery', 'rasphome-calendar', 'rasphome-chips',
  'rasphome-claude', 'rasphome-climate', 'rasphome-daily', 'rasphome-energy',
  'rasphome-kiosk', 'rasphome-light', 'rasphome-link', 'rasphome-navbar', 'rasphome-remote',
  'rasphome-reolink', 'rasphome-scenes', 'rasphome-schedule', 'rasphome-socket',
  'rasphome-status', 'rasphome-tv-remote', 'rasphome-updates', 'rasphome-vent',
  'rasphome-washer', 'rasphome-week', 'rh-bahn-core',
];
// Einzeln geladen: Fehlt oder scheitert eine Datei, laufen die anderen Karten trotzdem.
// Die Version an der Adresse sorgt dafür, dass der Browser nach einem Update nichts Altes zeigt.
const load = (name) => import(new URL(`./${name}.js?v=${VERSION}`, import.meta.url).href)
  .catch((e) => console.error(`[rasphome-cards] ${name}.js konnte nicht geladen werden`, e));

if (!window.__rhCardsPackage) {
  window.__rhCardsPackage = VERSION;
  FILES.forEach(load);
  console.info(`%c RASPHOME-CARDS %c ${VERSION} `, 'background:#7C9CFF;color:#14161c', '');
}
