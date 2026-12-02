/**
 * Avarma Fehlerdiagnose & Fehlerspeicher Custom Lovelace Card für Home Assistant
 * Dekodiert Fault State 0-3, Driver Board Fault Codes 0-2 und Historical Faults 0-7
 * im Klartext inkl. deutscher Ursachenhinweise und Quittieren-Button (4104).
 *
 * Installation:
 * 1. Nach /homeassistant/www/avarma-fehler-card.js kopieren.
 * 2. Ressource hinzufügen: /local/avarma-fehler-card.js (Typ: JavaScript-Modul)
 * 3. Karte einfügen:
 *      type: custom:avarma-fehler-card
 *      prefix: avarma
 */

const FAULT_0_BITS = {
  0: ["E01", "Außentemperatursensor (C02)", "Stecker/Kabel C02 prüfen, Widerstand messen"],
  1: ["E02", "Verdampfer-/Coil-Sensor (C00)", "Fühler am Außentauscher & Verkabelung prüfen"],
  2: ["E03", "Sauggassensor (C03)", "Fühler an Saugleitung & Klemme prüfen"],
  3: ["E04", "EVI-Eintrittssensor (C04)", "Sensor EVI-Einlass & Stecker prüfen"],
  4: ["E05", "EVI-Austrittssensor (C05)", "Sensor EVI-Auslass & Stecker prüfen"],
  5: ["E06", "Heißgassensor (C01)", "Druckgasfühler am Verdichter prüfen"],
  6: ["E07", "Warmwasser-Speichersensor (C09)", "Speicherfühler & Anschluss auf Platine prüfen"],
  7: ["E08", "Vorlauftemperatursensor (C08)", "Wasseraustritt-Fühler prüfen"],
  8: ["E09", "Rücklauftemperatursensor (C07)", "Wassereintritt-Fühler prüfen"],
  9: ["E10", "Kältemittel-Flüssigkeitssensor (C06)", "Fühler Flüssigkeitsleitung prüfen"],
  10: ["E11", "Hochdrucksensor-Fehler (C13)", "Druckgeber HD & 5V-Versorgung prüfen"],
  11: ["E12", "Niederdrucksensor-Fehler (C14)", "Druckgeber ND & Verkabelung prüfen"],
  12: ["E13", "Hochdruck-Schutzabschaltung", "Durchfluss, Luft im Heizkreis, Ventile & P53 prüfen"],
  13: ["E14", "Niederdruck-Schutzabschaltung", "Kältemittelmenge, Vereisung, Lüfter & EEV prüfen"],
  14: ["E15", "Wasserdurchflussfehler", "Umwälzpumpe C1, Schmutzfänger, Entlüftung & P61 prüfen"],
  15: ["E16", "Kommunikationsfehler", "RS485-Verbindung zwischen Bedienteil & Hauptplatine prüfen"],
};

const FAULT_1_BITS = {
  0: ["E17", "Heißgastemperatur zu hoch", "Kältemittelmangel, EEV-Stellung & P57 prüfen"],
  1: ["E18", "EEPROM-Parameterfehler", "Steuerplatine neu starten, ggf. Parameter prüfen"],
  2: ["E99", "Treiberplatine Kommunikationsfehler", "Kabel zwischen Hauptplatine & Inverter-Treiber prüfen"],
  3: ["E20", "IPM-Schutzabschaltung (Inverter)", "Siehe Treiber-Fehlercodes 0–2 unten"],
  4: ["E21", "Spannungsfehler (AC/DC)", "Netzspannung (C23) & Zuleitung prüfen"],
  5: ["E22", "Spreizung Vor-/Rücklauf zu groß", "Durchfluss (C10) zu gering, Pumpe C1 & Filter prüfen"],
  6: ["E23", "Warmwasser-Frostschutz 2× ausgelöst", "WW-Temperatur & Frostschutz-Einstellungen prüfen"],
  7: ["E24", "Heizkreis-Frostschutz 2× ausgelöst", "Heizkreis-Durchfluss, Pumpe & P25 prüfen"],
  8: ["E56", "Primärseitiger Überstromschutz", "Stromaufnahme (C21), Netzspannung & Verdichter prüfen"],
  9: ["E26", "T6-Temperatursensor (C25)", "Zusatzfühler T6 & Stecker prüfen"],
  10: ["E27", "Außentemperatur über Obergrenze", "Einsatzgrenze überschritten oder Sensor C02 verschoben"],
  11: ["E28", "Rücklauftemp. im Kühlbetrieb zu hoch", "Kühlkreis-Temperatur & Durchfluss prüfen"],
  12: ["E29", "Raumtemperatursensor (T2 / C26)", "Raumfühler & Anschluss prüfen"],
  13: ["E58", "T4 Außentemperatur zu niedrig", "Untere Einsatzgrenze erreicht"],
  15: ["E32", "Allgemeiner Systemschutz (Bit 15)", "Betriebsbedingungen & Handbuch prüfen"],
};

