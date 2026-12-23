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

    function renderHistoryAndHealth() {
      const stMap = {
        GOOD: { cls: "hist-badge good", label: "แบตปกติ" },
        WEAK: { cls: "hist-badge weak", label: "แบตเริ่มอ่อน" },
        BAD:  { cls: "hist-badge bad",  label: "ควรเช็กแบต!" },
        WAIT: { cls: "hist-badge",      label: "รอวัดจริง" }
      };
      const badgeSpec = stMap[C.crankInfo.status] || stMap.WAIT;
      dom.crankBadge.className = badgeSpec.cls;
      dom.crankBadge.textContent = badgeSpec.label;
      dom.crankMinVal.textContent = C.crankInfo.lastMinVolt !== null
        ? `ค่าต่ำสุดขณะสตาร์ทล่าสุด: ${C.crankInfo.lastMinVolt.toFixed(1)}V (${new Date(C.crankInfo.lastRunAt).toLocaleTimeString()})`
        : "ค่าต่ำสุดขณะสตาร์ทล่าสุด: --.-V • สถานะ: รอจับจังหวะสตาร์ท";

      dom.tripHistoryList.replaceChildren();
      if (C.tripHistory.length === 0) {
        appendHistRow(dom.tripHistoryList, "ยังไม่มีประวัติทริป (จะบันทึกอัตโนมัติเมื่อจอดหรือดับเครื่อง)");
      } else {
        C.tripHistory.forEach(item => {
          const dStr = new Date(item.ts).toLocaleString("th-TH", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
          const left = `${dStr} • ${Number(item.distKm || 0).toFixed(2)} km • ${C.formatDriveTime(item.driveSec || 0)}`;
          const right = `${item.fuelStr || "--"} | ${Math.round(item.maxEct || 0)}°C`;
          appendHistRow(dom.tripHistoryList, left, right);
        });
      }

      dom.eventLogList.replaceChildren();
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
      const driveSec = isA ? C.telemetry.driveSecA : C.telemetry.driveSecB;
      if (tripDist < 0.02 && driveSec < 5) return false;
      hooks.markTripRecorded();
      const avgSpeed = driveSec > 0 ? (tripDist / (driveSec / 3600)) : 0;
      C.tripHistory.unshift({
        ts: Date.now(),
        reason,
        distKm: Number(tripDist.toFixed(2)),
        driveSec: Math.round(driveSec),
        avgKmh: Math.round(avgSpeed),
        maxSpeed: C.peaks.maxSpeed,
        maxEct: C.peaks.peakEct,
        minVolt: Number(C.peaks.minVolt.toFixed(1)),
        fuelStr: rep.fuelStr
      });
      if (C.tripHistory.length > 20) C.tripHistory.length = 20;
      C.saveJson(C.HISTORY_KEY, C.tripHistory);
      if (dom.modal.classList.contains("open")) renderHistoryAndHealth();
      return true;
    }

    function gradeCrankVoltage(minV) {
      const cleanMin = Number(minV.toFixed(2));
      let status = "GOOD";
      if (cleanMin < C.settings.crankingAlertV) status = "BAD";
      else if (cleanMin < C.settings.crankingAlertV + 0.6) status = "WEAK";

      C.crankInfo.lastMinVolt = cleanMin;
      C.crankInfo.lastRunAt = Date.now();
      C.crankInfo.status = status;
      C.saveJson(C.CRANK_KEY, C.crankInfo);

      const statusLabel = status === "GOOD" ? "แบตปกติ" : (status === "WEAK" ? "เริ่มอ่อน" : "ควรตรวจเช็กแบตเตอรี่");
      recordEvent("crank", `ผลทดสอบสตาร์ท: ${cleanMin.toFixed(1)}V (${statusLabel})`);
      if (status === "BAD" && C.settings.voiceMode !== "chime") {
        C.audio.speakClusterText(`แจ้งเตือน แรงดันแบตเตอรี่ตอนสตาร์ทตกต่ำกว่าปกติ อยู่ที่ ${cleanMin.toFixed(1)} โวลต์ ควรตรวจเช็กแบตเตอรี่ครับ`);
      }
      if (dom.modal.classList.contains("open")) renderHistoryAndHealth();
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
      gradeCrankVoltage
    };
  }

  C.history = { initHistory };
})();
