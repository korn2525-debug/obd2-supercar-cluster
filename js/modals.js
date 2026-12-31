(function () {
  const C = window.ClusterApp;

  function initModals(dom, hooks) {
    function renderMultiServiceEditor() {
      C.clearElement(dom.multiSvcList);
      Object.keys(C.telemetry.services).forEach(k => {
        const s = C.telemetry.services[k];
        const row = document.createElement("div");
        row.className = "svc-row";

        const lbl = document.createElement("span");
        lbl.textContent = s.label;

        const inpInterval = document.createElement("input");
        inpInterval.type = "number";
        inpInterval.dataset.svckey = k;
        inpInterval.dataset.svcfield = "interval";
        inpInterval.min = "1000";
        inpInterval.max = "200000";
        inpInterval.step = "500";
        inpInterval.value = String(s.interval);
        inpInterval.title = "รอบกำหนด (km)";

        const inpUsed = document.createElement("input");
        inpUsed.type = "number";
        inpUsed.dataset.svckey = k;
        inpUsed.dataset.svcfield = "used";
        inpUsed.min = "0";
        inpUsed.max = "999999";
        inpUsed.step = "50";
        inpUsed.value = String(Math.round(s.used));
        inpUsed.title = "ใช้ไปแล้ว (km)";

        const btnReset = document.createElement("button");
        btnReset.type = "button";
        btnReset.className = "btn btn-dark";
        btnReset.textContent = "รีเซ็ต";
        btnReset.onclick = () => { inpUsed.value = "0"; };

        row.appendChild(lbl);
        row.appendChild(inpInterval);
        row.appendChild(inpUsed);
        row.appendChild(btnReset);
        dom.multiSvcList.appendChild(row);
      });
    }

    dom.settingsTabs.querySelectorAll(".modal-tab").forEach(btn => {
      btn.onclick = () => {
        const key = btn.dataset.stab;
        dom.settingsTabs.querySelectorAll(".modal-tab").forEach(b => b.classList.toggle("active", b === btn));
        ["display", "vehicle", "voice", "history", "ota"].forEach(k => {
          const pane = document.getElementById(`stab_${k}`);
          if (pane) pane.classList.toggle("active", k === key);
        });
        if (key === "history") hooks.renderHistory();
      };
    });

    function openModal() {
      if (!hooks.checkSafetyGate("เมนูตั้งค่า")) return;
      if (dom.setLiteMode) dom.setLiteMode.value = C.settings.liteMode || "auto";
      if (dom.setRenderMode) dom.setRenderMode.value = C.settings.renderMode || "auto";
      if (dom.setAutoExpandSec) dom.setAutoExpandSec.value = String(C.settings.autoExpandSec);
      if (dom.setAutoMiniOnHome) dom.setAutoMiniOnHome.value = C.settings.autoMiniOnHome || "always";
      dom.setBootTitle.value = C.settings.bootTitle;
      dom.setGearMode.value = C.settings.gearMode;
      dom.setShiftRpm.value = C.settings.shiftRpm;
      dom.setEctPreWarn.value = C.settings.ectPreWarn;
      dom.setEctAlert.value = C.settings.ectAlert;
      dom.setSpeedLimit.value = C.settings.speedLimit;
      dom.setVoltAlert.value = C.settings.voltAlert;
      dom.setNightDimPct.value = String(C.settings.nightDimPct);
      dom.lblNightDimPct.textContent = `${C.settings.nightDimPct}%`;
      dom.setAutoNight.checked = C.settings.autoNight;
      dom.setUseSystemOverlay.checked = C.settings.useSystemOverlay;
      dom.setEngineCc.value = C.settings.engineCc;
      dom.setFuelUnit.value = C.settings.fuelUnit;
      if (dom.setFuelPricePerL) dom.setFuelPricePerL.value = String(C.settings.fuelPricePerL);
      dom.setSpeedCalPct.value = C.settings.speedCalPct;
      dom.setOdoKm.value = C.telemetry.odoKm.toFixed(1);
      dom.setPollingMode.value = C.settings.pollingMode;
      dom.setUseGpsCompare.checked = C.settings.useGpsCompare;
      dom.setBootAutoLaunch.checked = C.settings.bootAutoLaunch;
      dom.setVoiceMode.value = C.settings.voiceMode;
      dom.setParkDelaySec.value = String(C.settings.parkDelaySec);
      dom.setWarmupReady.checked = C.settings.warmupReady;
      dom.setAudioDuck.checked = C.settings.audioDuck;
      dom.setAutoIgnitionOff.checked = C.settings.autoIgnitionOff;
      dom.setBrakeAutoPark.checked = C.settings.brakeAutoPark;
      dom.setBrakeForgetAlert.checked = C.settings.brakeForgetAlert;
      dom.setParkOnlyLock.checked = C.settings.parkOnlyLock;
      dom.setSwipeSwitch.checked = C.settings.swipeSwitch;
      dom.setSwcEnabled.checked = C.settings.swcEnabled;
      dom.setPersistPeak.checked = C.settings.persistPeak;
      dom.setDemoBeep.checked = C.settings.demoBeep;
      dom.setCrankingAlertV.value = String(C.settings.crankingAlertV);
      renderMultiServiceEditor();
      hooks.renderHistory();
      dom.modal.classList.add("open");
    }

    dom.setNightDimPct.addEventListener("input", () => {
      const pct = C.clamp(dom.setNightDimPct.value, 20, 85, 55);
      dom.lblNightDimPct.textContent = `${pct}%`;
      document.documentElement.style.setProperty("--night-bright", (pct / 100).toFixed(2));
    });

    dom.setBootAutoLaunch.addEventListener("change", () => {
      if (dom.setBootAutoLaunch.checked) {
        hooks.showToast("Android 10+: แนะนำเปิดสิทธิ์ \"แสดงทับแอปอื่น\" เพื่อให้เปิดอัตโนมัติทำงานได้");
      }
    });

    function saveModalSettings() {
      const s = C.settings;
      const lm = dom.setLiteMode ? dom.setLiteMode.value : "auto";
      s.liteMode = (lm === "on" || lm === "off") ? lm : "auto";
      const rm = dom.setRenderMode ? dom.setRenderMode.value : "auto";
      s.renderMode = (rm === "sw" || rm === "hw") ? rm : "auto";
      if (dom.setAutoExpandSec) s.autoExpandSec = Math.round(C.clamp(dom.setAutoExpandSec.value, 0, 30, 5));
      if (dom.setAutoMiniOnHome) {
        const am = dom.setAutoMiniOnHome.value;
        s.autoMiniOnHome = (am === "off" || am === "obd") ? am : "always";
      }
      const t = dom.setBootTitle.value.trim();
      s.bootTitle = t ? t.slice(0, 28) : C.DEFAULT_SETTINGS.bootTitle;
      s.gearMode = dom.setGearMode.value === "mt" ? "mt" : "cvt";
      s.shiftRpm = C.clamp(dom.setShiftRpm.value, 3000, 7800, C.DEFAULT_SETTINGS.shiftRpm);
      s.ectPreWarn = C.clamp(dom.setEctPreWarn.value, 80, 115, C.DEFAULT_SETTINGS.ectPreWarn);
      s.ectAlert = Math.max(s.ectPreWarn + 2, C.clamp(dom.setEctAlert.value, 85, 120, C.DEFAULT_SETTINGS.ectAlert));
      s.speedLimit = C.clamp(dom.setSpeedLimit.value, 60, 280, C.DEFAULT_SETTINGS.speedLimit);
      s.voltAlert = C.clamp(dom.setVoltAlert.value, 10.5, 13.5, C.DEFAULT_SETTINGS.voltAlert);
      s.nightDimPct = Math.round(C.clamp(dom.setNightDimPct.value, 20, 85, C.DEFAULT_SETTINGS.nightDimPct));
      s.autoNight = Boolean(dom.setAutoNight.checked);
      s.useSystemOverlay = Boolean(dom.setUseSystemOverlay.checked);

      s.engineCc = C.clamp(dom.setEngineCc.value, 600, 6000, C.DEFAULT_SETTINGS.engineCc);
      s.fuelUnit = dom.setFuelUnit.value === "l100" ? "l100" : "kml";
      if (dom.setFuelPricePerL) s.fuelPricePerL = C.clamp(dom.setFuelPricePerL.value, 10, 120, C.DEFAULT_SETTINGS.fuelPricePerL);
      s.speedCalPct = C.clamp(dom.setSpeedCalPct.value, -15, 15, 0);
      const pm = dom.setPollingMode.value;
      s.pollingMode = (pm === "fast" || pm === "eco") ? pm : "normal";
      s.useGpsCompare = Boolean(dom.setUseGpsCompare.checked);
      s.bootAutoLaunch = Boolean(dom.setBootAutoLaunch.checked);
      C.telemetry.odoKm = C.clamp(dom.setOdoKm.value, 0, 999999, C.telemetry.odoKm);

      dom.multiSvcList.querySelectorAll("input[data-svckey]").forEach(inp => {
        const k = inp.dataset.svckey, field = inp.dataset.svcfield;
        if (C.telemetry.services[k]) {
          C.telemetry.services[k][field] = field === "interval"
            ? C.clamp(inp.value, 1000, 200000, C.telemetry.services[k].interval)
            : C.clamp(inp.value, 0, 999999, C.telemetry.services[k].used);
        }
      });
      s.serviceIntervalKm = C.telemetry.services.engineOil.interval;
      C.telemetry.serviceUsedKm = C.telemetry.services.engineOil.used;

      const vm = dom.setVoiceMode.value;
      s.voiceMode = (vm === "chime" || vm === "full") ? vm : "alerts";
      s.parkDelaySec = C.clamp(dom.setParkDelaySec.value, 0, 30, 5);
      s.warmupReady = Boolean(dom.setWarmupReady.checked);
      s.audioDuck = Boolean(dom.setAudioDuck.checked);
      s.autoIgnitionOff = Boolean(dom.setAutoIgnitionOff.checked);
      s.brakeAutoPark = Boolean(dom.setBrakeAutoPark.checked);
      s.brakeForgetAlert = Boolean(dom.setBrakeForgetAlert.checked);
      s.parkOnlyLock = Boolean(dom.setParkOnlyLock.checked);
      s.swipeSwitch = Boolean(dom.setSwipeSwitch.checked);
      s.swcEnabled = Boolean(dom.setSwcEnabled.checked);
      s.persistPeak = Boolean(dom.setPersistPeak.checked);
      s.demoBeep = Boolean(dom.setDemoBeep.checked);
      s.crankingAlertV = C.clamp(dom.setCrankingAlertV.value, 8.5, 11.5, C.DEFAULT_SETTINGS.crankingAlertV);

      if (typeof window.AndroidOBD === "object" && window.AndroidOBD) {
        try {
          if (typeof window.AndroidOBD.setRenderMode === "function") window.AndroidOBD.setRenderMode(s.renderMode);
          if (typeof window.AndroidOBD.setAutoMiniOnHome === "function") window.AndroidOBD.setAutoMiniOnHome(s.autoMiniOnHome);
          if (typeof window.AndroidOBD.setPollingMode === "function") window.AndroidOBD.setPollingMode(s.pollingMode);
          if (typeof window.AndroidOBD.setBootAutoLaunch === "function") window.AndroidOBD.setBootAutoLaunch(s.bootAutoLaunch);
          if ((s.bootAutoLaunch || s.autoMiniOnHome !== "off") && typeof window.AndroidOBD.hasOverlayPermission === "function" && !window.AndroidOBD.hasOverlayPermission()) {
            hooks.showToast("⚠ แนะนำเปิดสิทธิ์ \"แสดงทับแอปอื่น\" เพื่อให้ Mini HUD / Boot Auto-Launch ทำงาน");
          }
        } catch {}
      }

      C.saveJson(C.SETTINGS_KEY, s);
      C.saveJson(C.TELEMETRY_KEY, C.telemetry);
      if (s.persistPeak) C.saveJson(C.PEAK_KEY, C.peaks);

      hooks.onSettingsSaved();
      dom.modal.classList.remove("open");
      hooks.showCleanHud();
    }

    dom.btnSplitMaps.onclick = () => {
      if (typeof window.AndroidOBD === "object" && window.AndroidOBD && typeof window.AndroidOBD.openSplitMaps === "function") {
        window.AndroidOBD.openSplitMaps();
      } else {
        window.open("https://maps.google.com", "_blank", "noopener,noreferrer");
      }
    };

    dom.btnSettings.onclick = openModal;
    dom.btnCloseSettings.onclick = () => { dom.modal.classList.remove("open"); hooks.showCleanHud(); };
    dom.modal.addEventListener("click", e => { if (e.target === dom.modal) { dom.modal.classList.remove("open"); hooks.showCleanHud(); } });
    dom.modal.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.tagName === "INPUT") saveModalSettings(); });
    dom.btnSaveSettings.onclick = saveModalSettings;
    dom.btnResetOdo.onclick = () => { dom.setOdoKm.value = "0.0"; };
    dom.btnTestVoice.onclick = async () => {
      const prevMode = C.settings.voiceMode;
      C.settings.voiceMode = dom.setVoiceMode.value;
      await C.audio.playEvChime("park");
      if (C.settings.voiceMode !== "chime") {
        C.audio.speakClusterText("ทดสอบระบบเสียงเตือนค่ะ สภาพรถปกติ พร้อมเดินทางค่ะ");
      }
      C.settings.voiceMode = prevMode;
    };

    dom.btnExportJson.onclick = () => {
      const payload = {
        version: C.APP_VERSION,
        exportedAt: new Date().toISOString(),
        settings: C.settings,
        telemetry: C.telemetry,
        peaks: C.peaks,
        tripHistory: C.tripHistory,
        eventLog: C.eventLog,
        crankInfo: C.crankInfo
      };
      C.downloadTextFile(`obd2-backup-${Date.now()}.json`, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
    };
    dom.btnExportCsv.onclick = () => C.views.exportGraphCsv();
    dom.btnImportJson.onclick = () => dom.importJsonFile.click();
    dom.importJsonFile.onchange = e => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || "{}"));
          if (parsed.settings && typeof parsed.settings === "object") C.saveJson(C.SETTINGS_KEY, parsed.settings);
          if (parsed.telemetry && typeof parsed.telemetry === "object") C.saveJson(C.TELEMETRY_KEY, parsed.telemetry);
          if (parsed.peaks && typeof parsed.peaks === "object") C.saveJson(C.PEAK_KEY, parsed.peaks);
          if (Array.isArray(parsed.tripHistory)) {
            const safeHist = parsed.tripHistory.slice(0, 20).map(item => ({
              ts: C.clamp(item && item.ts, 0, 9999999999999, Date.now()),
              reason: String((item && item.reason) || "park").slice(0, 16),
              distKm: C.clamp(item && item.distKm, 0, 999999, 0),
              driveSec: C.clamp(item && item.driveSec, 0, 99999999, 0),
              avgKmh: C.clamp(item && item.avgKmh, 0, 350, 0),
              maxSpeed: C.clamp(item && item.maxSpeed, 0, 350, 0),
              maxEct: C.clamp(item && item.maxEct, 0, 150, 86),
              minVolt: C.clamp(item && item.minVolt, 8, 16, 13.8),
              fuelStr: String((item && item.fuelStr) || "--.-").slice(0, 24)
            }));
            C.saveJson(C.HISTORY_KEY, safeHist);
            C.tripHistory.splice(0, C.tripHistory.length, ...safeHist);
          }
          if (Array.isArray(parsed.eventLog)) {
            const safeEvents = parsed.eventLog.slice(0, 40).map(ev => ({
              ts: C.clamp(ev && ev.ts, 0, 9999999999999, Date.now()),
              kind: String((ev && ev.kind) || "info").slice(0, 20),
              msg: String((ev && ev.msg) || "").slice(0, 120),
              speed: C.clamp(ev && ev.speed, 0, 350, 0),
              rpm: C.clamp(ev && ev.rpm, 0, 9000, 0),
              ect: C.clamp(ev && ev.ect, 0, 150, 86),
              volt: C.clamp(ev && ev.volt, 8, 16, 13.8)
            }));
            C.saveJson(C.EVENTS_KEY, safeEvents);
            C.eventLog.splice(0, C.eventLog.length, ...safeEvents);
          }
          if (parsed.crankInfo && typeof parsed.crankInfo === "object") {
            C.saveJson(C.CRANK_KEY, parsed.crankInfo);
            Object.assign(C.crankInfo, C.loadCrankInfo());
          }
          Object.assign(C.settings, C.loadSettings());
          Object.assign(C.telemetry, C.loadTelemetry(C.settings));
          Object.assign(C.peaks, C.loadPeaks(C.settings.persistPeak));
          hooks.onDataImported();
          openModal();
        } catch {}
      };
      reader.readAsText(f);
      dom.importJsonFile.value = "";
    };

    return { openModal, renderMultiServiceEditor };
  }

  C.modals = { initModals };
})();
