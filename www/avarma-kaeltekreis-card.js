/**
 * Avarma Kältekreis Custom Lovelace Card für Home Assistant
 *
 * Installation:
 * 1. Diese Datei nach /homeassistant/www/avarma-kaeltekreis-card.js kopieren.
 * 2. In Home Assistant: Einstellungen -> Dashboards -> (⋮) -> Ressourcen -> Hinzufügen:
 *      URL: /local/avarma-kaeltekreis-card.js
 *      Typ: JavaScript-Modul
 * 3. Auf dem Dashboard eine manuelle Karte hinzufügen:
 *      type: custom:avarma-kaeltekreis-card
 *      prefix: avarma
 */

class AvarmaKaeltekreisCard extends HTMLElement {
  static getStubConfig() {
    return { prefix: "avarma" };
  }

  getGridOptions() {
    return {
      columns: 24,
      min_columns: 12,
      rows: 7,
      min_rows: 5,
    };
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
    if (this._hass) {
      this._updateValues();
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    this._updateValues();
  }

  getCardSize() {
    return 6;
  }

  _resolveEntityId(key, domain, suffixes) {
    if (this._config.entities && this._config.entities[key]) {
      return this._config.entities[key];
    }
    const list = Array.isArray(suffixes) ? suffixes : [suffixes];
    const prefixes = [this._config.prefix, this._config.alt_prefix].filter(Boolean);
    for (const p of prefixes) {
      for (const s of list) {
        const eid = `${domain}.${p}_${s}`;
        if (this._hass && this._hass.states && eid in this._hass.states) {
          return eid;
        }
      }
    }
    return `${domain}.${this._config.prefix}_${list[0]}`;
  }

  _getState(key, domain, suffixes) {
    if (!this._hass) return null;
    const eid = this._resolveEntityId(key, domain, suffixes);
    const obj = this._hass.states[eid];
    if (!obj || obj.state === "unavailable" || obj.state === "unknown") {
      return { eid, raw: null, num: NaN };
    }
    const num = Number(obj.state);
    return { eid, raw: obj.state, num };
  }

  _fmtNum(stateObj, decimals, unit) {
    if (!stateObj || stateObj.raw === null || Number.isNaN(stateObj.num)) {
      return `-- ${unit}`.trim();
    }
    const formatted = stateObj.num.toFixed(decimals).replace(".", ",");
    return unit ? `${formatted} ${unit}` : formatted;
  }

  _openMoreInfo(eid) {
    if (!eid) return;
    const ev = new CustomEvent("hass-more-info", {
      bubbles: true,
      composed: true,
      detail: { entityId: eid },
    });
    this.dispatchEvent(ev);
  }

  _setText(id, text, eid) {
    const el = this.shadowRoot.getElementById(id);
    if (!el) return;
    el.textContent = text;
    if (eid) {
      el.dataset.eid = eid;
      el.style.cursor = "pointer";
    }
  }

  _setBool(id, stateObj) {
    const el = this.shadowRoot.getElementById(id);
    if (!el) return;
    if (!stateObj || stateObj.raw === null) {
      el.textContent = "--";
      el.setAttribute("fill", "#8b949e");
      return;
    }
    const on = stateObj.raw === "on";
    el.textContent = on ? "Ein" : "Aus";
    el.setAttribute("fill", on ? "#22c55e" : "#ef4444");
    el.dataset.eid = stateObj.eid;
    el.style.cursor = "pointer";
  }

  _renderShell() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
        }
        ha-card {
          background: #0d0f12;
          border-radius: 16px;
          overflow: hidden;
          padding: 8px;
          box-sizing: border-box;
        }
        svg {
          width: 100%;
          height: auto;
          display: block;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          user-select: none;
        }
        .val {
          fill: #f3f4f6;
          font-weight: 600;
        }
        .lbl {
          fill: #cbd5e1;
          font-weight: 500;
        }
        .muted {
          fill: #94a3b8;
        }
        .pill-txt {
          fill: #ffffff;
          font-weight: 600;
          font-size: 13px;
        }
        .status-lbl {
          fill: #cbd5e1;
          font-size: 12.5px;
        }
        .status-val {
          font-size: 12.5px;
          font-weight: 700;
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        .spinning {
          animation: spin 2s linear infinite;
          transform-box: fill-box;
          transform-origin: center;
        }
        .spinning-slow {
          animation: spin 3.2s linear infinite;
          transform-box: fill-box;
          transform-origin: center;
        }
      </style>
      <ha-card>
        <svg viewBox="0 0 920 515" xmlns="http://www.w3.org/2000/svg">
          <!-- ===== ROHRLEITUNGEN ===== -->
          <!-- Orange: Sauggas (Verdampfer -> 4-Wege-Ventil -> Sammler -> Verdichter) -->
          <path d="M 188 150 L 245 150 L 245 48 L 456 48 L 456 105"
                fill="none" stroke="#f59e0b" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M 476 105 L 476 24 L 348 24 L 348 238"
                fill="none" stroke="#f59e0b" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M 384 238 L 384 196 L 424 196 L 424 228"
                fill="none" stroke="#f59e0b" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M 436 250 L 454 250"
                fill="none" stroke="#f59e0b" stroke-width="5" stroke-linecap="round"/>

          <!-- Rot: Heißgas (Verdichter -> 4-Wege-Ventil -> Plattenwärmetauscher) -->
          <path d="M 488 202 L 488 134"
                fill="none" stroke="#ef4444" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M 500 105 L 500 48 L 635 48 L 635 130 L 688 130"
                fill="none" stroke="#ef4444" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>

          <!-- Grün: Flüssigkeitsleitung (Plattenwärmetauscher -> Sammler -> EEV) -->
          <path d="M 688 308 L 578 308"
                fill="none" stroke="#84cc16" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M 642 308 L 642 266"
                fill="none" stroke="#84cc16" stroke-width="6" stroke-linecap="round"/>

          <!-- Violett: Expansion (EEV -> Verdampfer unten) -->
          <path d="M 578 308 L 578 362 L 222 362 L 222 288 L 188 288"
                fill="none" stroke="#c084fc" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/>

          <!-- ===== AUSSENTEMPERATUR-ICON ===== -->
          <g transform="translate(88, 36)" stroke="#cbd5e1" stroke-width="2" fill="none">
            <line x1="6" y1="6" x2="6" y2="24"/>
            <circle cx="6" cy="26" r="3.5" fill="#cbd5e1"/>
            <path d="M 16 18 L 26 9 L 36 18 L 36 29 L 16 29 Z"/>
          </g>
          <text id="v-ambient" class="val" x="150" y="64" font-size="18">-- °C</text>

          <!-- ===== LÜFTER + VERDAMPFER (LINKS) ===== -->
          <text id="v-fan" class="val" x="68" y="132" text-anchor="middle" font-size="17">-- rpm</text>
          <line x1="34" y1="140" x2="102" y2="140" stroke="#64748b" stroke-width="1.5"/>
          <text class="lbl" x="68" y="160" text-anchor="middle" font-size="16">Lüfter</text>

          <!-- Animierter Lüfter -->
          <g transform="translate(68, 224)">
            <g id="icon-fan">
              <circle cx="0" cy="0" r="6" fill="#e5e7eb"/>
              <path d="M -2 -6 C -10 -24, 14 -28, 10 -6 Z" fill="#e5e7eb"/>
              <path d="M 6 -2 C 24 -10, 28 14, 6 10 Z" fill="#e5e7eb"/>
              <path d="M 2 6 C 10 24, -14 28, -10 6 Z" fill="#e5e7eb"/>
              <path d="M -6 2 C -24 10, -28 -14, -6 -10 Z" fill="#e5e7eb"/>
            </g>
          </g>

          <!-- Verdampfer-Register (Rippen) -->
          <g stroke="#e2e8f0" stroke-width="2" fill="#111827">
            <rect x="116" y="138" width="72" height="10" rx="5"/>
            <rect x="116" y="151" width="72" height="10" rx="5"/>
            <rect x="116" y="164" width="72" height="10" rx="5"/>
            <rect x="116" y="177" width="72" height="10" rx="5"/>
            <rect x="116" y="190" width="72" height="10" rx="5"/>
            <rect x="116" y="203" width="72" height="10" rx="5"/>
            <rect x="116" y="216" width="72" height="10" rx="5"/>
            <rect x="116" y="229" width="72" height="10" rx="5"/>
            <rect x="116" y="242" width="72" height="10" rx="5"/>
            <rect x="116" y="255" width="72" height="10" rx="5"/>
            <rect x="116" y="268" width="72" height="10" rx="5"/>
            <rect x="116" y="281" width="72" height="10" rx="5"/>
          </g>

          <!-- Tc (Coil Temp) -->
          <text id="v-tc" class="val" x="226" y="264" text-anchor="middle" font-size="16">-- °C</text>
          <line x1="196" y1="271" x2="256" y2="271" stroke="#64748b" stroke-width="1.5"/>
          <text class="lbl" x="226" y="290" text-anchor="middle" font-size="16">Tc</text>

          <!-- ===== 4-WEGE-VENTIL + DRÜCKE/TEMPERATUREN (MITTE OBEN) ===== -->
          <g stroke="#e2e8f0" stroke-width="2" fill="none">
            <rect x="434" y="106" width="90" height="22" rx="3" fill="#0d0f12"/>
            <rect x="450" y="84" width="12" height="22"/>
            <rect x="470" y="74" width="12" height="32"/>
            <rect x="494" y="84" width="12" height="22"/>
            <rect x="482" y="128" width="12" height="16"/>
            <path d="M 456 106 Q 466 122 476 106" stroke="#f59e0b" stroke-width="4"/>
            <path d="M 500 106 Q 494 120 488 128" stroke="#ef4444" stroke-width="4"/>
          </g>

          <!-- Ps & Ts (links vom 4-Wege-Ventil) -->
          <text id="v-ps" class="val" x="392" y="92" text-anchor="middle" font-size="16">-- MPa</text>
          <line x1="350" y1="98" x2="434" y2="98" stroke="#64748b" stroke-width="1.5"/>
          <text class="lbl" x="366" y="117" text-anchor="middle" font-size="15">Ps</text>

          <text id="v-ts" class="val" x="396" y="140" text-anchor="middle" font-size="16">-- °C</text>
          <line x1="352" y1="146" x2="436" y2="146" stroke="#64748b" stroke-width="1.5"/>
          <text class="lbl" x="366" y="165" text-anchor="middle" font-size="15">Ts</text>

          <!-- Pd & Td (rechts vom 4-Wege-Ventil) -->
          <text id="v-pd" class="val" x="572" y="92" text-anchor="middle" font-size="16">-- MPa</text>
          <line x1="530" y1="98" x2="614" y2="98" stroke="#64748b" stroke-width="1.5"/>
          <text class="lbl" x="546" y="117" text-anchor="middle" font-size="15">Pd</text>

          <text id="v-td" class="val" x="576" y="140" text-anchor="middle" font-size="16">-- °C</text>
          <line x1="532" y1="146" x2="616" y2="146" stroke="#64748b" stroke-width="1.5"/>
          <text class="lbl" x="546" y="165" text-anchor="middle" font-size="15">Td</text>

          <!-- ===== SAMMLER, VERDICHTER, EEV, FLÜSSIGKEITSSAMMLER ===== -->
          <!-- Sauggas-Sammler -->
          <rect x="336" y="238" width="58" height="72" rx="4" fill="#0d0f12" stroke="#e2e8f0" stroke-width="2"/>
          <line x1="324" y1="310" x2="406" y2="310" stroke="#94a3b8" stroke-width="2"/>
          <!-- Kleiner Abscheider -->
          <rect x="418" y="226" width="16" height="44" rx="8" fill="#0d0f12" stroke="#e2e8f0" stroke-width="2"/>

          <!-- Verdichter -->
          <rect x="454" y="202" width="76" height="108" rx="4" fill="#0d0f12" stroke="#e2e8f0" stroke-width="2"/>
          <line x1="442" y1="310" x2="542" y2="310" stroke="#94a3b8" stroke-width="2"/>
          <line x1="454" y1="248" x2="530" y2="248" stroke="#e2e8f0" stroke-width="1.5"/>
          <text id="v-amp" class="val" x="492" y="232" text-anchor="middle" font-size="16">-- A</text>
          <text id="v-hz" class="val" x="492" y="272" text-anchor="middle" font-size="16">-- Hz</text>
          <!-- Verdichter-Zahnrad -->
          <g transform="translate(492, 293)">
            <g id="icon-comp" fill="#e5e7eb">
              <circle cx="0" cy="0" r="6"/>
              <rect x="-2" y="-9" width="4" height="18" rx="1"/>
              <rect x="-9" y="-2" width="18" height="4" rx="1"/>
              <rect x="-2" y="-9" width="4" height="18" rx="1" transform="rotate(45)"/>
              <rect x="-9" y="-2" width="18" height="4" rx="1" transform="rotate(45)"/>
              <circle cx="0" cy="0" r="3" fill="#0d0f12"/>
            </g>
          </g>

          <!-- EEV -->
          <text id="v-eev" class="val" x="578" y="228" text-anchor="middle" font-size="15">-- P</text>
          <text class="lbl" x="578" y="250" text-anchor="middle" font-size="14">EEV</text>
          <rect x="564" y="272" width="28" height="10" rx="2" fill="#0d0f12" stroke="#e2e8f0" stroke-width="2"/>
          <rect x="554" y="282" width="48" height="24" rx="3" fill="#0d0f12" stroke="#e2e8f0" stroke-width="2"/>

          <!-- Flüssigkeitssammler -->
          <rect x="624" y="202" width="36" height="64" rx="3" fill="#0d0f12" stroke="#e2e8f0" stroke-width="2"/>

          <!-- Ty (Flüssigkeitsleitung) -->
          <text id="v-ty" class="val" x="676" y="344" text-anchor="middle" font-size="16">-- °C</text>
          <line x1="646" y1="350" x2="706" y2="350" stroke="#64748b" stroke-width="1.5"/>
          <text class="lbl" x="676" y="370" text-anchor="middle" font-size="16">Ty</text>

          <!-- ===== PLATTENWÄRMETAUSCHER (RECHTS) ===== -->
          <rect x="688" y="118" width="96" height="202" rx="3" fill="#0d0f12" stroke="#e2e8f0" stroke-width="2"/>
          <g stroke="#e2e8f0" stroke-width="1.8" fill="#111827">
            <rect x="696" y="128" width="80" height="10" rx="5"/>
            <rect x="696" y="142" width="80" height="10" rx="5"/>
            <rect x="696" y="156" width="80" height="10" rx="5"/>
            <rect x="696" y="170" width="80" height="10" rx="5"/>
            <rect x="696" y="184" width="80" height="10" rx="5"/>
            <rect x="696" y="198" width="80" height="10" rx="5"/>
            <rect x="696" y="212" width="80" height="10" rx="5"/>
            <rect x="696" y="226" width="80" height="10" rx="5"/>
            <rect x="696" y="240" width="80" height="10" rx="5"/>
            <rect x="696" y="254" width="80" height="10" rx="5"/>
            <rect x="696" y="268" width="80" height="10" rx="5"/>
            <rect x="696" y="282" width="80" height="10" rx="5"/>
            <rect x="696" y="296" width="80" height="10" rx="5"/>
          </g>

          <!-- TOut -->
          <line x1="784" y1="150" x2="796" y2="150" stroke="#e2e8f0" stroke-width="2"/>
          <text id="v-tout" class="val" x="850" y="132" text-anchor="middle" font-size="16">-- °C</text>
          <text class="lbl" x="802" y="156" font-size="15">TOut</text>

          <!-- Q (Durchfluss) + Pumpen-Icon -->
          <text id="v-flow" class="val" x="852" y="210" text-anchor="middle" font-size="16">-- L/min</text>
          <text class="lbl" x="802" y="236" font-size="16">Q</text>
          <g transform="translate(860, 234)">
            <g id="icon-pump">
              <circle cx="0" cy="0" r="11" fill="none" stroke="#84cc16" stroke-width="2.5"/>
              <path d="M 0 -9 L 4 -2 L -4 -2 Z" fill="#84cc16"/>
              <path d="M 8 5 L 1 5 L 4 -1 Z" fill="#84cc16"/>
              <path d="M -8 5 L -4 -1 L -1 5 Z" fill="#84cc16"/>
            </g>
          </g>

          <!-- TIn -->
          <line x1="784" y1="292" x2="796" y2="292" stroke="#e2e8f0" stroke-width="2"/>
          <text id="v-tin" class="val" x="850" y="276" text-anchor="middle" font-size="16">-- °C</text>
          <text class="lbl" x="802" y="298" font-size="15">TIn</text>

          <!-- ===== UNTEN LINKS: ZUSAMMENFASSUNG ===== -->
          <text class="lbl" x="34" y="422" font-size="15">Modus: <tspan id="v-mode" class="val">--</tspan></text>
          <text class="lbl" x="34" y="446" font-size="15">Fehler: <tspan id="v-fault" class="val">--</tspan></text>
          <text class="lbl" x="34" y="470" font-size="15">Wärmeleistung: <tspan id="v-power" class="val">-- kW</tspan></text>
          <text class="lbl" x="34" y="494" font-size="15">Spreizung: <tspan id="v-dt" class="val">-- K</tspan></text>

          <!-- ===== UNTEN MITTE: 3 STATUS-BOXEN ===== -->
          <!-- Box 1: Pumpen -->
          <rect x="242" y="402" width="132" height="92" rx="8" fill="#12161c" stroke="#252c36" stroke-width="1.5"/>
          <text class="status-lbl" x="252" y="426">Heizpumpe</text>
          <text id="b-c1" class="status-val" x="364" y="426" text-anchor="end">--</text>
          <text class="status-lbl" x="252" y="452">Zusatzpumpe</text>
          <text id="b-c2" class="status-val" x="364" y="452" text-anchor="end">--</text>
          <text class="status-lbl" x="252" y="478">WW-Pumpe</text>
          <text id="b-c3" class="status-val" x="364" y="478" text-anchor="end">--</text>

          <!-- Box 2: Ventile -->
          <rect x="384" y="402" width="132" height="92" rx="8" fill="#12161c" stroke="#252c36" stroke-width="1.5"/>
          <text class="status-lbl" x="394" y="426">Ventil WW</text>
          <text id="b-g1" class="status-val" x="506" y="426" text-anchor="end">--</text>
          <text class="status-lbl" x="394" y="452">Ventil 2</text>
          <text id="b-g2" class="status-val" x="506" y="452" text-anchor="end">--</text>
          <text class="status-lbl" x="394" y="478">Abtauventil</text>
          <text id="b-4w" class="status-val" x="506" y="478" text-anchor="end">--</text>

          <!-- Box 3: Heizstäbe / Ölheizung -->
          <rect x="526" y="402" width="132" height="92" rx="8" fill="#12161c" stroke="#252c36" stroke-width="1.5"/>
          <text class="status-lbl" x="536" y="426">Heizstab 1</text>
          <text id="b-e1" class="status-val" x="648" y="426" text-anchor="end">--</text>
          <text class="status-lbl" x="536" y="452">Heizstab 2</text>
          <text id="b-e2" class="status-val" x="648" y="452" text-anchor="end">--</text>
          <text class="status-lbl" x="536" y="478">Öl-Heizung</text>
          <text id="b-oil" class="status-val" x="648" y="478" text-anchor="end">--</text>

          <!-- ===== UNTEN RECHTS: 6 BLAUE PILLS ===== -->
          <g transform="translate(744, 344)">
            <rect x="0" y="0" width="160" height="23" rx="11.5" fill="#2f74d0"/>
            <text class="pill-txt" x="12" y="16">TH:</text>
            <text id="v-th" class="pill-txt" x="148" y="16" text-anchor="end">-- °C</text>

            <rect x="0" y="27" width="160" height="23" rx="11.5" fill="#2f74d0"/>
            <text class="pill-txt" x="12" y="43">TL:</text>
            <text id="v-tl" class="pill-txt" x="148" y="43" text-anchor="end">-- °C</text>

            <rect x="0" y="54" width="160" height="23" rx="11.5" fill="#2f74d0"/>
            <text class="pill-txt" x="12" y="70">VL Soll:</text>
            <text id="v-vlsoll" class="pill-txt" x="148" y="70" text-anchor="end">-- °C</text>

            <rect x="0" y="81" width="160" height="23" rx="11.5" fill="#2f74d0"/>
            <text class="pill-txt" x="12" y="97">Pumpe:</text>
            <text id="v-pump-pct" class="pill-txt" x="148" y="97" text-anchor="end">-- %</text>

            <rect x="0" y="108" width="160" height="23" rx="11.5" fill="#2f74d0"/>
            <text class="pill-txt" x="12" y="124">TDHW:</text>
            <text id="v-tdhw" class="pill-txt" x="148" y="124" text-anchor="end">-- °C</text>

            <rect x="0" y="135" width="160" height="23" rx="11.5" fill="#2f74d0"/>
            <text class="pill-txt" x="12" y="151">TIPM:</text>
            <text id="v-tipm" class="pill-txt" x="148" y="151" text-anchor="end">-- °C</text>
          </g>
        </svg>
      </ha-card>
    `;

    // Klick auf beliebigen Wert öffnet den Home-Assistant-Verlauf (more-info)
    this.shadowRoot.querySelector("svg").addEventListener("click", (e) => {
      const target = e.target.closest("[data-eid]");
      if (target && target.dataset.eid) {
        this._openMoreInfo(target.dataset.eid);
      }
    });
  }

  _updateValues() {
    const ambient = this._getState("ambient", "sensor", "c02_ambient_temp");
    const fan = this._getState("fan", "sensor", "c16_fan_motor_1_speed");
    const tc = this._getState("tc", "sensor", "c00_coil_temp_tc");
    const ps = this._getState("ps", "sensor", "c14_low_pressure_ps");
    const pd = this._getState("pd", "sensor", "c13_high_pressure_pd");
    const ts = this._getState("ts", "sensor", "c03_suction_temp_ts");
    const td = this._getState("td", "sensor", "c01_discharge_temp_td");
    const amp = this._getState("amp", "sensor", "c21_compressor_input_current");
    const hz = this._getState("hz", "sensor", "c15_compressor_freq");
    const eev = this._getState("eev", "sensor", "c18_eev_steps");
    const ty = this._getState("ty", "sensor", "c06_refrigerant_liquid_temp_ty");
    const tout = this._getState("tout", "sensor", "c08_outlet_water_temp_tout");
    const tin = this._getState("tin", "sensor", "c07_inlet_water_temp_tin");
    const flow = this._getState("flow", "sensor", "c10_water_flow_q");

    const th = this._getState("th", "sensor", "c28_condenser_temp_th");
    const tl = this._getState("tl", "sensor", "c27_evaporator_temp_tl");
    const vlsoll = this._getState("vlsoll", "number", [
      "ac_heating_temp_setter",
      "a_c_heating_temp_setter",
    ]);
    const pumpPct = this._getState("pump_pct", "sensor", "c51_c1_water_pump_speed");
    const tdhw = this._getState("tdhw", "sensor", "c09_dhw_tank_temp_tdhw");
    const tipm = this._getState("tipm", "sensor", "c22_ipm_temp_tipm");

    const modeTxt = this._getState("mode", "sensor", "running_mode_text");
    const faultTxt = this._getState("fault", "sensor", "fault_summary");
    const power = this._getState("power", "sensor", ["warmeleistung", "waermeleistung"]);
    const dt = this._getState("dt", "sensor", "spreizung");

    this._setText("v-ambient", this._fmtNum(ambient, 1, "°C"), ambient?.eid);
    this._setText("v-fan", this._fmtNum(fan, 0, "rpm"), fan?.eid);
    this._setText("v-tc", this._fmtNum(tc, 1, "°C"), tc?.eid);
    this._setText("v-ps", this._fmtNum(ps, 2, "MPa"), ps?.eid);
    this._setText("v-pd", this._fmtNum(pd, 2, "MPa"), pd?.eid);
    this._setText("v-ts", this._fmtNum(ts, 1, "°C"), ts?.eid);
    this._setText("v-td", this._fmtNum(td, 1, "°C"), td?.eid);
    this._setText("v-amp", this._fmtNum(amp, 1, "A"), amp?.eid);
    this._setText("v-hz", this._fmtNum(hz, 0, "Hz"), hz?.eid);
    this._setText("v-eev", this._fmtNum(eev, 0, "P"), eev?.eid);
    this._setText("v-ty", this._fmtNum(ty, 1, "°C"), ty?.eid);
    this._setText("v-tout", this._fmtNum(tout, 1, "°C"), tout?.eid);
    this._setText("v-tin", this._fmtNum(tin, 1, "°C"), tin?.eid);
    this._setText("v-flow", this._fmtNum(flow, 1, "L/min"), flow?.eid);

    this._setText("v-th", this._fmtNum(th, 1, "°C"), th?.eid);
    this._setText("v-tl", this._fmtNum(tl, 1, "°C"), tl?.eid);
    this._setText("v-vlsoll", this._fmtNum(vlsoll, 0, "°C"), vlsoll?.eid);
    this._setText("v-pump-pct", this._fmtNum(pumpPct, 0, "%"), pumpPct?.eid);
    this._setText("v-tdhw", this._fmtNum(tdhw, 1, "°C"), tdhw?.eid);
    this._setText("v-tipm", this._fmtNum(tipm, 0, "°C"), tipm?.eid);

    this._setText("v-mode", modeTxt?.raw || "--", modeTxt?.eid);
    const faultEl = this.shadowRoot.getElementById("v-fault");
    if (faultEl) {
      if (!faultTxt || faultTxt.raw === null) {
        faultEl.textContent = "--";
        faultEl.setAttribute("fill", "#94a3b8");
      } else if (faultTxt.raw === "No Fault") {
        faultEl.textContent = "keine";
        faultEl.setAttribute("fill", "#22c55e");
      } else {
        faultEl.textContent = faultTxt.raw;
        faultEl.setAttribute("fill", "#ef4444");
      }
      faultEl.dataset.eid = faultTxt?.eid || "";
      faultEl.style.cursor = "pointer";
    }
    this._setText("v-power", this._fmtNum(power, 2, "kW"), power?.eid);
    this._setText("v-dt", this._fmtNum(dt, 1, "K"), dt?.eid);

    // 9 Status-Ausgänge
    const c1 = this._getState("c1", "binary_sensor", "c1_pump");
    const c2 = this._getState("c2", "binary_sensor", "c2_pump");
    const c3 = this._getState("c3", "binary_sensor", "c3_pump");
    const g1 = this._getState("g1", "binary_sensor", "g1_valve");
    const g2 = this._getState("g2", "binary_sensor", "g2_valve");
    const fw = this._getState("fw", "binary_sensor", "four_way_valve");
    const e1 = this._getState("e1", "binary_sensor", "e1_electrical_heating");
    const e2 = this._getState("e2", "binary_sensor", "e2_electrical_heating");
    const oil = this._getState("oil", "binary_sensor", "crankshaft_heating_belt");

    this._setBool("b-c1", c1);
    this._setBool("b-c2", c2);
    this._setBool("b-c3", c3);
    this._setBool("b-g1", g1);
    this._setBool("b-g2", g2);
    this._setBool("b-4w", fw);
    this._setBool("b-e1", e1);
    this._setBool("b-e2", e2);
    this._setBool("b-oil", oil);

    // Animationen aktivieren wenn Lüfter / Verdichter / Pumpe laufen
    const fanIcon = this.shadowRoot.getElementById("icon-fan");
    if (fanIcon) fanIcon.classList.toggle("spinning", fan && fan.num > 0);

    const compIcon = this.shadowRoot.getElementById("icon-comp");
    if (compIcon) compIcon.classList.toggle("spinning-slow", hz && hz.num > 0);

    const pumpIcon = this.shadowRoot.getElementById("icon-pump");
    if (pumpIcon) {
      const pumpRunning = (c1 && c1.raw === "on") || (flow && flow.num > 0.5);
      pumpIcon.classList.toggle("spinning-slow", Boolean(pumpRunning));
    }
  }
}

customElements.define("avarma-kaeltekreis-card", AvarmaKaeltekreisCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "avarma-kaeltekreis-card",
  name: "Avarma Kältekreis",
  description: "Live-Kältekreis-Schema für die Avarma/Hofman Wärmepumpe",
});
