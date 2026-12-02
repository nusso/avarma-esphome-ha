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
