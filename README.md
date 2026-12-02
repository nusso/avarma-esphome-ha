# Hofman Energy Avarma Wärmepumpe – ESPHome Modbus & Home Assistant Dashboard

> [!IMPORTANT]
> **Wichtiger Hinweis zur Kompatibilität:** Diese Integration (Modbus-Register, Parameter `P00`–`P136` und Dashboard-Karten) wurde speziell für die **Version 3 der Hofman Energy Avarma Wärmepumpen** entwickelt und getestet. Andere Hardware-/Firmware-Versionen können abweichende Modbus-Register verwenden!

Vollständige Integration für **Hofman Energy Avarma** Luft-Wasser-Monoblock-Wärmepumpen (R290) über einen **ESP32 mit RS485/Modbus-RTU** in **ESPHome** und **Home Assistant** – inklusive **6 maßgeschneiderter Home-Assistant-Karten** und einem **Energie-/COP-Statistik-Package**:

1. **Touch-Display-Bedienkarte** (`avarma-display-card.js`) – Digitaler 1:1-Nachbau des originalen Avarma-Bediendisplays mit Ein/Aus, Moduswahl, direkter `+/−`-Sollwertverstellung für Heizen/Kühlen/Warmwasser, Status-Icons, Heizstab/Zwangsabtauen & Fehler-Quittierung.
2. **Kältekreis-Schaubild** (`avarma-kaeltekreis-card.js`) – Live-Visualisierung aller Temperaturen, Drücke, Kompressor- und Pumpenwerte, animierter Symbole sowie aller 9 Ausgangs-Statusanzeigen.
3. **Abtau-Monitor** (`avarma-abtaukontrolle-card.js`) – Live-Ampel für alle 6 Eintrittsbedingungen, Austrittsbedingungen/Schutzgrenzen, aktive Abtau-Parameter und ein integrierter 3-Stunden-Vereisungsverlauf.
4. **Energie, COP & Takte** (`avarma-energie-card.js` + `ha_packages/avarma_statistik.yaml`) – Live-COP, Tages-/Monats-/Jahres-Bilanz (Wärme, Strom, COP/JAZ, Starts, Abtauungen, Laufzeit, Ø Taktlänge) mit optionalem externen Stromzähler (z. B. Shelly) oder automatischem Fallback auf `C23 × C21`.
5. **Fehlerdiagnose & Fehlerspeicher** (`avarma-fehler-card.js`) – Klartext-Dekodierung für `Fault State 0–3`, Treiberplatine `0–2` und `Historical Fault 0–7` inkl. deutscher Prüftipps & Quittieren-Button.
6. **Parameter-Tabelle P00–P136** (`avarma-parameter-card.js`) – Durchsuch- und filterbare Übersicht aller 133 Engineering-Parameter mit deutscher Beschreibung, Wertebereich und integriertem Schreibschutz-Schalter.

---

## Screenshots

### Touch-Display (Allgemeine Bedienung)
![Touch-Display](docs/Avarma_Display.png)

### Kältekreis-Schaubild
![Kältekreis-Schaubild](docs/Avarma_Kaeltekreislauf.png)

### Abtau-Monitor & Vereisungsverlauf
![Abtau-Monitor](docs/Avarma_Abtaumonitor.png)

### Parameter-Tabelle (P00–P136) mit Schreibschutz
![Parameter-Tabelle](docs/Avarma_Parameter.png)

---

## Projektstruktur

```text
├── hacs.json                         # HACS-Manifest für 1-Klick-Installation der 6 Dashboard-Karten
├── avarma-cards.js                   # HACS-Bundle (enthält alle 6 Karten in einer Datei)
├── esphome/
│   ├── avarma_komplett.yaml          # Vollständiges Monitoring + Basissteuerung (P00–P136 Read-Only)
│   ├── avarma_komplett_rw.yaml       # Wie oben, zusätzlich P00–P136 schreibbar (mit 5-min-Schreibschutz & P87 Read-Only)
│   └── secrets.yaml.example          # Vorlage für WLAN- & Fallback-Passwörter
├── ha_packages/
│   └── avarma_statistik.yaml         # Optionales HA-Package für Energie-, COP- & Takt-Statistiken (Tag/Monat/Jahr)
├── www/
│   ├── avarma-display-card.js        # Einzeldatei: Touch-Display (1:1 Nachbau)
│   ├── avarma-kaeltekreis-card.js    # Einzeldatei: Kältekreis-Schaubild
│   ├── avarma-abtaukontrolle-card.js # Einzeldatei: Abtau-Monitor + Verlauf
│   ├── avarma-energie-card.js        # Einzeldatei: Energie, COP & Takte
│   ├── avarma-fehler-card.js         # Einzeldatei: Fehlerdiagnose & Fehlerspeicher
│   └── avarma-parameter-card.js      # Einzeldatei: Parameter-Tabelle P00–P136
└── docs/                             # Screenshots & Verkabelungsplan
```

