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
