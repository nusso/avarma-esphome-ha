/**
 * Avarma Heatpump Cards – HACS Bundle (alle 6 Home-Assistant-Karten)
 * Enthält: Display, Kältekreis, Abtau-Monitor, Energie/COP, Fehlerdiagnose & Parameter P00-P136
 * Repository: https://github.com/nusso/avarma-esphome-ha
 */


// ==================== github/www/avarma-display-card.js ====================
(() => {
/**
 * Avarma Display-Bedienkarte Custom Lovelace Card für Home Assistant
 * Digitaler 1:1-Nachbau des originalen Hofman Energy Avarma Touch-Displays.
 *
 * Installation:
 * 1. Diese Datei nach /homeassistant/www/avarma-display-card.js kopieren.
 * 2. In Home Assistant: Einstellungen -> Dashboards -> (⋮) -> Ressourcen -> Hinzufügen:
 *      URL: /local/avarma-display-card.js
 *      Typ: JavaScript-Modul
 * 3. Auf dem Dashboard eine manuelle Karte hinzufügen:
 *      type: custom:avarma-display-card
 *      prefix: avarma
 *      # Optional: Direkt-Navigation für die unteren Tasten (Pfad deiner Dashboard-Tabs):
 *      # nav_kaeltekreis: /lovelace/kaeltekreis
 *      # nav_parameter: /lovelace/parameter
 */

class AvarmaDisplayCard extends HTMLElement {
  static getStubConfig() {
    return { prefix: "avarma" };
  }

  getGridOptions() {
    return {
      columns: 12,
      min_columns: 8,
      rows: 6,
      min_rows: 5,
    };
  }

  setConfig(config) {
    this._config = {
      prefix: "avarma",
      alt_prefix: "",
      nav_kaeltekreis: "",
      nav_parameter: "",
      entities: {},
      ...config,
    };
    this._selectedDial = "heating"; // "dhw" | "heating" | "cooling"
    this._userPickedDial = false;
    this._overlay = null; // null | "mode" | "aux" | "fault" | "info"
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    if (this._hass) {
      this._updateUI();
    }
  }

  connectedCallback() {
    this._clockTimer = setInterval(() => this._updateClock(), 15000);
    this._updateClock();
  }

  disconnectedCallback() {
    if (this._clockTimer) {
      clearInterval(this._clockTimer);
      this._clockTimer = null;
    }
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

  _resolve(key, domains, suffixes, startsWith) {
    if (this._config.entities && this._config.entities[key]) {
      return this._config.entities[key];
    }
    const doms = Array.isArray(domains) ? domains : [domains];
    const suffs = Array.isArray(suffixes) ? suffixes : [suffixes];
    const states = (this._hass && this._hass.states) || {};

    for (const d of doms) {
      for (const p of this._prefixes()) {
        for (const s of suffs) {
          const eid = `${d}.${p}_${s}`;
          if (eid in states) return eid;
        }
      }
    }
    if (startsWith) {
      const allKeys = Object.keys(states);
      for (const d of doms) {
        for (const p of this._prefixes()) {
          const needle = `${d}.${p}_${startsWith}`;
          const found = allKeys.find((k) => k.startsWith(needle));
          if (found) return found;
        }
      }
    }
    return `${doms[0]}.${this._prefixes()[0]}_${suffs[0]}`;
  }

  _get(key, domains, suffixes, startsWith) {
    if (!this._hass) return { eid: null, raw: null, num: NaN, attrs: {} };
    const eid = this._resolve(key, domains, suffixes, startsWith);
    const obj = this._hass.states[eid];
    if (!obj || obj.state === "unavailable" || obj.state === "unknown") {
      return { eid, raw: null, num: NaN, attrs: obj?.attributes || {} };
    }
    return { eid, raw: obj.state, num: Number(obj.state), attrs: obj.attributes || {} };
  }

  _fmt(val, dec = 1) {
    if (val === null || val === undefined || Number.isNaN(val)) return "--";
    return Number(val).toFixed(dec).replace(".", ",");
  }

  _navigate(path) {
    if (!path) return false;
    window.history.pushState(null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { bubbles: true, composed: true }));
    return true;
  }

  _openMoreInfo(eid) {
    if (!eid) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: eid },
      })
    );
  }

  async _adjustTemp(delta) {
    if (!this._hass) return;
    const cfg = this._dialConfig();
    const cur = this._get(cfg.setKey, "number", cfg.setSuffs);
    if (!cur.eid || Number.isNaN(cur.num)) return;
    const next = Math.max(cfg.min, Math.min(cfg.max, Math.round(cur.num + delta)));
    if (next === cur.num) return;

    // Optimistische Anzeige
    const setEl = this.shadowRoot.getElementById("dial-set");
    if (setEl) setEl.textContent = `${next} °C`;

    await this._hass.callService("number", "set_value", {
      entity_id: cur.eid,
      value: next,
    });
  }

  async _togglePower() {
    if (!this._hass) return;
    const pwr = this._get("power", "switch", "wp_on_off_switch");
    if (!pwr.eid) return;
    await this._hass.callService("switch", pwr.raw === "on" ? "turn_off" : "turn_on", {
      entity_id: pwr.eid,
    });
  }

  async _selectMode(option) {
    if (!this._hass) return;
    const sel = this._get("mode_select", "select", "mode_setting_select");
    if (!sel.eid) return;
    await this._hass.callService("select", "select_option", {
      entity_id: sel.eid,
      option,
    });
    this._setOverlay(null);
  }

  async _selectElecHeat(option) {
    if (!this._hass) return;
    const sel = this._get("elec_select", "select", "electrical_heating_state_select");
    if (!sel.eid) return;
    await this._hass.callService("select", "select_option", {
      entity_id: sel.eid,
      option,
    });
  }

  async _toggleForcedDefrost() {
    if (!this._hass) return;
    const sw = this._get("forced_defrost", "switch", "forced_defrosting_switch");
    if (!sw.eid) return;
    await this._hass.callService("switch", sw.raw === "on" ? "turn_off" : "turn_on", {
      entity_id: sw.eid,
    });
  }

  async _clearFaults() {
    if (!this._hass) return;
    const sw = this._get("fault_clear", "switch", "fault_clearing_switch");
    if (!sw.eid) return;
    await this._hass.callService("switch", "turn_on", { entity_id: sw.eid });
    setTimeout(() => {
      if (this._hass) this._hass.callService("switch", "turn_off", { entity_id: sw.eid });
    }, 1500);
  }

  _dialConfig() {
    if (this._selectedDial === "dhw") {
      return {
        label: "Warmwasser",
        curKey: "dhw",
        curSuffs: ["c09_dhw_tank_temp_tdhw", "dhw_tank_temp"],
        setKey: "dhw_set",
        setSuffs: ["dhw_temp_setter"],
        min: 10,
        max: 70,
      };
    }
    if (this._selectedDial === "cooling") {
      return {
        label: "Kühlen",
        curKey: "tout",
        curSuffs: ["c08_outlet_water_temp_tout", "outlet_water_temp"],
        setKey: "cool_set",
        setSuffs: ["ac_cooling_temp_setter", "a_c_cooling_temp_setter"],
        min: 7,
        max: 25,
      };
    }
    return {
      label: "Heizen",
      curKey: "tout",
      curSuffs: ["c08_outlet_water_temp_tout", "outlet_water_temp"],
      setKey: "heat_set",
      setSuffs: ["ac_heating_temp_setter", "a_c_heating_temp_setter"],
      min: 10,
      max: 75,
    };
  }

  _buildRingTicks() {
    const cx = 120, cy = 120, rIn = 84, rOut = 108, count = 60;
    let svg = "";
    for (let i = 0; i < count; i++) {
      // Winkel startet oben (0°) im Uhrzeigersinn; rechts warm (rot), links kühl (blau/cyan)
      const deg = (i / count) * 360 - 90;
      const rad = (deg * Math.PI) / 180;
      const x1 = (cx + rIn * Math.cos(rad)).toFixed(1);
      const y1 = (cy + rIn * Math.sin(rad)).toFixed(1);
      const x2 = (cx + rOut * Math.cos(rad)).toFixed(1);
      const y2 = (cy + rOut * Math.sin(rad)).toFixed(1);
      // Farbverlauf wie Original-Display: rechte Hälfte rot/rosa, linke Hälfte cyan/blau
      const isRight = Math.cos(rad) >= 0;
      const t = (Math.sin(rad) + 1) / 2; // 0 oben, 1 unten
      const color = isRight
        ? `rgb(${Math.round(230 - t * 30)}, ${Math.round(95 + t * 25)}, ${Math.round(115 + t * 20)})`
        : `rgb(${Math.round(80 + t * 20)}, ${Math.round(170 - t * 20)}, ${Math.round(195 - t * 15)})`;
      svg += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="3.2" stroke-linecap="round"/>`;
    }
    return svg;
  }

  _setOverlay(name) {
    this._overlay = this._overlay === name ? null : name;
    this._renderOverlay();
  }

  _renderOverlay() {
    const box = this.shadowRoot.getElementById("overlay-box");
    if (!box) return;
    if (!this._overlay) {
      box.style.display = "none";
      box.innerHTML = "";
      return;
    }
    box.style.display = "flex";

    if (this._overlay === "mode") {
      const sel = this._get("mode_select", "select", "mode_setting_select");
      const options = sel.attrs.options || [
        "DHW",
        "AC Heating",
        "AC Heating + DHW",
        "AC Cooling",
        "AC Cooling + DHW",
      ];
      const labels = {
        DHW: "Warmwasser (DHW)",
        "AC Heating": "Heizen",
        "AC Heating + DHW": "Heizen + Warmwasser",
        "AC Cooling": "Kühlen",
        "AC Cooling + DHW": "Kühlen + Warmwasser",
      };
      box.innerHTML = `
        <div class="ov-card">
          <div class="ov-head"><span>Betriebsmodus wählen</span><button class="ov-close" data-close="1">✕</button></div>
          <div class="ov-btns">
            ${options
              .map(
                (o) =>
                  `<button class="ov-opt ${sel.raw === o ? "active" : ""}" data-mode="${o}">${labels[o] || o}</button>`
              )
              .join("")}
          </div>
        </div>`;
    } else if (this._overlay === "aux") {
      const elec = this._get("elec_select", "select", "electrical_heating_state_select");
      const fdef = this._get("forced_defrost", "switch", "forced_defrosting_switch");
      const opts = elec.attrs.options || ["Auto", "Manual On", "Manual Off"];
      box.innerHTML = `
        <div class="ov-card">
          <div class="ov-head"><span>Heizstab &amp; Zwangsabtauen</span><button class="ov-close" data-close="1">✕</button></div>
          <div class="ov-sec-lbl">Elektrischer Heizstab (4102)</div>
          <div class="ov-row">
            ${opts
              .map(
                (o) =>
                  `<button class="ov-opt ${elec.raw === o ? "active" : ""}" data-elec="${o}">${o}</button>`
              )
              .join("")}
          </div>
          <div class="ov-sec-lbl" style="margin-top:12px">Zwangsabtauen (4103)</div>
          <button class="ov-opt ${fdef.raw === "on" ? "active" : ""}" data-fdef="1">
            ${fdef.raw === "on" ? "Abtauen aktiv – Zum Stoppen klicken" : "Zwangsabtauen starten"}
          </button>
        </div>`;
    } else if (this._overlay === "fault") {
      const f0 = this._get("f0", "sensor", "fault_state_0");
      const f1 = this._get("f1", "sensor", "fault_state_1");
      const f2 = this._get("f2", "sensor", "fault_state_2");
      const f3 = this._get("f3", "sensor", "fault_state_3");
      const sum = this._get("fault_sum", "sensor", "fault_summary");
      const hasFault = (f0.num || 0) + (f1.num || 0) + (f2.num || 0) + (f3.num || 0) > 0;
      box.innerHTML = `
        <div class="ov-card">
          <div class="ov-head"><span>Fehlerstatus</span><button class="ov-close" data-close="1">✕</button></div>
          <div style="font-size:14px;margin-bottom:10px;color:${hasFault ? "#f87171" : "#4ade80"};font-weight:700">
            ${hasFault ? "Aktiver Fehler gemeldet!" : "Keine aktiven Fehler (" + (sum.raw || "OK") + ")"}
          </div>
          <div class="ov-grid">
            <div>Fault 0: <b>${this._fmt(f0.num, 0)}</b></div>
            <div>Fault 1: <b>${this._fmt(f1.num, 0)}</b></div>
            <div>Fault 2: <b>${this._fmt(f2.num, 0)}</b></div>
            <div>Fault 3: <b>${this._fmt(f3.num, 0)}</b></div>
          </div>
          <button class="ov-opt danger" data-fclear="1" style="margin-top:12px">Fehler quittieren (4104)</button>
        </div>`;
    } else if (this._overlay === "info") {
      const pwr = this._get("th_pwr", "sensor", ["warmeleistung", "waermeleistung"]);
      const dt = this._get("dt", "sensor", "spreizung");
      const hz = this._get("hz", "sensor", ["c15_compressor_freq", "compressor_freq"]);
      const flow = this._get("flow", "sensor", ["c10_water_flow_q", "water_flow"]);
      const tin = this._get("tin", "sensor", ["c07_inlet_water_temp_tin", "inlet_water_temp"]);
      const tout = this._get("tout", "sensor", ["c08_outlet_water_temp_tout", "outlet_water_temp"]);
      box.innerHTML = `
        <div class="ov-card">
          <div class="ov-head"><span>Live-Betriebsdaten</span><button class="ov-close" data-close="1">✕</button></div>
          <div class="ov-grid">
            <div>Vorlauf (TOut): <b>${this._fmt(tout.num, 1)} °C</b></div>
            <div>Rücklauf (TIn): <b>${this._fmt(tin.num, 1)} °C</b></div>
            <div>Spreizung: <b>${this._fmt(dt.num, 1)} K</b></div>
            <div>Durchfluss: <b>${this._fmt(flow.num, 1)} L/min</b></div>
            <div>Wärmeleistung: <b>${this._fmt(pwr.num, 2)} kW</b></div>
            <div>Kompressor: <b>${this._fmt(hz.num, 0)} Hz</b></div>
          </div>
        </div>`;
    }
  }

  _updateClock() {
    if (!this.shadowRoot) return;
    const now = new Date();
    const tEl = this.shadowRoot.getElementById("disp-time");
    const dEl = this.shadowRoot.getElementById("disp-date");
    if (tEl) {
      tEl.textContent = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    }
    if (dEl) {
      dEl.textContent = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    }
  }

  _renderShell() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-card {
          position: relative;
          background: #06080b;
          border: 2px solid #1e242e;
          border-radius: 18px;
          padding: 14px 18px 16px;
          color: #f8fafc;
          font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
          box-sizing: border-box;
          overflow: hidden;
          user-select: none;
        }
        /* ===== OBEN: STATUSLEISTE ===== */
        .status-bar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding-bottom: 10px;
          border-bottom: 1px solid #151a22;
        }
        .amb-box {
          display: flex;
          flex-direction: column;
          align-items: center;
          min-width: 56px;
          cursor: pointer;
        }
        .amb-val { font-size: 13px; font-weight: 700; color: #e2e8f0; margin-top: 2px; }
        .icons-row {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: center;
          gap: 8px;
          flex: 1;
        }
        .st-ic {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 26px;
          height: 24px;
          opacity: 0.22;
          transition: opacity 0.25s, transform 0.2s;
          color: #cbd5e1;
        }
        .st-ic.on { opacity: 1; }
        .st-ic.clickable { cursor: pointer; }
        .st-badge {
          font-size: 9px;
          font-weight: 800;
          line-height: 1;
          border: 1.5px solid currentColor;
          border-radius: 4px;
          padding: 2px 3px;
          text-align: center;
        }
        .clock-box { text-align: right; min-width: 78px; }
        .clock-time { font-size: 23px; font-weight: 600; line-height: 1.05; letter-spacing: 0.5px; }
        .clock-date { font-size: 11px; color: #94a3b8; margin-top: 2px; }

        /* ===== MITTE: DIAL + MODUS + PLUS/MINUS ===== */
        .main-area {
          display: flex;
          align-items: center;
          justify-content: space-around;
          gap: 12px;
          padding: 14px 4px;
        }
        .side-col {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 14px;
        }
        .dial-mode-btn {
          width: 44px;
          height: 44px;
          border-radius: 50%;
          border: 2px solid #262e3a;
          background: #12161e;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          opacity: 0.48;
          transition: all 0.2s;
        }
        .dial-mode-btn.active {
          opacity: 1;
          transform: scale(1.08);
          box-shadow: 0 0 12px rgba(255,255,255,0.18);
        }
        .dial-mode-btn.dhw.active { border-color: #ef4444; background: #2c1215; }
        .dial-mode-btn.heat.active { border-color: #facc15; background: #2c2610; }
        .dial-mode-btn.cool.active { border-color: #38bdf8; background: #0f2536; }

        .ring-wrap {
          position: relative;
          width: 220px;
          height: 220px;
          flex-shrink: 0;
        }
        .ring-svg { width: 100%; height: 100%; display: block; }
        .ring-center {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
        }
        .dial-cur {
          font-size: 36px;
          font-weight: 500;
          color: #ffffff;
          line-height: 1.1;
          cursor: pointer;
        }
        .dial-div {
          width: 118px;
          height: 1.5px;
          background: #64748b;
          margin: 6px 0;
        }
        .dial-set {
          font-size: 22px;
          font-weight: 600;
          color: #e2e8f0;
          line-height: 1.1;
        }
        .dial-lbl {
          font-size: 12px;
          color: #94a3b8;
          margin-top: 3px;
        }

        .pm-btn {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          border: none;
          background: #2196f3;
          color: #ffffff;
          font-size: 28px;
          font-weight: 600;
          line-height: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          box-shadow: 0 3px 10px rgba(33,150,243,0.35);
          transition: transform 0.1s, background 0.15s;
        }
        .pm-btn:hover { background: #1e88e5; }
        .pm-btn:active { transform: scale(0.93); }

        /* ===== UNTEN: 5 TASTEN ===== */
        .bottom-bar {
          display: flex;
          align-items: center;
          justify-content: space-around;
          gap: 10px;
          padding-top: 12px;
          border-top: 1px solid #151a22;
        }
        .nav-wrap {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 4px;
        }
        .nav-btn {
          width: 50px;
          height: 50px;
          border-radius: 50%;
          border: none;
          background: #2196f3;
          color: #ffffff;
          font-size: 22px;
          font-weight: 700;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          box-shadow: 0 3px 10px rgba(33,150,243,0.3);
          transition: transform 0.1s, background 0.2s, opacity 0.2s;
        }
        .nav-btn:hover { background: #1e88e5; }
        .nav-btn:active { transform: scale(0.93); }
        .nav-btn.off {
          background: #1e293b;
          color: #64748b;
          box-shadow: none;
        }
        .nav-lbl { font-size: 11px; color: #94a3b8; }

        /* ===== OVERLAY POPUP ===== */
        .overlay {
          position: absolute;
          inset: 0;
          background: rgba(5, 7, 10, 0.86);
          display: none;
          align-items: center;
          justify-content: center;
          padding: 16px;
          z-index: 10;
        }
        .ov-card {
          width: 100%;
          max-width: 340px;
          background: #141922;
          border: 1px solid #2b3444;
          border-radius: 14px;
          padding: 14px 16px;
          box-sizing: border-box;
        }
        .ov-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 15px;
          font-weight: 700;
          margin-bottom: 12px;
        }
        .ov-close {
          background: none;
          border: none;
          color: #94a3b8;
          font-size: 18px;
          cursor: pointer;
        }
        .ov-btns { display: flex; flex-direction: column; gap: 7px; }
        .ov-row { display: flex; gap: 6px; }
        .ov-sec-lbl { font-size: 12px; color: #94a3b8; margin-bottom: 6px; }
        .ov-opt {
          flex: 1;
          background: #1c2432;
          border: 1px solid #2f3b4e;
          color: #e2e8f0;
          border-radius: 9px;
          padding: 9px 10px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          text-align: center;
        }
        .ov-opt.active {
          background: #2196f3;
          border-color: #60a5fa;
          color: #ffffff;
        }
        .ov-opt.danger {
          width: 100%;
          background: #7f1d1d;
          border-color: #ef4444;
          color: #fecaca;
        }
        .ov-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 8px;
          font-size: 13px;
          color: #cbd5e1;
        }
      </style>

      <ha-card>
        <!-- OBEN: STATUSLEISTE -->
        <div class="status-bar">
          <div class="amb-box" id="box-amb" title="Außentemperatur (C02)">
            <svg width="26" height="20" viewBox="0 0 28 22" fill="none" stroke="#cbd5e1" stroke-width="1.8">
              <line x1="5" y1="3" x2="5" y2="16"/>
              <circle cx="5" cy="17.5" r="2.5" fill="#cbd5e1"/>
              <path d="M 11 11 L 18 4 L 25 11 L 25 19 L 11 19 Z"/>
            </svg>
            <div id="val-amb" class="amb-val">-- °C</div>
          </div>

          <div class="icons-row">
            <!-- WLAN / Online -->
            <span id="ic-wifi" class="st-ic" title="ESPHome Verbindung">
              <svg width="20" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M2 8.5C7.5 3.5 16.5 3.5 22 8.5"/><path d="M5.5 12.5C9.2 9 14.8 9 18.5 12.5"/><path d="M9 16.5C10.8 14.8 13.2 14.8 15 16.5"/><circle cx="12" cy="19.5" r="1.2" fill="currentColor"/>
              </svg>
            </span>
            <!-- Abtauen -->
            <span id="ic-defrost" class="st-ic" title="Abtauen aktiv">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 2v12M6 8h12M8 4l8 8M16 4l-8 8"/><path d="M8 18c0 1.5-1 2.5-1 2.5s-1-1-1-2.5a1 1 0 0 1 2 0zM16 18c0 1.5-1 2.5-1 2.5s-1-1-1-2.5a1 1 0 0 1 2 0z" fill="currentColor"/>
              </svg>
            </span>
            <!-- Frostschutz -->
            <span id="ic-anti" class="st-ic" title="Frostschutz aktiv">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 3v18M4 12h16M6 6l12 12M18 6L6 18"/>
              </svg>
            </span>
            <!-- Desinfizierung -->
            <span id="ic-steril" class="st-ic" title="Desinfizierung / Legionellenschutz">
              <svg width="20" height="20" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" fill="#ef4444"/><path d="M12 7v10M7 12h10" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>
              </svg>
            </span>
            <!-- Nachtmodus -->
            <span id="ic-night" class="st-ic" title="Nachtmodus (P17)">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>
              </svg>
            </span>
            <!-- SG Ready -->
            <span id="ic-sg" class="st-ic" title="Smart Grid (PSG1)">
              <span class="st-badge">SG<br/>ON</span>
            </span>
            <!-- Fehler -->
            <span id="ic-fault" class="st-ic clickable" title="Fehlerstatus öffnen">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2.2">
                <path d="M12 3L2 20h20L12 3z"/><line x1="12" y1="10" x2="12" y2="14"/><circle cx="12" cy="17.2" r="1" fill="#ef4444"/>
              </svg>
            </span>
            <!-- Aktiver Laufmodus -->
            <span id="ic-runmode" class="st-ic" title="Aktiver Laufmodus (C52)">●</span>
            <!-- Kommunikationsfehler -->
            <span id="ic-comm" class="st-ic" title="Kommunikationsstörung">
              <svg width="14" height="14" viewBox="0 0 14 14"><circle cx="7" cy="7" r="6" fill="currentColor"/></svg>
            </span>
            <!-- PV Ready -->
            <span id="ic-pv" class="st-ic" title="PV-Modus aktiv">
              <span class="st-badge">PV<br/>ON</span>
            </span>
          </div>

          <div class="clock-box">
            <div id="disp-time" class="clock-time">--:--</div>
            <div id="disp-date" class="clock-date">----/--/--</div>
          </div>
        </div>

        <!-- MITTE: MODUS-TASTEN + KREIS-RING + PLUS/MINUS -->
        <div class="main-area">
          <div class="side-col">
            <button id="sel-dhw" class="dial-mode-btn dhw" title="Warmwasser-Temperatur anzeigen &amp; einstellen">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#ef4444" stroke-width="2">
                <path d="M7 10a5 5 0 0 1 10 0H7z" fill="#ef4444"/><path d="M12 5V3M8 14v2M12 14v3M16 14v2M10 18v2M14 18v2" stroke-linecap="round"/>
              </svg>
            </button>
            <button id="sel-heat" class="dial-mode-btn heat active" title="Heiz-Temperatur anzeigen &amp; einstellen">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#facc15" stroke-width="2">
                <circle cx="12" cy="12" r="5" fill="#facc15"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" stroke-linecap="round"/>
              </svg>
            </button>
            <button id="sel-cool" class="dial-mode-btn cool" title="Kühl-Temperatur anzeigen &amp; einstellen">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" stroke-width="2">
                <path d="M12 2v20M2 12h20M4.9 4.9l14.2 14.2M19.1 4.9L4.9 19.1" stroke-linecap="round"/>
              </svg>
            </button>
          </div>

          <div class="ring-wrap">
            <svg class="ring-svg" viewBox="0 0 240 240">${this._buildRingTicks()}</svg>
            <div class="ring-center">
              <div id="dial-cur" class="dial-cur">-- °C</div>
              <div class="dial-div"></div>
              <div id="dial-set" class="dial-set">-- °C</div>
              <div id="dial-lbl" class="dial-lbl">Set temp · Heizen</div>
            </div>
          </div>

          <div class="side-col">
            <button id="btn-plus" class="pm-btn" title="Soll-Temperatur +1 °C">+</button>
            <button id="btn-minus" class="pm-btn" title="Soll-Temperatur -1 °C">−</button>
          </div>
        </div>

        <!-- UNTEN: 5 TASTEN -->
        <div class="bottom-bar">
          <div class="nav-wrap">
            <button id="btn-aux" class="nav-btn" title="Heizstab &amp; Zwangsabtauen">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" stroke-linejoin="round"/>
              </svg>
            </button>
            <span class="nav-lbl">Zusatz</span>
          </div>

          <div class="nav-wrap">
            <button id="btn-info" class="nav-btn" title="Live-Daten / Kältekreis">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-6 8-6s8 2 8 6" stroke-linecap="round"/>
              </svg>
            </button>
            <span class="nav-lbl">Daten</span>
          </div>

          <div class="nav-wrap">
            <button id="btn-settings" class="nav-btn" title="Parameter / Einstellungen">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                <circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>
              </svg>
            </button>
            <span class="nav-lbl">Parameter</span>
          </div>

          <div class="nav-wrap">
            <button id="btn-mode" class="nav-btn" title="Betriebsmodus wählen">M</button>
            <span id="lbl-mode" class="nav-lbl">Modus</span>
          </div>

          <div class="nav-wrap">
            <button id="btn-power" class="nav-btn" title="Wärmepumpe Ein/Aus">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">
                <path d="M12 3v9"/><path d="M6.8 6.5a8 8 0 1 0 10.4 0"/>
              </svg>
            </button>
            <span id="lbl-power" class="nav-lbl">Ein/Aus</span>
          </div>
        </div>

        <div id="overlay-box" class="overlay"></div>
      </ha-card>
    `;

    // Events
    const sr = this.shadowRoot;
    sr.getElementById("sel-dhw").addEventListener("click", () => {
      this._selectedDial = "dhw";
      this._userPickedDial = true;
      this._updateUI();
    });
    sr.getElementById("sel-heat").addEventListener("click", () => {
      this._selectedDial = "heating";
      this._userPickedDial = true;
      this._updateUI();
    });
    sr.getElementById("sel-cool").addEventListener("click", () => {
      this._selectedDial = "cooling";
      this._userPickedDial = true;
      this._updateUI();
    });

    sr.getElementById("btn-plus").addEventListener("click", () => this._adjustTemp(1));
    sr.getElementById("btn-minus").addEventListener("click", () => this._adjustTemp(-1));
    sr.getElementById("btn-power").addEventListener("click", () => this._togglePower());
    sr.getElementById("btn-mode").addEventListener("click", () => this._setOverlay("mode"));
    sr.getElementById("btn-aux").addEventListener("click", () => this._setOverlay("aux"));
    sr.getElementById("ic-fault").addEventListener("click", () => this._setOverlay("fault"));

    sr.getElementById("btn-info").addEventListener("click", () => {
      if (!this._navigate(this._config.nav_kaeltekreis)) {
        this._setOverlay("info");
      }
    });
    sr.getElementById("btn-settings").addEventListener("click", () => {
      if (!this._navigate(this._config.nav_parameter)) {
        this._setOverlay("aux");
      }
    });

    sr.getElementById("box-amb").addEventListener("click", () => {
      const amb = this._get("amb", "sensor", ["c02_ambient_temp", "ambient_temp"]);
      this._openMoreInfo(amb.eid);
    });
    sr.getElementById("dial-cur").addEventListener("click", () => {
      const cfg = this._dialConfig();
      const cur = this._get(cfg.curKey, "sensor", cfg.curSuffs);
      this._openMoreInfo(cur.eid);
    });

    // Overlay Klick-Delegation
    sr.getElementById("overlay-box").addEventListener("click", (e) => {
      if (e.target.id === "overlay-box" || e.target.closest("[data-close]")) {
        this._setOverlay(null);
        return;
      }
      const modeBtn = e.target.closest("[data-mode]");
      if (modeBtn) return this._selectMode(modeBtn.dataset.mode);
      const elecBtn = e.target.closest("[data-elec]");
      if (elecBtn) return this._selectElecHeat(elecBtn.dataset.elec);
      if (e.target.closest("[data-fdef]")) return this._toggleForcedDefrost();
      if (e.target.closest("[data-fclear]")) return this._clearFaults();
    });

    this._updateClock();
  }

  _updateUI() {
    if (!this._hass || !this.shadowRoot) return;
    const sr = this.shadowRoot;

    const amb = this._get("amb", "sensor", ["c02_ambient_temp", "ambient_temp"]);
    const pwr = this._get("power", "switch", "wp_on_off_switch");
    const runMode = this._get("runmode", "sensor", "c52_running_mode");
    const modeSel = this._get("mode_select", "select", "mode_setting_select");
    const def = this._get("defrost", "binary_sensor", "defrosting_state");
    const anti = this._get("anti", "binary_sensor", "antifreeze_state");
    const steril = this._get("steril", "binary_sensor", "sterilization_status");
    const pv = this._get("pv", "binary_sensor", "pv_mode");
    const comm = this._get("comm", "binary_sensor", "communication_error");
    const p17 = this._get("p17", ["number", "sensor"], "p17_night_mode_effective", "p17_");
    const psg1 = this._get("psg1", ["number", "sensor"], "psg1_p201_smart_grid_enable", "psg1_");
    const f0 = this._get("f0", "sensor", "fault_state_0");
    const f1 = this._get("f1", "sensor", "fault_state_1");
    const f2 = this._get("f2", "sensor", "fault_state_2");
    const f3 = this._get("f3", "sensor", "fault_state_3");

    // Automatische Vorauswahl beim ersten Laden nach aktivem Laufmodus
    if (!this._userPickedDial && !Number.isNaN(runMode.num)) {
      if (runMode.num === 1) this._selectedDial = "dhw";
      else if (runMode.num === 4) this._selectedDial = "cooling";
      else this._selectedDial = "heating";
    }

    // Statusleiste
    sr.getElementById("val-amb").textContent = `${this._fmt(amb.num, 1)} °C`;
    sr.getElementById("ic-wifi").classList.toggle("on", amb.raw !== null || pwr.raw !== null);

    const icDef = sr.getElementById("ic-defrost");
    icDef.classList.toggle("on", def.raw === "on");
    icDef.style.color = def.raw === "on" ? "#38bdf8" : "#cbd5e1";

    const icAnti = sr.getElementById("ic-anti");
    icAnti.classList.toggle("on", anti.raw === "on");
    icAnti.style.color = anti.raw === "on" ? "#38bdf8" : "#cbd5e1";

    sr.getElementById("ic-steril").classList.toggle("on", steril.raw === "on");

    const icNight = sr.getElementById("ic-night");
    icNight.classList.toggle("on", p17.num === 1);
    icNight.style.color = p17.num === 1 ? "#fbbf24" : "#cbd5e1";

    const icSg = sr.getElementById("ic-sg");
    const sgOn = !Number.isNaN(psg1.num) && psg1.num !== 0;
    icSg.classList.toggle("on", sgOn);
    icSg.style.color = sgOn ? "#22c55e" : "#cbd5e1";

    const hasFault = (f0.num || 0) + (f1.num || 0) + (f2.num || 0) + (f3.num || 0) > 0;
    sr.getElementById("ic-fault").classList.toggle("on", hasFault);

    const icRm = sr.getElementById("ic-runmode");
    if (runMode.num === 1) {
      icRm.textContent = "🚿";
      icRm.classList.add("on");
    } else if (runMode.num === 2) {
      icRm.textContent = "☀";
      icRm.style.color = "#facc15";
      icRm.classList.add("on");
    } else if (runMode.num === 4) {
      icRm.textContent = "❄";
      icRm.style.color = "#38bdf8";
      icRm.classList.add("on");
    } else {
      icRm.textContent = "●";
      icRm.style.color = "#64748b";
      icRm.classList.remove("on");
    }

    const icComm = sr.getElementById("ic-comm");
    icComm.classList.toggle("on", comm.raw === "on");
    icComm.style.color = comm.raw === "on" ? "#ef4444" : "#cbd5e1";

    const icPv = sr.getElementById("ic-pv");
    icPv.classList.toggle("on", pv.raw === "on");
    icPv.style.color = pv.raw === "on" ? "#22c55e" : "#cbd5e1";

    // Linke Modus-Buttons
    sr.getElementById("sel-dhw").classList.toggle("active", this._selectedDial === "dhw");
    sr.getElementById("sel-heat").classList.toggle("active", this._selectedDial === "heating");
    sr.getElementById("sel-cool").classList.toggle("active", this._selectedDial === "cooling");

    // Zentraler Ring
    const cfg = this._dialConfig();
    const curTemp = this._get(cfg.curKey, "sensor", cfg.curSuffs);
    const setTemp = this._get(cfg.setKey, "number", cfg.setSuffs);
    sr.getElementById("dial-cur").textContent = `${this._fmt(curTemp.num, 1)} °C`;
    sr.getElementById("dial-set").textContent = `${this._fmt(setTemp.num, 0)} °C`;
    sr.getElementById("dial-lbl").textContent = `Set temp · ${cfg.label}`;

    // Untere Buttons (Power & Modus-Beschriftung)
    const isOn = pwr.raw === "on";
    const pwrBtn = sr.getElementById("btn-power");
    pwrBtn.classList.toggle("off", !isOn);
    sr.getElementById("lbl-power").textContent = isOn ? "Ein" : "Aus";
    sr.getElementById("lbl-mode").textContent = modeSel.raw ? modeSel.raw.replace("AC ", "") : "Modus";

    if (this._overlay) this._renderOverlay();
  }
}