---

## Hardware & Verkabelung

![ESP32 Modbus RS485 Verkabelung](docs/ESP32_Modbus.jpeg)

### Benötigte Hardware
- **Mikrocontroller:** ESP32 DevKit (`ESP-WROOM-32` / `esp32dev`, Stromversorgung über USB 5 V)
- **RS485-Adapter:** 3,3 V kompatibler RS485-zu-TTL-Wandler mit automatischer Flussrichtungskontrolle (Auto-Direction, z. B. XY-017 / XY-485 – kein separater DE/RE-Pin nötig)
- **Verbindungskabel:** 4 Jumper-Kabel (ESP32 ↔ RS485) + 2-adrige geschirmte Leitung zur Wärmepumpe (z. B. JY(St)Y / Klingeldraht)

### Anschlussplan (`9600 bps`, `8N1`, Slave-Adresse `1`)

| ESP32 (`esp32dev`) | RS485-Adapter | Hinweis |
|---|---|---|
| `3.3V` (rot) | `VCC` | 3,3 V Versorgung |
| `GND` (schwarz) | `GND` | Gemeinsame Masse |
| `GPIO17` (`TX2`, gelb) | `TXD` | *(bei manchen Modulen gekreuzt an `RXD`)* |
| `GPIO16` (`RX2`, gelb) | `RXD` | *(bei manchen Modulen gekreuzt an `TXD`)* |

| RS485-Adapter | Hofman Avarma Wärmepumpe |
|---|---|
| `A+` | **Klemme 11 (A)** |
| `B+` / `B-` | **Klemme 12 (B)** |

*(Hinweis: Falls im ESPHome-Log keine Antworten ankommen, testweise `TXD`/`RXD` am Adapter oder `A`/`B` an der Klemme tauschen.)*

---

## 1. ESPHome einrichten

1. Kopiere `esphome/secrets.yaml.example` nach `secrets.yaml` und trage deine WLAN-Zugangsdaten ein.
2. Wähle die passende Konfiguration:
   - **`esphome/avarma_komplett.yaml`:** Sicherer Standard – alle Live-Sensoren (`0x1100`), Zähler & historische Fehler (`0x1200`), Smart Grid (`0x1300`), berechnete **Spreizung** & **Wärmeleistung** sowie Basis-Steuerung (`0x1000`). Die 133 Engineering-Parameter `P00`–`P136` sind **nur lesend**.
   - **`esphome/avarma_komplett_rw.yaml`:** Macht `P00`–`P136` zusätzlich als `number:`-Entities **schreibbar**, abgesichert über einen **ESP32-Schreibschutz-Schalter** (`P-Parameter Schreiben entsperren`), der nach jedem Neustart AUS ist und sich nach **5 Minuten automatisch wieder sperrt**. **`P87` (Werksreset)** bleibt aus Sicherheitsgründen fest **Read-Only**.
3. Optional ganz oben unter `substitutions:` den gewünschten Gerätenamen anpassen (Standard: `avarma`).
4. Kompilieren und per USB oder OTA auf den ESP32 flashen (getestet mit ESPHome `2026.9+` / `2026.11.1`).

---

## 2. Home Assistant Dashboard-Karten einbinden

### HACS-Installation (empfohlen)

Über **HACS** werden alle 6 Karten über das Bundle `avarma-cards.js` in einem Schritt installiert und automatisch als Ressource registriert:

1. Öffne **HACS** in Home Assistant.
2. Klicke oben rechts auf **⋮ → Benutzerdefinierte Repositories**.
3. Trage als Repository **`https://github.com/nusso/avarma-esphome-ha`** ein und wähle als Typ **`Dashboard`** (in älteren HACS-Versionen: `Lovelace`) → **Hinzufügen**.
4. Suche in HACS nach **`Avarma Heatpump Cards`** und klicke auf **Herunterladen**.
5. Lade den Browser einmal hart neu (`Cmd+Shift+R` / `Strg+F5`) – alle 6 Karten stehen sofort im Dashboard bereit.

### Manuelle Installation (ohne HACS)

