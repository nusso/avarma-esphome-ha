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
