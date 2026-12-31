(function () {
  const C = window.ClusterApp;

  function initHistory(dom, hooks) {
    const lastEventAt = {};

    function appendHistRow(parent, leftText, rightText) {
      const div = document.createElement("div");
      div.className = "hist-item";
      const sp = document.createElement("span");
      sp.textContent = leftText;
      div.appendChild(sp);
      if (rightText !== undefined) {
        const st = document.createElement("strong");
        st.textContent = rightText;
        div.appendChild(st);
      }
      parent.appendChild(div);
    }

    function drawCrankChart(curve, alertV) {
      const canvas = dom.crankChartCanvas;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#060b14";
      ctx.fillRect(0, 0, w, h);

      const minV = 8.0, maxV = 15.5;
      const padL = 32, padR = 8, padT = 8, padB = 16;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const yForV = v => padT + ((maxV - Math.max(minV, Math.min(maxV, v))) / (maxV - minV)) * plotH;

      ctx.strokeStyle = "rgba(148,163,184,0.16)";
      ctx.lineWidth = 1;
      ctx.font = "9px monospace";
      ctx.fillStyle = "#64748b";
      [14, 12, 10, 8].forEach(gv => {
        const y = yForV(gv);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
        ctx.fillText(`${gv}V`, 4, y + 3);
      });

      const thY = yForV(Number(alertV) || 9.6);
      ctx.strokeStyle = "rgba(239,68,68,0.55)";
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(padL, thY);
      ctx.lineTo(w - padR, thY);
      ctx.stroke();
      ctx.setLineDash([]);

      const pts = Array.isArray(curve) ? curve : [];
      if (pts.length < 2) {
        ctx.fillStyle = "#64748b";
        ctx.font = "11px sans-serif";
        ctx.fillText("ยังไม่มีกราฟสตาร์ท — สตาร์ทรถขณะต่อ OBD2 หรือกด 'ทดสอบจำลองสตาร์ท'", padL + 8, h / 2 + 3);
        return;
      }

      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      let minIdx = 0;
      pts.forEach((pt, idx) => {
        const x = padL + (idx / (pts.length - 1)) * plotW;
        const y = yForV(pt.v);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        if (pt.v < pts[minIdx].v) minIdx = idx;
      });
      ctx.stroke();

      const mx = padL + (minIdx / (pts.length - 1)) * plotW;
      const my = yForV(pts[minIdx].v);
      ctx.fillStyle = pts[minIdx].v < (Number(alertV) || 9.6) ? "#ef4444" : "#f5d061";
      ctx.beginPath();
      ctx.arc(mx, my, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillText(`${pts[minIdx].v.toFixed(1)}V`, Math.min(w - 36, mx + 5), Math.max(padT + 10, my - 4));
    }

    function renderHistoryAndHealth() {
      const ci = C.crankInfo;
      const evalRes = C.evaluateBatteryAndAlternator(ci, C.settings.crankingAlertV);
      const stMap = {
        GOOD: { cls: "hist-badge good", label: "ปกติ" },
        WEAK: { cls: "hist-badge weak", label: "เฝ้าดู" },
        BAD:  { cls: "hist-badge bad",  label: "ควรตรวจ!" },
        WAIT: { cls: "hist-badge",      label: "รอวัดจริง" }
      };
      const badgeSpec = stMap[evalRes.level] || stMap.WAIT;
      dom.crankBadge.className = badgeSpec.cls;
      dom.crankBadge.textContent = badgeSpec.label;
      if (dom.crankHeadline) dom.crankHeadline.textContent = `🔋 ${evalRes.headline}`;
      dom.crankMinVal.textContent = evalRes.detail + (ci.lastRunAt ? ` (${new Date(ci.lastRunAt).toLocaleTimeString()})` : "");

      const setCard = (el, text, stateCls) => {
        if (!el) return;
        el.textContent = text;
        el.className = "batt-card-val" + (stateCls ? ` ${stateCls}` : "");
      };
      const th = C.settings.crankingAlertV;
      setCard(
        dom.battCrankMin,
        ci.lastMinVolt !== null ? `${ci.lastMinVolt.toFixed(1)}V` : "--.-V",
        ci.lastMinVolt === null ? "" : (ci.lastMinVolt < th ? "bad" : (ci.lastMinVolt < th + 0.6 ? "warn" : "ok"))
      );
      setCard(
        dom.battCrankSec,
        ci.crankDurationSec !== null ? `${ci.crankDurationSec.toFixed(1)} วิ` : "-- วิ",
        ci.crankDurationSec === null ? "" : (ci.crankDurationSec > 2.2 ? "warn" : "ok")
      );
      setCard(
        dom.battRestV,
        ci.restVolt !== null ? `${ci.restVolt.toFixed(1)}V` : "--.-V",
        ci.restVolt === null ? "" : (ci.restVolt < 12.2 ? "warn" : "ok")
      );
      setCard(
        dom.battChargeAvg,
        ci.chargeAvgVolt !== null ? `${ci.chargeAvgVolt.toFixed(1)}V` : "--.-V",
        ci.chargeAvgVolt === null ? "" : (ci.chargeAvgVolt < 13.2 || ci.chargeAvgVolt > 15.1 ? "bad" : "ok")
      );
      setCard(
        dom.battRipple,
        ci.chargeRippleVolt !== null ? `${ci.chargeRippleVolt.toFixed(2)}V` : "--V",
        ci.chargeRippleVolt === null ? "" : (ci.chargeRippleVolt > 0.45 ? "warn" : "ok")
      );
      drawCrankChart(ci.curve, th);

      const period = C.computeTripPeriodStats(C.tripHistory, Date.now());
      if (dom.tripPeriodSummary) {
        dom.tripPeriodSummary.textContent =
          `7 วันล่าสุด: ${period.days7.trips} ทริป • ${period.days7.distKm.toFixed(1)} กม. • ${Math.round(period.days7.costBaht)} บาท | 30 วัน: ${period.days30.trips} ทริป • ${period.days30.distKm.toFixed(1)} กม. • ${Math.round(period.days30.costBaht)} บาท`;
      }

      C.clearElement(dom.tripHistoryList);
      if (C.tripHistory.length === 0) {
        appendHistRow(dom.tripHistoryList, "ยังไม่มีประวัติทริป (จะบันทึกอัตโนมัติเมื่อจอดหรือดับเครื่อง)");
      } else {
        C.tripHistory.forEach(item => {
          const dStr = new Date(item.ts).toLocaleString("th-TH", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
          const bahtTxt = typeof item.costBaht === "number" && item.costBaht > 0 ? ` • ${Math.round(item.costBaht)}฿` : "";
          const left = `${dStr} • ${Number(item.distKm || 0).toFixed(2)} km • ${C.formatDriveTime(item.driveSec || 0)}${bahtTxt}`;
          const right = `${item.fuelStr || "--"} | ${Math.round(item.maxEct || 0)}°C`;
          appendHistRow(dom.tripHistoryList, left, right);
        });
      }

      C.clearElement(dom.eventLogList);
      if (C.eventLog.length === 0) {
        appendHistRow(dom.eventLogList, "ยังไม่มีเหตุการณ์แจ้งเตือนในรอบนี้");
      } else {
        C.eventLog.forEach(ev => {
          const tStr = new Date(ev.ts).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
          appendHistRow(dom.eventLogList, `[${tStr}] ${ev.msg || ""}`, `${Math.round(ev.ect || 0)}°C • ${ev.volt || "--"}V`);
        });
      }
    }

    function recordEvent(kind, msg) {
      const now = Date.now();
      if (kind !== "vin" && kind !== "dtc" && kind !== "crank" && lastEventAt[kind] && (now - lastEventAt[kind] < 15000)) {
        return;
      }
      lastEventAt[kind] = now;
      const snap = hooks.getLiveSnapshot();
      C.eventLog.unshift({
        ts: now,
        kind,
        msg: String(msg || ""),
        speed: snap.speed,
        rpm: snap.rpm,
        ect: snap.ect,
        volt: snap.volt
      });
      if (C.eventLog.length > 40) C.eventLog.length = 40;
      C.saveJson(C.EVENTS_KEY, C.eventLog);
      if (dom.modal.classList.contains("open")) renderHistoryAndHealth();
    }

    function recordTripHistoryEntry(reason, rep) {
      if (reason === "manual" || hooks.isTripRecorded()) return false;
      const isA = C.telemetry.activeTrip === "A";
      const tripDist = isA ? C.telemetry.tripA : C.telemetry.tripB;
      const tripFuel = isA ? C.telemetry.fuelA : C.telemetry.fuelB;
      const driveSec = isA ? C.telemetry.driveSecA : C.telemetry.driveSecB;
      if (tripDist < 0.02 && driveSec < 5) return false;
      hooks.markTripRecorded();
      const avgSpeed = driveSec > 0 ? (tripDist / (driveSec / 3600)) : 0;
      const costBaht = tripFuel * (Number(C.settings.fuelPricePerL) || 36.5);
      C.tripHistory.unshift({
        ts: Date.now(),
        reason,
        distKm: Number(tripDist.toFixed(2)),
        driveSec: Math.round(driveSec),
        avgKmh: Math.round(avgSpeed),
        maxSpeed: C.peaks.maxSpeed,
        maxEct: C.peaks.peakEct,
        minVolt: Number(C.peaks.minVolt.toFixed(1)),
        fuelL: Number(tripFuel.toFixed(3)),
        costBaht: Number(costBaht.toFixed(1)),
        fuelStr: rep.fuelStr
      });
      if (C.tripHistory.length > 20) C.tripHistory.length = 20;
      C.saveJson(C.HISTORY_KEY, C.tripHistory);
      if (dom.modal.classList.contains("open")) renderHistoryAndHealth();
      return true;
    }

    function gradeCrankVoltage(minV, extra) {
      const ex = extra && typeof extra === "object" ? extra : {};
      const cleanMin = Number(minV.toFixed(2));
      C.crankInfo.lastMinVolt = cleanMin;
      if (typeof ex.crankDurationSec === "number" && Number.isFinite(ex.crankDurationSec)) {
        C.crankInfo.crankDurationSec = Number(ex.crankDurationSec.toFixed(2));
      }
      if (typeof ex.restVolt === "number" && Number.isFinite(ex.restVolt)) {
        C.crankInfo.restVolt = Number(ex.restVolt.toFixed(2));
      }
      if (typeof ex.chargeAvgVolt === "number" && Number.isFinite(ex.chargeAvgVolt)) {
        C.crankInfo.chargeAvgVolt = Number(ex.chargeAvgVolt.toFixed(2));
      }
      if (typeof ex.chargeRippleVolt === "number" && Number.isFinite(ex.chargeRippleVolt)) {
        C.crankInfo.chargeRippleVolt = Number(ex.chargeRippleVolt.toFixed(2));
      }
      if (Array.isArray(ex.curve) && ex.curve.length >= 2) {
        C.crankInfo.curve = ex.curve.slice(-36);
      }
      C.crankInfo.lastRunAt = Date.now();
      const ev = C.evaluateBatteryAndAlternator(C.crankInfo, C.settings.crankingAlertV);
      C.crankInfo.status = ev.level;
      C.saveJson(C.CRANK_KEY, C.crankInfo);

      recordEvent("crank", `ผลทดสอบสตาร์ท: ${cleanMin.toFixed(1)}V (${ev.headline})`);
      if (ev.level === "BAD" && C.settings.voiceMode !== "chime") {
        C.audio.speakClusterText(`แจ้งเตือน แรงดันแบตเตอรี่ตอนสตาร์ทตกต่ำกว่าปกติ อยู่ที่ ${cleanMin.toFixed(1)} โวลต์ ควรตรวจเช็กแบตเตอรี่นะคะ`);
      }
      if (dom.modal.classList.contains("open")) renderHistoryAndHealth();
    }

    function updateAlternatorStats(avgV, rippleV) {
      if (!Number.isFinite(avgV) || !Number.isFinite(rippleV)) return;
      C.crankInfo.chargeAvgVolt = Number(avgV.toFixed(2));
      C.crankInfo.chargeRippleVolt = Number(rippleV.toFixed(2));
      const ev = C.evaluateBatteryAndAlternator(C.crankInfo, C.settings.crankingAlertV);
      C.crankInfo.status = ev.level;
    }

    function buildMechanicReportOptions() {
      const snap = hooks.getLiveSnapshot();
      const diag = hooks.getDiagCache ? hooks.getDiagCache() : { dtcCodes: [], freezeFrame: null };
      const svc = C.getNearestService(C.telemetry);
      return {
        carTitle: C.settings.bootTitle,
        vin: C.telemetry.vin || "-",
        odoKm: C.telemetry.odoKm,
        generatedAt: new Date().toLocaleString("th-TH"),
        symptom: dom.mechSymptomInput ? dom.mechSymptomInput.value.trim() : "",
        dtcCodes: diag.dtcCodes || [],
        freezeFrame: diag.freezeFrame || null,
        crankInfo: C.crankInfo,
        crankingAlertV: C.settings.crankingAlertV,
        live: snap,
        nearestSvcText: `${svc.label} (เหลือ ${Math.round(svc.leftKm)} กม.)`
      };
    }

    if (dom.btnExportMechHtml) {
      dom.btnExportMechHtml.onclick = () => {
        const html = C.generateMechanicReportHtml(buildMechanicReportOptions());
        const fname = `mechanic-health-report-${Date.now()}.html`;
        const res = C.downloadTextFile(fname, html, "text/html;charset=utf-8");
        if (dom.mechReportStatus) {
          dom.mechReportStatus.textContent = res && res.ok
            ? `✓ บันทึกแล้ว: ${res.path || fname}`
            : `⚠ บันทึกไม่สำเร็จ`;
        }
      };
    }

    if (dom.btnShareMechText) {
      dom.btnShareMechText.onclick = () => {
        const txt = C.generateMechanicReportText(buildMechanicReportOptions());
        if (typeof window.AndroidOBD === "object" && window.AndroidOBD && typeof window.AndroidOBD.shareTextReport === "function") {
          window.AndroidOBD.shareTextReport("รายงานสุขภาพรถ OBD2", txt);
          if (dom.mechReportStatus) dom.mechReportStatus.textContent = "✓ เปิดหน้าต่างแชร์รายงานแล้ว";
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(txt).then(() => {
            if (dom.mechReportStatus) dom.mechReportStatus.textContent = "✓ คัดลอกสรุปลงคลิปบอร์ดแล้ว";
          }).catch(() => {});
        }
      };
    }

    dom.btnExportHistoryCsv.onclick = () => {
      const header = "timestamp,reason,dist_km,drive_sec,avg_kmh,max_speed,max_ect,min_volt,fuel\n";
      const rows = C.tripHistory.map(t =>
        `${new Date(t.ts).toISOString()},${t.reason},${t.distKm},${t.driveSec},${t.avgKmh},${t.maxSpeed},${t.maxEct},${t.minVolt},"${String(t.fuelStr || "").replace(/"/g, '""')}"`
      ).join("\n");
      C.downloadTextFile(`obd2-trips-${Date.now()}.csv`, header + rows, "text/csv;charset=utf-8");
    };

    dom.btnClearHistory.onclick = () => {
      C.tripHistory.length = 0;
      C.saveJson(C.HISTORY_KEY, C.tripHistory);
      renderHistoryAndHealth();
    };

    dom.btnClearEvents.onclick = () => {
      C.eventLog.length = 0;
      C.saveJson(C.EVENTS_KEY, C.eventLog);
      renderHistoryAndHealth();
    };

    return {
      renderHistoryAndHealth,
      recordEvent,
      recordTripHistoryEntry,
      gradeCrankVoltage,
      updateAlternatorStats
    };
  }

  C.history = { initHistory };
})();