customElements.define("avarma-display-card", AvarmaDisplayCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "avarma-display-card",
  name: "Avarma Touch-Display",
  description: "Digitaler 1:1-Nachbau des Hofman Energy Avarma Bediendisplays",
});
})();


// ==================== github/www/avarma-kaeltekreis-card.js ====================
(() => {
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
})();


// ==================== github/www/avarma-abtaukontrolle-card.js ====================
(() => {
/**
 * Avarma Abtau-Monitor Custom Lovelace Card für Home Assistant
 * Visualisiert das Regelwerk aus Abtaukontrolle.pdf inkl. 3h-Vereisungsverlauf.
 *
 * Installation:
 * 1. Diese Datei nach /homeassistant/www/avarma-abtaukontrolle-card.js kopieren.
 * 2. In Home Assistant: Einstellungen -> Dashboards -> (⋮) -> Ressourcen -> Hinzufügen:
 *      URL: /local/avarma-abtaukontrolle-card.js
 *      Typ: JavaScript-Modul
 * 3. Auf dem Dashboard eine manuelle Karte hinzufügen:
 *      type: custom:avarma-abtaukontrolle-card
 *      prefix: avarma
 *      hours: 3
 */

class AvarmaAbtaukontrolleCard extends HTMLElement {
  static getStubConfig() {
    return {
      prefix: "avarma",
      hours: 3,
    };
  }

  getGridOptions() {
    return {
      columns: 24,
      min_columns: 12,
      rows: 8,
      min_rows: 6,
    };
  }

  setConfig(config) {
    this._config = {
      prefix: "avarma",
      alt_prefix: "",
      hours: 3,
      entities: {},
      ...config,
    };
    this._lastHistoryFetch = 0;
    this._history = { c00: [], c02: [], c15: [], defrost: [] };
    this._runtime = { contMin: NaN, cumMin: NaN, defrostSec: 0 };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    if (this._hass) {
      this._updateValues();
      this._maybeFetchHistory(true);
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    this._updateValues();
    this._maybeFetchHistory(false);
  }

  getCardSize() {
    return 8;
  }

  _resolveEntityId(key, domains, suffixes, prefixStartsWith) {
    if (this._config.entities && this._config.entities[key]) {
      return this._config.entities[key];
    }
    const doms = Array.isArray(domains) ? domains : [domains];
    const suffs = Array.isArray(suffixes) ? suffixes : [suffixes];
    const prefixes = [this._config.prefix, this._config.alt_prefix, "avarma"].filter(Boolean);
    const states = (this._hass && this._hass.states) || {};

    // 1. Exakter Treffer
    for (const d of doms) {
      for (const p of prefixes) {
        for (const s of suffs) {
          const eid = `${d}.${p}_${s}`;
          if (eid in states) return eid;
        }
      }
    }

    // 2. Präfix-Suche (robust gegen Unicode-Slugify-Varianten bei P-Parametern)
    if (prefixStartsWith) {
      const allKeys = Object.keys(states);
      for (const d of doms) {
        for (const p of prefixes) {
          const needle = `${d}.${p}_${prefixStartsWith}`;
          const found = allKeys.find((k) => k.startsWith(needle));
          if (found) return found;
        }
      }
    }

    return `${doms[0]}.${prefixes[0]}_${suffs[0]}`;
  }

  _getState(key, domains, suffixes, prefixStartsWith) {
    if (!this._hass) return { eid: null, raw: null, num: NaN };
    const eid = this._resolveEntityId(key, domains, suffixes, prefixStartsWith);
    const obj = this._hass.states[eid];
    if (!obj || obj.state === "unavailable" || obj.state === "unknown") {
      return { eid, raw: null, num: NaN, lastChanged: null };
    }
    return {
      eid,
      raw: obj.state,
      num: Number(obj.state),
      lastChanged: obj.last_changed ? new Date(obj.last_changed).getTime() : null,
    };
  }

  _fmt(val, dec = 1, unit = "") {
    if (val === null || val === undefined || Number.isNaN(val)) {
      return unit ? `-- ${unit}` : "--";
    }
    const s = Number(val).toFixed(dec).replace(".", ",");
    return unit ? `${s} ${unit}` : s;
  }

  _fmtMinSec(totalSec) {
    if (Number.isNaN(totalSec) || totalSec < 0) return "--:--";
    const m = Math.floor(totalSec / 60);
    const s = Math.floor(totalSec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  _openMoreInfo(eid) {
    if (!eid) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: eid },
      })
    );
  }

  async _maybeFetchHistory(force) {
    if (!this._hass || this._fetchingHistory) return;
    const now = Date.now();
    if (!force && now - this._lastHistoryFetch < 60000) return;

    const c00 = this._resolveEntityId("c00", "sensor", "c00_coil_temp_tc");
    const c02 = this._resolveEntityId("c02", "sensor", "c02_ambient_temp");
    const c15 = this._resolveEntityId("c15", "sensor", "c15_compressor_freq");
    const def = this._resolveEntityId("defrost", "binary_sensor", "defrosting_state");
    const eids = [c00, c02, c15, def].filter((e) => e && this._hass.states[e]);
    if (!eids.length) return;

    this._fetchingHistory = true;
    this._lastHistoryFetch = now;
    try {
      // 4 Stunden laden, damit auch die 240-min-Zwangsgrenze abschätzbar ist
      const fetchHours = Math.max(4, Number(this._config.hours) || 3);
      const startIso = new Date(now - fetchHours * 3600 * 1000).toISOString();
      const url = `history/period/${encodeURIComponent(startIso)}?filter_entity_id=${encodeURIComponent(
        eids.join(",")
      )}&minimal_response&no_attributes`;
      const res = await this._hass.callApi("GET", url);
      if (Array.isArray(res)) {
        const map = {};
        for (const series of res) {
          if (Array.isArray(series) && series.length > 0) {
            const eid = series[0].entity_id;
            map[eid] = series
              .map((pt) => ({
                t: new Date(pt.last_changed || pt.lu * 1000).getTime(),
                s: pt.state ?? pt.s,
              }))
              .filter((pt) => !Number.isNaN(pt.t));
          }
        }
        this._history = {
          c00: map[c00] || [],
          c02: map[c02] || [],
          c15: map[c15] || [],
          defrost: map[def] || [],
        };
        this._computeRuntimes();
        this._updateValues();
        this._renderChart();
      }
    } catch (err) {
      // Fallback: Karte funktioniert auch ohne History-API weiter
    } finally {
      this._fetchingHistory = false;
    }
  }

  _computeRuntimes() {
    const now = Date.now();
    const defSeries = this._history.defrost || [];
    const c15Series = this._history.c15 || [];

    // Letztes Ende einer Abtauung bestimmen
    let lastDefrostEnd = 0;
    let currentDefrostStart = null;
    for (let i = 0; i < defSeries.length; i++) {
      const pt = defSeries[i];
      if (pt.s === "on") {
        currentDefrostStart = pt.t;
      } else if (pt.s === "off" && currentDefrostStart !== null) {
        lastDefrostEnd = pt.t;
        currentDefrostStart = null;
      }
    }

    const defState = this._getState("defrost", "binary_sensor", "defrosting_state");
    if (defState.raw === "on") {
      const start = currentDefrostStart || defState.lastChanged || now;
      this._runtime.defrostSec = Math.max(0, (now - start) / 1000);
    } else {
      this._runtime.defrostSec = 0;
    }

    // Kumulierte & kontinuierliche Kompressorlaufzeit (C15 > 0) aus Verlauf berechnen
    if (c15Series.length > 0) {
      let cumMs = 0;
      let contMs = 0;
      const since = lastDefrostEnd || c15Series[0].t;
      for (let i = 0; i < c15Series.length; i++) {
        const cur = c15Series[i];
        const nextT = i + 1 < c15Series.length ? c15Series[i + 1].t : now;
        const hz = Number(cur.s);
        const running = !Number.isNaN(hz) && hz > 0;
        const segStart = Math.max(cur.t, since);
        const segEnd = Math.max(segStart, nextT);
        if (running) {
          cumMs += segEnd - segStart;
          contMs += Math.max(0, nextT - cur.t);
        } else {
          contMs = 0;
        }
      }
      this._runtime.cumMin = cumMs / 60000;
      this._runtime.contMin = contMs / 60000;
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
        .header {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          padding-bottom: 12px;
          border-bottom: 1px solid #1e2530;
          margin-bottom: 14px;
        }
        .title { font-size: 20px; font-weight: 700; color: #f3f4f6; margin: 0; }
        .sub { font-size: 12.5px; color: #94a3b8; margin-top: 3px; }
        .badges { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
        .badge {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 6px 13px;
          border-radius: 999px;
          font-size: 13px;
          font-weight: 700;
          border: 1.5px solid #334155;
          background: #141b26;
          cursor: pointer;
        }
        .dot { width: 9px; height: 9px; border-radius: 50%; background: #94a3b8; }
        .grid {
          display: grid;
          grid-template-columns: 1.12fr 1fr;
          gap: 14px;
          margin-bottom: 14px;
        }
        @media (max-width: 820px) {
          .grid { grid-template-columns: 1fr; }
        }
        .panel {
          background: #141922;
          border: 1px solid #232b38;
          border-radius: 12px;
          padding: 14px;
          box-sizing: border-box;
        }
        .panel-head {
          display: flex;
          justify-content: space-between;
          align-items: center;
          margin-bottom: 10px;
          gap: 8px;
        }
        .panel-title { font-size: 15px; font-weight: 700; color: #e2e8f0; }
        .panel-sub { font-size: 12px; color: #94a3b8; }
        .cond-list { display: flex; flex-direction: column; gap: 8px; }
        .cond-row {
          background: #0f131a;
          border: 1px solid #1f2733;
          border-radius: 9px;
          padding: 8px 11px;
          cursor: pointer;
        }
        .cond-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .cond-left { display: flex; align-items: center; gap: 9px; min-width: 0; }
        .icon-circle {
          width: 20px;
          height: 20px;
          border-radius: 50%;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          font-size: 12px;
          font-weight: 800;
          flex-shrink: 0;
          border: 1.5px solid #64748b;
          color: #94a3b8;
        }
        .cond-name { font-size: 13.5px; font-weight: 600; color: #f1f5f9; }
        .cond-right { display: flex; align-items: center; gap: 8px; flex-shrink: 0; }
        .cond-val { font-size: 13px; font-weight: 600; color: #e2e8f0; }
        .mini-badge {
          font-size: 11.5px;
          font-weight: 700;
          padding: 2px 9px;
          border-radius: 999px;
          border: 1px solid #475569;
          white-space: nowrap;
        }
        .cond-hint { font-size: 11.5px; color: #64748b; margin: 3px 0 6px 29px; }
        .bar-bg {
          height: 5px;
          background: #1e2530;
          border-radius: 3px;
          overflow: hidden;
          margin-left: 29px;
        }
        .bar-fill { height: 100%; border-radius: 3px; transition: width 0.4s ease; }

        .right-col { display: flex; flex-direction: column; gap: 14px; }
        .big-bar-head {
          display: flex;
          justify-content: space-between;
          font-size: 13px;
          font-weight: 600;
          margin-bottom: 5px;
          gap: 8px;
        }
        .big-bar-bg {
          position: relative;
          height: 14px;
          background: #0f131a;
          border: 1px solid #232b38;
          border-radius: 7px;
          overflow: hidden;
          margin-bottom: 4px;
        }
        .big-bar-fill { height: 100%; border-radius: 7px; transition: width 0.4s ease; }
        .big-bar-marker {
          position: absolute;
          top: 0;
          bottom: 0;
          width: 2px;
          background: #22c55e;
        }
        .bar-scale {
          display: flex;
          justify-content: space-between;
          font-size: 11px;
          color: #64748b;
          margin-bottom: 12px;
        }
        .prot-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 10px;
          margin-top: 6px;
        }
        .prot-box {
          background: #0f131a;
          border: 1px solid #1f2733;
          border-radius: 9px;
          padding: 9px 11px;
        }
        .prot-lbl { font-size: 11.5px; font-weight: 600; color: #94a3b8; margin-bottom: 4px; }
        .prot-val { font-size: 13px; font-weight: 700; color: #4ade80; }
        .prot-sub { font-size: 11.5px; color: #94a3b8; margin-top: 3px; }

        .pills-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }
        @media (max-width: 1100px) {
          .pills-grid { grid-template-columns: repeat(2, 1fr); }
        }
        .pill {
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: #2563eb;
          color: #ffffff;
          border-radius: 999px;
          padding: 6px 11px;
          font-size: 12px;
          cursor: pointer;
          gap: 4px;
        }
        .pill span:first-child { color: #dbeafe; }
        .pill span:last-child { font-weight: 700; white-space: nowrap; }

        .chart-head {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 8px;
        }
        .legend { display: flex; flex-wrap: wrap; gap: 12px; font-size: 11.5px; color: #cbd5e1; }
        .leg-item { display: inline-flex; align-items: center; gap: 5px; }
        .leg-swatch { width: 11px; height: 8px; border-radius: 2px; display: inline-block; }
        .chart-svg { width: 100%; height: auto; display: block; }
      </style>
      <ha-card>
        <div class="header">
          <div>
            <div class="title">Avarma Abtau-Monitor</div>
            <div id="hdr-sub" class="sub">Regelwerk nach Abtaukontrolle.pdf • Modus: -- • Abtauungen gesamt: --</div>
          </div>
          <div class="badges">
            <div id="badge-status" class="badge"><span id="dot-status" class="dot"></span><span id="txt-status">--</span></div>
            <div id="badge-hz" class="badge">C15: -- Hz</div>
          </div>
        </div>

        <div class="grid">
          <div class="panel">
            <div class="panel-head">
              <div class="panel-title">Eintrittsbedingungen (Automatisches Abtauen)</div>
              <div class="panel-sub">Alle 6 nötig</div>
            </div>
            <div class="cond-list">
              <div class="cond-row" id="row-1">
                <div class="cond-top">
                  <div class="cond-left"><span id="ic-1" class="icon-circle">•</span><span class="cond-name">1. Verdampfer (C00 ≤ P29)</span></div>
                  <div class="cond-right"><span id="val-1" class="cond-val">--</span><span id="bg-1" class="mini-badge">--</span></div>
                </div>
                <div id="hint-1" class="cond-hint">--</div>
                <div class="bar-bg"><div id="bar-1" class="bar-fill" style="width:0%"></div></div>
              </div>

              <div class="cond-row" id="row-2">
                <div class="cond-top">
                  <div class="cond-left"><span id="ic-2" class="icon-circle">•</span><span class="cond-name">2. Außentemperatur (C02 ≤ P85)</span></div>
                  <div class="cond-right"><span id="val-2" class="cond-val">--</span><span id="bg-2" class="mini-badge">--</span></div>
                </div>
                <div id="hint-2" class="cond-hint">--</div>
                <div class="bar-bg"><div id="bar-2" class="bar-fill" style="width:0%"></div></div>
              </div>

              <div class="cond-row" id="row-3">
                <div class="cond-top">
                  <div class="cond-left"><span id="ic-3" class="icon-circle">•</span><span id="name-3" class="cond-name">3. Vereisungs-ΔT (C02 − C00 ≥ P86)</span></div>
                  <div class="cond-right"><span id="val-3" class="cond-val">--</span><span id="bg-3" class="mini-badge">--</span></div>
                </div>
                <div id="hint-3" class="cond-hint">--</div>
                <div class="bar-bg"><div id="bar-3" class="bar-fill" style="width:0%"></div></div>
              </div>

              <div class="cond-row" id="row-4">
                <div class="cond-top">
                  <div class="cond-left"><span id="ic-4" class="icon-circle">•</span><span class="cond-name">4. Wasserschutz (C07 / C08 &gt; P25)</span></div>
                  <div class="cond-right"><span id="val-4" class="cond-val">--</span><span id="bg-4" class="mini-badge">--</span></div>
                </div>
                <div id="hint-4" class="cond-hint">--</div>
                <div class="bar-bg"><div id="bar-4" class="bar-fill" style="width:0%"></div></div>
              </div>

              <div class="cond-row" id="row-5">
                <div class="cond-top">
                  <div class="cond-left"><span id="ic-5" class="icon-circle">•</span><span class="cond-name">5. Kompressor-Mindestlaufzeit (≥ 5 min)</span></div>
                  <div class="cond-right"><span id="val-5" class="cond-val">--</span><span id="bg-5" class="mini-badge">--</span></div>
                </div>
                <div id="hint-5" class="cond-hint">--</div>
                <div class="bar-bg"><div id="bar-5" class="bar-fill" style="width:0%"></div></div>
              </div>

              <div class="cond-row" id="row-6">
                <div class="cond-top">
                  <div class="cond-left"><span id="ic-6" class="icon-circle">•</span><span class="cond-name">6. Kumulierte Laufzeit (≥ P27)</span></div>
                  <div class="cond-right"><span id="val-6" class="cond-val">--</span><span id="bg-6" class="mini-badge">--</span></div>
                </div>
                <div id="hint-6" class="cond-hint">--</div>
                <div class="bar-bg"><div id="bar-6" class="bar-fill" style="width:0%"></div></div>
              </div>
            </div>
          </div>

          <div class="right-col">
            <div class="panel">
              <div class="panel-head">
                <div class="panel-title">Austrittsbedingungen &amp; Schutz (bei Abtauung)</div>
                <span id="bg-exit" class="mini-badge" style="color:#38bdf8;border-color:#38bdf8;background:#102536">Standby (Aus)</span>
              </div>

              <div class="big-bar-head">
                <span>Verdampfer-Zieltemp. (C00 ≥ P30 für 1 min)</span>
                <span id="exit-c00-txt" style="color:#38bdf8">--</span>
              </div>
              <div class="big-bar-bg">
                <div id="exit-c00-fill" class="big-bar-fill" style="width:0%;background:#38bdf8"></div>
                <div id="exit-p30-mark" class="big-bar-marker" style="left:80%"></div>
              </div>
              <div class="bar-scale">
                <span>-15 °C</span>
                <span id="lbl-p30" style="color:#4ade80">P30 (--)</span>
                <span id="lbl-p30-fast">P30+5 (--)</span>
              </div>

              <div class="big-bar-head">
                <span>Abtau-Dauer (Abbruch bei ≥ P31)</span>
                <span id="exit-time-txt">0:00 / -- min</span>
              </div>
              <div class="big-bar-bg">
                <div id="exit-time-fill" class="big-bar-fill" style="width:0%;background:#38bdf8"></div>
              </div>
              <div class="bar-scale">
                <span>Mindestdauer vor Ausstieg: 1:00 min</span>
                <span id="lbl-p31">Max: -- min</span>
              </div>

              <div class="prot-grid">
                <div class="prot-box" id="box-frost">
                  <div class="prot-lbl">Frostschutz-Abbruch (≤ 3 °C)</div>
                  <div id="prot-frost-val" class="prot-val">--</div>
                  <div id="prot-frost-sub" class="prot-sub">--</div>
                </div>
                <div class="prot-box" id="box-hp">
                  <div class="prot-lbl">Hochdruck-Schutz (C13 vs P52)</div>
                  <div id="prot-hp-val" class="prot-val">--</div>
                  <div id="prot-hp-sub" class="prot-sub">--</div>
                </div>
              </div>
            </div>

            <div class="panel">
              <div class="panel-head">
                <div class="panel-title">Aktive Abtau-Parameter (Modbus 0x2000)</div>
                <div class="panel-sub">Klick = Details / Bearbeiten</div>
              </div>
              <div class="pills-grid">
                <div class="pill" id="pill-p26"><span>P26 Multi.:</span><span id="pv-p26">--</span></div>
                <div class="pill" id="pill-p27"><span>P27 Zyklus:</span><span id="pv-p27">--</span></div>
                <div class="pill" id="pill-p29"><span>P29 Start:</span><span id="pv-p29">--</span></div>
                <div class="pill" id="pill-p30"><span>P30 Ende:</span><span id="pv-p30">--</span></div>
                <div class="pill" id="pill-p31"><span>P31 Max:</span><span id="pv-p31">--</span></div>
                <div class="pill" id="pill-p47"><span>P47 Freq.:</span><span id="pv-p47">--</span></div>
                <div class="pill" id="pill-p85"><span>P85 Außen:</span><span id="pv-p85">--</span></div>
                <div class="pill" id="pill-p86"><span>P86 / P91:</span><span id="pv-p86">--</span></div>
              </div>
            </div>
          </div>
        </div>

        <div class="panel">
          <div class="chart-head">
            <div id="chart-title" class="panel-title">Vereisungs- &amp; Abtauverlauf (letzte 3 Stunden)</div>
            <div class="legend">
              <span class="leg-item"><span class="leg-swatch" style="background:#38bdf8"></span>C02 Außen (°C)</span>
              <span class="leg-item"><span class="leg-swatch" style="background:#a855f7"></span>C00 Verdampfer (°C)</span>
              <span class="leg-item"><span class="leg-swatch" style="background:#f59e0b"></span>ΔT = C02 − C00 (K)</span>
              <span class="leg-item"><span class="leg-swatch" style="background:#22c55e"></span><span id="leg-dt-lbl">P86 Schwelle</span></span>
              <span class="leg-item"><span class="leg-swatch" style="background:#0ea5e9"></span>Abtauung aktiv</span>
            </div>
          </div>
          <svg id="chart-svg" class="chart-svg" viewBox="0 0 1100 220" xmlns="http://www.w3.org/2000/svg"></svg>
        </div>
      </ha-card>
    `;

    this.shadowRoot.querySelector("ha-card").addEventListener("click", (e) => {
      const el = e.target.closest("[data-eid]");
      if (el && el.dataset.eid) this._openMoreInfo(el.dataset.eid);
    });
  }

  _setCond(idx, ok, valTxt, badgeTxt, hintTxt, pct, eid) {
    const col = ok ? "#22c55e" : "#f59e0b";
    const bg = ok ? "#132a1d" : "#2e220f";
    const ic = this.shadowRoot.getElementById(`ic-${idx}`);
    const val = this.shadowRoot.getElementById(`val-${idx}`);
    const bdg = this.shadowRoot.getElementById(`bg-${idx}`);
    const hint = this.shadowRoot.getElementById(`hint-${idx}`);
    const bar = this.shadowRoot.getElementById(`bar-${idx}`);
    const row = this.shadowRoot.getElementById(`row-${idx}`);

    if (ic) {
      ic.textContent = ok ? "✓" : "!";
      ic.style.color = col;
      ic.style.borderColor = col;
      ic.style.background = bg;
    }
    if (val) val.textContent = valTxt;
    if (bdg) {
      bdg.textContent = badgeTxt;
      bdg.style.color = col;
      bdg.style.borderColor = col;
      bdg.style.background = bg;
    }
    if (hint) hint.textContent = hintTxt;
    if (bar) {
      bar.style.width = `${Math.max(0, Math.min(100, pct))}%`;
      bar.style.background = col;
    }
    if (row && eid) row.dataset.eid = eid;
  }

  _updateValues() {
    const c00 = this._getState("c00", "sensor", "c00_coil_temp_tc");
    const c02 = this._getState("c02", "sensor", "c02_ambient_temp");
    const c07 = this._getState("c07", "sensor", "c07_inlet_water_temp_tin");
    const c08 = this._getState("c08", "sensor", "c08_outlet_water_temp_tout");
    const c09 = this._getState("c09", "sensor", "c09_dhw_tank_temp_tdhw");
    const c13 = this._getState("c13", "sensor", "c13_high_pressure_pd");
    const c15 = this._getState("c15", "sensor", "c15_compressor_freq");
    const def = this._getState("defrost", "binary_sensor", "defrosting_state");
    const defCnt = this._getState("defrost_times", "sensor", "defrost_times");

    const p25 = this._getState("p25", ["number", "sensor"], "p25_ac_antifreeze_temperature", "p25_");
    const p26 = this._getState("p26", ["number", "sensor"], "p26_defrost_interval_multiplier", "p26_");
    const p27 = this._getState("p27", ["number", "sensor"], "p27_defrost_cycle", "p27_");
    const p28 = this._getState("p28", ["number", "sensor"], "p28_defrost_mode", "p28_");
    const p29 = this._getState("p29", ["number", "sensor"], "p29_defrost_start_coil_temperature", "p29_");
    const p30 = this._getState("p30", ["number", "sensor"], "p30_defrost_end_coil_temperature", "p30_");
    const p31 = this._getState("p31", ["number", "sensor"], "p31_defrost_working_maximum_time", "p31_");
    const p47 = this._getState("p47", ["number", "sensor"], "p47_compressor_defrost_frequency", "p47_");
    const p52 = this._getState("p52", ["number", "sensor"], "p52_high_pressure_cancel_prohibits_boost_pressure", "p52_");
    const p85 = this._getState("p85", ["number", "sensor"], "p85_ambient_temperature_for_defrosting", "p85_");
    const p86 = this._getState("p86", ["number", "sensor"], "p86_defrost_environment_and_coil_temperature_difference_t1_ambient_temperature_7c", "p86_");
    const p91 = this._getState("p91", ["number", "sensor"], "p91_defrost_environment_and_coil_temperature_difference_t2_ambient_temperature_7c", "p91_");

    const isDefrosting = def.raw === "on";
    const modeLabel = p28.num === 1 ? "Erzwungen (P28 = 1)" : "Automatik (P28 = 0)";
    const hdrSub = this.shadowRoot.getElementById("hdr-sub");
    if (hdrSub) {
      hdrSub.textContent = `Regelwerk nach Abtaukontrolle.pdf  •  Modus: ${modeLabel}  •  Abtauungen gesamt: ${this._fmt(defCnt.num, 0)}`;
    }

    const badgeHz = this.shadowRoot.getElementById("badge-hz");
    if (badgeHz) {
      const running = !Number.isNaN(c15.num) && c15.num > 0;
      badgeHz.textContent = `C15: ${this._fmt(c15.num, 0, "Hz")}`;
      badgeHz.style.borderColor = running ? "#22c55e" : "#475569";
      badgeHz.style.color = running ? "#4ade80" : "#94a3b8";
      badgeHz.style.background = running ? "#14231b" : "#141922";
      badgeHz.dataset.eid = c15.eid || "";
    }

    // 1. C00 <= P29
    const ok1 = !Number.isNaN(c00.num) && !Number.isNaN(p29.num) && c00.num <= p29.num;
    const diff1 = !Number.isNaN(c00.num) && !Number.isNaN(p29.num) ? p29.num - c00.num : NaN;
    this._setCond(
      1,
      ok1,
      `${this._fmt(c00.num, 1, "°C")} ≤ ${this._fmt(p29.num, 1, "°C")}`,
      ok1 ? "Erfüllt" : "Nicht erfüllt",
      Number.isNaN(diff1)
        ? "Warte auf Messwerte"
        : ok1
        ? `C00 liegt ${this._fmt(diff1, 1, "K")} unter Startpunkt`
        : `C00 noch ${this._fmt(-diff1, 1, "K")} über Startpunkt`,
      ok1 ? 100 : Math.max(5, Math.min(95, 100 - (c00.num - p29.num) * 10)),
      c00.eid
    );

    // 2. C02 <= P85
    const ok2 = !Number.isNaN(c02.num) && !Number.isNaN(p85.num) && c02.num <= p85.num;
    this._setCond(
      2,
      ok2,
      `${this._fmt(c02.num, 1, "°C")} ≤ ${this._fmt(p85.num, 1, "°C")}`,
      ok2 ? "Erfüllt" : "Zu warm",
      ok2 ? "Abtaubereich aktiv" : "Außentemperatur über P85-Grenze",
      ok2 ? 100 : 15,
      c02.eid
    );

    // 3. C02 - C00 >= P86 (oder P91 wenn C02 < -7°C)
    const useP91 = !Number.isNaN(c02.num) && c02.num < -7;
    const dtTarget = useP91 ? p91 : p86;
    const dtNow = !Number.isNaN(c02.num) && !Number.isNaN(c00.num) ? c02.num - c00.num : NaN;
    const ok3 = !Number.isNaN(dtNow) && !Number.isNaN(dtTarget.num) && dtNow >= dtTarget.num;
    const name3 = this.shadowRoot.getElementById("name-3");
    if (name3) name3.textContent = `3. Vereisungs-ΔT (C02 − C00 ≥ ${useP91 ? "P91" : "P86"})`;
    this._setCond(
      3,
      ok3,
      `${this._fmt(dtNow, 1, "K")} ≥ ${this._fmt(dtTarget.num, 1, "K")}`,
      ok3 ? "Erfüllt" : "Unter Schwelle",
      useP91 ? "Aktiv: ΔT2 (P91), da C02 < -7 °C (für 30s)" : "Aktiv: ΔT1 (P86), da C02 ≥ -7 °C (für 30s)",
      !Number.isNaN(dtNow) && dtTarget.num > 0 ? (dtNow / dtTarget.num) * 100 : 0,
      dtTarget.eid
    );

    // 4. Wasserschutz C07 > P25 & C08 > P25 (& DHW > 5°C)
    const ok4 =
      !Number.isNaN(c07.num) &&
      !Number.isNaN(c08.num) &&
      !Number.isNaN(p25.num) &&
      c07.num > p25.num &&
      c08.num > p25.num;
    this._setCond(
      4,
      ok4,
      `${this._fmt(c07.num, 1)} / ${this._fmt(c08.num, 1, "°C")} > ${this._fmt(p25.num, 1, "°C")}`,
      ok4 ? "Erfüllt" : "Schutz aktiv",
      `Heizkreis frostsicher (DHW: ${this._fmt(c09.num, 1, "°C")} > 5 °C)`,
      ok4 ? 100 : 20,
      c07.eid
    );

    // 5. Kompressor >= 5 min
    const contMin = this._runtime.contMin;
    const ok5 = !Number.isNaN(contMin) ? contMin >= 5 : !Number.isNaN(c15.num) && c15.num > 0;
    this._setCond(
      5,
      ok5,
      `${this._fmt(contMin, 0, "min")} ≥ 5 min`,
      ok5 ? "Erfüllt" : "Läuft an / Aus",
      !Number.isNaN(c15.num) && c15.num > 0 ? "Kontinuierlicher Lauf aktiv (aus HA-Verlauf)" : "Kompressor steht aktuell",
      !Number.isNaN(contMin) ? (contMin / 5) * 100 : 0,
      c15.eid
    );

    // 6. Kumulierte Laufzeit >= P27
    const cumMin = this._runtime.cumMin;
    const p27Val = p27.num || 50;
    const ok6 = !Number.isNaN(cumMin) && cumMin >= p27Val;
    const remain = !Number.isNaN(cumMin) ? Math.max(0, p27Val - cumMin) : NaN;
    this._setCond(
      6,
      ok6,
      `${this._fmt(cumMin, 0)} / ${this._fmt(p27Val, 0, "min")}`,
      ok6 ? "Erfüllt" : Number.isNaN(remain) ? "Warte" : `noch ${Math.ceil(remain)} min`,
      `P26 = ×${this._fmt(p26.num, 0)}  •  240-min-Zwangsgrenze: ${this._fmt(cumMin, 0)} / 240 min`,
      !Number.isNaN(cumMin) ? (cumMin / p27Val) * 100 : 0,
      p27.eid
    );

    // Header Status Badge
    const metCount = [ok1, ok2, ok3, ok4, ok5, ok6].filter(Boolean).length;
    const stBadge = this.shadowRoot.getElementById("badge-status");
    const stDot = this.shadowRoot.getElementById("dot-status");
    const stTxt = this.shadowRoot.getElementById("txt-status");
    if (stBadge && stDot && stTxt) {
      stBadge.dataset.eid = def.eid || "";
      if (isDefrosting) {
        stTxt.textContent = `ABTAUUNG AKTIV (${this._fmtMinSec(this._runtime.defrostSec)})`;
        stBadge.style.borderColor = "#38bdf8";
        stBadge.style.color = "#38bdf8";
        stBadge.style.background = "#0c2a3e";
        stDot.style.background = "#38bdf8";
      } else if (metCount >= 4) {
        stTxt.textContent = `VEREISUNG LÄUFT (${metCount}/6)`;
        stBadge.style.borderColor = "#f59e0b";
        stBadge.style.color = "#fbbf24";
        stBadge.style.background = "#1e293b";
        stDot.style.background = "#f59e0b";
      } else {
        stTxt.textContent = `NORMALBETRIEB (${metCount}/6)`;
        stBadge.style.borderColor = "#22c55e";
        stBadge.style.color = "#4ade80";
        stBadge.style.background = "#14231b";
        stDot.style.background = "#22c55e";
      }
    }

    // Austrittsbedingungen
    const bgExit = this.shadowRoot.getElementById("bg-exit");
    if (bgExit) {
      bgExit.textContent = isDefrosting ? "Abtauung aktiv" : "Standby (Aus)";
      bgExit.style.color = isDefrosting ? "#4ade80" : "#38bdf8";
      bgExit.style.borderColor = isDefrosting ? "#22c55e" : "#38bdf8";
      bgExit.style.background = isDefrosting ? "#132a1d" : "#102536";
    }

    const p30Val = Number.isNaN(p30.num) ? 20 : p30.num;
    const maxScale = p30Val + 5;
    const minScale = -15;
    const pctC00 = Number.isNaN(c00.num) ? 0 : Math.max(0, Math.min(100, ((c00.num - minScale) / (maxScale - minScale)) * 100));
    const pctP30 = Math.max(0, Math.min(100, ((p30Val - minScale) / (maxScale - minScale)) * 100));
    const exitC00Txt = this.shadowRoot.getElementById("exit-c00-txt");
    const exitC00Fill = this.shadowRoot.getElementById("exit-c00-fill");
    const exitP30Mark = this.shadowRoot.getElementById("exit-p30-mark");
    if (exitC00Txt) exitC00Txt.textContent = `Ist: ${this._fmt(c00.num, 1, "°C")} → Ziel: ${this._fmt(p30Val, 1, "°C")}`;
    if (exitC00Fill) {
      exitC00Fill.style.width = `${pctC00}%`;
      exitC00Fill.style.background = c00.num >= p30Val ? "#22c55e" : "#38bdf8";
    }
    if (exitP30Mark) exitP30Mark.style.left = `${pctP30}%`;
    const lblP30 = this.shadowRoot.getElementById("lbl-p30");
    const lblP30Fast = this.shadowRoot.getElementById("lbl-p30-fast");
    if (lblP30) lblP30.textContent = `P30 (${this._fmt(p30Val, 0, "°C")})`;
    if (lblP30Fast) lblP30Fast.textContent = `P30+5 (${this._fmt(maxScale, 0, "°C")})`;

    const p31Val = Number.isNaN(p31.num) ? 12 : p31.num;
    const exitTimeTxt = this.shadowRoot.getElementById("exit-time-txt");
    const exitTimeFill = this.shadowRoot.getElementById("exit-time-fill");
    const lblP31 = this.shadowRoot.getElementById("lbl-p31");
    if (exitTimeTxt) exitTimeTxt.textContent = `${this._fmtMinSec(this._runtime.defrostSec)} / ${this._fmt(p31Val, 0, "min")}`;
    if (exitTimeFill) exitTimeFill.style.width = `${Math.min(100, (this._runtime.defrostSec / (p31Val * 60)) * 100)}%`;
    if (lblP31) lblP31.textContent = `Max: ${this._fmt(p31Val, 0, "min")}`;

    // Frostschutz & Hochdruck
    const frostOk = (Number.isNaN(c07.num) || c07.num > 3) && (Number.isNaN(c08.num) || c08.num > 3) && (Number.isNaN(c09.num) || c09.num > 3);
    const pfVal = this.shadowRoot.getElementById("prot-frost-val");
    const pfSub = this.shadowRoot.getElementById("prot-frost-sub");
    if (pfVal) {
      pfVal.textContent = `C07: ${this._fmt(c07.num, 1, "°C")} • C08: ${this._fmt(c08.num, 1, "°C")}`;
      pfVal.style.color = frostOk ? "#4ade80" : "#ef4444";
    }
    if (pfSub) {
      pfSub.textContent = `DHW: ${this._fmt(c09.num, 1, "°C")} → ${frostOk ? "OK" : "FROSTSCHUTZ!"}`;
      pfSub.style.color = frostOk ? "#4ade80" : "#ef4444";
    }

    // P52 ist in BarG, C13 in MPa -> P52 * 0.1 = MPa
    const p52Mpa = Number.isNaN(p52.num) ? NaN : p52.num * 0.1;
    const hpOk = Number.isNaN(c13.num) || Number.isNaN(p52Mpa) || c13.num < p52Mpa;
    const hpVal = this.shadowRoot.getElementById("prot-hp-val");
    const hpSub = this.shadowRoot.getElementById("prot-hp-sub");
    if (hpVal) {
      hpVal.textContent = `C13: ${this._fmt(c13.num, 2, "MPa")} ${hpOk ? "<" : "≥"} P52: ${this._fmt(p52Mpa, 2, "MPa")}`;
      hpVal.style.color = hpOk ? "#4ade80" : "#f59e0b";
    }
    if (hpSub) hpSub.textContent = `Abtau-Frequenz P47: ${this._fmt(p47.num, 0, "Hz")} (-10/-20 Hz Limit)`;

    // Parameter-Pills
    const setPill = (id, text, eid) => {
      const v = this.shadowRoot.getElementById(`pv-${id}`);
      const p = this.shadowRoot.getElementById(`pill-${id}`);
      if (v) v.textContent = text;
      if (p && eid) p.dataset.eid = eid;
    };
    setPill("p26", `× ${this._fmt(p26.num, 0)}`, p26.eid);
    setPill("p27", this._fmt(p27.num, 0, "min"), p27.eid);
    setPill("p29", this._fmt(p29.num, 1, "°C"), p29.eid);
    setPill("p30", this._fmt(p30.num, 1, "°C"), p30.eid);
    setPill("p31", this._fmt(p31.num, 0, "min"), p31.eid);
    setPill("p47", this._fmt(p47.num, 0, "Hz"), p47.eid);
    setPill("p85", this._fmt(p85.num, 1, "°C"), p85.eid);
    setPill("p86", `${this._fmt(p86.num, 0)} / ${this._fmt(p91.num, 0, "K")}`, p86.eid);

    const legDt = this.shadowRoot.getElementById("leg-dt-lbl");
    if (legDt) legDt.textContent = `${useP91 ? "P91" : "P86"} Schwelle (${this._fmt(dtTarget.num, 1, "K")})`;
    const ct = this.shadowRoot.getElementById("chart-title");
    if (ct) ct.textContent = `Vereisungs- & Abtauverlauf (letzte ${this._config.hours} Stunden)`;
  }

  _renderChart() {
    const svg = this.shadowRoot.getElementById("chart-svg");
    if (!svg) return;

    const W = 1100, H = 220;
    const px1 = 44, py1 = 14, px2 = W - 16, py2 = H - 28;
    const now = Date.now();
    const spanMs = (Number(this._config.hours) || 3) * 3600 * 1000;
    const tMin = now - spanMs;

    const c00Pts = (this._history.c00 || []).filter((p) => !Number.isNaN(Number(p.s)));
    const c02Pts = (this._history.c02 || []).filter((p) => !Number.isNaN(Number(p.s)));
    const defPts = this._history.defrost || [];

    const p86 = this._getState("p86", ["number", "sensor"], "p86_defrost_environment_and_coil_temperature_difference_t1_ambient_temperature_7c", "p86_");
    const p91 = this._getState("p91", ["number", "sensor"], "p91_defrost_environment_and_coil_temperature_difference_t2_ambient_temperature_7c", "p91_");
    const c02Cur = this._getState("c02", "sensor", "c02_ambient_temp");
    const dtThresh = !Number.isNaN(c02Cur.num) && c02Cur.num < -7 ? p91.num : p86.num;

    // Dynamische Y-Skala
    let yMin = -12, yMax = 22;
    for (const p of [...c00Pts, ...c02Pts]) {
      const v = Number(p.s);
      if (v < yMin + 2) yMin = Math.floor(v / 5) * 5 - 5;
      if (v > yMax - 2) yMax = Math.ceil(v / 5) * 5 + 5;
    }

    const xOf = (t) => px1 + Math.max(0, Math.min(1, (t - tMin) / spanMs)) * (px2 - px1);
    const yOf = (v) => py2 - ((v - yMin) / (yMax - yMin)) * (py2 - py1);

    let out = `<rect x="${px1}" y="${py1}" width="${px2 - px1}" height="${py2 - py1}" rx="6" fill="#0d1117" stroke="#1e2530"/>`;

    // Horizontale Hilfslinien
    for (let v = Math.ceil(yMin / 5) * 5; v <= yMax; v += 5) {
      const y = yOf(v).toFixed(1);
      out += `<line x1="${px1}" y1="${y}" x2="${px2}" y2="${y}" stroke="${v === 0 ? "#334155" : "#1b2230"}" stroke-width="1"/>`;
      out += `<text x="${px1 - 7}" y="${Number(y) + 4}" fill="#64748b" font-size="11" text-anchor="end">${v}°</text>`;
    }

    // Abtau-Intervalle markieren
    let onStart = null;
    for (let i = 0; i < defPts.length; i++) {
      const pt = defPts[i];
      if (pt.s === "on") {
        onStart = Math.max(pt.t, tMin);
      } else if (pt.s === "off" && onStart !== null) {
        const x1 = xOf(onStart), x2 = xOf(pt.t);
        if (x2 > x1) {
          const mins = Math.max(1, Math.round((pt.t - onStart) / 60000));
          out += `<rect x="${x1.toFixed(1)}" y="${py1 + 1}" width="${Math.max(3, x2 - x1).toFixed(1)}" height="${py2 - py1 - 2}" fill="#0c2a3e"/>`;
          if (x2 - x1 > 26) {
            out += `<text x="${((x1 + x2) / 2).toFixed(1)}" y="${py1 + 15}" fill="#38bdf8" font-size="10.5" font-weight="700" text-anchor="middle">${mins}m</text>`;
          }
        }
        onStart = null;
      }
    }
    if (onStart !== null) {
      const x1 = xOf(onStart), x2 = px2;
      out += `<rect x="${x1.toFixed(1)}" y="${py1 + 1}" width="${Math.max(3, x2 - x1).toFixed(1)}" height="${py2 - py1 - 2}" fill="#0c2a3e"/>`;
    }

    // P86 / P91 Schwellenlinie
    if (!Number.isNaN(dtThresh)) {
      const yt = yOf(dtThresh).toFixed(1);
      out += `<line x1="${px1}" y1="${yt}" x2="${px2}" y2="${yt}" stroke="#22c55e" stroke-width="1.5" stroke-dasharray="6,5"/>`;
    }

    const buildPath = (pts) => {
      if (!pts.length) return "";
      let d = "";
      for (let i = 0; i < pts.length; i++) {
        const t = Math.max(pts[i].t, tMin);
        const x = xOf(t).toFixed(1);
        const y = yOf(Number(pts[i].s)).toFixed(1);
        d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
      }
      // Bis "jetzt" fortführen
      const last = pts[pts.length - 1];
      d += ` L ${px2.toFixed(1)} ${yOf(Number(last.s)).toFixed(1)}`;
      return d;
    };

    // ΔT = C02 - C00 berechnen (abgetastet auf C00-Zeitpunkten)
    const dtPts = [];
    if (c00Pts.length && c02Pts.length) {
      let j = 0;
      for (const p0 of c00Pts) {
        while (j + 1 < c02Pts.length && c02Pts[j + 1].t <= p0.t) j++;
        const dt = Math.max(0, Number(c02Pts[j].s) - Number(p0.s));
        dtPts.push({ t: p0.t, s: dt });
      }
    }

    if (c02Pts.length) out += `<path d="${buildPath(c02Pts)}" fill="none" stroke="#38bdf8" stroke-width="2.2"/>`;
    if (c00Pts.length) out += `<path d="${buildPath(c00Pts)}" fill="none" stroke="#a855f7" stroke-width="2.2"/>`;
    if (dtPts.length) out += `<path d="${buildPath(dtPts)}" fill="none" stroke="#f59e0b" stroke-width="1.8"/>`;

    // X-Achse (Zeitmarken)
    const ticks = 6;
    for (let i = 0; i <= ticks; i++) {
      const t = tMin + (spanMs * i) / ticks;
      const d = new Date(t);
      const lbl = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      out += `<text x="${xOf(t).toFixed(1)}" y="${H - 8}" fill="#64748b" font-size="11" text-anchor="middle">${lbl}</text>`;
    }

    svg.innerHTML = out;
  }
}

customElements.define("avarma-abtaukontrolle-card", AvarmaAbtaukontrolleCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "avarma-abtaukontrolle-card",
  name: "Avarma Abtau-Monitor",
  description: "Live-Abtaukontrolle & Vereisungsverlauf nach Abtaukontrolle.pdf",
});
})();


// ==================== github/www/avarma-energie-card.js ====================
(() => {
/**
 * Avarma Energie-, COP- & Takt-Statistik Custom Lovelace Card für Home Assistant
 * Zeigt Live-COP, Leistung (Wärme & Strom), Tages-/Monats-/Jahres-Bilanz sowie
 * einen Live-Leistungsverlauf. Unterstützt optional einen externen Stromzähler (z.B. Shelly)
 * und fällt ansonsten automatisch auf C23 × C21 zurück.
 *
 * Installation:
 * 1. Nach /homeassistant/www/avarma-energie-card.js kopieren.
 * 2. Ressource hinzufügen: /local/avarma-energie-card.js (Typ: JavaScript-Modul)
 * 3. Optional für Tag/Monat/Jahr-Werte: packages/avarma_statistik.yaml in HA einbinden.
 * 4. Karte einfügen:
 *      type: custom:avarma-energie-card
 *      prefix: avarma
 *      # Optional: eigener Stromzähler (überschreibt C23×C21 in der Live-Ansicht)
 *      # power_entity: sensor.shelly_wp_power
 *      hours: 6
 */

class AvarmaEnergieCard extends HTMLElement {
  static getStubConfig() {
    return { prefix: "avarma", hours: 6 };
  }

  getGridOptions() {
    return { columns: 24, min_columns: 12, rows: 8, min_rows: 6 };
  }

  setConfig(config) {
    this._config = {
      prefix: "avarma",
      alt_prefix: "",
      power_entity: "",
      hours: 6,
      ...config,
    };
    this._lastFetch = 0;
    this._hist = { th: [], el: [] };
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    if (this._hass) {
      this._updateUI();
      this._maybeFetchHistory(true);
    }
  }

  set hass(hass) {
    this._hass = hass;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    this._updateUI();
    this._maybeFetchHistory(false);
  }

  getCardSize() {
    return 8;
  }

  _prefixes() {
    return [this._config.prefix, this._config.alt_prefix, "avarma"].filter(Boolean);
  }

  _getExact(eid) {
    if (!this._hass || !eid) return { eid, raw: null, num: NaN, attrs: {} };
    const o = this._hass.states[eid];
    if (!o || o.state === "unavailable" || o.state === "unknown") {
      return { eid, raw: null, num: NaN, attrs: o?.attributes || {} };
    }
    return { eid, raw: o.state, num: Number(o.state), attrs: o.attributes || {} };
  }

  _getPref(domain, suffixes) {
    if (!this._hass) return { eid: null, raw: null, num: NaN, attrs: {} };
    const suffs = Array.isArray(suffixes) ? suffixes : [suffixes];
    const states = this._hass.states || {};
    for (const p of this._prefixes()) {
      for (const s of suffs) {
        const eid = `${domain}.${p}_${s}`;
        if (eid in states) return this._getExact(eid);
      }
    }
    return { eid: null, raw: null, num: NaN, attrs: {} };
  }

  _fmt(val, dec = 2, unit = "") {
    if (val === null || val === undefined || Number.isNaN(val)) {
      return unit ? `-- ${unit}` : "--";
    }
    const s = Number(val).toFixed(dec).replace(".", ",");
    return unit ? `${s} ${unit}` : s;
  }

  _openMoreInfo(eid) {
    if (!eid) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: eid },
      })
    );
  }

  _getLiveElectric() {
    // 1. Explizit in Karte konfiguriert
    if (this._config.power_entity) {
      const ext = this._getExact(this._config.power_entity);
      if (ext.raw !== null && !Number.isNaN(ext.num)) {
        const u = String(ext.attrs.unit_of_measurement || "W").toLowerCase();
        return {
          kw: u === "w" ? ext.num / 1000 : ext.num,
          eid: ext.eid,
          source: `Extern (${ext.eid})`,
        };
      }
    }
    // 2. Vom HA-Package (falls installiert)
    const pkg = this._getExact("sensor.avarma_elektrische_leistung");
    if (pkg.raw !== null && !Number.isNaN(pkg.num)) {
      return {
        kw: pkg.num,
        eid: pkg.eid,
        source: pkg.attrs.quelle || "HA-Statistik",
      };
    }
    // 3. Direkter Fallback aus C23 × C21
    const v = this._getPref("sensor", "c23_ac_power_voltage");
    const a = this._getPref("sensor", "c21_compressor_input_current");
    if (!Number.isNaN(v.num) && !Number.isNaN(a.num)) {
      return {
        kw: (v.num * a.num * 0.95) / 1000,
        eid: a.eid,
        source: "Intern (C23 × C21)",
      };
    }
    return { kw: NaN, eid: null, source: "--" };
  }

  async _maybeFetchHistory(force) {
    if (!this._hass || this._fetching) return;
    const now = Date.now();
    if (!force && now - this._lastFetch < 60000) return;

    const th = this._getPref("sensor", ["warmeleistung", "waermeleistung"]);
    const elInfo = this._getLiveElectric();
    const eids = [th.eid, elInfo.eid].filter((e) => e && this._hass.states[e]);
    if (!eids.length) return;

    this._fetching = true;
    this._lastFetch = now;
    try {
      const hours = Number(this._config.hours) || 6;
      const startIso = new Date(now - hours * 3600 * 1000).toISOString();
      const url = `history/period/${encodeURIComponent(startIso)}?filter_entity_id=${encodeURIComponent(
        eids.join(",")
      )}&minimal_response&no_attributes`;
      const res = await this._hass.callApi("GET", url);
      if (Array.isArray(res)) {
        const map = {};
        for (const ser of res) {
          if (Array.isArray(ser) && ser.length) {
            const eid = ser[0].entity_id;
            map[eid] = ser
              .map((p) => ({
                t: new Date(p.last_changed || p.lu * 1000).getTime(),
                v: Number(p.state ?? p.s),
              }))
              .filter((p) => !Number.isNaN(p.t) && !Number.isNaN(p.v));
          }
        }
        const elUnit = String(this._hass.states[elInfo.eid]?.attributes?.unit_of_measurement || "").toLowerCase();
        const elPts = (map[elInfo.eid] || []).map((p) => ({
          t: p.t,
          v: elUnit === "w" ? p.v / 1000 : elUnit === "a" ? (p.v * 230 * 0.95) / 1000 : p.v,
        }));
        this._hist = { th: map[th.eid] || [], el: elPts };
        this._renderChart();
      }
    } catch {
      // Ignorieren, Live-Werte laufen weiter
    } finally {
      this._fetching = false;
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
        .src-pill {
          font-size: 12px;
          font-weight: 600;
          color: #93c5fd;
          background: #142033;
          border: 1px solid #1e3a5f;
          padding: 5px 12px;
          border-radius: 999px;
        }
        .kpi-grid {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 10px;
          margin-bottom: 14px;
        }
        @media (max-width: 780px) {
          .kpi-grid { grid-template-columns: repeat(2, 1fr); }
        }
        .kpi {
          background: #141922;
          border: 1px solid #232b38;
          border-radius: 12px;
          padding: 12px 14px;
          cursor: pointer;
        }
        .kpi-lbl { font-size: 12px; color: #94a3b8; font-weight: 600; }
        .kpi-val { font-size: 24px; font-weight: 700; margin-top: 4px; color: #f8fafc; }
        .kpi-sub { font-size: 11.5px; color: #64748b; margin-top: 3px; }
        .panel {
          background: #141922;
          border: 1px solid #232b38;
          border-radius: 12px;
          padding: 14px;
          margin-bottom: 14px;
        }
        .panel:last-child { margin-bottom: 0; }
        .panel-title { font-size: 14.5px; font-weight: 700; color: #e2e8f0; margin-bottom: 10px; }
        .table-wrap { overflow-x: auto; }
        table { width: 100%; border-collapse: collapse; font-size: 13px; }
        th {
          text-align: right;
          padding: 8px 10px;
          color: #94a3b8;
          font-size: 11.5px;
          text-transform: uppercase;
          border-bottom: 1px solid #232b38;
        }
        th:first-child, td:first-child { text-align: left; }
        td {
          text-align: right;
          padding: 9px 10px;
          border-bottom: 1px solid #1b2230;
          font-weight: 600;
          color: #e2e8f0;
          white-space: nowrap;
        }
        td:first-child { color: #cbd5e1; }
        .cop-hi { color: #4ade80; }
        .cop-mid { color: #fbbf24; }
        .hint-pkg {
          font-size: 11.5px;
          color: #94a3b8;
          margin-top: 8px;
          display: none;
        }
        .chart-head {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 8px;
          margin-bottom: 8px;
        }
        .legend { display: flex; gap: 14px; font-size: 11.5px; color: #cbd5e1; }
        .leg { display: inline-flex; align-items: center; gap: 5px; }
        .sw { width: 11px; height: 8px; border-radius: 2px; display: inline-block; }
        svg { width: 100%; height: auto; display: block; }
      </style>
      <ha-card>
        <div class="head">
          <div>
            <div class="title">Avarma Energie, COP &amp; Takte</div>
            <div class="sub">Effizienz, Wärmemenge, Stromverbrauch &amp; Kompressor-Statistik</div>
          </div>
          <span id="src-pill" class="src-pill">Stromquelle: --</span>
        </div>

        <div class="kpi-grid">
          <div class="kpi" id="kpi-cop">
            <div class="kpi-lbl">Live-COP</div>
            <div id="v-live-cop" class="kpi-val" style="color:#4ade80">--</div>
            <div id="v-live-ratio" class="kpi-sub">Wärme / Strom</div>
          </div>
          <div class="kpi" id="kpi-th">
            <div class="kpi-lbl">Wärmeleistung</div>
            <div id="v-th-now" class="kpi-val" style="color:#f59e0b">-- kW</div>
            <div id="v-th-day" class="kpi-sub">Heute: -- kWh</div>
          </div>
          <div class="kpi" id="kpi-el">
            <div class="kpi-lbl">Elektr. Leistung</div>
            <div id="v-el-now" class="kpi-val" style="color:#38bdf8">-- kW</div>
            <div id="v-el-day" class="kpi-sub">Heute: -- kWh</div>
          </div>
          <div class="kpi" id="kpi-daycop">
            <div class="kpi-lbl">Tages-COP / Takt</div>
            <div id="v-day-cop" class="kpi-val">--</div>
            <div id="v-day-takt" class="kpi-sub">Ø Takt: -- min</div>
          </div>
        </div>

        <div class="panel">
          <div class="panel-title">Zeitraum-Auswertung (Tag / Monat / Jahr / Gesamt)</div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Zeitraum</th>
                  <th>Wärme</th>
                  <th>Strom</th>
                  <th>COP / JAZ</th>
                  <th>Starts</th>
                  <th>Abtauungen</th>
                  <th>Laufzeit</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Heute</td>
                  <td id="t-w-d">--</td>
                  <td id="t-s-d">--</td>
                  <td id="t-c-d">--</td>
                  <td id="t-st-d">--</td>
                  <td id="t-ab-d">--</td>
                  <td id="t-lz-d">--</td>
                </tr>
                <tr>
                  <td>Monat</td>
                  <td id="t-w-m">--</td>
                  <td id="t-s-m">--</td>
                  <td id="t-c-m">--</td>
                  <td id="t-st-m">--</td>
                  <td id="t-ab-m">--</td>
                  <td id="t-lz-m">--</td>
                </tr>
                <tr>
                  <td>Jahr</td>
                  <td id="t-w-y">--</td>
                  <td id="t-s-y">--</td>
                  <td id="t-c-y">--</td>
                  <td id="t-st-y">--</td>
                  <td id="t-ab-y">--</td>
                  <td id="t-lz-y">--</td>
                </tr>
                <tr>
                  <td>Gesamt (Modbus)</td>
                  <td id="t-w-g">--</td>
                  <td id="t-s-g">--</td>
                  <td id="t-c-g">--</td>
                  <td id="t-st-g">--</td>
                  <td id="t-ab-g">--</td>
                  <td id="t-lz-g">--</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div id="hint-pkg" class="hint-pkg">
            Hinweis: Für Tages-/Monats-/Jahreswerte das Package <code>avarma_statistik.yaml</code> in Home Assistant einbinden.
          </div>
        </div>

        <div class="panel">
          <div class="chart-head">
            <div id="chart-lbl" class="panel-title" style="margin:0">Leistungsverlauf (letzte 6 Stunden)</div>
            <div class="legend">
              <span class="leg"><span class="sw" style="background:#f59e0b"></span>Wärmeleistung (kW)</span>
              <span class="leg"><span class="sw" style="background:#38bdf8"></span>Elektr. Leistung (kW)</span>
            </div>
          </div>
          <svg id="chart-svg" viewBox="0 0 1100 200" xmlns="http://www.w3.org/2000/svg"></svg>
        </div>
      </ha-card>
    `;

    this.shadowRoot.querySelector("ha-card").addEventListener("click", (e) => {
      const el = e.target.closest("[data-eid]");
      if (el && el.dataset.eid) this._openMoreInfo(el.dataset.eid);
    });
  }

  _updateUI() {
    if (!this._hass || !this.shadowRoot) return;
    const sr = this.shadowRoot;

    const thNow = this._getPref("sensor", ["warmeleistung", "waermeleistung"]);
    const elInfo = this._getLiveElectric();
    const thPos = !Number.isNaN(thNow.num) ? Math.max(0, thNow.num) : NaN;
    const liveCop =
      !Number.isNaN(thPos) && !Number.isNaN(elInfo.kw) && elInfo.kw > 0.15 && thPos > 0.05
        ? Math.min(10, thPos / elInfo.kw)
        : 0;

    sr.getElementById("src-pill").textContent = `Stromquelle: ${elInfo.source}`;
    sr.getElementById("v-live-cop").textContent = this._fmt(liveCop, 2);
    sr.getElementById("v-live-ratio").textContent = `${this._fmt(thNow.num, 2, "kW")} / ${this._fmt(elInfo.kw, 2, "kW")}`;
    sr.getElementById("v-th-now").textContent = this._fmt(thNow.num, 2, "kW");
    sr.getElementById("v-el-now").textContent = this._fmt(elInfo.kw, 2, "kW");

    if (thNow.eid) sr.getElementById("kpi-th").dataset.eid = thNow.eid;
    if (elInfo.eid) sr.getElementById("kpi-el").dataset.eid = elInfo.eid;

    // Package-Sensoren (Tag/Monat/Jahr)
    const wd = this._getExact("sensor.avarma_waerme_tag");
    const wm = this._getExact("sensor.avarma_waerme_monat");
    const wy = this._getExact("sensor.avarma_waerme_jahr");
    const wg = this._getExact("sensor.avarma_waermeenergie_gesamt");

    const sd = this._getExact("sensor.avarma_strom_tag");
    const sm = this._getExact("sensor.avarma_strom_monat");
    const sy = this._getExact("sensor.avarma_strom_jahr");
    const sg = this._getExact("sensor.avarma_stromverbrauch_gesamt");

    const cd = this._getExact("sensor.avarma_cop_tag");
    const cm = this._getExact("sensor.avarma_cop_monat");
    const cy = this._getExact("sensor.avarma_cop_jahr");
    const cg = !Number.isNaN(wg.num) && !Number.isNaN(sg.num) && sg.num > 0.05 ? wg.num / sg.num : NaN;

    const std = this._getExact("sensor.avarma_starts_tag");
    const stm = this._getExact("sensor.avarma_starts_monat");
    const sty = this._getExact("sensor.avarma_starts_jahr");
    const stg = this._getPref("sensor", "compressor_total_starts");

    const abd = this._getExact("sensor.avarma_abtauungen_tag");
    const abm = this._getExact("sensor.avarma_abtauungen_monat");
    const aby = this._getExact("sensor.avarma_abtauungen_jahr");
    const abg = this._getPref("sensor", "defrost_times");

    const lzd = this._getExact("sensor.avarma_laufzeit_tag");
    const lzm = this._getExact("sensor.avarma_laufzeit_monat");
    const lzy = this._getExact("sensor.avarma_laufzeit_jahr");
    const lzg = this._getPref("sensor", "c50_compressor_total_running_time");

    const takt = this._getExact("sensor.avarma_taktlaenge_tag");

    sr.getElementById("v-th-day").textContent = `Heute: ${this._fmt(wd.num, 1, "kWh")}`;
    sr.getElementById("v-el-day").textContent = `Heute: ${this._fmt(sd.num, 1, "kWh")}`;
    sr.getElementById("v-day-cop").textContent = this._fmt(cd.num, 2);
    sr.getElementById("v-day-takt").textContent = `Ø Takt heute: ${this._fmt(takt.num, 0, "min")}`;

    const setT = (id, txt) => {
      const el = sr.getElementById(id);
      if (el) el.textContent = txt;
    };
    setT("t-w-d", this._fmt(wd.num, 1, "kWh"));
    setT("t-w-m", this._fmt(wm.num, 1, "kWh"));
    setT("t-w-y", this._fmt(wy.num, 0, "kWh"));
    setT("t-w-g", this._fmt(wg.num, 0, "kWh"));

    setT("t-s-d", this._fmt(sd.num, 1, "kWh"));
    setT("t-s-m", this._fmt(sm.num, 1, "kWh"));
    setT("t-s-y", this._fmt(sy.num, 0, "kWh"));
    setT("t-s-g", this._fmt(sg.num, 0, "kWh"));

    setT("t-c-d", this._fmt(cd.num, 2));
    setT("t-c-m", this._fmt(cm.num, 2));
    setT("t-c-y", this._fmt(cy.num, 2));
    setT("t-c-g", this._fmt(cg, 2));

    setT("t-st-d", this._fmt(std.num, 0));
    setT("t-st-m", this._fmt(stm.num, 0));
    setT("t-st-y", this._fmt(sty.num, 0));
    setT("t-st-g", this._fmt(stg.num, 0));

    setT("t-ab-d", this._fmt(abd.num, 0));
    setT("t-ab-m", this._fmt(abm.num, 0));
    setT("t-ab-y", this._fmt(aby.num, 0));
    setT("t-ab-g", this._fmt(abg.num, 0));

    setT("t-lz-d", this._fmt(lzd.num, 1, "h"));
    setT("t-lz-m", this._fmt(lzm.num, 1, "h"));
    setT("t-lz-y", this._fmt(lzy.num, 0, "h"));
    setT("t-lz-g", this._fmt(lzg.num, 0, "h"));

    const pkgMissing = wd.raw === null && sd.raw === null;
    sr.getElementById("hint-pkg").style.display = pkgMissing ? "block" : "none";
    sr.getElementById("chart-lbl").textContent = `Leistungsverlauf (letzte ${this._config.hours} Stunden)`;
  }

  _renderChart() {
    const svg = this.shadowRoot.getElementById("chart-svg");
    if (!svg) return;
    const W = 1100, H = 200;
    const px1 = 44, py1 = 12, px2 = W - 16, py2 = H - 26;
    const now = Date.now();
    const span = (Number(this._config.hours) || 6) * 3600 * 1000;
    const tMin = now - span;

    const thPts = this._hist.th || [];
    const elPts = this._hist.el || [];

    let yMin = 0, yMax = 10;
    for (const p of [...thPts, ...elPts]) {
      if (p.v < yMin) yMin = Math.floor(p.v / 2) * 2;
      if (p.v > yMax - 1) yMax = Math.ceil((p.v + 1) / 2) * 2;
    }

    const xOf = (t) => px1 + Math.max(0, Math.min(1, (t - tMin) / span)) * (px2 - px1);
    const yOf = (v) => py2 - ((v - yMin) / (yMax - yMin)) * (py2 - py1);

    let out = `<rect x="${px1}" y="${py1}" width="${px2 - px1}" height="${py2 - py1}" rx="6" fill="#0d1117" stroke="#1e2530"/>`;
    const step = yMax - yMin > 16 ? 4 : 2;
    for (let v = yMin; v <= yMax; v += step) {
      const y = yOf(v).toFixed(1);
      out += `<line x1="${px1}" y1="${y}" x2="${px2}" y2="${y}" stroke="${v === 0 ? "#334155" : "#1b2230"}"/>`;
      out += `<text x="${px1 - 7}" y="${Number(y) + 4}" fill="#64748b" font-size="11" text-anchor="end">${v}</text>`;
    }

    const pathOf = (pts) => {
      if (!pts.length) return "";
      let d = "";
      for (let i = 0; i < pts.length; i++) {
        const x = xOf(Math.max(pts[i].t, tMin)).toFixed(1);
        const y = yOf(pts[i].v).toFixed(1);
        d += i === 0 ? `M ${x} ${y}` : ` L ${x} ${y}`;
      }
      d += ` L ${px2.toFixed(1)} ${yOf(pts[pts.length - 1].v).toFixed(1)}`;
      return d;
    };

    if (thPts.length) out += `<path d="${pathOf(thPts)}" fill="none" stroke="#f59e0b" stroke-width="2.2"/>`;
    if (elPts.length) out += `<path d="${pathOf(elPts)}" fill="none" stroke="#38bdf8" stroke-width="2.2"/>`;

    for (let i = 0; i <= 6; i++) {
      const t = tMin + (span * i) / 6;
      const d = new Date(t);
      const lbl = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
      out += `<text x="${xOf(t).toFixed(1)}" y="${H - 7}" fill="#64748b" font-size="11" text-anchor="middle">${lbl}</text>`;
    }

    svg.innerHTML = out;
  }
}

customElements.define("avarma-energie-card", AvarmaEnergieCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "avarma-energie-card",
  name: "Avarma Energie & COP",
  description: "Energie-, COP- & Takt-Statistiken der Avarma Wärmepumpe",
});
})();


// ==================== github/www/avarma-fehler-card.js ====================
(() => {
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
})();


// ==================== github/www/avarma-parameter-card.js ====================
(() => {
/**
 * Avarma Parameter-Tabelle Custom Lovelace Card für Home Assistant
 * Zeigt alle Parameter P00-P136 mit Doku-Erklärung, Suche, Kategorie-Filter
 * und integriertem Schreibschutz-Schalter (5-Minuten-Auto-Lock).
 *
 * Installation:
 * 1. Diese Datei nach /homeassistant/www/avarma-parameter-card.js kopieren.
 * 2. In Home Assistant: Einstellungen -> Dashboards -> (⋮) -> Ressourcen -> Hinzufügen:
 *      URL: /local/avarma-parameter-card.js
 *      Typ: JavaScript-Modul
 * 3. Auf einem eigenen Tab (Ansichtstyp: Panel (1 Karte)) hinzufügen:
 *      type: custom:avarma-parameter-card
 *      prefix: avarma
 */

const AVARMA_P_PARAMS = [{"id": "p00", "code": "P00", "addr": 8192, "cat": "Basis", "title": "Funktionsauswahl 1 (Ein/Aus)", "desc": "0: Aus, 1: Ein", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p01", "code": "P01", "addr": 8193, "cat": "Basis", "title": "Funktionsauswahl 2 (Betriebsart)", "desc": "0: Aus, 1: WW, 2: Heizen, 3: Heizen+WW, 4: Kühlen, 5: Kühlen+WW", "min": 0, "max": 5, "step": 1, "unit": "", "ro": false}, {"id": "p06", "code": "P06", "addr": 8196, "cat": "Basis", "title": "Hysterese Heizen/Kühlen (AC)", "desc": "Schalthysterese für Vorlauf/Rücklauf (1–15 °C)", "min": 1, "max": 15, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p07", "code": "P07", "addr": 8197, "cat": "Basis", "title": "Hysterese Warmwasser (DHW)", "desc": "Schalthysterese Warmwasserspeicher (1–15 °C)", "min": 1, "max": 15, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p08", "code": "P08", "addr": 8198, "cat": "Basis", "title": "Max. Heiztemperatur im Automatikmodus (AU)", "desc": "Obergrenze Vorlauf bei Heizkurve (35–75 °C)", "min": 35, "max": 75, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p09", "code": "P09", "addr": 8199, "cat": "Basis", "title": "Temperatur-Offset im Automatikmodus (AU)", "desc": "Parallelverschiebung der Heizkurve (-10 bis +10 °C)", "min": -10, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p10", "code": "P10", "addr": 8200, "cat": "Sterilisation", "title": "Legionellen-/Sterilisationsintervall", "desc": "Abstand zwischen Zyklen (1–99 Tage)", "min": 1, "max": 99, "step": 1, "unit": "", "ro": false}, {"id": "p11", "code": "P11", "addr": 8201, "cat": "Sterilisation", "title": "Sterilisation Startzeit", "desc": "Startstunde des Zyklus (0–23 Uhr)", "min": 0, "max": 23, "step": 1, "unit": "", "ro": false}, {"id": "p12", "code": "P12", "addr": 8202, "cat": "Sterilisation", "title": "Sterilisation Laufzeit", "desc": "Haltezeit auf Zieltemperatur (5–99 min)", "min": 5, "max": 99, "step": 1, "unit": "", "ro": false}, {"id": "p13", "code": "P13", "addr": 8203, "cat": "Sterilisation", "title": "Sterilisation Zieltemperatur", "desc": "Warmwasser-Zieltemperatur (50–70 °C)", "min": 50, "max": 70, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p14", "code": "P14", "addr": 8204, "cat": "Sterilisation", "title": "Sterilisation Betriebsart", "desc": "0: Automatik, 1: Manuell, 2: Deaktiviert", "min": 0, "max": 2, "step": 1, "unit": "", "ro": false}, {"id": "p15", "code": "P15", "addr": 8205, "cat": "Sterilisation", "title": "Nachtmodus (Flüsterbetrieb) Startzeit", "desc": "Startstunde Nachtabsenkung (0–23 Uhr)", "min": 0, "max": 23, "step": 1, "unit": "", "ro": false}, {"id": "p16", "code": "P16", "addr": 8206, "cat": "Sterilisation", "title": "Nachtmodus (Flüsterbetrieb) Endzeit", "desc": "Endstunde Nachtabsenkung (0–23 Uhr)", "min": 0, "max": 23, "step": 1, "unit": "", "ro": false}, {"id": "p17", "code": "P17", "addr": 8207, "cat": "Sterilisation", "title": "Nachtmodus aktivieren", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p18", "code": "P18", "addr": 8208, "cat": "Basis", "title": "Warmwasser Automatikfunktion (AU)", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p19", "code": "P19", "addr": 8209, "cat": "Basis", "title": "Heizen Automatikfunktion / Heizkurve (AU)", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p20", "code": "P20", "addr": 8210, "cat": "Pumpen", "title": "Betriebsart Umwälzpumpe", "desc": "0: Dauerlauf, 1: Stopp bei Solltemp., 2: 15 min aus / 1 min an", "min": 0, "max": 2, "step": 1, "unit": "", "ro": false}, {"id": "p21", "code": "P21", "addr": 8211, "cat": "Pumpen", "title": "Frostschutz-Laufzeit Wasserpumpe", "desc": "Pumpenlaufzeit im Frostschutz (5–50 min)", "min": 5, "max": 50, "step": 1, "unit": "min", "ro": false}, {"id": "p22", "code": "P22", "addr": 8212, "cat": "Heizstab", "title": "Start-Außentemp. Heizstab Heizen (AC)", "desc": "Außentemp. ab der E-Heizstab Heizen freigibt (-30 bis 20 °C)", "min": -30, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p23", "code": "P23", "addr": 8213, "cat": "Heizstab", "title": "Start-Außentemp. Heizstab Warmwasser (DHW)", "desc": "Außentemp. ab der E-Heizstab WW freigibt (-30 bis 20 °C)", "min": -30, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p24", "code": "P24", "addr": 8214, "cat": "Heizstab", "title": "Stopp-Hysterese Heizstab E1/E2", "desc": "Außentemp.-Hysterese zum Abschalten (1–15 °C)", "min": 1, "max": 15, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p25", "code": "P25", "addr": 8215, "cat": "Schutz", "title": "Frostschutz-Temperatur Heizkreis (AC)", "desc": "Grenzwert für Frostschutz-Aktivierung (-15 bis 5 °C)", "min": -15, "max": 5, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p26", "code": "P26", "addr": 8216, "cat": "Abtauung", "title": "Abtauintervall-Multiplikator", "desc": "0: kein Abtauen, 1/2/3/4: Multiplikator für P27", "min": 0, "max": 4, "step": 1, "unit": "", "ro": false}, {"id": "p27", "code": "P27", "addr": 8217, "cat": "Abtauung", "title": "Abtauzyklus (Basisintervall)", "desc": "Kompressorlaufzeit bis Abtauung (15–99 min, Standard: 50)", "min": 15, "max": 99, "step": 1, "unit": "min", "ro": false}, {"id": "p28", "code": "P28", "addr": 8218, "cat": "Abtauung", "title": "Abtaumodus", "desc": "0: Automatik, 1: Erzwungenes Abtauen (springt danach auf 0)", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p29", "code": "P29", "addr": 8219, "cat": "Abtauung", "title": "Abtau-Starttemperatur Verdampfer (C00)", "desc": "Max. Coil-Temp. für Abtaustart (-8 bis 5 °C, Standard: -3)", "min": -8, "max": 5, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p30", "code": "P30", "addr": 8220, "cat": "Abtauung", "title": "Abtau-Endtemperatur Verdampfer (C00)", "desc": "Ziel-Coil-Temp. zum Beenden (5–30 °C, Standard: 20)", "min": 5, "max": 30, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p31", "code": "P31", "addr": 8221, "cat": "Abtauung", "title": "Maximale Abtaudauer", "desc": "Sicherheits-Abbruchzeit (2–20 min, Standard: 12)", "min": 2, "max": 20, "step": 1, "unit": "min", "ro": false}, {"id": "p32", "code": "P32", "addr": 8222, "cat": "EEV", "title": "Regelungsart Haupt-Expansionsventil (EEV)", "desc": "0: Keine, 1: Tabelle, 2: Manuell, 3: Sauggas-ÜH, 4: Heißgas-ÜH", "min": 0, "max": 4, "step": 1, "unit": "", "ro": false}, {"id": "p33", "code": "P33", "addr": 8223, "cat": "EEV", "title": "EEV manuelle Öffnung Heizen", "desc": "Schrittzahl bei manuellem Modus (50–480 P)", "min": 50, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p34", "code": "P34", "addr": 8224, "cat": "EEV", "title": "EEV manuelle Öffnung Kühlen", "desc": "Schrittzahl bei manuellem Modus (50–480 P)", "min": 50, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p35", "code": "P35", "addr": 8225, "cat": "Basis", "title": "Max. Kompressor-Wassertemp. im WW-Betrieb", "desc": "Darüber nur noch E-Heizstab (0–70 °C)", "min": 0, "max": 70, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p36", "code": "P36", "addr": 8226, "cat": "Heizstab", "title": "Verzögerung zwischen Kompressor und E1-Start", "desc": "Reserviert / Einschaltverzögerung (0–999 min)", "min": 0, "max": 999, "step": 1, "unit": "min", "ro": false}, {"id": "p37", "code": "P37", "addr": 8227, "cat": "Kompressor", "title": "DC-Lüfter Regelvariable Heizen", "desc": "Regelparameter Lüfterdrehzahl Heizen (2–15 °C)", "min": 2, "max": 15, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p38", "code": "P38", "addr": 8228, "cat": "Kompressor", "title": "DC-Lüfter Regelvariable Kühlen", "desc": "Regelparameter Lüfterdrehzahl Kühlen (3–18 °C)", "min": 3, "max": 18, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p39", "code": "P39", "addr": 8229, "cat": "Kompressor", "title": "Inverter-Kompressormodell (reserviert)", "desc": "Werks-Modellcode (0–999)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p40", "code": "P40", "addr": 8230, "cat": "Kompressor", "title": "Kompressor-Frequenzvorgabe Modus", "desc": "0: Manuell, 1: Automatik", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p41", "code": "P41", "addr": 8231, "cat": "Kompressor", "title": "Ölrückführungs-Frequenz Kompressor", "desc": "Frequenz im Ölrückführbetrieb (10–100 Hz)", "min": 10, "max": 100, "step": 1, "unit": "Hz", "ro": false}, {"id": "p42", "code": "P42", "addr": 8232, "cat": "Kompressor", "title": "Stromgrenze Hochfrequenz-Sperre", "desc": "Kein weiteres Hochregeln ab Strom (1–50 A)", "min": 1, "max": 50, "step": 0.1, "unit": "A", "ro": false}, {"id": "p43", "code": "P43", "addr": 8233, "cat": "Kompressor", "title": "Stromgrenze Frequenzreduktion", "desc": "Herunterregeln ab Strom (1–50 A)", "min": 1, "max": 50, "step": 0.1, "unit": "A", "ro": false}, {"id": "p44", "code": "P44", "addr": 8234, "cat": "Kompressor", "title": "Abschaltstrom Kompressor", "desc": "Sicherheitsabschaltung Überstrom (1–50 A)", "min": 1, "max": 50, "step": 0.1, "unit": "A", "ro": false}, {"id": "p45", "code": "P45", "addr": 8235, "cat": "Kompressor", "title": "Maximale Kompressorfrequenz", "desc": "Obergrenze Verdichter (50–120 Hz)", "min": 50, "max": 120, "step": 1, "unit": "Hz", "ro": false}, {"id": "p46", "code": "P46", "addr": 8236, "cat": "Kompressor", "title": "Minimale Kompressorfrequenz", "desc": "Untergrenze Verdichter (0–90 Hz)", "min": 0, "max": 90, "step": 1, "unit": "Hz", "ro": false}, {"id": "p47", "code": "P47", "addr": 8237, "cat": "Abtauung", "title": "Kompressorfrequenz beim Abtauen", "desc": "Ziel-Frequenz im Abtaubetrieb (30–90 Hz)", "min": 30, "max": 90, "step": 1, "unit": "Hz", "ro": false}, {"id": "p48", "code": "P48", "addr": 8238, "cat": "Kompressor", "title": "Max. Frequenz Warmwasserbetrieb", "desc": "2–10 (Anteil an max. eingestellter Frequenz)", "min": 2, "max": 10, "step": 1, "unit": "Hz", "ro": false}, {"id": "p49", "code": "P49", "addr": 8239, "cat": "EEV", "title": "Proportionalfaktor Heißgas-Überhitzung", "desc": "PID-P-Anteil EEV-Regelung (0–9,9)", "min": 0, "max": 9.9, "step": 0.1, "unit": "", "ro": false}, {"id": "p50", "code": "P50", "addr": 8240, "cat": "EEV", "title": "Differentialfaktor Heißgas-Überhitzung", "desc": "PID-D-Anteil EEV-Regelung (0–99)", "min": 0, "max": 99, "step": 1, "unit": "", "ro": false}, {"id": "p51", "code": "P51", "addr": 8241, "cat": "Schutz", "title": "Hochdruck-Grenze Boost-Sperre", "desc": "Kein Hochregeln oberhalb Druck (20–45 BarG)", "min": 20, "max": 45, "step": 0.1, "unit": "BarG", "ro": false}, {"id": "p52", "code": "P52", "addr": 8242, "cat": "Schutz", "title": "Hochdruck-Grenze Freigabe / Abtau-Limit", "desc": "Druckgrenze für Frequenzreduktion (20–45 BarG)", "min": 20, "max": 45, "step": 0.1, "unit": "BarG", "ro": false}, {"id": "p53", "code": "P53", "addr": 8243, "cat": "Schutz", "title": "Hochdruck-Schutzabschaltung", "desc": "Sicherheitsabschaltung Hochdruck (20–45 BarG)", "min": 20, "max": 45, "step": 0.1, "unit": "BarG", "ro": false}, {"id": "p54", "code": "P54", "addr": 8244, "cat": "Schutz", "title": "Niederdruck-Schutzabschaltung", "desc": "Sicherheitsabschaltung Niederdruck (0,1–1,0 BarG)", "min": 0.1, "max": 1.0, "step": 0.01, "unit": "BarG", "ro": false}, {"id": "p55", "code": "P55", "addr": 8245, "cat": "Schutz", "title": "Hochdruck-Schutz Rücksetzhysterese", "desc": "Druckabfall bis Wiederanlauf (1–10 BarG)", "min": 1, "max": 10, "step": 0.1, "unit": "BarG", "ro": false}, {"id": "p56", "code": "P56", "addr": 8246, "cat": "Schutz", "title": "Niederdruck-Schutz Rücksetzhysterese", "desc": "Druckanstieg bis Wiederanlauf (0,1–5,0 BarG)", "min": 0.1, "max": 5.0, "step": 0.01, "unit": "BarG", "ro": false}, {"id": "p57", "code": "P57", "addr": 8247, "cat": "Schutz", "title": "Max. Heißgastemperatur (Schutzabschaltung)", "desc": "Abschaltung bei zu hoher Druckgastemp. (100–125 °C)", "min": 100, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p58", "code": "P58", "addr": 8248, "cat": "Pumpen", "title": "Soll-Spreizung für C1-Pumpendrehzahlregelung", "desc": "Ziel-ΔT der PWM-Umwälzpumpe (3–8 °C)", "min": 3, "max": 8, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p59", "code": "P59", "addr": 8249, "cat": "Pumpen", "title": "Mindestdrehzahl PWM-Wasserpumpe", "desc": "Minimalgeschwindigkeit der Pumpe (20–80 %, Schritte 10 %)", "min": 20, "max": 80, "step": 10, "unit": "%", "ro": false}, {"id": "p60", "code": "P60", "addr": 8250, "cat": "Kompressor", "title": "Maximale DC-Lüfterdrehzahl", "desc": "Obergrenze Ventilator (500–1500 RPM)", "min": 500, "max": 1500, "step": 10, "unit": "RPM", "ro": false}, {"id": "p61", "code": "P61", "addr": 8251, "cat": "Pumpen", "title": "Minimaler Wasserdurchfluss", "desc": "Strömungs-Untergrenze für Alarm (3–80 L/min)", "min": 3, "max": 80, "step": 1, "unit": "L/min", "ro": false}, {"id": "p62", "code": "P62", "addr": 8252, "cat": "Basis", "title": "AC-Funktionsauswahl", "desc": "0: Heizen & Kühlen, 1: nur Kühlen, 2: nur Heizen", "min": 0, "max": 2, "step": 1, "unit": "", "ro": false}, {"id": "p63", "code": "P63", "addr": 8253, "cat": "Basis", "title": "Warmwasser-Funktion (DHW) aktivieren", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p64", "code": "P64", "addr": 8254, "cat": "EEV", "title": "Minimale Öffnung Expansionsventil", "desc": "Untergrenze EEV-Schritte (0–480 P)", "min": 0, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p65", "code": "P65", "addr": 8255, "cat": "Pumpen", "title": "Funktion Wasserpumpe C2", "desc": "0: Zusatzpumpe, 1: Innen-Umwälzpumpe", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p66", "code": "P66", "addr": 8256, "cat": "Basis", "title": "Wasserquelle / Luftkühlung Option", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p67", "code": "P67", "addr": 8257, "cat": "Basis", "title": "Raumthermostat-Regler (reserviert)", "desc": "0: Aus, 1: Aktiv", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p68", "code": "P68", "addr": 8258, "cat": "Pumpen", "title": "Durchflusssensor-Typ", "desc": "0: Strömungsschalter, 1: Durchflussmesser", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p69", "code": "P69", "addr": 8259, "cat": "Kompressor", "title": "Lüfter-Typ", "desc": "0: AC, 1: 1. DC, 2: 2. DC, 3: Zwei DC-Lüfter", "min": 0, "max": 3, "step": 1, "unit": "", "ro": false}, {"id": "p70", "code": "P70", "addr": 8260, "cat": "Basis", "title": "Speicher nach Stromausfall (Auto-Restart)", "desc": "0: Aus, 1: Aktiv (stellt letzten Zustand wieder her)", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p71", "code": "P71", "addr": 8261, "cat": "Kompressor", "title": "DC-Lüfter Drehzahlregelung", "desc": "0: Manuell, 1: Automatik", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p72", "code": "P72", "addr": 8262, "cat": "Kompressor", "title": "DC-Lüfter manuelle Drehzahl", "desc": "Vorgabe bei manuellem Lüfterbetrieb (0–1500 RPM)", "min": 0, "max": 1500, "step": 10, "unit": "RPM", "ro": false}, {"id": "p73", "code": "P73", "addr": 8263, "cat": "Schutz", "title": "Drucksensor-Typ", "desc": "0: Drucksensor (analog), 1: Druckschalter", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p74", "code": "P74", "addr": 8264, "cat": "EEV", "title": "EVI-Ventil (Enthalpie-Einspritzung) Modus", "desc": "0: Keine, 1: Tabelle, 2: Manuell, 3: Automatik", "min": 0, "max": 3, "step": 1, "unit": "", "ro": false}, {"id": "p75", "code": "P75", "addr": 8265, "cat": "EEV", "title": "EVI-Ventil Start-/Handöffnung Heizen", "desc": "Schrittzahl Heizen (40–480 P)", "min": 40, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p76", "code": "P76", "addr": 8266, "cat": "EEV", "title": "EVI-Ventil Start-/Handöffnung Kühlen", "desc": "Schrittzahl Kühlen (40–480 P)", "min": 40, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p77", "code": "P77", "addr": 8267, "cat": "EEV", "title": "EVI-Ventil Ziel-Überhitzung Heizen", "desc": "Soll-Überhitzung Einspritzung (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p78", "code": "P78", "addr": 8268, "cat": "EEV", "title": "EVI-Ventil Ziel-Überhitzung Kühlen", "desc": "Soll-Überhitzung Einspritzung (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p79", "code": "P79", "addr": 8269, "cat": "Basis", "title": "WLAN Daten-Upload-Intervall", "desc": "Sendeintervall Cloud-Modul (Sekunden)", "min": 1, "max": 3600, "step": 1, "unit": "s", "ro": false}, {"id": "p80", "code": "P80", "addr": 8270, "cat": "Kompressor", "title": "Koeffizient min. Kompressorfrequenz", "desc": "Berechnungsfaktor Minimalfrequenz (0–10)", "min": 0, "max": 10, "step": 0.1, "unit": "", "ro": false}, {"id": "p81", "code": "P81", "addr": 8271, "cat": "Heizstab", "title": "Funktionsmodus E1/E2 (Zusatzheizung)", "desc": "0: E-Heizstab, 1: 2. Wärmequelle, 2: Komb. E-Heizer, 3: Komb. Kessel", "min": 0, "max": 3, "step": 1, "unit": "", "ro": false}, {"id": "p82", "code": "P82", "addr": 8272, "cat": "Heizstab", "title": "Start-Außentemp. 2. Wärmequelle", "desc": "Bivalenzpunkt (≤ -15 °C stoppt WP, -30 bis 20 °C)", "min": -30, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p83", "code": "P83", "addr": 8273, "cat": "Pumpen", "title": "WW-Zirkulationspumpe Modus (C3 bei P88=1)", "desc": "0: Aus, 1: Zeitgesteuert, 2: ΔT, 3: Zeit + ΔT", "min": 0, "max": 3, "step": 1, "unit": "", "ro": false}, {"id": "p84", "code": "P84", "addr": 8274, "cat": "Pumpen", "title": "WW-Zirkulationspumpe Einschalt-ΔT", "desc": "Temperaturdifferenz bei P83=2/3 (4–20 °C)", "min": 4, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p85", "code": "P85", "addr": 8275, "cat": "Abtauung", "title": "Max. Außentemperatur für Abtauung (C02)", "desc": "Nur unterhalb dieser Temp. wird abgetaut (0–20 °C)", "min": 0, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p86", "code": "P86", "addr": 8276, "cat": "Abtauung", "title": "Abtau-ΔT1 (Umgebung − Coil) bei C02 ≥ -7 °C", "desc": "Erforderliche Temp.-Differenz (0–20 °C)", "min": 0, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p87", "code": "P87", "addr": 8277, "cat": "Schutz", "title": "Werkseinstellungen wiederherstellen", "desc": "READ-ONLY (Schutz): 1 im Aus-Zustand setzt alles zurück!", "min": 0, "max": 1, "step": 1, "unit": "", "ro": true}, {"id": "p88", "code": "P88", "addr": 8278, "cat": "Pumpen", "title": "Funktion Wasserpumpe C3", "desc": "0: WW-Zusatzpumpe, 1: WW-Zirkulationspumpe", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p89", "code": "P89", "addr": 8279, "cat": "EEV", "title": "Proportionalfaktor Sauggas-Überhitzung", "desc": "PID-P-Anteil Sauggas-Regelung (0–20)", "min": 0, "max": 20, "step": 0.1, "unit": "", "ro": false}, {"id": "p90", "code": "P90", "addr": 8280, "cat": "EEV", "title": "Differentialfaktor Sauggas-Überhitzung", "desc": "PID-D-Anteil Sauggas-Regelung (0–20)", "min": 0, "max": 20, "step": 1, "unit": "", "ro": false}, {"id": "p91", "code": "P91", "addr": 8281, "cat": "Abtauung", "title": "Abtau-ΔT2 (Umgebung − Coil) bei C02 < -7 °C", "desc": "Erforderliche Temp.-Differenz bei starkem Frost (0–20 °C)", "min": 0, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p92", "code": "P92", "addr": 8282, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Heizen (Außen ≤ -5 °C)", "desc": "Soll-Überhitzung bei Kälte (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p93", "code": "P93", "addr": 8283, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Heizen (-5 bis 5 °C)", "desc": "Soll-Überhitzung mittlerer Bereich (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p94", "code": "P94", "addr": 8284, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Heizen (Außen > 25 °C)", "desc": "Soll-Überhitzung warmer Bereich (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p95", "code": "P95", "addr": 8285, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Kühlen", "desc": "Soll-Überhitzung Kühlbetrieb (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p96", "code": "P96", "addr": 8286, "cat": "EEV", "title": "Ziel-Sauggasüberhitzung Heizen (25–45 °C)", "desc": "Soll-Überhitzung hoher Bereich (-5 bis 10 °C)", "min": -5, "max": 10, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p97", "code": "P97", "addr": 8287, "cat": "Kompressor", "title": "Parameter 96 (Frequenzparameter)", "desc": "Einstellbereich 10–100 Hz", "min": 10, "max": 100, "step": 1, "unit": "Hz", "ro": false}, {"id": "p98", "code": "P98", "addr": 8288, "cat": "Pumpen", "title": "Steuersignal G1-Ventil invertieren", "desc": "0: Normal, 1: Invertiert", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p99", "code": "P99", "addr": 8289, "cat": "Pumpen", "title": "Steuersignal G2-Ventil invertieren", "desc": "0: Normal, 1: Invertiert", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p100", "code": "P100", "addr": 8290, "cat": "Pumpen", "title": "Steuersignal G3-Ventil invertieren", "desc": "0: Normal, 1: Invertiert", "min": 0, "max": 1, "step": 1, "unit": "", "ro": false}, {"id": "p101", "code": "P101", "addr": 8291, "cat": "Abtauung", "title": "EEV-Öffnung beim Abtauen", "desc": "Ventilschritte während Abtauung (0–480 P)", "min": 0, "max": 480, "step": 1, "unit": "", "ro": false}, {"id": "p102", "code": "P102", "addr": 8292, "cat": "Schutz", "title": "Max. Spreizung Vor-/Rücklauf (Schutz)", "desc": "Abschaltgrenze zu hohe Spreizung (8–20 °C)", "min": 8, "max": 20, "step": 0.1, "unit": "°C", "ro": false}, {"id": "p103", "code": "P103", "addr": 8293, "cat": "EEV", "title": "EEV-Haltezeit Startöffnung", "desc": "Dauer der festen Startöffnung (0–300 s)", "min": 0, "max": 300, "step": 1, "unit": "s", "ro": false}, {"id": "p104", "code": "P104", "addr": 8294, "cat": "Kompressor", "title": "Startfrequenz für Leistungsberechnung", "desc": "Anfangsfrequenz AC-Regelung (20–60 Hz)", "min": 20, "max": 60, "step": 1, "unit": "Hz", "ro": false}, {"id": "p105", "code": "P105", "addr": 8194, "cat": "Kompressor", "title": "Kompressor Hochlauf-Plattformfrequenz A", "desc": "Zwischenfrequenz beim Anlauf (20–60 Hz)", "min": 20, "max": 60, "step": 1, "unit": "Hz", "ro": false}, {"id": "p106", "code": "P106", "addr": 8195, "cat": "Kompressor", "title": "Kompressor Plattform-Haltezeit A", "desc": "Verweilzeit auf Plattform A (0–300 s)", "min": 0, "max": 300, "step": 1, "unit": "s", "ro": false}, {"id": "p107", "code": "P107", "addr": 8295, "cat": "Basis", "title": "PRt Berechnungswert", "desc": "Regelparameter (1–100)", "min": 1, "max": 100, "step": 1, "unit": "", "ro": false}, {"id": "p108", "code": "P108", "addr": 8296, "cat": "Basis", "title": "RS485 Monitoring-Adresse", "desc": "Modbus-Adresse (0–999)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p109", "code": "P109", "addr": 8297, "cat": "Schutz", "title": "Heißgastemp. Stufe 1 (Frequenzlimit)", "desc": "1. Begrenzungsschwelle Druckgas (80–125 °C)", "min": 80, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p110", "code": "P110", "addr": 8298, "cat": "Schutz", "title": "Heißgastemp. Stufe 2 (Frequenzlimit)", "desc": "2. Begrenzungsschwelle Druckgas (80–125 °C)", "min": 80, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p111", "code": "P111", "addr": 8299, "cat": "Schutz", "title": "Heißgastemp. Stufe 3 (Frequenzlimit)", "desc": "3. Begrenzungsschwelle Druckgas (80–125 °C)", "min": 80, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p112", "code": "P112", "addr": 8300, "cat": "EEV", "title": "EEV-Nachregeltemp. bei hohem Heißgas", "desc": "Starttemp. EEV-Kühlung (80–125 °C)", "min": 80, "max": 125, "step": 1, "unit": "°C", "ro": false}, {"id": "p113", "code": "P113", "addr": 8301, "cat": "EEV", "title": "EEV-Nachregelzeit bei hohem Heißgas", "desc": "Regelintervall (1–120 s)", "min": 1, "max": 120, "step": 1, "unit": "s", "ro": false}, {"id": "p114", "code": "P114", "addr": 8302, "cat": "Kompressor", "title": "Frequenzreduktion nach Erreichen Solltemp.", "desc": "Prozentuale Absenkung (0–60 %)", "min": 0, "max": 60, "step": 1, "unit": "%", "ro": false}, {"id": "p115", "code": "P115", "addr": 8303, "cat": "Schutz", "title": "Max. Vorlauftemperatur (Schutzabschaltung)", "desc": "Übertemperaturschutz Austrittswasser (70–90 °C)", "min": 70, "max": 90, "step": 1, "unit": "°C", "ro": false}, {"id": "p116", "code": "P116", "addr": 8304, "cat": "Heizstab", "title": "Schalter Berechnung el. Zusatzheizung", "desc": "Aktivierung Energieberechnung Heizstab", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p117", "code": "P117", "addr": 8305, "cat": "Heizstab", "title": "Leistung E0 Elektroheizung", "desc": "Nennleistung für Energieberechnung", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p118", "code": "P118", "addr": 8306, "cat": "Heizstab", "title": "Leistung E1 Elektroheizung", "desc": "Nennleistung Stufe 1 für Energieberechnung", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p119", "code": "P119", "addr": 8307, "cat": "Heizstab", "title": "Leistung E2 Elektroheizung", "desc": "Nennleistung Stufe 2 für Energieberechnung", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p120", "code": "P120", "addr": 8308, "cat": "Heizstab", "title": "Reserve-Parameter (P120)", "desc": "Hersteller-Reserve", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p121", "code": "P121", "addr": 8311, "cat": "Estrich & PV", "title": "PV-Aktivierung", "desc": "Aktivierung Photovoltaik-Modus", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p122", "code": "P122", "addr": 8312, "cat": "Estrich & PV", "title": "Estrichtrocknungsprogramm", "desc": "Aktivierung / Auswahl Estrichprogramm", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p123", "code": "P123", "addr": 8313, "cat": "Estrich & PV", "title": "Estrich 1. Phase Dauer", "desc": "Dauer Phase 1 (Tage)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p124", "code": "P124", "addr": 8314, "cat": "Estrich & PV", "title": "Estrich 1. Phase Starttemperatur", "desc": "Vorlauf-Starttemp. Phase 1", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p125", "code": "P125", "addr": 8315, "cat": "Estrich & PV", "title": "Estrich 1. Phase Endtemperatur", "desc": "Vorlauf-Endtemp. Phase 1", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p126", "code": "P126", "addr": 8316, "cat": "Estrich & PV", "title": "Estrich 2. Phase Dauer", "desc": "Dauer Phase 2 (Tage)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p127", "code": "P127", "addr": 8317, "cat": "Estrich & PV", "title": "Estrich 2. Phase Starttemperatur", "desc": "Vorlauf-Starttemp. Phase 2", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p128", "code": "P128", "addr": 8318, "cat": "Estrich & PV", "title": "Estrich 2. Phase Endtemperatur", "desc": "Vorlauf-Endtemp. Phase 2", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p129", "code": "P129", "addr": 8319, "cat": "Estrich & PV", "title": "Estrich 3. Phase Dauer", "desc": "Dauer Phase 3 (Tage)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p130", "code": "P130", "addr": 8320, "cat": "Estrich & PV", "title": "Estrich 3. Phase Starttemperatur", "desc": "Vorlauf-Starttemp. Phase 3", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p131", "code": "P131", "addr": 8321, "cat": "Estrich & PV", "title": "Estrich 3. Phase Endtemperatur", "desc": "Vorlauf-Endtemp. Phase 3", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p132", "code": "P132", "addr": 8322, "cat": "Estrich & PV", "title": "Estrich 4. Phase Dauer", "desc": "Dauer Phase 4 (Tage)", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p133", "code": "P133", "addr": 8323, "cat": "Estrich & PV", "title": "Estrich 4. Phase Starttemperatur", "desc": "Vorlauf-Starttemp. Phase 4", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p134", "code": "P134", "addr": 8324, "cat": "Estrich & PV", "title": "Estrich 4. Phase Endtemperatur", "desc": "Vorlauf-Endtemp. Phase 4", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p135", "code": "P135", "addr": 8325, "cat": "Basis", "title": "AU Heizen Grenztemperatur", "desc": "Obergrenze Heizbetrieb im Automatikmodus", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}, {"id": "p136", "code": "P136", "addr": 8326, "cat": "Basis", "title": "AU Heizen Wiedereinschalttemperatur", "desc": "Rücksetztemperatur Heizbetrieb im Automatikmodus", "min": 0, "max": 999, "step": 1, "unit": "", "ro": false}];

const AVARMA_CATEGORIES = [
  "Alle",
  "Basis",
  "Abtauung",
  "Pumpen",
  "Kompressor",
  "EEV",
  "Heizstab",
  "Sterilisation",
  "Estrich & PV",
  "Schutz",
];

class AvarmaParameterCard extends HTMLElement {
  static getStubConfig() {
    return { prefix: "avarma" };
  }

  getGridOptions() {
    return {
      columns: 24,
      min_columns: 12,
      rows: 12,
      min_rows: 6,
    };
  }

  setConfig(config) {
    this._config = {
      prefix: "avarma",
      alt_prefix: "",
      ...config,
    };
    this._search = "";
    this._category = "Alle";
    this._dirty = {};
    this._savedFlash = {};
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
      this._renderShell();
    }
    if (this._hass) {
      this._updateUI();
    }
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
    return 12;
  }

  _prefixes() {
    return [this._config.prefix, this._config.alt_prefix, "avarma"].filter(Boolean);
  }

  _findLockSwitch() {
    const states = (this._hass && this._hass.states) || {};
    const allKeys = Object.keys(states);
    for (const p of this._prefixes()) {
      const exact = `switch.${p}_p_parameter_schreiben_entsperren`;
      if (exact in states) return exact;
      const fuzzy = allKeys.find(
        (k) => k.startsWith(`switch.${p}_`) && k.includes("schreiben_entsperren")
      );
      if (fuzzy) return fuzzy;
    }
    return null;
  }

  _findParamEntity(pid) {
    const states = (this._hass && this._hass.states) || {};
    const allKeys = Object.keys(states);
    for (const dom of ["number", "sensor"]) {
      for (const p of this._prefixes()) {
        const needle = `${dom}.${p}_${pid}_`;
        const found = allKeys.find((k) => k.startsWith(needle));
        if (found) return { eid: found, domain: dom, stateObj: states[found] };
      }
    }
    return { eid: null, domain: null, stateObj: null };
  }

  _openMoreInfo(eid) {
    if (!eid) return;
    this.dispatchEvent(
      new CustomEvent("hass-more-info", {
        bubbles: true,
        composed: true,
        detail: { entityId: eid },
      })
    );
  }

  _fmtVal(raw, step, unit) {
    if (raw === null || raw === undefined || raw === "unavailable" || raw === "unknown") {
      return "--";
    }
    const num = Number(raw);
    if (Number.isNaN(num)) return String(raw);
    const dec = step < 0.1 ? 2 : step < 1 ? 1 : 0;
    const s = num.toFixed(dec).replace(".", ",");
    return unit ? `${s} ${unit}` : s;
  }

  async _toggleLock() {
    const eid = this._findLockSwitch();
    if (!eid || !this._hass) return;
    const isOn = this._hass.states[eid]?.state === "on";
    await this._hass.callService("switch", isOn ? "turn_off" : "turn_on", {
      entity_id: eid,
    });
  }

  async _saveParam(param, inputEl, btnEl) {
    if (!this._hass || param.ro) return;
    const lockEid = this._findLockSwitch();
    if (lockEid && this._hass.states[lockEid]?.state !== "on") return;

    const info = this._findParamEntity(param.id);
    if (!info.eid || info.domain !== "number") return;

    const rawVal = inputEl.value.replace(",", ".");
    const num = Number(rawVal);
    if (Number.isNaN(num) || num < param.min || num > param.max) {
      inputEl.style.borderColor = "#ef4444";
      return;
    }
    inputEl.style.borderColor = "#334155";
    delete this._dirty[param.id];

    btnEl.disabled = true;
    btnEl.textContent = "...";
    try {
      await this._hass.callService("number", "set_value", {
        entity_id: info.eid,
        value: num,
      });
      this._savedFlash[param.id] = Date.now();
      btnEl.textContent = "✓ OK";
      btnEl.classList.add("saved");
      setTimeout(() => {
        btnEl.textContent = "Speichern";
        btnEl.classList.remove("saved");
        btnEl.disabled = false;
      }, 1600);
    } catch (err) {
      btnEl.textContent = "Fehler";
      setTimeout(() => {
        btnEl.textContent = "Speichern";
        btnEl.disabled = false;
      }, 1800);
    }
  }

  _renderShell() {
    const catBtns = AVARMA_CATEGORIES.map(
      (c) => `<button class="cat-btn${c === "Alle" ? " active" : ""}" data-cat="${c}">${c}</button>`
    ).join("");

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
        .top-bar {
          display: flex;
          flex-wrap: wrap;
          justify-content: space-between;
          align-items: center;
          gap: 12px;
          padding-bottom: 12px;
          border-bottom: 1px solid #1e2530;
          margin-bottom: 12px;
        }
        .title { font-size: 20px; font-weight: 700; color: #f3f4f6; }
        .sub { font-size: 12.5px; color: #94a3b8; margin-top: 2px; }
        .lock-bar {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          padding: 7px 14px;
          border-radius: 999px;
          border: 1.5px solid #ef4444;
          background: #2b1418;
          color: #fca5a5;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .lock-bar.unlocked {
          border-color: #22c55e;
          background: #132a1d;
          color: #4ade80;
        }
        .lock-bar.missing {
          border-color: #475569;
          background: #141922;
          color: #94a3b8;
          cursor: default;
        }
        .controls {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: center;
          margin-bottom: 12px;
        }
        .search-box {
          flex: 1 1 240px;
          min-width: 200px;
          background: #141922;
          border: 1px solid #2b3444;
          border-radius: 10px;
          padding: 8px 12px;
          color: #f1f5f9;
          font-size: 13.5px;
          outline: none;
        }
        .search-box:focus { border-color: #38bdf8; }
        .cats {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .cat-btn {
          background: #141922;
          border: 1px solid #252f3f;
          color: #cbd5e1;
          border-radius: 999px;
          padding: 5px 11px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .cat-btn.active {
          background: #2563eb;
          border-color: #3b82f6;
          color: #ffffff;
        }
        .count-info {
          font-size: 12px;
          color: #64748b;
          margin-bottom: 8px;
        }
        .table-wrap {
          overflow-x: auto;
          border: 1px solid #1e2530;
          border-radius: 12px;
          background: #121720;
        }
        table {
          width: 100%;
          border-collapse: collapse;
          font-size: 13px;
        }
        thead th {
          text-align: left;
          padding: 10px 12px;
          background: #18202c;
          color: #94a3b8;
          font-size: 12px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          border-bottom: 1px solid #232c3b;
          white-space: nowrap;
        }
        tbody tr {
          border-bottom: 1px solid #1b2230;
        }
        tbody tr:hover {
          background: #171e29;
        }
        td {
          padding: 9px 12px;
          vertical-align: middle;
        }
        .col-code {
          white-space: nowrap;
          font-weight: 700;
          color: #38bdf8;
          cursor: pointer;
          width: 72px;
        }
        .addr-tag {
          display: block;
          font-size: 10.5px;
          font-weight: 500;
          color: #64748b;
        }
        .p-title {
          font-weight: 600;
          color: #f1f5f9;
        }
        .p-desc {
          font-size: 11.5px;
          color: #94a3b8;
          margin-top: 2px;
        }
        .cat-pill {
          display: inline-block;
          font-size: 10.5px;
          padding: 2px 7px;
          border-radius: 999px;
          background: #1b2434;
          color: #93c5fd;
          margin-left: 6px;
          font-weight: 600;
        }
        .col-val {
          white-space: nowrap;
          font-weight: 700;
          font-size: 14px;
          color: #e2e8f0;
          text-align: right;
        }
        .col-range {
          white-space: nowrap;
          font-size: 11.5px;
          color: #64748b;
        }
        .edit-wrap {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          white-space: nowrap;
        }
        .num-in {
          width: 76px;
          background: #0d1117;
          border: 1px solid #334155;
          border-radius: 7px;
          padding: 5px 8px;
          color: #f8fafc;
          font-size: 13px;
          font-weight: 600;
          text-align: right;
        }
        .num-in:disabled {
          opacity: 0.45;
          cursor: not-allowed;
        }
        .save-btn {
          background: #2563eb;
          border: none;
          color: #ffffff;
          border-radius: 7px;
          padding: 6px 10px;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
        }
        .save-btn:hover:not(:disabled) { background: #1d4ed8; }
        .save-btn:disabled {
          background: #1e293b;
          color: #64748b;
          cursor: not-allowed;
        }
        .save-btn.saved {
          background: #16a34a;
          color: #ffffff;
        }
        .ro-badge {
          display: inline-block;
          font-size: 11.5px;
          font-weight: 700;
          color: #f59e0b;
          background: #2a1f0f;
          border: 1px solid #92400e;
          border-radius: 999px;
          padding: 3px 9px;
          white-space: nowrap;
        }
      </style>
      <ha-card>
        <div class="top-bar">
          <div>
            <div class="title">Avarma Parameter-Tabelle (P00–P136)</div>
            <div class="sub">Modbus Register 0x2000 • Alle 133 Engineering-Parameter mit Doku-Erklärung</div>
          </div>
          <button id="lock-btn" class="lock-bar">🔒 Schreibschutz aktiv — zum Ändern klicken</button>
        </div>

        <div class="controls">
          <input id="search-in" class="search-box" type="search" placeholder="Suche nach Code oder Begriff (z. B. P27, Abtau, Pumpe, EEV, Heizstab)..." />
          <div class="cats" id="cat-bar">${catBtns}</div>
        </div>

        <div id="count-info" class="count-info">133 Parameter</div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Param.</th>
                <th>Bezeichnung &amp; Erklärung</th>
                <th style="text-align:right">Ist-Wert</th>
                <th>Bereich</th>
                <th>Ändern</th>
              </tr>
            </thead>
            <tbody id="param-tbody"></tbody>
          </table>
        </div>
      </ha-card>
    `;

    this.shadowRoot.getElementById("lock-btn").addEventListener("click", () => this._toggleLock());

    this.shadowRoot.getElementById("search-in").addEventListener("input", (e) => {
      this._search = e.target.value.trim().toLowerCase();
      this._renderRows();
    });

    this.shadowRoot.getElementById("cat-bar").addEventListener("click", (e) => {
      const btn = e.target.closest(".cat-btn");
      if (!btn) return;
      this._category = btn.dataset.cat;
      this.shadowRoot.querySelectorAll(".cat-btn").forEach((b) =>
        b.classList.toggle("active", b.dataset.cat === this._category)
      );
      this._renderRows();
    });

    this._renderRows();
  }

  _getFilteredParams() {
    return AVARMA_P_PARAMS.filter((p) => {
      if (this._category !== "Alle" && p.cat !== this._category) return false;
      if (this._search) {
        const hay = `${p.code} ${p.addr} ${p.title} ${p.desc} ${p.cat}`.toLowerCase();
        if (!hay.includes(this._search)) return false;
      }
      return true;
    });
  }

  _renderRows() {
    const tbody = this.shadowRoot.getElementById("param-tbody");
    if (!tbody) return;
    const list = this._getFilteredParams();
    const countInfo = this.shadowRoot.getElementById("count-info");
    if (countInfo) {
      countInfo.textContent = `${list.length} von ${AVARMA_P_PARAMS.length} Parametern angezeigt`;
    }

    tbody.innerHTML = list
      .map(
        (p) => `
      <tr data-pid="${p.id}">
        <td class="col-code" data-code="${p.id}">
          ${p.code}
          <span class="addr-tag">${p.addr}</span>
        </td>
        <td>
          <div class="p-title">${p.title}<span class="cat-pill">${p.cat}</span></div>
          <div class="p-desc">${p.desc}</div>
        </td>
        <td class="col-val" id="val-${p.id}">--</td>
        <td class="col-range">${p.min}…${p.max}${p.unit ? " " + p.unit : ""}</td>
        <td>
          ${
            p.ro
              ? `<span class="ro-badge">🔒 Read-Only</span>`
              : `<div class="edit-wrap">
                  <input class="num-in" id="in-${p.id}" type="number" min="${p.min}" max="${p.max}" step="${p.step}" disabled />
                  <button class="save-btn" id="btn-${p.id}" disabled>Speichern</button>
                </div>`
          }
        </td>
      </tr>`
      )
      .join("");

    // Events für jede Zeile binden
    for (const p of list) {
      const codeCell = tbody.querySelector(`[data-code="${p.id}"]`);
      if (codeCell) {
        codeCell.addEventListener("click", () => {
          const info = this._findParamEntity(p.id);
          if (info.eid) this._openMoreInfo(info.eid);
        });
      }
      if (!p.ro) {
        const inputEl = this.shadowRoot.getElementById(`in-${p.id}`);
        const btnEl = this.shadowRoot.getElementById(`btn-${p.id}`);
        if (inputEl && btnEl) {
          inputEl.addEventListener("input", () => {
            this._dirty[p.id] = inputEl.value;
          });
          inputEl.addEventListener("keydown", (e) => {
            if (e.key === "Enter") this._saveParam(p, inputEl, btnEl);
          });
          btnEl.addEventListener("click", () => this._saveParam(p, inputEl, btnEl));
        }
      }
    }

    if (this._hass) this._updateUI();
  }

  _updateUI() {
    if (!this._hass || !this.shadowRoot) return;

    // 1. Schreibschutz-Schalter aktualisieren
    const lockBtn = this.shadowRoot.getElementById("lock-btn");
    const lockEid = this._findLockSwitch();
    let unlocked = false;
    if (lockBtn) {
      if (!lockEid) {
        lockBtn.className = "lock-bar missing";
        lockBtn.textContent = "ℹ️ Nur-Lese-Modus (kein Schreibschutz-Schalter gefunden)";
      } else {
        unlocked = this._hass.states[lockEid]?.state === "on";
        lockBtn.className = unlocked ? "lock-bar unlocked" : "lock-bar";
        lockBtn.textContent = unlocked
          ? "🔓 Schreiben entsperrt (Auto-Lock 5 min) — zum Sperren klicken"
          : "🔒 Schreibschutz aktiv — zum Entsperren klicken";
      }
    }

    // 2. Alle sichtbaren Zeilen mit Live-Werten befüllen
    const list = this._getFilteredParams();
    for (const p of list) {
      const info = this._findParamEntity(p.id);
      const valCell = this.shadowRoot.getElementById(`val-${p.id}`);
      const raw = info.stateObj ? info.stateObj.state : null;
      if (valCell) {
        valCell.textContent = this._fmtVal(raw, p.step, p.unit);
      }
      if (!p.ro) {
        const inputEl = this.shadowRoot.getElementById(`in-${p.id}`);
        const btnEl = this.shadowRoot.getElementById(`btn-${p.id}`);
        const canWrite = unlocked && info.domain === "number";
        if (inputEl) {
          inputEl.disabled = !canWrite;
          if (!(p.id in this._dirty) && document.activeElement !== inputEl && this.shadowRoot.activeElement !== inputEl) {
            const num = Number(raw);
            inputEl.value = raw !== null && !Number.isNaN(num) ? String(num) : "";
          }
        }
        if (btnEl && !btnEl.classList.contains("saved")) {
          btnEl.disabled = !canWrite;
        }
      }
    }
  }
}

customElements.define("avarma-parameter-card", AvarmaParameterCard);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "avarma-parameter-card",
  name: "Avarma Parameter-Tabelle",
  description: "Übersicht & geschützte Bearbeitung aller Parameter P00-P136",
});
})();