const FAULT_2_BITS = {
  3: ["E36", "Lüfter-Treiber Kommunikationsfehler", "Verbindung zum DC-Lüftertreiber prüfen"],
  6: ["E59", "Vor-/Rücklauf vertauscht oder 4-Wege-Ventil", "Sensorposition C07/C08 & 4-Wege-Ventil prüfen"],
  7: ["E40", "Vorlauftemp. im Kühlbetrieb zu niedrig", "Frostgefahr im Kühlbetrieb, Durchfluss prüfen"],
  11: ["E44", "1. DC-Lüftermotor Fehler", "Ventilator 1 auf Blockade/Kabel prüfen"],
  12: ["E45", "2. DC-Lüftermotor Fehler", "Ventilator 2 auf Blockade/Kabel prüfen"],
};

const FAULT_3_BITS = {
  1: ["E50", "Kondensator-Überhitzungsschutz", "Wärmeabnahme, Durchfluss & Pumpe C1 prüfen"],
  2: ["E51", "Hohe Kältemittelkonzentration (R290!)", "ACHTUNG: Gerät auf R290-Leckage prüfen, gut belüften!"],
};

const DRIVER_0_BITS = {
  0: ["E20-1", "IPM-Modul Fehler", "Inverter-Endstufe prüfen"],
  1: ["E20-5", "Kompressor-Antriebsfehler", "Verdichter-Anschluss & Wicklungen prüfen"],
  2: ["E20-320", "Kompressor-Überstrom", "Blockade / Hochdruck / Stromaufnahme prüfen"],
  5: ["E20-288", "IPM-Übertemperatur Abschaltung", "Kühlkörper / TIPM (C22) & Belüftung prüfen"],
  6: ["E20-384", "PFC-Fehler", "Leistungsfaktorkorrektur / Netzversorgung prüfen"],
  7: ["E20-32", "DC-Zwischenkreis Überspannung", "DC-Spannung (C24) & Netzspannung prüfen"],
  8: ["E20-16", "DC-Zwischenkreis Unterspannung", "Netzspannung & Versorgungsklemmen prüfen"],
  9: ["E20-264", "AC-Eingang Über-/Unterspannung", "Netzspannung (C23) prüfen"],
  10: ["E20-10", "AC-Eingang Überstrom-Abschaltung", "Stromaufnahme & Verdichterlast prüfen"],
  15: ["E20-257", "Kommunikation Treiber ↔ Hauptplatine", "Steuerleitung zur Inverter-Platine prüfen"],
};

const DRIVER_1_BITS = {
  0: ["E20-4", "Kompressorstrom Frequenzreduktion", "Selbstschutz aktiv (kein Stopp)"],
  2: ["E20-IPM", "IPM-Temperatur Frequenzreduktion", "Kühlung der Inverterplatine prüfen"],
  4: ["E20-AC", "AC-Strom Frequenzreduktion", "Selbstschutz bei hoher Stromaufnahme"],
};

const DRIVER_2_CODES = {
  1: "Beschleunigungs-Überstrom",
  2: "Abbrems-Überstrom",
  3: "Konstantlauf-Überstrom",
  4: "Beschleunigungs-Überspannung",
  5: "Abbrems-Überspannung",
  6: "Konstantlauf-Überspannung",
  8: "Synchronisationsfehler (Out of Sync)",
  9: "Phasenausfall",
  10: "IPM-Hardware-Schutzfehler",
  19: "Fehler in der Strommessschaltung",
};

// Klartext-Tabelle für Historical Faults 0..7 (Registerwert 1..106 -> E01..E106)
const CODE_LOOKUP = {};
for (const tbl of [FAULT_0_BITS, FAULT_1_BITS, FAULT_2_BITS, FAULT_3_BITS]) {
  for (const [code, title, hint] of Object.values(tbl)) {
    const num = parseInt(code.replace(/\D/g, ""), 10);
    if (!Number.isNaN(num)) CODE_LOOKUP[num] = [code, title, hint];
  }
}

class AvarmaFehlerCard extends HTMLElement {
  static getStubConfig() {
    return { prefix: "avarma" };
  }

  getGridOptions() {
    return { columns: 12, min_columns: 8, rows: 6, min_rows: 4 };
  }

  setConfig(config) {
    this._config = {
      prefix: "avarma",
      alt_prefix: "",
      entities: {},
      ...config,
    };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    if (this._hass) this._updateUI();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    this._updateUI();
  }

  getCardSize() {
    return 6;
  }

  _prefixes() {
    return [this._config.prefix, this._config.alt_prefix, "avarma"].filter(Boolean);
  }

