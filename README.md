# RaspHome Cards

Sammlung von 38 eigenen Dashboard-Karten für Home Assistant: animiert, für Handy und Wandbildschirm gedacht und vollständig über den Editor einstellbar. Oberfläche und Texte sind auf Deutsch.

*A collection of 38 animated dashboard cards for Home Assistant, each with a visual editor. The user interface is in German only.*

![Karten für Licht und Geräte](docs/geraete.png)

**Inhalt:** [Installation](#installation) · [Was alle Karten können](#was-alle-karten-können) · [Verbindungen](#verbindungen) · [Karten](#karten) · [Häufige Fragen](#häufige-fragen) · [Danke](#danke)

## Installation

1. Im Marketplace (früher HACS) dieses Repository als benutzerdefiniertes Repository hinzufügen, Typ **Dashboard**: `https://github.com/levin-hnzl/rasphome-cards`
2. **RaspHome Cards** herunterladen.
3. Die Seite neu laden. Alle Karten stehen unter „Karte hinzufügen“ und beginnen mit „RaspHome“.

Neue Versionen erscheinen als [Release](https://github.com/levin-hnzl/rasphome-cards/releases) und werden im Marketplace als Update angeboten.

<details>
<summary>Von Hand installieren</summary>

Den ganzen Ordner `dist` nach `config/www/rasphome-cards/` kopieren und nur diese eine Datei als Ressource (JavaScript-Modul) eintragen. Sie lädt die übrigen selbst.

```yaml
url: /local/rasphome-cards/rasphome-cards.js
type: module
```

</details>

Getestet mit Home Assistant 2026.12.

## Was alle Karten können

- **Editor** für jede Karte, YAML ist nicht nötig
- **Hintergrund transparent**, auf Wunsch mit **Rahmen** in eigener Breite und Farbe
- **Inhalt bis zum Rand**, zum Beispiel für Pop-ups
- **Abstand oben und unten** in Pixeln
- **Heller und dunkler Modus**
- **Animationen**, die sich je Karte abschalten lassen. Karten außerhalb des Bildes ruhen, und die Systemeinstellung „Bewegung reduzieren“ wird beachtet.

## Verbindungen

Die Karten wissen voneinander. Im Editor steht dafür der Abschnitt **Verbindungen**, dort lässt sich jede einzeln einstellen oder abschalten, auch für alle Karten auf einmal.

| Verbindung | Karte | Was passiert |
|---|---|---|
| Regen und Gewitter | Lüften | Warnt, wenn noch ein Fenster offen ist |
| Kinomodus | Lampe | Bietet an, das Licht beim Fernsehen zu dimmen und danach wieder heller zu machen |
| Losgehen zum Termin | Bahn – Abfahrten | Sagt, wann du losmusst. Dafür einen Kalender auswählen |
| Waschen | Waschmaschine | Zeigt nach Stromverbrauch und Preis, ob gerade ein guter Moment ist |
| Ruhiger beim Fernsehen | fast alle | Hält die Animationen an, solange der Fernseher läuft |
| Rechte aus RaspWard | alle zum Bedienen | Zeigt Schloss, PIN, Restzeit und „Fragen“. Braucht die Integration RaspWard |

## Karten

Vor jeden Typ gehört `custom:`, zum Beispiel `type: custom:rasphome-light`.

### Navigation

![Navigationsleiste](docs/navbar.png)

| Karte | Typ | Was sie macht |
|---|---|---|
| Navigationsleiste | `rasphome-navbar` | Leiste am unteren Rand mit eigenen Tasten, einem Menü „Mehr“ und Zählern, etwa für offene Fenster oder Updates. Tasten lassen sich je Benutzer oder nur für Admins zeigen. „Mehr“ kann alle Seiten der Seitenleiste übernehmen und lässt sich durch langes Drücken sortieren. Darüber erscheinen auf Wunsch Mini-Anzeigen für Fernseher, Timer oder Geräte, mehrere davon zum Durchwischen. |
| Chips | `rasphome-chips` | Reihe runder Knöpfe für Seiten, Pop-ups, Geräte und den Sprachassistenten, mit Farbverlauf, Zähler sowie einstellbarer Höhe und Breite. |

### Wetter

![Karten für das Wetter](docs/wetter.png)

| Karte | Typ | Was sie macht |
|---|---|---|
| Wetter | `rasphome-forecast` | Die nächsten Stunden als bewegter Himmel über einer Landschaft, die sich mit Tageszeit, Jahreszeit und Wetter ändert. Darunter Temperaturkurve und Regenwahrscheinlichkeit. |
| Wetterstation | `rasphome-outdoor` | Temperatur, Luftdruck mit Tendenz, Windrichtung und Böen, Regenmengen und Blitze einer eigenen Station. |
| Pollen | `rasphome-pollen` | Pollenflug für heute, morgen und übermorgen, nach Stärke sortiert. |
| Blitze | `rasphome-lightning` | Radar und **Landkarte** mit den Einschlägen der letzten Zeit. Die Farbe zeigt das Alter, ein neuer Blitz leuchtet auf, Antippen zeigt Uhrzeit und Entfernung. Dazu die Angabe, ob das Gewitter näher kommt oder abzieht. Radar und Landkarte lassen sich einzeln abschalten. |

### Licht, Geräte und Klima

Bild oben auf der Seite.

| Karte | Typ | Was sie macht |
|---|---|---|
| Lampe | `rasphome-light` | Helligkeit, Farbe und Farbton. Unter **Zeichnung** wählst du das Aussehen: Glühbirne, Wandlampe, LED-Streifen, Spots oder Lautsprecher. Bei der Wandlampe sind links und rechts getrennt steuerbar. |
| Farb-Presets | `rasphome-presets` | Sechs kleine Szenen von Warmweiß bis Party für eine oder mehrere Lampen. |
| Steckdose | `rasphome-socket` | Schaltet ein Gerät und zeigt den Strom fließen, als Kachel oder als große Ansicht mit Verlauf. Eigene Animationen gibt es unter anderem für Lampe, 3D-Drucker, Laptop, Akku, Fernseher und Lichterkette. |
| Zeitschaltuhr | `rasphome-schedule` | Zeiten durch Ziehen einstellen, auf Wunsch mit Sonnenuntergang oder mit Licht bei erkannter Person. |
| Waschmaschine | `rasphome-washer` | Trommel mit Restzeit, Programmwahl, Temperatur, Schleudern, Waschmittel und Favoriten für Home-Connect-Geräte. |
| Sensor | `rasphome-sensor` | Tür, Fenster, Schrank, Bewegung oder Präsenz als kleine Szene. |
| Lüften | `rasphome-vent` | Vergleicht die Feuchtigkeit drinnen und draußen und sagt, wann und wie lange sich Lüften lohnt. |
| Klima | `rasphome-climate` | Temperatur als Ring, Luftfeuchtigkeit als Wasserstand. |

### Energie und System

![Karten für Energie und System](docs/technik.png)

| Karte | Typ | Was sie macht |
|---|---|---|
| Stromverbrauch | `rasphome-power` | Der Strom fließt vom Zähler zu den Geräten eines Raums, mit Kosten pro Stunde. |
| Serverschrank | `rasphome-rack` | Verbrauch und Kosten eines Serverschranks mit blinkenden Geräten. |
| Strompreis | `rasphome-price` | Preis als Stromzähler, mit Tasten zum Ändern. |
| Wochenrückblick | `rasphome-week` | Strom, Temperatur, Regen, Wäsche, Termine und Aufgaben der Woche im Vergleich zur Woche davor. |
| Server | `rasphome-server` | Netzwerkverkehr nach echtem Tempo, dazu Temperatur, Prozessor, Speicher und Laufzeit. |
| Updates | `rasphome-updates` | Alle Updates mit Fortschritt, einzeln oder über ein eigenes Skript gemeinsam installieren. Auch als kleiner Hinweis nutzbar. |
| DNS-Schutz | `rasphome-dns` | Anfragen, blockierter Anteil und Schalter von AdGuard Home. |
| Batterien | `rasphome-battery` | Füllstände aller Geräte und welche Batterien du brauchst, auf Wunsch mit Einkaufsliste. |
| Claude-Nutzung | `rasphome-claude` | Sitzungs- und Wochenlimit eines Claude-Kontos als Ringe mit Verlauf. |

### Alltag, Fernseher und Bahn

![Karten für Alltag, Fernseher und Bahn](docs/alltag.png)

| Karte | Typ | Was sie macht |
|---|---|---|
| Kalender | `rasphome-calendar` | Mehrere Kalender als Liste, Monat, Woche oder Tag, dazu To-do-Listen. Termine und Serientermine lassen sich direkt anlegen. |
| Termine | `rasphome-events` | Countdown bis zum nächsten Termin, Geburtstag oder zu den Ferien. |
| Hinweise | `rasphome-hints` | Zeigt nur, was gerade wichtig ist: offene Fenster, laufende Wäsche, Timer, leere Batterien. Sonst ist die Karte unsichtbar. |
| Countdown | `rasphome-countdown` | Laufende Timer mit Restzeit. |
| Standort | `rasphome-duo` | Zwei Personen und ihre Entfernung, auf Wunsch mit Landkarte. |
| Fernbedienung | `rasphome-tv-remote` | Laufendes Programm mit Fortschritt, Steuerkreuz, Lautstärke und Sender für Android TV. |
| Steuerkreuz | `rasphome-dpad` | Nur das Steuerkreuz. Gedrückt halten wiederholt die Richtung. |
| App-Launcher | `rasphome-app-launcher` | Startet die Apps des Fernsehers. Reihenfolge durch langes Drücken ändern. |
| Fernseher | `rasphome-tv` | Aktivitäten einer Harmony-Fernbedienung mit Laufzeit. |
| Bahn – Abfahrten | `rh-bahn-departures` | Nächste Züge mit Verspätung, Gleis und der Angabe, wann du losgehen musst. Antippen zeigt Meldungen und Laufweg. |
| Bahn – Auslastung | `rh-bahn-occupancy` | Wie voll der Zug ist, wenn der Dienst dazu Daten liefert. |
| Bahn – Wetter | `rh-bahn-weather` | Das Wetter für den Weg zum Bahnhof. |

### Kameras und Wandbildschirm

| Karte | Typ | Was sie macht |
|---|---|---|
| Reolink | `rasphome-reolink` | Livebild mit Schwenken, Zoom, Positionen, Licht und Sirene. Welche Tasten es gibt, erkennt die Karte an der Kamera. |
| Kamera-Wechsel | `rasphome-camera-cycle` | Großes Kamerabild, das von selbst zur nächsten Kamera wechselt. |
| Vollbild-Raster | `rasphome-screen` | Füllt genau einen Bildschirm ohne Scrollen, für Tablets und Fernseher an der Wand. |

*Alle Daten, Namen und Orte auf den Bildern sind erfunden, auch die Landkarte im Blitz-Bild.*

## Diese Integrationen werden gebraucht

Die meisten Karten kommen mit normalen Entitäten aus. Nur diese brauchen etwas Bestimmtes:

| Karte | Integration |
|---|---|
| Blitze | [Blitzortung](https://github.com/mrk-its/homeassistant-blitzortung) |
| Pollen | [DWD Pollenflug](https://github.com/mampfes/hacs_dwd_pollenflug) |
| Batterien | [Battery Notes](https://github.com/andrew-codechimp/HA-Battery-Notes) für die Batterietypen |
| Bahn | [DB Infoscreen](https://github.com/FaserF/ha-db_infoscreen) |
| Waschmaschine | Home Connect |
| Fernbedienung, Steuerkreuz, App-Launcher | Android TV Remote |
| Fernseher | Logitech Harmony |
| DNS-Schutz | AdGuard Home |
| Reolink | Reolink |

## Häufige Fragen

**Die Landkarte der Blitze fehlt.** Sie erscheint erst, wenn es im eingestellten Zeitraum Blitze gab. In der Vorschau des Editors siehst du sie immer.

**Die Zeitschaltuhr schaltet nichts.** Die Karte stellt nur Helfer ein. Das Schalten übernimmt eine Automatisierung, die diese Helfer auswertet.

**Nach einem Update sieht alles aus wie vorher.** Seite neu laden, in der App unter „Einstellungen“ → „Companion App“ den Frontend-Cache leeren.

**Kann ich nur eine Karte installieren?** Nein, das Paket gibt es nur als Ganzes. Nicht benutzte Karten stören aber nicht.

## Danke

Diese Projekte waren Vorbild für einzelne Karten. Der Code hier ist eigenständig geschrieben, die Idee kommt von dort:

- **[navbar-card](https://github.com/joseluis9595/lovelace-navbar-card)** von joseluis9595: Vorbild für die Navigationsleiste
- **[Blitzortung Lightning Card](https://github.com/timmaurice/lovelace-blitzortung-lightning-card)** von timmaurice: Vorbild für die Blitzkarte mit Radar, Verlauf und Landkarte

Danke auch an die Entwickler der oben genannten Integrationen, an [Blitzortung.org](https://www.blitzortung.org) für die Blitzdaten und an alle, die Home Assistant möglich machen.

Dieses Projekt ist privat und gehört zu keinem der genannten Hersteller und Dienste. Fehler und Ideen gern als [Issue](https://github.com/levin-hnzl/rasphome-cards/issues).

## Lizenz

[MIT](LICENSE)
