# RaspHome Cards

Sammlung eigener Dashboard-Karten für Home Assistant, mit Animationen und einem Editor für jede Karte. Oberfläche und Texte sind auf Deutsch.

*A collection of animated dashboard cards for Home Assistant. The user interface is in German only.*

![Einige der Karten](docs/karten.png)

## Installation

1. Im Marketplace (früher HACS) dieses Repository als benutzerdefiniertes Repository hinzufügen, Typ **Dashboard**: `https://github.com/levin-hnzl/rasphome-cards`
2. **RaspHome Cards** herunterladen.
3. Die Seite neu laden. Alle Karten stehen danach unter „Karte hinzufügen“ und beginnen mit „RaspHome“.

Von Hand: Den ganzen Ordner `dist` nach `config/www/rasphome-cards/` kopieren und nur `/local/rasphome-cards/rasphome-cards.js` als Ressource (JavaScript-Modul) eintragen. Diese Datei lädt die übrigen.

Getestet mit Home Assistant 2026.12.

## Karten

| Bereich | Karte | `type: custom:` |
|---|---|---|
| Navigation | Navigationsleiste | `rasphome-navbar` |
| | Chips | `rasphome-chips` |
| Wetter | Wettervorhersage | `rasphome-forecast` |
| | Wetterstation | `rasphome-outdoor` |
| | Pollenflug (DWD) | `rasphome-pollen` |
| | Blitze | `rasphome-lightning` |
| Klima | Temperatur und Feuchtigkeit | `rasphome-climate` |
| | Lüften | `rasphome-vent` |
| Licht und Geräte | Lampe | `rasphome-light` |
| | Farb-Presets | `rasphome-presets` |
| | Steckdose | `rasphome-socket` |
| | Zeitschaltuhr | `rasphome-schedule` |
| | Waschmaschine (Home Connect) | `rasphome-washer` |
| | Sensor | `rasphome-sensor` |
| | Batterien (Battery Notes) | `rasphome-battery` |
| Energie | Stromverbrauch eines Raums | `rasphome-power` |
| | Serverschrank | `rasphome-rack` |
| | Strompreis | `rasphome-price` |
| Fernseher | Fernbedienung | `rasphome-tv-remote` |
| | Steuerkreuz | `rasphome-dpad` |
| | App-Launcher (Android TV Remote) | `rasphome-app-launcher` |
| | Fernseher (Harmony) | `rasphome-tv` |
| Alltag | Kalender und To-dos | `rasphome-calendar` |
| | Nächster Termin | `rasphome-events` |
| | Hinweise | `rasphome-hints` |
| | Countdown | `rasphome-countdown` |
| | Wochenrückblick | `rasphome-week` |
| | Standort zweier Personen | `rasphome-duo` |
| Bahn (DB Infoscreen) | Abfahrten | `rh-bahn-departures` |
| | Auslastung | `rh-bahn-occupancy` |
| | Wetter für den Weg | `rh-bahn-weather` |
| Kameras | Reolink | `rasphome-reolink` |
| | Kamera-Wechsel | `rasphome-camera-cycle` |
| System | Server | `rasphome-server` |
| | Updates | `rasphome-updates` |
| | DNS-Schutz (AdGuard Home) | `rasphome-dns` |
| | Claude-Nutzung | `rasphome-claude` |
| Wandbildschirm | Vollbild-Raster | `rasphome-screen` |

Alle Einstellungen gibt es im Editor. Jede Karte kennt außerdem:

- **Hintergrund transparent** und dazu ein **Rahmen** mit einstellbarer Breite und Farbe
- **Inhalt bis zum Rand**
- **Abstand oben und unten** in Pixeln

## Gut zu wissen

- Manche Karten brauchen eine bestimmte Integration, sie steht in der Tabelle in Klammern.
- Die Zeitschaltuhr stellt nur Helfer ein. Das Schalten übernimmt eine eigene Automatisierung.
- Dieses Projekt gehört nicht zu den genannten Herstellern und Diensten.

## Lizenz

[MIT](LICENSE)