  _get(key, domain, suffixes) {
    if (!this._hass) return { eid: null, raw: null, num: NaN };
    const suffs = Array.isArray(suffixes) ? suffixes : [suffixes];
    const states = this._hass.states || {};
    if (this._config.entities && this._config.entities[key]) {
      const eid = this._config.entities[key];
      const o = states[eid];
      return { eid, raw: o?.state ?? null, num: Number(o?.state) };
    }
    for (const p of this._prefixes()) {
      for (const s of suffs) {
        const eid = `${domain}.${p}_${s}`;
        if (eid in states) {
          const st = states[eid].state;
          if (st === "unavailable" || st === "unknown") return { eid, raw: null, num: NaN };
          return { eid, raw: st, num: Number(st) };
        }
      }
    }
    return { eid: null, raw: null, num: NaN };
  }

  _decodeBits(val, map, source) {
    const out = [];
    if (Number.isNaN(val) || val <= 0) return out;
    const iv = Math.trunc(val);
    for (const [bitStr, [code, title, hint]] of Object.entries(map)) {
      const bit = Number(bitStr);
      if ((iv & (1 << bit)) !== 0) {
        out.push({ code, title, hint, source });
      }
    }
    return out;
  }

  async _clearFaults() {
    if (!this._hass) return;
    const sw = this._get("fault_clear", "switch", "fault_clearing_switch");
    const btn = this.shadowRoot.getElementById("btn-clear");
    if (!sw.eid) return;
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Quittiere...";
    }
    try {
      await this._hass.callService("switch", "turn_on", { entity_id: sw.eid });
      setTimeout(async () => {
        if (this._hass) await this._hass.callService("switch", "turn_off", { entity_id: sw.eid });
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Fehler quittieren";
        }
      }, 1500);
    } catch {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Fehler quittieren";
      }
    }
  }

  _renderShell() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card {
          background: #0f1217;
          border: 1px solid #232a35;
          border-radius: 16px;
          padding: 16px 18px;
          color: #f1f5f9;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          box-sizing: border-box;
        }
        .head {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          padding-bottom: 12px;
          border-bottom: 1px solid #1e2530;
          margin-bottom: 14px;
        }
        .title { font-size: 19px; font-weight: 700; }
        .sub { font-size: 12px; color: #94a3b8; margin-top: 2px; }
        .head-right { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
        .status-pill {
          padding: 6px 13px;
          border-radius: 999px;
          font-size: 13px;
          font-weight: 700;
          border: 1.5px solid #22c55e;
          background: #132a1d;
          color: #4ade80;
        }
        .status-pill.err {
          border-color: #ef4444;
          background: #2e1215;
          color: #fca5a5;
        }
        .clear-btn {
          background: #2563eb;
          border: none;
          color: #fff;
          border-radius: 9px;
          padding: 7px 13px;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
        }
        .clear-btn:hover:not(:disabled) { background: #1d4ed8; }
        .clear-btn:disabled { opacity: 0.5; cursor: not-allowed; }

        .sec-title {
          font-size: 13.5px;
          font-weight: 700;
          color: #cbd5e1;
          margin: 12px 0 8px;
          text-transform: uppercase;
          letter-spacing: 0.03em;
        }
        .empty-ok {
          background: #132a1d;
          border: 1px solid #1e4d31;
          color: #4ade80;
          border-radius: 10px;
          padding: 12px 14px;
          font-size: 13.5px;
          font-weight: 600;
        }
        .fault-list { display: flex; flex-direction: column; gap: 8px; }
        .fault-item {
          background: #1b1215;
          border: 1px solid #7f1d1d;
          border-radius: 10px;
          padding: 10px 13px;
        }
        .fault-top { display: flex; align-items: center; gap: 9px; flex-wrap: wrap; }
        .f-code {
          background: #ef4444;
          color: #fff;
          font-size: 12px;
          font-weight: 800;
          padding: 2px 8px;
          border-radius: 6px;
        }
        .f-title { font-size: 14px; font-weight: 700; color: #fecaca; }
        .f-src { font-size: 11px; color: #94a3b8; margin-left: auto; }
        .f-hint { font-size: 12px; color: #cbd5e1; margin-top: 5px; }

        .hist-grid {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 8px;
        }
        @media (max-width: 720px) {
          .hist-grid { grid-template-columns: 1fr; }
        }
        .hist-item {
          background: #141922;
          border: 1px solid #232b38;
          border-radius: 9px;
          padding: 8px 11px;
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .hist-slot { font-size: 11px; color: #64748b; font-weight: 700; min-width: 24px; }
        .hist-code {
          font-size: 12px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 5px;
          background: #1e293b;
          color: #94a3b8;
        }
        .hist-code.active { background: #451a03; color: #fbbf24; border: 1px solid #92400e; }
        .hist-txt { font-size: 12.5px; color: #cbd5e1; }
      </style>
      <ha-card>
        <div class="head">
          <div>
            <div class="title">Avarma Fehlerdiagnose &amp; Fehlerspeicher</div>
            <div class="sub">Klartext-Dekodierung für Fault State 0–3, Treiberplatine 0–2 &amp; Historie 0–7</div>
          </div>
          <div class="head-right">
            <span id="status-pill" class="status-pill">● Keine Fehler</span>
            <button id="btn-clear" class="clear-btn">Fehler quittieren</button>
          </div>
        </div>

        <div class="sec-title">Aktive Fehler</div>
        <div id="active-box"></div>

        <div class="sec-title" style="margin-top:16px">Fehlerspeicher (letzte 8 Einträge)</div>
        <div id="hist-box" class="hist-grid"></div>
      </ha-card>
    `;

    this.shadowRoot.getElementById("btn-clear").addEventListener("click", () => this._clearFaults());
  }

  _updateUI() {
    if (!this._hass || !this.shadowRoot) return;
    const f0 = this._get("f0", "sensor", "fault_state_0");
    const f1 = this._get("f1", "sensor", "fault_state_1");
    const f2 = this._get("f2", "sensor", "fault_state_2");
    const f3 = this._get("f3", "sensor", "fault_state_3");
    const d0 = this._get("d0", "sensor", "driver_board_fault_codes_0");
    const d1 = this._get("d1", "sensor", "driver_board_fault_codes_1");
    const d2 = this._get("d2", "sensor", "driver_board_fault_codes_2");

    const active = [
      ...this._decodeBits(f0.num, FAULT_0_BITS, "Fault 0"),
      ...this._decodeBits(f1.num, FAULT_1_BITS, "Fault 1"),
      ...this._decodeBits(f2.num, FAULT_2_BITS, "Fault 2"),
      ...this._decodeBits(f3.num, FAULT_3_BITS, "Fault 3"),
      ...this._decodeBits(d0.num, DRIVER_0_BITS, "Treiber 0"),
      ...this._decodeBits(d1.num, DRIVER_1_BITS, "Treiber 1"),
    ];
    if (!Number.isNaN(d2.num) && d2.num > 0) {
      const codeNum = Math.trunc(d2.num);
      active.push({
        code: `DRV-${codeNum}`,
        title: DRIVER_2_CODES[codeNum] || `Treiber-Schutzcode ${codeNum}`,
        hint: "Inverter-Selbstschutz / Treiberplatine prüfen",
        source: "Treiber 2",
      });
    }

    const pill = this.shadowRoot.getElementById("status-pill");
    const activeBox = this.shadowRoot.getElementById("active-box");
    if (pill) {
      pill.classList.toggle("err", active.length > 0);
      pill.textContent = active.length > 0 ? `▲ ${active.length} aktive(r) Fehler` : "● Keine aktiven Fehler";
    }
    if (activeBox) {
      if (active.length === 0) {
        activeBox.innerHTML = `<div class="empty-ok">✓ Alle Systeme störungsfrei – keine aktiven Fehler gemeldet.</div>`;
      } else {
        activeBox.innerHTML = `<div class="fault-list">${active
          .map(
            (f) => `
          <div class="fault-item">
            <div class="fault-top">
              <span class="f-code">${f.code}</span>
              <span class="f-title">${f.title}</span>
              <span class="f-src">${f.source}</span>
            </div>
            <div class="f-hint">Prüfen: ${f.hint}</div>
          </div>`
          )
          .join("")}</div>`;
      }
    }

    // Fehlerspeicher 0..7
    const histBox = this.shadowRoot.getElementById("hist-box");
    if (histBox) {
      let html = "";
      for (let i = 0; i < 8; i++) {
        const h = this._get(`h${i}`, "sensor", `historical_fault_${i}`);
        const num = Number.isNaN(h.num) ? 0 : Math.trunc(h.num);
        if (num > 0) {
          const info = CODE_LOOKUP[num] || [`E${String(num).padStart(2, "0")}`, `Fehlercode E${num}`, ""];
          html += `
            <div class="hist-item" title="${info[2]}">
              <span class="hist-slot">#${i + 1}</span>
              <span class="hist-code active">${info[0]}</span>
              <span class="hist-txt">${info[1]}</span>
            </div>`;
        } else {
          html += `
            <div class="hist-item">
              <span class="hist-slot">#${i + 1}</span>
              <span class="hist-code">--</span>
              <span class="hist-txt" style="color:#64748b">Kein Eintrag</span>
            </div>`;
        }
      }
      histBox.innerHTML = html;
    }
  }
}

customElements.define("avarma-fehler-card", AvarmaFehlerCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "avarma-fehler-card",
  name: "Avarma Fehlerdiagnose",
  description: "Klartext-Fehlercodes & Fehlerspeicher der Avarma Wärmepumpe",
});