1. Kopiere die gewünschten `.js`-Dateien aus `www/` in deinen Home-Assistant-Ordner `/homeassistant/www/` (früher `/config/www/`). Falls der Ordner `www` neu angelegt wurde, Home Assistant einmal neu starten.
2. Registriere jede hochgeladene Datei unter **Einstellungen → Dashboards → ⋮ (oben rechts) → Ressourcen → Ressource hinzufügen** als Typ **`JavaScript-Modul`**:
   - `/local/avarma-display-card.js`
   - `/local/avarma-kaeltekreis-card.js`
   - `/local/avarma-abtaukontrolle-card.js`
   - `/local/avarma-energie-card.js`
   - `/local/avarma-fehler-card.js`
   - `/local/avarma-parameter-card.js`
3. Lade den Browser-Cache einmal hart neu (`Cmd+Shift+R` / `Strg+F5`).

### Karten auf dem Dashboard anlegen
Am besten jeweils als eigenen Tab mit Ansichtstyp **`Panel (1 Karte)`** (oder in einem breiten Abschnitt):

**Touch-Display (Allgemeine Bedienung):**
```yaml
type: custom:avarma-display-card
prefix: avarma
```

**Kältekreis-Schaubild:**
```yaml
type: custom:avarma-kaeltekreis-card
prefix: avarma
```

**Abtau-Monitor:**
```yaml
type: custom:avarma-abtaukontrolle-card
prefix: avarma
hours: 3
```

**Energie, COP & Takte:**
```yaml
type: custom:avarma-energie-card
prefix: avarma
hours: 6
# Optional: externer Stromzähler (z. B. Shelly), sonst automatisch C23 × C21
# power_entity: sensor.shelly_wp_power
```

**Fehlerdiagnose & Fehlerspeicher:**
```yaml
type: custom:avarma-fehler-card
prefix: avarma
```

**Parameter-Tabelle (P00–P136):**
```yaml
type: custom:avarma-parameter-card
prefix: avarma
```

*(Falls dein Gerät in Home Assistant einen anderen Präfix hat, trage diesen einfach bei `prefix:` – und optional einen zweiten bei `alt_prefix:` – ein.)*

---

## 3. Optional: Energie-, COP- & Takt-Statistiken (Tag / Monat / Jahr)

1. Kopiere `ha_packages/avarma_statistik.yaml` nach `/homeassistant/packages/avarma_statistik.yaml`.
2. Ergänze in `/homeassistant/configuration.yaml`:
   ```yaml
   homeassistant:
     packages: !include_dir_named packages
   ```
3. Starte Home Assistant neu. Unter **Einstellungen → Geräte & Dienste → Helfer** kannst du anschließend optional einen **externen Stromzähler** (z. B. Shelly – `W` und `kW` werden automatisch erkannt) eintragen. Bleibt das Feld leer, wird automatisch mit `C23 × C21 × 0,95` gerechnet.

---

## Sicherheit & Haftungsausschluss

- Die Nutzung dieser Konfigurationen und Karten erfolgt **auf eigene Gefahr**.
- Falsche Werte in den Engineering-Parametern (`P00`–`P136`) können den Betrieb der Wärmepumpe beeinträchtigen oder zu Schäden führen. Ändere Parameter nur gezielt und niemals zyklisch per Automation (EEPROM-Schreibzyklen).
- Prüfe nach der ersten Inbetriebnahme die Skalierung von Durchfluss (`C10`) sowie Hoch-/Niederdruck (`C13`/`C14`) gegen die Anzeige am Display deiner Wärmepumpe.

## Contributors

<table>
  <tr>
    <td align="center" width="180">
      <a href="https://github.com/nusso">
        <img src="https://github.com/nusso.png?size=64" width="64" height="64" style="border-radius:50%" alt="nusso" /><br />
        <b>nusso</b>
      </a><br />
      <sub>Projektidee, Hardware &amp; Live-Tests</sub>
    </td>
    <td align="center" width="180">
      <img src="docs/logo_antigravity.svg" width="64" height="64" alt="Antigravity" /><br />
      <b>Antigravity</b><br />
      <sub>Entwicklung, ESPHome &amp; HA-Karten</sub>
    </td>
    <td align="center" width="180">
      <img src="docs/logo_gemini.svg" width="64" height="64" alt="Gemini" /><br />
      <b>Gemini</b><br />
      <sub>KI-Unterstützung &amp; Dokumentation</sub>
    </td>
  </tr>
</table>

## Lizenz

Veröffentlicht unter der [MIT-Lizenz](LICENSE).
