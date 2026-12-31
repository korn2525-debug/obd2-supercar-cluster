(function () {
  const C = window.ClusterApp;
  const {
    settings, telemetry, peaks,
    clamp, damp, saveJson, getNearestService, formatDriveTime, estimateFuelLph, computeGearLabel
  } = C;

  const dom = {
    clusterHousing: document.getElementById("clusterHousing"),
    cockpitBody: document.getElementById("cockpitBody"),
    bootOverlay: document.getElementById("bootOverlay"),
    bootTitleText: document.getElementById("bootTitleText"),
    cleanToast: document.getElementById("cleanToast"),
    cleanHud: document.getElementById("cleanHud"),
    hudViewCycle: document.getElementById("hudViewCycle"),
    hudObd: document.getElementById("hudObd"),
    hudNight: document.getElementById("hudNight"),
    hudSettings: document.getElementById("hudSettings"),
    hudExit: document.getElementById("hudExit"),
    leftPod: document.getElementById("leftPod"),
    driveModePills: document.getElementById("driveModePills"),
    btnMiniMode: document.getElementById("btnMiniMode"),
    btnExitMini: document.getElementById("btnExitMini"),
    miniGear: document.getElementById("miniGear"),
    miniSpeed: document.getElementById("miniSpeed"),
    miniRpm: document.getElementById("miniRpm"),
    miniEct: document.getElementById("miniEct"),
    miniVolt: document.getElementById("miniVolt"),
    viewDials: document.getElementById("viewDials"),
    viewTrack: document.getElementById("viewTrack"),
    viewGraph: document.getElementById("viewGraph"),
    viewStealth: document.getElementById("viewStealth"),
    trackShiftLeds: document.getElementById("trackShiftLeds"),
    trkGear: document.getElementById("trkGear"),
    trkSpeed: document.getElementById("trkSpeed"),
    trkRpm: document.getElementById("trkRpm"),
    trkEct: document.getElementById("trkEct"),
    trkEctState: document.getElementById("trkEctState"),
    trkVolt: document.getElementById("trkVolt"),
    trkLoad: document.getElementById("trkLoad"),
    trkTps: document.getElementById("trkTps"),
    trkFuel: document.getElementById("trkFuel"),
    trkTrim: document.getElementById("trkTrim"),
    trkShiftInfo: document.getElementById("trkShiftInfo"),
    diagCanvas: document.getElementById("diagCanvas"),
    gStatRpm: document.getElementById("gStatRpm"),
    gStatEct: document.getElementById("gStatEct"),
    gStatVolt: document.getElementById("gStatVolt"),
    gStatLoad: document.getElementById("gStatLoad"),
    gStatTrim: document.getElementById("gStatTrim"),
    stlGear: document.getElementById("stlGear"),
    stlSpeed: document.getElementById("stlSpeed"),
    stlRpm: document.getElementById("stlRpm"),
    stlEct: document.getElementById("stlEct"),
    stlVolt: document.getElementById("stlVolt"),
    stlTrim: document.getElementById("stlTrim"),
    gpsSpeedTag: document.getElementById("gpsSpeedTag"),
    btnNight: document.getElementById("btnNight"),
    btnLiteMode: document.getElementById("btnLiteMode"),
    btnRenderFix: document.getElementById("btnRenderFix"),
    btnSound: document.getElementById("btnSound"),
    btnDemo: document.getElementById("btnDemo"),
    btnSweep: document.getElementById("btnSweep"),
    btnBoot: document.getElementById("btnBoot"),
    btnClean: document.getElementById("btnClean"),
    btnObd: document.getElementById("btnObd"),
    btnSettings: document.getElementById("btnSettings"),
    btnTurnLeft: document.getElementById("btnTurnLeft"),
    btnHazard: document.getElementById("btnHazard"),
    btnTurnRight: document.getElementById("btnTurnRight"),
    btnBrake: document.getElementById("btnBrake"),
    btnParkSummary: document.getElementById("btnParkSummary"),
    brakeAlarmBanner: document.getElementById("brakeAlarmBanner"),
    idleWatchPill: document.getElementById("idleWatchPill"),
    turnLeftPod: document.getElementById("turnLeftPod"),
    turnRightPod: document.getElementById("turnRightPod"),
    tripSummaryCard: document.getElementById("tripSummaryCard"),
    summaryTitle: document.getElementById("summaryTitle"),
    summaryVoiceBadge: document.getElementById("summaryVoiceBadge"),
    btnCloseSummary: document.getElementById("btnCloseSummary"),
    sumDist: document.getElementById("sumDist"),
    sumTime: document.getElementById("sumTime"),
    sumFuel: document.getElementById("sumFuel"),
    sumSpeed: document.getElementById("sumSpeed"),
    sumSvc: document.getElementById("sumSvc"),
    sumHealth: document.getElementById("sumHealth"),
    sumAlertBox: document.getElementById("sumAlertBox"),
    btnReplaySummary: document.getElementById("btnReplaySummary"),
    btnSummaryResetTrip: document.getElementById("btnSummaryResetTrip"),
    obdModal: document.getElementById("obdModal"),
    obdTabs: document.getElementById("obdTabs"),
    btnCloseObd: document.getElementById("btnCloseObd"),
    obdStatusMain: document.getElementById("obdStatusMain"),
    obdStatusSub: document.getElementById("obdStatusSub"),
    obdAndroidPanel: document.getElementById("obdAndroidPanel"),
    obdBrowserPanel: document.getElementById("obdBrowserPanel"),
    btnRefreshBt: document.getElementById("btnRefreshBt"),
    btnScanBt: document.getElementById("btnScanBt"),
    btnOpenLocSys: document.getElementById("btnOpenLocSys"),
    btnOpenBtSys: document.getElementById("btnOpenBtSys"),
    obdDiagBox: document.getElementById("obdDiagBox"),
    obdScanStatus: document.getElementById("obdScanStatus"),
    obdPairedList: document.getElementById("obdPairedList"),
    obdManualMac: document.getElementById("obdManualMac"),
    btnConnectMac: document.getElementById("btnConnectMac"),
    obdWifiHost: document.getElementById("obdWifiHost"),
    obdWifiPort: document.getElementById("obdWifiPort"),
    btnConnectWifi: document.getElementById("btnConnectWifi"),
    btnObdBle: document.getElementById("btnObdBle"),
    obdWsUrl: document.getElementById("obdWsUrl"),
    btnObdWs: document.getElementById("btnObdWs"),
    setObdAutoConnect: document.getElementById("setObdAutoConnect"),
    btnReadDtc: document.getElementById("btnReadDtc"),
    btnFreezeFrame: document.getElementById("btnFreezeFrame"),
    btnReadVin: document.getElementById("btnReadVin"),
    btnClearDtc: document.getElementById("btnClearDtc"),
    btnObdDisconnect: document.getElementById("btnObdDisconnect"),
    obdDtcBox: document.getElementById("obdDtcBox"),
    canFilterInput: document.getElementById("canFilterInput"),
    btnStartSniff: document.getElementById("btnStartSniff"),
    btnStopSniff: document.getElementById("btnStopSniff"),
    btnClearSniff: document.getElementById("btnClearSniff"),
    btnSaveSniff: document.getElementById("btnSaveSniff"),
    canSnifferBox: document.getElementById("canSnifferBox"),
    canMapEnabled: document.getElementById("canMapEnabled"),
    canTurnId: document.getElementById("canTurnId"),
    canTurnByte: document.getElementById("canTurnByte"),
    canLeftMask: document.getElementById("canLeftMask"),
    canRightMask: document.getElementById("canRightMask"),
    canGearId: document.getElementById("canGearId"),
    canGearByte: document.getElementById("canGearByte"),
    btnSaveCanMap: document.getElementById("btnSaveCanMap"),
    btnTestCanMap: document.getElementById("btnTestCanMap"),
    canMapStatus: document.getElementById("canMapStatus"),
    canBrakeId: document.getElementById("canBrakeId"),
    canBrakeByte: document.getElementById("canBrakeByte"),
    canBrakeMask: document.getElementById("canBrakeMask"),
    canWizardTarget: document.getElementById("canWizardTarget"),
    btnStartCanWizard: document.getElementById("btnStartCanWizard"),
    canWizardStatus: document.getElementById("canWizardStatus"),
    btnScanCapabilities: document.getElementById("btnScanCapabilities"),
    btnExportCapReport: document.getElementById("btnExportCapReport"),
    btnShareCapReport: document.getElementById("btnShareCapReport"),
    capScanBox: document.getElementById("capScanBox"),
    tabTripA: document.getElementById("tabTripA"),
    tabTripB: document.getElementById("tabTripB"),
    btnResetTrip: document.getElementById("btnResetTrip"),
    btnResetPeak: document.getElementById("btnResetPeak"),
    channelLights: document.getElementById("channelLights"),
    chanStops: [document.getElementById("chanStop1"), document.getElementById("chanStop2"), document.getElementById("chanStop3")],
    heroInnerRing: document.getElementById("heroInnerRing"),
    heroTrail: document.getElementById("heroTrail"),
    heroBrandTxt: document.getElementById("heroBrandTxt"),
    heroCapRing: document.getElementById("heroCapRing"),
    heroNeedle: document.getElementById("heroNeedle"),
    heroNeedleShadow: document.getElementById("heroNeedleShadow"),
    heroTicks: document.getElementById("heroTicks"),
    subEctDot: document.getElementById("subEctDot"),
    loadNeedleL: document.getElementById("loadNeedleL"),
    loadNeedleR: document.getElementById("loadNeedleR"),
    needleEct: document.getElementById("needleEct"),
    needleLoad: document.getElementById("needleLoad"),
    cssNeedleHero: document.getElementById("cssNeedleHero"),
    cssNeedleEct: document.getElementById("cssNeedleEct"),
    cssNeedleLoad: document.getElementById("cssNeedleLoad"),
    recessedTft: document.getElementById("recessedTft"),
    valSpeed: document.getElementById("valSpeed"),
    valGear: document.getElementById("valGear"),
    valEct: document.getElementById("valEct"),
    valVolt: document.getElementById("valVolt"),
    valLoad: document.getElementById("valLoad"),
    valTps: document.getElementById("valTps"),
    ecoZoneText: document.getElementById("ecoZoneText"),
    ecoFill: document.getElementById("ecoFill"),
    ecoPctText: document.getElementById("ecoPctText"),
    fuelGroup: document.getElementById("fuelGroup"),
    instFuelVal: document.getElementById("instFuelVal"),
    instFuelUnit: document.getElementById("instFuelUnit"),
    avgFuelVal: document.getElementById("avgFuelVal"),
    avgFuelUnit: document.getElementById("avgFuelUnit"),
    tripDist: document.getElementById("tripDist"),
    odoVal: document.getElementById("odoVal"),
    driveTimeVal: document.getElementById("driveTimeVal"),
    avgSpeedVal: document.getElementById("avgSpeedVal"),
    serviceLabel: document.getElementById("serviceLabel"),
    serviceLeftVal: document.getElementById("serviceLeftVal"),
    timer060: document.getElementById("timer060"),
    badge060: document.getElementById("badge060"),
    timer0100: document.getElementById("timer0100"),
    timerBadge: document.getElementById("timerBadge"),
    timer80120: document.getElementById("timer80120"),
    ovtBadge: document.getElementById("ovtBadge"),
    timer402m: document.getElementById("timer402m"),
    badge402m: document.getElementById("badge402m"),
    graphScrubInfo: document.getElementById("graphScrubInfo"),
    clusterClockBox: document.getElementById("clusterClockBox"),
    clusterClockTime: document.getElementById("clusterClockTime"),
    clusterClockDate: document.getElementById("clusterClockDate"),
    btnTileMenu: document.getElementById("btnTileMenu"),
    hudTileMenu: document.getElementById("hudTileMenu"),
    tileMenuModal: document.getElementById("tileMenuModal"),
    btnCloseTileMenu: document.getElementById("btnCloseTileMenu"),
    btnMediaPrev: document.getElementById("btnMediaPrev"),
    btnMediaPlay: document.getElementById("btnMediaPlay"),
    btnMediaNext: document.getElementById("btnMediaNext"),
    tripPeriodSummary: document.getElementById("tripPeriodSummary"),
    setFuelPricePerL: document.getElementById("setFuelPricePerL"),
    tripMaxSpd: document.getElementById("tripMaxSpd"),
    peakRpm: document.getElementById("peakRpm"),
    peakEct: document.getElementById("peakEct"),
    minVolt: document.getElementById("minVolt"),
    peakLoad: document.getElementById("peakLoad"),
    peakTps: document.getElementById("peakTps"),
    ttCold: document.getElementById("ttCold"),
    ttTemp: document.getElementById("ttTemp"),
    ttShift: document.getElementById("ttShift"),
    ttSpeed: document.getElementById("ttSpeed"),
    ttVolt: document.getElementById("ttVolt"),
    ttService: document.getElementById("ttService"),
    ttBrake: document.getElementById("ttBrake"),
    modal: document.getElementById("settingsModal"),
    settingsTabs: document.getElementById("settingsTabs"),
    setBootTitle: document.getElementById("setBootTitle"),
    setGearMode: document.getElementById("setGearMode"),
    setShiftRpm: document.getElementById("setShiftRpm"),
    setLiteMode: document.getElementById("setLiteMode"),
    setRenderMode: document.getElementById("setRenderMode"),
    setAutoExpandSec: document.getElementById("setAutoExpandSec"),
    setAutoMiniOnHome: document.getElementById("setAutoMiniOnHome"),
    setEctPreWarn: document.getElementById("setEctPreWarn"),
    setEctAlert: document.getElementById("setEctAlert"),
    setSpeedLimit: document.getElementById("setSpeedLimit"),
    setVoltAlert: document.getElementById("setVoltAlert"),
    setNightDimPct: document.getElementById("setNightDimPct"),
    lblNightDimPct: document.getElementById("lblNightDimPct"),
    setAutoNight: document.getElementById("setAutoNight"),
    setUseSystemOverlay: document.getElementById("setUseSystemOverlay"),
    setEngineCc: document.getElementById("setEngineCc"),
    setFuelUnit: document.getElementById("setFuelUnit"),
    setSpeedCalPct: document.getElementById("setSpeedCalPct"),
    setOdoKm: document.getElementById("setOdoKm"),
    setPollingMode: document.getElementById("setPollingMode"),
    btnSplitMaps: document.getElementById("btnSplitMaps"),
    setUseGpsCompare: document.getElementById("setUseGpsCompare"),
    setBootAutoLaunch: document.getElementById("setBootAutoLaunch"),
    multiSvcList: document.getElementById("multiSvcList"),
    setVoiceMode: document.getElementById("setVoiceMode"),
    setParkDelaySec: document.getElementById("setParkDelaySec"),
    setWarmupReady: document.getElementById("setWarmupReady"),
    setAudioDuck: document.getElementById("setAudioDuck"),
    setAutoIgnitionOff: document.getElementById("setAutoIgnitionOff"),
    setBrakeAutoPark: document.getElementById("setBrakeAutoPark"),
    setBrakeForgetAlert: document.getElementById("setBrakeForgetAlert"),
    setParkOnlyLock: document.getElementById("setParkOnlyLock"),
    setSwipeSwitch: document.getElementById("setSwipeSwitch"),
    setSwcEnabled: document.getElementById("setSwcEnabled"),
    setPersistPeak: document.getElementById("setPersistPeak"),
    setDemoBeep: document.getElementById("setDemoBeep"),
    crankHeadline: document.getElementById("crankHeadline"),
    crankBadge: document.getElementById("crankBadge"),
    crankMinVal: document.getElementById("crankMinVal"),
    battCrankMin: document.getElementById("battCrankMin"),
    battCrankSec: document.getElementById("battCrankSec"),
    battRestV: document.getElementById("battRestV"),
    battChargeAvg: document.getElementById("battChargeAvg"),
    battRipple: document.getElementById("battRipple"),
    crankChartCanvas: document.getElementById("crankChartCanvas"),
    mechSymptomInput: document.getElementById("mechSymptomInput"),
    mechReportStatus: document.getElementById("mechReportStatus"),
    btnExportMechHtml: document.getElementById("btnExportMechHtml"),
    btnShareMechText: document.getElementById("btnShareMechText"),
    adpNodeScreen: document.getElementById("adpNodeScreen"),
    adpNodeObd: document.getElementById("adpNodeObd"),
    adpNodeEcu: document.getElementById("adpNodeEcu"),
    adpLinkBt: document.getElementById("adpLinkBt"),
    adpLinkEcu: document.getElementById("adpLinkEcu"),
    adpChip: document.getElementById("adpChip"),
    adpProto: document.getElementById("adpProto"),
    adpVolt: document.getElementById("adpVolt"),
    adpPidCnt: document.getElementById("adpPidCnt"),
    adpLatency: document.getElementById("adpLatency"),
    adpHz: document.getElementById("adpHz"),
    adpUptime: document.getElementById("adpUptime"),
    adpDrops: document.getElementById("adpDrops"),
    setCrankingAlertV: document.getElementById("setCrankingAlertV"),
    btnSimCrank: document.getElementById("btnSimCrank"),
    valVin: document.getElementById("valVin"),
    valDiagTrim: document.getElementById("valDiagTrim"),
    tripHistoryList: document.getElementById("tripHistoryList"),
    btnExportHistoryCsv: document.getElementById("btnExportHistoryCsv"),
    btnClearHistory: document.getElementById("btnClearHistory"),
    eventLogList: document.getElementById("eventLogList"),
    btnClearEvents: document.getElementById("btnClearEvents"),
    btnCheckOta: document.getElementById("btnCheckOta"),
    btnInstallOta: document.getElementById("btnInstallOta"),
    otaVersionSelect: document.getElementById("otaVersionSelect"),
    otaVersionHint: document.getElementById("otaVersionHint"),
    otaStatusMain: document.getElementById("otaStatusMain"),
    otaStatusSub: document.getElementById("otaStatusSub"),
    btnExportJson: document.getElementById("btnExportJson"),
    btnExportCsv: document.getElementById("btnExportCsv"),
    btnImportJson: document.getElementById("btnImportJson"),
    importJsonFile: document.getElementById("importJsonFile"),
    btnCloseSettings: document.getElementById("btnCloseSettings"),
    btnResetOdo: document.getElementById("btnResetOdo"),
    btnTestVoice: document.getElementById("btnTestVoice"),
    btnSaveSettings: document.getElementById("btnSaveSettings"),
    sliders: {},
    sliderLabels: {}
  };

  C.SLIDER_KEYS.forEach(k => {
    dom.sliders[k] = document.getElementById(`sl${k}`);
    dom.sliderLabels[k] = document.getElementById(`lbl${k}`);
  });

  const { heroLabels, heroMidTicks, shiftLeds } = C.views.initDialsAndTrack(dom);
  if (C.views.bindGraphScrub) C.views.bindGraphScrub(dom);

  const hasAndroidBridge = typeof window.AndroidOBD === "object" && window.AndroidOBD !== null;
  let deviceDiag = null;
  if (hasAndroidBridge && typeof window.AndroidOBD.getDeviceDiagnostics === "function") {
    try { deviceDiag = JSON.parse(window.AndroidOBD.getDeviceDiagnostics() || "null"); } catch {}
  }
  let isLiteActive = false;

  function applyLiteMode() {
    isLiteActive = C.resolveLiteMode(settings.liteMode, deviceDiag, {
      hasAndroidBridge,
      hardwareConcurrency: navigator.hardwareConcurrency
    });
    document.body.classList.toggle("lite-mode", isLiteActive);

    const svgEffects = [
      { el: dom.channelLights, attr: "filter", val: "url(#amberLineGlow)" },
      { el: dom.heroTrail, attr: "filter", val: "url(#trailGlow)" },
      { el: dom.needleEct, attr: "filter", val: "url(#subShadow)" },
      { el: dom.needleLoad, attr: "filter", val: "url(#subShadow)" }
    ];
    svgEffects.forEach(item => {
      if (!item.el) return;
      if (isLiteActive) item.el.removeAttribute(item.attr);
      else item.el.setAttribute(item.attr, item.val);
    });
    if (isLiteActive) {
      heroLabels.forEach(item => { item.el.style.filter = "none"; });
    }
    if (dom.btnLiteMode) {
      const tag = settings.liteMode === "auto" ? (isLiteActive ? "⚡ Lite: อัตโนมัติ" : "⚡ Lite: ปิด(Auto)") : (isLiteActive ? "⚡ Lite: เปิด" : "⚡ Lite: ปิด");
      dom.btnLiteMode.textContent = tag;
      dom.btnLiteMode.className = "btn " + (isLiteActive ? "btn-active-obd" : "btn-dark");
    }
    if (dom.btnRenderFix) {
      if (hasAndroidBridge && typeof window.AndroidOBD.getDeviceDiagnostics === "function") {
        try { deviceDiag = JSON.parse(window.AndroidOBD.getDeviceDiagnostics() || "null"); } catch {}
        const layer = deviceDiag && deviceDiag.activeLayer === "sw" ? "SW" : "HW";
        dom.btnRenderFix.style.display = "inline-block";
        dom.btnRenderFix.textContent = `🛡 ภาพนิ่ง: ${layer}`;
        dom.btnRenderFix.className = "btn " + (layer === "SW" ? "btn-active-obd" : "btn-dark");
      } else {
        dom.btnRenderFix.style.display = "none";
      }
    }
  }

  const prevView = {};
  function setText(key, el, val) {
    if (prevView[key] !== val) { prevView[key] = val; el.textContent = val; }
  }
  function setClass(key, el, val) {
    if (prevView[key] !== val) { prevView[key] = val; el.className = val; }
  }
  function setAttr(key, el, attr, val) {
    if (prevView[key] !== val) { prevView[key] = val; el.setAttribute(attr, val); }
  }

  function updateClusterScale() {
    const clean = document.body.classList.contains("clean-mode");
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let scale = 1;
    if (clean) {
      scale = Math.min(vw / 1024, vh / 600);
    } else {
      const availW = Math.max(320, vw - 20);
      const availH = Math.max(240, vh - 102);
      scale = Math.min(1, availW / 1024, availH / 600);
    }
    if (Math.abs(scale - 1) < 0.03) scale = 1;
    const clamped = Math.max(0.3, scale);
    document.documentElement.style.setProperty("--cluster-scale", clamped.toFixed(4));
    dom.clusterHousing.style.transform = clamped === 1 ? "none" : "";
  }
  window.addEventListener("resize", updateClusterScale);

  function applyAmbient(key) {
    const p = C.AMBIENT_PRESETS[key] || C.AMBIENT_PRESETS.gold;
    settings.ambient = C.AMBIENT_PRESETS[key] ? key : "gold";
    const r = document.documentElement.style;
    r.setProperty("--accent", p.accent);
    r.setProperty("--accent-soft", p.soft);
    r.setProperty("--accent-dark", p.dark);
    r.setProperty("--accent-glow", p.glow);
    dom.chanStops.forEach((el, i) => el.setAttribute("stop-color", i === 1 ? p.soft : p.accent));
    dom.heroInnerRing.setAttribute("stroke", p.ring);
    dom.heroTrail.setAttribute("stroke", p.glow);
    dom.heroBrandTxt.setAttribute("fill", p.accent);
    dom.heroCapRing.setAttribute("stroke", p.accent);
    dom.subEctDot.setAttribute("fill", p.accent);
    dom.loadNeedleL.setAttribute("fill", p.soft);
    dom.loadNeedleR.setAttribute("fill", p.dark);
    heroMidTicks.forEach(l => l.setAttribute("stroke", p.accent));
    document.querySelectorAll(".swatch").forEach(b => b.classList.toggle("active", b.dataset.preset === settings.ambient));
  }

  const VIEW_ORDER = ["dials", "track", "graph", "stealth"];

  function applyDriveMode(mode, notifyToast = false) {
    if (mode === "mini") {
      document.body.classList.remove("clean-mode");
      document.body.classList.add("mini-mode");
      if (typeof window.AndroidOBD === "object" && window.AndroidOBD) {
        try {
          if (settings.useSystemOverlay && typeof window.AndroidOBD.startFloatingOverlay === "function") {
            window.AndroidOBD.startFloatingOverlay(true);
          } else if (typeof window.AndroidOBD.enterPipMode === "function") {
            window.AndroidOBD.enterPipMode();
          }
        } catch {}
      }
      return;
    }
    document.body.classList.remove("mini-mode");
    if (typeof window.AndroidOBD === "object" && window.AndroidOBD && typeof window.AndroidOBD.stopFloatingOverlay === "function") {
      try { window.AndroidOBD.stopFloatingOverlay(); } catch {}
    }
    settings.driveMode = VIEW_ORDER.includes(mode) ? mode : "dials";
    dom.viewDials.classList.toggle("active", settings.driveMode === "dials");
    dom.viewTrack.classList.toggle("active", settings.driveMode === "track");
    dom.viewGraph.classList.toggle("active", settings.driveMode === "graph");
    dom.viewStealth.classList.toggle("active", settings.driveMode === "stealth");
    dom.driveModePills.querySelectorAll(".mode-pill[data-view]").forEach(b => {
      b.classList.toggle("active", b.dataset.view === settings.driveMode);
    });
    if (notifyToast) showToastMessage(`โหมดหน้าปัด: ${settings.driveMode.toUpperCase()}`);
  }

  function isNightTimeNow() {
    const d = new Date();
    const h = d.getHours(), m = d.getMinutes();
    return (h > 18 || (h === 18 && m >= 30) || h < 6);
  }

  let autoNightSuppressedPeriod = null;
  function evaluateAutoNight() {
    if (!settings.autoNight) return;
    const shouldNight = isNightTimeNow();
    if (autoNightSuppressedPeriod === shouldNight) return;
    autoNightSuppressedPeriod = null;
    if (settings.night !== shouldNight) {
      settings.night = shouldNight;
      applySettingsUI();
    }
  }
  setInterval(evaluateAutoNight, 30000);

  function applySettingsUI() {
    applyLiteMode();
    document.documentElement.style.setProperty("--night-bright", (settings.nightDimPct / 100).toFixed(2));
    document.documentElement.style.setProperty("--night-scrim-op", (1 - settings.nightDimPct / 100).toFixed(2));
    dom.clusterHousing.classList.toggle("night-mode", settings.night);
    dom.btnNight.textContent = (settings.night ? "🌙 กลางคืน: เปิด" : "🌙 กลางคืน: ปิด") + (settings.autoNight ? " (อัตโนมัติ)" : "");
    dom.btnNight.className = "btn " + (settings.night ? "btn-active-night" : "btn-dark");
    dom.hudNight.textContent = settings.night ? "☀" : "🌙";
    dom.btnSound.textContent = settings.sound ? "🔊 เสียง: เปิด" : "🔇 เสียง: ปิด";
    dom.btnSound.className = "btn " + (settings.sound ? "btn-active-sound" : "btn-dark");
    dom.bootTitleText.textContent = settings.bootTitle.toUpperCase();
    dom.tabTripA.classList.toggle("active", telemetry.activeTrip === "A");
    dom.tabTripB.classList.toggle("active", telemetry.activeTrip === "B");
    if (telemetry.vin) dom.valVin.textContent = `VIN: ${telemetry.vin}`;
    if (typeof window.AndroidOBD === "object" && window.AndroidOBD) {
      try {
        if (typeof window.AndroidOBD.setRenderMode === "function") {
          window.AndroidOBD.setRenderMode(settings.renderMode || "auto");
        }
        if (typeof window.AndroidOBD.setAutoMiniOnHome === "function") {
          window.AndroidOBD.setAutoMiniOnHome(settings.autoMiniOnHome || "always");
        }
        if (typeof window.AndroidOBD.setDisplayThresholds === "function") {
          window.AndroidOBD.setDisplayThresholds(settings.speedCalPct, settings.gearMode, settings.ectPreWarn, settings.ectAlert);
        }
        if (typeof window.AndroidOBD.setSwcEnabled === "function") {
          window.AndroidOBD.setSwcEnabled(settings.swcEnabled);
        }
      } catch {}
    }
    applyDriveMode(settings.driveMode);
  }

  const target = { rpm: 850, speed: 0, ect: 86, volt: 13.8, load: 22, tps: 15 };
  const curr = { rpm: 0, speed: 0, ect: 40, volt: 13.8, load: 0, tps: 0 };
  const fuelTrim = { stft: 0, ltft: 0, mapKpa: 32 };
  const startDemoDefault = !hasAndroidBridge;
  let isAuto = startDemoDefault, isLiveObd = false, isSweeping = false, isBooting = true, resumeAutoAfterBoot = startDemoDefault, tick = 0;
  let preSweepTarget = null;
  let lastFrameMs = performance.now(), lastRenderMs = 0, saveAccumSec = 0;
  let lastHotBeep = -99999, lastVoltBeep = -99999, lastSpeedBeep = -99999;
  let ignitionOffHoldSec = 0;
  const crankMonitor = {
    activeDip: false,
    minVolt: 99,
    stabilizeSec: 0,
    dipStartMs: 0,
    lastRestVolt: null,
    preBuf: [],
    curve: [],
    chargeWin: [],
    lastAltSyncMs: 0
  };

  const accel060 = { id: "060", startSpeed: 3, resetBelow: 1, targetSpeed: 60, rearmBelow: 1, state: "ready", startMs: 0, canRearm: false, beepFreq: 1120, elVal: dom.timer060, elBadge: dom.badge060 };
  const accel0100 = { id: "0100", startSpeed: 3, resetBelow: 1, targetSpeed: 100, rearmBelow: 1, state: "ready", startMs: 0, canRearm: false, beepFreq: 1200, elVal: dom.timer0100, elBadge: dom.timerBadge };
  const accel80120 = { id: "80120", startSpeed: 80, resetBelow: 75, targetSpeed: 120, rearmBelow: 75, state: "ready", startMs: 0, canRearm: false, beepFreq: 1350, elVal: dom.timer80120, elBadge: dom.ovtBadge };
  const accel402m = { state: "ready", startMs: 0, distM: 0, canRearm: false };

  function resetQuarterMileTimer(currentSpeed) {
    accel402m.canRearm = false;
    accel402m.distM = 0;
    accel402m.state = currentSpeed <= 1 ? "ready" : "idle";
    if (dom.timer402m) setText("tVal_402m", dom.timer402m, "0.00s");
    if (dom.badge402m) {
      setClass("tBadgeCls_402m", dom.badge402m, `timer-badge ${accel402m.state === "ready" ? "ready" : ""}`.trim());
      setText("tBadgeTxt_402m", dom.badge402m, accel402m.state === "ready" ? "RDY" : "STOP");
    }
  }
  function updateQuarterMileTimer(s, calSpeed, dtSec, nowMs) {
    if (!dom.timer402m || !dom.badge402m) return;
    if ((accel402m.state === "idle" || accel402m.state === "running") && s <= 1) {
      accel402m.state = "ready"; accel402m.distM = 0;
      setText("tVal_402m", dom.timer402m, "0.00s");
      setClass("tBadgeCls_402m", dom.badge402m, "timer-badge ready");
      setText("tBadgeTxt_402m", dom.badge402m, "RDY");
    } else if (accel402m.state === "done") {
      if (s <= 1) accel402m.canRearm = true;
      else if (accel402m.canRearm && s >= 3) {
        accel402m.canRearm = false; accel402m.state = "running"; accel402m.startMs = nowMs; accel402m.distM = 0;
        setText("tVal_402m", dom.timer402m, "0.00s");
        setClass("tBadgeCls_402m", dom.badge402m, "timer-badge running");
        setText("tBadgeTxt_402m", dom.badge402m, "RUN");
      }
    } else if (accel402m.state === "ready" && s >= 3) {
      accel402m.state = "running"; accel402m.startMs = nowMs; accel402m.distM = 0;
      setClass("tBadgeCls_402m", dom.badge402m, "timer-badge running");
      setText("tBadgeTxt_402m", dom.badge402m, "RUN");
    } else if (accel402m.state === "running") {
      accel402m.distM += (calSpeed / 3.6) * dtSec;
      const elapsed = (nowMs - accel402m.startMs) / 1000;
      setText("tVal_402m", dom.timer402m, `${elapsed.toFixed(2)}s`);
      if (accel402m.distM >= 402.34) {
        accel402m.state = "done"; accel402m.canRearm = false;
        setClass("tBadgeCls_402m", dom.badge402m, "timer-badge done");
        setText("tBadgeTxt_402m", dom.badge402m, "DONE");
        C.audio.playBeep(1480, 0.2, 0.11);
      }
    }
  }

  function setTimerBadge(tr, stateClass, label) {
    setClass(`tBadgeCls_${tr.id}`, tr.elBadge, `timer-badge ${stateClass}`.trim());
    setText(`tBadgeTxt_${tr.id}`, tr.elBadge, label);
  }
  function resetSpeedTimer(tr, currentSpeed) {
    tr.canRearm = false;
    tr.state = currentSpeed <= tr.resetBelow ? "ready" : "idle";
    setText(`tVal_${tr.id}`, tr.elVal, "0.00s");
    setTimerBadge(tr, tr.state === "ready" ? "ready" : "", tr.state === "ready" ? "RDY" : "STOP");
  }
  function updateSpeedTimer(tr, s, nowMs) {
    if ((tr.state === "idle" || tr.state === "running") && s <= tr.resetBelow) {
      tr.state = "ready";
      setText(`tVal_${tr.id}`, tr.elVal, "0.00s");
      setTimerBadge(tr, "ready", "RDY");
    } else if (tr.state === "done") {
      if (s <= tr.rearmBelow) tr.canRearm = true;
      else if (tr.canRearm && s >= tr.startSpeed) {
        tr.canRearm = false; tr.state = "running"; tr.startMs = nowMs;
        setText(`tVal_${tr.id}`, tr.elVal, "0.00s");
        setTimerBadge(tr, "running", "RUN");
      }
    } else if (tr.state === "ready" && s >= tr.startSpeed) {
      tr.state = "running"; tr.startMs = nowMs;
      setTimerBadge(tr, "running", "RUN");
    } else if (tr.state === "running") {
      const elapsed = (nowMs - tr.startMs) / 1000;
      setText(`tVal_${tr.id}`, tr.elVal, `${elapsed.toFixed(2)}s`);
      if (s >= tr.targetSpeed) {
        tr.state = "done"; tr.canRearm = false;
        setTimerBadge(tr, "done", "DONE");
        C.audio.playBeep(tr.beepFreq, 0.18, 0.11);
      }
    }
  }

  const turnSignals = { left: false, right: false, hazard: false, phaseStartMs: 0, prevBlinkOn: false };
  function syncTurnButtons() {
    dom.btnTurnLeft.className = "btn btn-turn " + (turnSignals.left ? "btn-turn-on" : "btn-dark");
    dom.btnTurnRight.className = "btn btn-turn " + (turnSignals.right ? "btn-turn-on" : "btn-dark");
    dom.btnHazard.className = "btn btn-turn " + (turnSignals.hazard ? "btn-hazard-on" : "btn-dark");
  }
  function syncTurnPodsImmediate() {
    const wantLeft = turnSignals.hazard || turnSignals.left;
    const wantRight = turnSignals.hazard || turnSignals.right;
    setClass("turnLeftPod", dom.turnLeftPod, "turn-pod left" + (wantLeft ? " on" : ""));
    setClass("turnRightPod", dom.turnRightPod, "turn-pod right" + (wantRight ? " on" : ""));
  }
  function toggleTurnMode(mode) {
    const was = turnSignals[mode];
    if (mode === "left") { turnSignals.left = !was; if (turnSignals.left) { turnSignals.right = false; turnSignals.hazard = false; } }
    else if (mode === "right") { turnSignals.right = !was; if (turnSignals.right) { turnSignals.left = false; turnSignals.hazard = false; } }
    else if (mode === "hazard") { turnSignals.hazard = !was; if (turnSignals.hazard) { turnSignals.left = false; turnSignals.right = false; } }
    turnSignals.phaseStartMs = lastFrameMs;
    turnSignals.prevBlinkOn = false;
    syncTurnButtons();
    syncTurnPodsImmediate();
  }
  dom.btnTurnLeft.onclick = () => toggleTurnMode("left");
  dom.btnTurnRight.onclick = () => toggleTurnMode("right");
  dom.btnHazard.onclick = () => toggleTurnMode("hazard");
  dom.turnLeftPod.onclick = () => toggleTurnMode("left");
  dom.turnRightPod.onclick = () => toggleTurnMode("right");

  let handbrakeActive = false;
  let brakeAlarmHoldSec = 0, lastBrakeBeep = -99999, brakeSpokenThisHold = false;
  let brakeParkHoldSec = 0;
  const idleWatch = { sec: 0, fuelL: 0, longWarned: false };

  function syncBrakeButton() {
    dom.btnBrake.className = "btn btn-turn " + (handbrakeActive ? "btn-brake-on" : "btn-dark");
    dom.btnBrake.textContent = handbrakeActive ? "🅿 เบรกมือ: ดึง" : "🅿 เบรกมือ";
  }

  function setHandbrakeState(active) {
    const next = Boolean(active);
    if (handbrakeActive === next) return;
    handbrakeActive = next;
    if (!handbrakeActive) {
      brakeAlarmHoldSec = 0;
      brakeSpokenThisHold = false;
      brakeParkHoldSec = 0;
    }
    syncBrakeButton();
    if (typeof window.AndroidOBD === "object" && window.AndroidOBD && typeof window.AndroidOBD.setManualHandbrake === "function") {
      try { window.AndroidOBD.setManualHandbrake(handbrakeActive); } catch {}
    }
  }
  dom.btnBrake.onclick = () => setHandbrakeState(!handbrakeActive);
  dom.ttBrake.style.cursor = "pointer";
  dom.ttBrake.onclick = () => setHandbrakeState(!handbrakeActive);

  function checkSafetyGate(label) {
    const spd = Math.round(curr.speed * (1 + settings.speedCalPct / 100));
    if (settings.parkOnlyLock && spd > 15 && !handbrakeActive) {
      showToastMessage(`🔒 ล็อก${label} ขณะขับ (${spd} km/h) — กรุณาจอดรถหรือดึงเบรกมือก่อน`);
      C.audio.playBeep(520, 0.14, 0.08);
      return false;
    }
    return true;
  }

  const driveMonitor = {
    hasDriven: false,
    stationarySec: 0,
    parkShownForTrip: false,
    shutdownShown: false,
    tripRecordedThisRun: false,
    prevRpmHigh: false,
    summaryTimer: null,
    lastSpeechText: "",
    manualOpenedAtMs: 0,
    sawColdThisSession: false,
    warmupNotified: false
  };

  const historyCtrl = C.history.initHistory(dom, {
    getLiveSnapshot: () => ({
      speed: Math.round(curr.speed),
      rpm: Math.round(curr.rpm),
      ect: Math.round(curr.ect),
      load: Math.round(curr.load),
      tps: Math.round(curr.tps),
      stft: Number(fuelTrim.stft.toFixed(1)),
      ltft: Number(fuelTrim.ltft.toFixed(1)),
      mapKpa: Math.round(fuelTrim.mapKpa),
      volt: Number(curr.volt.toFixed(1))
    }),
    getDiagCache: () => (typeof obdController !== "undefined" && obdController.getDiagCache ? obdController.getDiagCache() : { dtcCodes: [], freezeFrame: null }),
    isTripRecorded: () => driveMonitor.tripRecordedThisRun,
    markTripRecorded: () => { driveMonitor.tripRecordedThisRun = true; }
  });

  const modalCtrl = C.modals.initModals(dom, {
    checkSafetyGate,
    renderHistory: () => historyCtrl.renderHistoryAndHealth(),
    showToast: msg => showToastMessage(msg),
    showCleanHud: () => showCleanHud(),
    onSettingsSaved: () => {
      autoNightSuppressedPeriod = null;
      evaluateAutoNight();
      applySettingsUI();
      updateTelemetryDom();
      obdController.syncGpsMonitor(settings.useGpsCompare);
    },
    onDataImported: () => {
      applyAmbient(settings.ambient);
      applySettingsUI();
      updateTelemetryDom();
    }
  });

  function getSummaryVoiceBadgeLabel() {
    if (settings.voiceMode === "chime") return "🎵 เฉพาะ Chime";
    if (settings.voiceMode === "full") return "🗣 สรุปเต็มรูปแบบ";
    return "🔊 เตือนสำคัญ";
  }

  function closeTripSummary() {
    clearTimeout(driveMonitor.summaryTimer);
    dom.tripSummaryCard.classList.remove("show");
  }

  function buildSummaryReport(reason) {
    const isA = telemetry.activeTrip === "A";
    const tripDist = isA ? telemetry.tripA : telemetry.tripB;
    const tripFuel = isA ? telemetry.fuelA : telemetry.fuelB;
    const driveSec = isA ? telemetry.driveSecA : telemetry.driveSecB;
    const avgSpeed = driveSec > 0 ? (tripDist / (driveSec / 3600)) : 0;
    const svc = getNearestService(telemetry);
    const isKml = settings.fuelUnit === "kml";
    const costBaht = Math.round(tripFuel * (Number(settings.fuelPricePerL) || 36.5));
    const fuelStr = (tripDist >= 0.05 && tripFuel > 0.0001)
      ? (isKml ? `${Math.min(99.9, tripDist / tripFuel).toFixed(1)} km/L (${costBaht}฿)` : `${Math.min(99.9, (tripFuel / tripDist) * 100).toFixed(1)} L/100 (${costBaht}฿)`)
      : `--.- ${isKml ? "km/L" : "L/100"}`;

    const c = Math.round(curr.ect), vNum = curr.volt, v = vNum.toFixed(1);
    const alerts = [], spokenAlerts = [];
    if (turnSignals.hazard || turnSignals.left || turnSignals.right) {
      alerts.push("⚠ ไฟฉุกเฉินหรือไฟเลี้ยวยังเปิดค้างอยู่");
      spokenAlerts.push("ไฟฉุกเฉินหรือไฟเลี้ยวยังเปิดค้างอยู่");
    }
    if (c >= settings.ectPreWarn) {
      alerts.push(`🌡 น้ำหล่อเย็นยังร้อน (${c}°C) แนะนำเดินเบาระบายความร้อนก่อนดับเครื่อง`);
      spokenAlerts.push(`อุณหภูมิเครื่องยนต์ยังสูง อยู่ที่ ${c} องศา แนะนำเดินเบาระบายความร้อนสักครู่ก่อนดับเครื่อง`);
    }
    if (vNum < settings.voltAlert) {
      alerts.push(`🔋 แรงดันแบตเตอรี่ต่ำ (${v}V)`);
      spokenAlerts.push(`แรงดันแบตเตอรี่ต่ำ อยู่ที่ ${v} โวลต์`);
    }
    if (svc.leftKm <= 500) {
      if (svc.leftKm <= 0) {
        alerts.push(`🔧 ถึงกำหนดเช็ก${svc.label}แล้ว`);
        spokenAlerts.push(`ถึงกำหนดเช็ก${svc.label}แล้ว`);
      } else {
        const leftKm = Math.round(svc.leftKm);
        alerts.push(`🔧 เหลือ ${leftKm} km ถึงกำหนดเช็ก${svc.label}`);
        spokenAlerts.push(`เหลืออีก ${leftKm} กิโลเมตร จะถึงกำหนดเช็ก${svc.label}`);
      }
    }
    if ((reason === "shutdown" || reason === "manual") && isLiveObd) {
      alerts.push("🔌 หากจอดหลายวัน แนะนำถอดหัวอ่าน ELM327 เพื่อกันไฟแบตเตอรี่หมด");
    }
    if (settings.brakeForgetAlert && !handbrakeActive && (reason === "park" || reason === "shutdown" || reason === "manual")) {
      alerts.push("🅿 ยังไม่ได้ดึงเบรกมือ — ดึงเบรกมือเพื่อความปลอดภัยกันรถไหล");
      spokenAlerts.push("อย่าลืมดึงเบรกมือ");
    }
    if (idleWatch.sec >= 5) {
      alerts.push(`⏱ จอดติดเครื่องสะสม ${formatDriveTime(idleWatch.sec)} (ใช้เชื้อเพลิง ${idleWatch.fuelL.toFixed(2)} L)`);
    }

    let speech = "";
    if (settings.voiceMode === "alerts") {
      if (spokenAlerts.length > 0) {
        speech = "แจ้งเตือนก่อนดับเครื่องค่ะ " + spokenAlerts.join(" และ ") + "นะคะ";
      } else if (reason === "shutdown") {
        speech = isLiveObd
          ? "ดับเครื่องเรียบร้อย อย่าลืมปิดไฟและถอดหัวอ่านโอดีบีทูหากจอดหลายวันนะคะ"
          : "ดับเครื่องเรียบร้อย เดินทางปลอดภัยนะคะ";
      } else if (reason === "manual") {
        speech = `สภาพรถปกติค่ะ ทริปนี้วิ่งไป ${tripDist.toFixed(1)} กิโลเมตร พร้อมดับเครื่องยนต์ค่ะ`;
      }
    } else if (settings.voiceMode === "full") {
      const mins = Math.max(1, Math.round(driveSec / 60));
      const fuelSpeech = (tripDist >= 0.05 && tripFuel > 0.0001)
        ? (isKml ? ` อัตราสิ้นเปลืองเฉลี่ย ${Math.min(99.9, tripDist / tripFuel).toFixed(1)} กิโลเมตรต่อลิตร` : ` สิ้นเปลืองเฉลี่ย ${Math.min(99.9, (tripFuel / tripDist) * 100).toFixed(1)} ลิตรต่อร้อยกิโลเมตร`)
        : "";
      const prefix = reason === "shutdown" ? "ดับเครื่องแล้วค่ะ" : "จอดเรียบร้อยแล้วค่ะ";
      speech = `${prefix} ทริปนี้ขับไป ${tripDist.toFixed(1)} กิโลเมตร ใช้เวลา ${mins} นาที${fuelSpeech}`;
      if (spokenAlerts.length > 0) speech += ` แจ้งเตือน ${spokenAlerts.join(" และ ")}ค่ะ`;
      if (reason === "shutdown" && isLiveObd) speech += " และอย่าลืมถอดหัวอ่านโอดีบีทูหากจอดหลายวันนะคะ";
    }

    return {
      distStr: `${tripDist.toFixed(2)} km`,
      timeStr: formatDriveTime(driveSec),
      fuelStr,
      speedStr: `${Math.round(avgSpeed)} / ${peaks.maxSpeed} km/h`,
      svcStr: `${Math.round(svc.leftKm)} km (${svc.label})`,
      healthStr: `${v}V / ${c}°C`,
      alerts,
      speech
    };
  }

  function openTripSummary(reason) {
    const rep = buildSummaryReport(reason);
    dom.summaryTitle.textContent = reason === "shutdown"
      ? "⏻ ดับเครื่องยนต์แล้ว • สรุปทริป"
      : (reason === "brake" ? "🅿 ดึงเบรกมือจอดแล้ว • สรุปทริป" : "🅿 จอดรถเรียบร้อย • สรุปทริป");
    dom.summaryVoiceBadge.textContent = getSummaryVoiceBadgeLabel();
    dom.sumDist.textContent = rep.distStr;
    dom.sumTime.textContent = rep.timeStr;
    dom.sumFuel.textContent = rep.fuelStr;
    dom.sumSpeed.textContent = rep.speedStr;
    dom.sumSvc.textContent = rep.svcStr;
    dom.sumHealth.textContent = rep.healthStr;

    if (rep.alerts.length > 0) {
      dom.sumAlertBox.className = "summary-alert warn";
      dom.sumAlertBox.textContent = rep.alerts.join("\n");
    } else {
      dom.sumAlertBox.className = "summary-alert ok";
      dom.sumAlertBox.textContent = "✓ สภาพรถปกติ พร้อมดับเครื่องยนต์อย่างปลอดภัย";
    }

    driveMonitor.lastSpeechText = rep.speech;
    if (reason === "manual") driveMonitor.manualOpenedAtMs = performance.now();
    historyCtrl.recordTripHistoryEntry(reason, rep);
    dom.tripSummaryCard.classList.add("show");
    clearTimeout(driveMonitor.summaryTimer);
    driveMonitor.summaryTimer = setTimeout(closeTripSummary, 9000);

    C.audio.playEvChime(reason === "shutdown" ? "shutdown" : "park");
    if (rep.speech) C.audio.speakClusterText(rep.speech);
  }

  function syncSlidersToTarget() {
    C.SLIDER_KEYS.forEach(k => {
      const raw = target[k.toLowerCase()];
      const val = k === "Volt" ? raw.toFixed(1) : String(Math.round(raw));
      setText(`lbl_${k}`, dom.sliderLabels[k], val);
      if (dom.sliders[k].value !== val) dom.sliders[k].value = val;
    });
  }

  function updateTelemetryDom() {
    const isA = telemetry.activeTrip === "A";
    const tripDist = isA ? telemetry.tripA : telemetry.tripB;
    const tripFuel = isA ? telemetry.fuelA : telemetry.fuelB;
    const driveSec = isA ? telemetry.driveSecA : telemetry.driveSecB;
    const avgSpeed = driveSec > 0 ? (tripDist / (driveSec / 3600)) : 0;
    const svc = getNearestService(telemetry);

    setText("tripDist", dom.tripDist, `${tripDist.toFixed(2)} km`);
    setText("odoVal", dom.odoVal, `${telemetry.odoKm.toFixed(1)} km`);
    setText("driveTimeVal", dom.driveTimeVal, formatDriveTime(driveSec));
    setText("avgSpeedVal", dom.avgSpeedVal, avgSpeed.toFixed(1));
    setText("serviceLabel", dom.serviceLabel, "SVC");
    dom.serviceLabel.title = svc.label;
    setText("serviceLeftVal", dom.serviceLeftVal, `${Math.round(svc.leftKm)} km`);
    setClass("serviceLeftCls", dom.serviceLeftVal, "trip-val " + (svc.leftKm <= 0 ? "warn" : (svc.leftKm <= 500 ? "accent" : "green")));

    const isKml = settings.fuelUnit === "kml";
    setText("avgFuelUnit", dom.avgFuelUnit, isKml ? "km/L" : "L/100");
    if (tripDist >= 0.05 && tripFuel > 0.0001) {
      const avgVal = isKml ? Math.min(99.9, tripDist / tripFuel) : Math.min(99.9, (tripFuel / tripDist) * 100);
      setText("avgFuelVal", dom.avgFuelVal, avgVal.toFixed(1));
    } else {
      setText("avgFuelVal", dom.avgFuelVal, "--.-");
    }

    setText("tripMaxSpd", dom.tripMaxSpd, String(peaks.maxSpeed));
    setText("peakRpm", dom.peakRpm, String(peaks.peakRpm));
    setText("peakEct", dom.peakEct, `${peaks.peakEct}°C`);
    setText("minVolt", dom.minVolt, `${peaks.minVolt.toFixed(1)}V`);
    setText("peakLoad", dom.peakLoad, `${peaks.peakLoad}%`);
    setText("peakTps", dom.peakTps, `${peaks.peakTps}%`);
  }

  function updateVisuals(nowMs, dtSec) {
    const jitter = (!isSweeping && !isBooting && curr.rpm > 500) ? Math.sin(nowMs * 0.04) * 18 : 0;
    const r = Math.max(0, Math.min(8000, curr.rpm + jitter));
    const calSpeed = Math.max(0, curr.speed * (1 + settings.speedCalPct / 100));
    const s = Math.round(calSpeed);
    const c = Math.round(curr.ect);
    const vNum = curr.volt, v = vNum.toFixed(1);
    const l = Math.round(curr.load), t = Math.round(curr.tps);

    const isCold = c < 70;
    const isPreHot = c >= settings.ectPreWarn && c < settings.ectAlert;
    const isHot = c >= settings.ectAlert;
    const ectStage = isHot ? "critical" : (isPreHot ? "prewarn" : (isCold ? "cold" : "normal"));
    const isLowVolt = vNum < settings.voltAlert;
    const isOverSpeed = s >= settings.speedLimit;
    const svc = getNearestService(telemetry);
    const isServiceDue = svc.leftKm <= 500;
    const fuelLph = estimateFuelLph(r, curr.load, curr.tps, calSpeed, settings.engineCc);

    if (!isSweeping && !isBooting) {
      if (calSpeed > 0.5) {
        const stepKm = (calSpeed / 3600) * dtSec;
        telemetry.tripA += stepKm;
        telemetry.tripB += stepKm;
        telemetry.odoKm += stepKm;
        Object.keys(telemetry.services).forEach(k => { telemetry.services[k].used += stepKm; });
        telemetry.serviceUsedKm = telemetry.services.engineOil.used;
        telemetry.driveSecA += dtSec;
        telemetry.driveSecB += dtSec;
      }
      if (fuelLph > 0) {
        const stepFuelL = (fuelLph / 3600) * dtSec;
        telemetry.fuelA += stepFuelL;
        telemetry.fuelB += stepFuelL;
      }

      if (!isAuto) {
        saveAccumSec += dtSec;
        if (saveAccumSec >= 2) {
          saveAccumSec = 0;
          saveJson(C.TELEMETRY_KEY, telemetry);
          if (settings.persistPeak) saveJson(C.PEAK_KEY, peaks);
        }
      }

      if (s > peaks.maxSpeed) peaks.maxSpeed = s;
      if (Math.round(r) > peaks.peakRpm) peaks.peakRpm = Math.round(r);
      if (c > peaks.peakEct) peaks.peakEct = c;
      if (vNum < peaks.minVolt) peaks.minVolt = vNum;
      if (l > peaks.peakLoad) peaks.peakLoad = l;
      if (t > peaks.peakTps) peaks.peakTps = t;

      updateSpeedTimer(accel060, s, nowMs);
      updateSpeedTimer(accel0100, s, nowMs);
      updateSpeedTimer(accel80120, s, nowMs);
      updateQuarterMileTimer(s, calSpeed, dtSec, nowMs);

      // Cranking voltage drop + Rest Voltage + Alternator charge ripple detector
      if (r < 250 && calSpeed < 2 && vNum >= 11.8 && vNum <= 13.2 && !crankMonitor.activeDip) {
        crankMonitor.lastRestVolt = vNum;
        if (crankMonitor.preBuf.length >= 8) crankMonitor.preBuf.shift();
        crankMonitor.preBuf.push({ v: Number(vNum.toFixed(2)), rpm: Math.round(r) });
      }
      if (r >= 600 && vNum >= 12.6) {
        crankMonitor.chargeWin.push(vNum);
        if (crankMonitor.chargeWin.length > 40) crankMonitor.chargeWin.shift();
        if (crankMonitor.chargeWin.length >= 12 && (nowMs - crankMonitor.lastAltSyncMs >= 2000)) {
          crankMonitor.lastAltSyncMs = nowMs;
          let sum = 0, mn = 99, mx = 0;
          for (let i = 0; i < crankMonitor.chargeWin.length; i++) {
            const cv = crankMonitor.chargeWin[i];
            sum += cv;
            if (cv < mn) mn = cv;
            if (cv > mx) mx = cv;
          }
          historyCtrl.updateAlternatorStats(sum / crankMonitor.chargeWin.length, mx - mn);
        }
      }
      if (vNum < 11.8 && r < 450 && calSpeed < 3) {
        if (!crankMonitor.activeDip) {
          crankMonitor.activeDip = true;
          crankMonitor.dipStartMs = nowMs;
          crankMonitor.curve = crankMonitor.preBuf.slice();
        }
        crankMonitor.stabilizeSec = 0;
        if (vNum < crankMonitor.minVolt) crankMonitor.minVolt = vNum;
        if (crankMonitor.curve.length < 36) crankMonitor.curve.push({ v: Number(vNum.toFixed(2)), rpm: Math.round(r) });
      } else if (crankMonitor.activeDip) {
        if (crankMonitor.curve.length < 36) crankMonitor.curve.push({ v: Number(vNum.toFixed(2)), rpm: Math.round(r) });
        if (r >= 450 && vNum >= 12.2) {
          crankMonitor.stabilizeSec += dtSec;
          if (crankMonitor.stabilizeSec >= 1.1) {
            const minRecorded = crankMonitor.minVolt;
            const durSec = Math.max(0.2, (nowMs - crankMonitor.dipStartMs) / 1000 - 1.1);
            const curveCopy = crankMonitor.curve.slice();
            const restV = crankMonitor.lastRestVolt;
            crankMonitor.activeDip = false;
            crankMonitor.minVolt = 99;
            crankMonitor.stabilizeSec = 0;
            crankMonitor.curve = [];
            historyCtrl.gradeCrankVoltage(minRecorded, {
              crankDurationSec: durSec,
              restVolt: restV,
              curve: curveCopy
            });
          }
        } else if (r < 250 && vNum >= 12.2) {
          crankMonitor.activeDip = false;
          crankMonitor.minVolt = 99;
          crankMonitor.curve = [];
        }
      }

      // Event markers on live threshold crossings
      if (!isAuto) {
        if (isHot) historyCtrl.recordEvent("ect_crit", `ความร้อนสูงวิกฤต ${c}°C`);
        else if (isPreHot) historyCtrl.recordEvent("ect_pre", `ความร้อนเริ่มสูง ${c}°C`);
        if (isLowVolt) historyCtrl.recordEvent("low_volt", `แรงดันไฟต่ำ ${v}V`);
      }

      // Morning Warm-Up Ready Notification (cold <70 -> warm >=75)
      if (c < 70 && r >= 450) driveMonitor.sawColdThisSession = true;
      if (settings.warmupReady && driveMonitor.sawColdThisSession && !driveMonitor.warmupNotified && c >= 75 && r >= 450) {
        driveMonitor.warmupNotified = true;
        historyCtrl.recordEvent("warmup", `เครื่องยนต์อุ่นพร้อมขับ (${c}°C)`);
        C.audio.playEvChime("warmup");
        if (settings.voiceMode !== "chime") {
          C.audio.speakClusterText("เครื่องยนต์อุ่นพร้อมใช้งานแล้วค่ะ");
        }
      }

      // Smart parking & ignition-off summary monitor
      if (calSpeed >= 8) {
        driveMonitor.hasDriven = true;
        driveMonitor.stationarySec = 0;
        driveMonitor.parkShownForTrip = false;
        driveMonitor.shutdownShown = false;
        driveMonitor.tripRecordedThisRun = false;
        idleWatch.sec = 0;
        idleWatch.fuelL = 0;
        idleWatch.longWarned = false;
      } else if (calSpeed > 3) {
        driveMonitor.stationarySec = 0;
      } else if (driveMonitor.hasDriven && calSpeed <= 1) {
        driveMonitor.stationarySec += dtSec;
        if (handbrakeActive && settings.brakeAutoPark && !driveMonitor.parkShownForTrip) {
          brakeParkHoldSec += dtSec;
          if (brakeParkHoldSec >= 0.8) {
            driveMonitor.parkShownForTrip = true;
            openTripSummary("brake");
          }
        } else if (settings.parkDelaySec > 0 && !driveMonitor.parkShownForTrip && driveMonitor.stationarySec >= settings.parkDelaySec) {
          driveMonitor.parkShownForTrip = true;
          openTripSummary("park");
        }
      }

      // Handbrake-on while driving alarm + Idle Fuel Watch
      const isBrakeDriving = handbrakeActive && (calSpeed >= 5 || (r >= 1500 && calSpeed >= 2));
      if (isBrakeDriving) {
        brakeAlarmHoldSec += dtSec;
        if (calSpeed >= 8 || brakeAlarmHoldSec >= 1.0) {
          dom.brakeAlarmBanner.classList.add("show");
          if (nowMs - lastBrakeBeep > 900) {
            C.audio.playBeep(1120, 0.11, 0.12);
            lastBrakeBeep = nowMs;
          }
          if (!brakeSpokenThisHold) {
            brakeSpokenThisHold = true;
            historyCtrl.recordEvent("brake_drive", `ลืมปลดเบรกมือขณะขับ (${s} km/h)`);
            if (settings.voiceMode !== "chime") {
              C.audio.speakClusterText("แจ้งเตือน กรุณาปลดเบรกมือด้วยนะคะ");
            }
          }
        }
      } else {
        brakeAlarmHoldSec = 0;
        brakeSpokenThisHold = false;
        dom.brakeAlarmBanner.classList.remove("show");
      }

      if (handbrakeActive && r >= 400 && calSpeed <= 1) {
        idleWatch.sec += dtSec;
        idleWatch.fuelL += (fuelLph / 3600) * dtSec;
        const isIdleWarn = idleWatch.sec >= 600 || c >= settings.ectPreWarn;
        if (idleWatch.sec >= 600 && !idleWatch.longWarned) {
          idleWatch.longWarned = true;
          historyCtrl.recordEvent("idle_long", `จอดติดเครื่องเกิน 10 นาที (ใช้ ${idleWatch.fuelL.toFixed(2)}L)`);
        }
        dom.idleWatchPill.style.display = "inline-block";
        dom.idleWatchPill.className = "idle-pill" + (isIdleWarn ? " warn" : "");
        setText("idleWatchTxt", dom.idleWatchPill, `🅿 IDLE ${formatDriveTime(idleWatch.sec)} • ${idleWatch.fuelL.toFixed(2)}L`);
      } else if (!handbrakeActive || calSpeed >= 3 || r < 250) {
        dom.idleWatchPill.style.display = "none";
      }

      if (r >= 450) {
        driveMonitor.prevRpmHigh = true;
        driveMonitor.shutdownShown = false;
        ignitionOffHoldSec = 0;
      } else if (settings.autoIgnitionOff && r < 250 && driveMonitor.prevRpmHigh && calSpeed < 3 && (vNum <= 13.0 || !isLiveObd) && !driveMonitor.shutdownShown && (driveMonitor.hasDriven || isLiveObd)) {
        ignitionOffHoldSec += dtSec;
        if (ignitionOffHoldSec >= 1.6) {
          driveMonitor.prevRpmHigh = false;
          driveMonitor.shutdownShown = true;
          ignitionOffHoldSec = 0;
          historyCtrl.recordEvent("shutdown", "ตรวจพบการดับเครื่องยนต์อัตโนมัติ");
          openTripSummary("shutdown");
        }
      } else {
        ignitionOffHoldSec = 0;
      }

      if (dom.tripSummaryCard.classList.contains("show") && calSpeed >= 6 && (nowMs - driveMonitor.manualOpenedAtMs > 1800)) {
        closeTripSummary();
      }

      if (!isAuto || settings.demoBeep) {
        if (isHot && nowMs - lastHotBeep > 1200) { C.audio.playBeep(980, 0.12, 0.11); lastHotBeep = nowMs; }
        else if (isPreHot && nowMs - lastHotBeep > 3500) { C.audio.playBeep(740, 0.09, 0.06); lastHotBeep = nowMs; }
        if (isLowVolt && nowMs - lastVoltBeep > 2000) { C.audio.playBeep(620, 0.15, 0.09); lastVoltBeep = nowMs; }
        if (isOverSpeed && nowMs - lastSpeedBeep > 2600) { C.audio.playBeep(780, 0.08, 0.07); lastSpeedBeep = nowMs; }
      }
    }

    updateTelemetryDom();
    const rpmDeg = -135 + (r / 8000) * 270;
    const rpmDegStr = rpmDeg.toFixed(2);

    if (isLiteActive) {
      if (prevView.liteHeroDeg !== rpmDegStr) {
        prevView.liteHeroDeg = rpmDegStr;
        dom.cssNeedleHero.style.transform = `rotate(${rpmDegStr}deg)`;
      }
    } else {
      setAttr("chanOp", dom.channelLights, "opacity", (0.35 + (r / 8000) * 0.65).toFixed(2));
      setAttr("heroNeedle", dom.heroNeedle, "transform", `rotate(${rpmDegStr} 200 200)`);
      setAttr("heroShadow", dom.heroNeedleShadow, "transform", `translate(5,9) rotate(${rpmDegStr} 200 200)`);

      const showTrail = r > 10;
      setAttr("trailOp", dom.heroTrail, "opacity", showTrail ? "1" : "0");
      if (showTrail) {
        setAttr("trailOff", dom.heroTrail, "stroke-dashoffset", (C.HERO_CIRC - (r / 8000) * C.HERO_SWEEP_ARC).toFixed(2));
      }

      for (let i = 0; i < heroLabels.length; i++) {
        const item = heroLabels[i];
        const near = Math.abs(r - item.rpm) < 520;
        if (item.near !== near) {
          item.near = near;
          item.el.setAttribute("fill", near ? "#fff" : (item.isRed ? "#ef4444" : "#64748b"));
          item.el.style.filter = near ? "drop-shadow(0 0 8px rgba(255,255,255,0.95))" : "none";
        }
      }
    }

    setText("valSpeed", dom.valSpeed, String(s));
    dom.recessedTft.classList.toggle("speed-warn", !isSweeping && isOverSpeed);
    const gearText = computeGearLabel(s, settings.gearMode, handbrakeActive);
    setText("valGear", dom.valGear, gearText);

    const ectNorm = Math.min(1, Math.max(0, (curr.ect - 40) / 80));
    const ectDegStr = (-120 + ectNorm * 240).toFixed(2);
    if (isLiteActive) {
      if (prevView.liteEctDeg !== ectDegStr) {
        prevView.liteEctDeg = ectDegStr;
        dom.cssNeedleEct.style.transform = `rotate(${ectDegStr}deg)`;
      }
    } else {
      setAttr("needleEct", dom.needleEct, "transform", `rotate(${ectDegStr} 110 110)`);
    }
    setText("valEct", dom.valEct, `${c}°C`);
    setClass("valEctCls", dom.valEct, "sub-val-main" + (!isSweeping && isHot ? " warn-text" : (!isSweeping && isPreHot ? " prewarn-text" : (!isSweeping && isCold ? " cold-text" : ""))));
    setText("valVolt", dom.valVolt, `BAT ${v}V`);
    setClass("valVoltCls", dom.valVolt, "sub-val-sec" + (!isSweeping && isLowVolt ? " warn-text" : ""));
    setClass("leftPodCls", dom.leftPod, "pod-well sub-size" + (!isSweeping && (isHot || isLowVolt) ? " pod-critical" : (!isSweeping && isPreHot ? " pod-prewarn" : "")));

    const loadNorm = Math.min(1, Math.max(0, curr.load / 100));
    const loadDegStr = (-120 + loadNorm * 240).toFixed(2);
    if (isLiteActive) {
      if (prevView.liteLoadDeg !== loadDegStr) {
        prevView.liteLoadDeg = loadDegStr;
        dom.cssNeedleLoad.style.transform = `rotate(${loadDegStr}deg)`;
      }
    } else {
      setAttr("needleLoad", dom.needleLoad, "transform", `rotate(${loadDegStr} 110 110)`);
    }
    setText("valLoad", dom.valLoad, `${l}%`);
    setText("valTps", dom.valTps, `TPS ${t}%`);

    const pwr = Math.min(100, Math.max(0, Math.round(t * 0.55 + l * 0.45)));
    setText("ecoPct", dom.ecoPctText, `${pwr}%`);
    if (prevView.ecoWidth !== pwr) { prevView.ecoWidth = pwr; dom.ecoFill.style.width = `${pwr}%`; }
    const ecoMode = pwr >= 75 ? "PWR" : (pwr >= 42 ? "NORM" : "ECO");
    if (prevView.ecoMode !== ecoMode) {
      prevView.ecoMode = ecoMode;
      dom.ecoZoneText.textContent = ecoMode;
      if (ecoMode === "PWR") { dom.ecoZoneText.style.color = "#ef4444"; dom.ecoFill.style.background = "linear-gradient(90deg,#f59e0b,#ef4444)"; }
      else if (ecoMode === "NORM") { dom.ecoZoneText.style.color = "var(--accent)"; dom.ecoFill.style.background = "linear-gradient(90deg,var(--accent-dark),var(--accent-soft))"; }
      else { dom.ecoZoneText.style.color = "#34d399"; dom.ecoFill.style.background = "linear-gradient(90deg,#059669,#34d399)"; }
    }

    let fuelText = "";
    if (s < 3) {
      fuelText = `${fuelLph.toFixed(1)} L/h`;
      setText("instFuelVal", dom.instFuelVal, fuelLph.toFixed(1));
      setText("instFuelUnit", dom.instFuelUnit, "L/h");
    } else if (fuelLph <= 0.05) {
      const unit = settings.fuelUnit === "kml" ? "km/L" : "L/100";
      const val = settings.fuelUnit === "kml" ? "99.9" : "0.0";
      fuelText = `${val} ${unit}`;
      setText("instFuelVal", dom.instFuelVal, val);
      setText("instFuelUnit", dom.instFuelUnit, unit);
    } else {
      const unit = settings.fuelUnit === "kml" ? "km/L" : "L/100";
      const instVal = settings.fuelUnit === "kml" ? Math.min(99.9, calSpeed / fuelLph) : Math.min(99.9, (fuelLph / calSpeed) * 100);
      fuelText = `${instVal.toFixed(1)} ${unit}`;
      setText("instFuelVal", dom.instFuelVal, instVal.toFixed(1));
      setText("instFuelUnit", dom.instFuelUnit, unit);
    }

    // Update alternate views & diagnostic trim readout
    const sSign = fuelTrim.stft > 0 ? "+" : "", lSign = fuelTrim.ltft > 0 ? "+" : "";
    setText("diagTrim", dom.valDiagTrim, `STFT: ${sSign}${fuelTrim.stft.toFixed(1)}% • LTFT: ${lSign}${fuelTrim.ltft.toFixed(1)}% • MAP: ${Math.round(fuelTrim.mapKpa)} kPa`);

    C.views.pushGraphSample(nowMs, r, s, c, vNum, l, t, fuelTrim.stft, fuelTrim.ltft, fuelTrim.mapKpa);
    if (document.body.classList.contains("mini-mode")) {
      C.views.renderMiniView(dom, r, s, c, v, gearText, isSweeping ? "normal" : ectStage, setText, setClass);
    } else if (settings.driveMode === "track") {
      C.views.renderTrackView(dom, shiftLeds, r, s, c, v, l, t, fuelTrim.stft, fuelTrim.ltft, fuelTrim.mapKpa, gearText, isSweeping ? "normal" : ectStage, !isSweeping && isOverSpeed, fuelText, setText, setClass);
    } else if (settings.driveMode === "graph") {
      C.views.renderGraphView(dom, r, c, vNum, l, fuelTrim.stft, fuelTrim.mapKpa);
    } else if (settings.driveMode === "stealth") {
      C.views.renderStealthView(dom, r, s, c, v, fuelTrim.stft, gearText, isSweeping ? "normal" : ectStage, !isSweeping && isOverSpeed, setText, setClass);
    }

    const bulbTest = isSweeping;
    setClass("ttCold", dom.ttCold, "tt-icon" + (bulbTest || isCold ? " blue-on" : ""));
    setClass("ttTemp", dom.ttTemp, "tt-icon" + (bulbTest || isHot ? " red-on" : (isPreHot ? " amber-on" : "")));
    setClass("ttShift", dom.ttShift, "tt-icon" + (bulbTest || r >= settings.shiftRpm ? " amber-on" : ""));
    setClass("ttSpeed", dom.ttSpeed, "tt-icon" + (bulbTest || isOverSpeed ? " amber-on" : ""));
    setClass("ttVolt", dom.ttVolt, "tt-icon" + (bulbTest || isLowVolt ? " red-on" : ""));
    setClass("ttService", dom.ttService, "tt-icon" + (bulbTest || svc.leftKm <= 0 ? " red-on" : (isServiceDue ? " amber-on" : "")));
    setClass("ttBrake", dom.ttBrake, "tt-icon" + (bulbTest || handbrakeActive ? " red-on" : ""));

    const wantLeft = isSweeping || turnSignals.hazard || turnSignals.left;
    const wantRight = isSweeping || turnSignals.hazard || turnSignals.right;
    const anyBlink = !isSweeping && (turnSignals.hazard || turnSignals.left || turnSignals.right);
    const blinkOn = isSweeping || (anyBlink && Math.floor(Math.max(0, nowMs - turnSignals.phaseStartMs) / 420) % 2 === 0);
    if (anyBlink && blinkOn !== turnSignals.prevBlinkOn) {
      turnSignals.prevBlinkOn = blinkOn;
      C.audio.playBeep(blinkOn ? 1150 : 820, 0.018, blinkOn ? 0.045 : 0.03);
    } else if (!anyBlink) {
      turnSignals.prevBlinkOn = false;
    }
    setClass("turnLeftPod", dom.turnLeftPod, "turn-pod left" + (wantLeft && blinkOn ? " on" : ""));
    setClass("turnRightPod", dom.turnRightPod, "turn-pod right" + (wantRight && blinkOn ? " on" : ""));
  }

  function loop(nowMs) {
    requestAnimationFrame(loop);
    if (isLiteActive && !isSweeping && (nowMs - lastRenderMs) < 38) {
      return;
    }
    lastRenderMs = nowMs;
    const dtSec = Math.min(0.1, Math.max(0, (nowMs - lastFrameMs) / 1000));
    lastFrameMs = nowMs;
    if (isAuto && !isSweeping && !isBooting) {
      tick += 1.44 * dtSec;
      const th = (Math.sin(tick) + 1) / 2, w = (Math.sin(tick * 0.42) + 1) / 2;
      target.rpm = 850 + th * 6300;
      target.speed = w < 0.08 ? 0 : w * 185 + th * 35;
      target.ect = 85 + Math.sin(tick * 0.14) * 18 + th * 3;
      target.volt = 13.4 + Math.sin(tick * 0.18) * 1.1;
      target.load = 18 + th * 78;
      target.tps = 8 + th * 88;
      fuelTrim.stft = Math.sin(tick * 1.9) * 4.5;
      fuelTrim.ltft = 1.6;
      fuelTrim.mapKpa = 28 + th * 72;
      syncSlidersToTarget();
    }
    const fastEase = damp(isSweeping ? 0.22 : 0.12, dtSec);
    const slowEase = damp(isSweeping ? 0.22 : 0.08, dtSec);
    curr.rpm += (target.rpm - curr.rpm) * fastEase;
    curr.speed += (target.speed - curr.speed) * fastEase;
    curr.ect += (target.ect - curr.ect) * slowEase;
    curr.volt += (target.volt - curr.volt) * slowEase;
    curr.load += (target.load - curr.load) * fastEase;
    curr.tps += (target.tps - curr.tps) * fastEase;
    updateVisuals(nowMs, dtSec);
  }

  let bootTimer = null, sweepTimer1 = null, sweepTimer2 = null;
  let autoExpandTimer = null, autoExpandUsed = false;
  function cancelAutoExpand() {
    if (autoExpandTimer !== null) {
      clearTimeout(autoExpandTimer);
      autoExpandTimer = null;
    }
  }
  function scheduleAutoExpandOnLaunch() {
    if (autoExpandUsed) return;
    autoExpandUsed = true;
    const sec = Math.round(clamp(settings.autoExpandSec, 0, 30, 5));
    if (sec <= 0) return;
    if (document.body.classList.contains("clean-mode") || document.body.classList.contains("mini-mode")) return;
    if (dom.modal.classList.contains("open") || dom.obdModal.classList.contains("open")) return;
    cancelAutoExpand();
    showToastMessage(`ขยายเต็มจออัตโนมัติใน ${sec} วิ (แตะหน้าจอเพื่อยกเลิก)`);
    autoExpandTimer = setTimeout(() => {
      autoExpandTimer = null;
      if (!document.body.classList.contains("clean-mode") &&
          !document.body.classList.contains("mini-mode") &&
          !dom.modal.classList.contains("open") &&
          !dom.obdModal.classList.contains("open")) {
        setCleanMode(true);
      }
    }, sec * 1000);
  }
  window.addEventListener("pointerdown", cancelAutoExpand, true);
  window.addEventListener("keydown", cancelAutoExpand, true);

  function runSweep(done) {
    if (isBooting) return;
    clearTimeout(sweepTimer1); clearTimeout(sweepTimer2);
    if (!preSweepTarget) preSweepTarget = { ...target };
    isSweeping = true;
    Object.assign(target, { rpm: 8000, speed: 280, ect: 120, load: 100, tps: 100 });
    sweepTimer1 = setTimeout(() => {
      Object.assign(target, preSweepTarget);
      syncSlidersToTarget();
      sweepTimer2 = setTimeout(() => { isSweeping = false; preSweepTarget = null; if (done) done(); }, 620);
    }, 620);
  }
  function finishBoot() {
    clearTimeout(bootTimer);
    if (!isBooting) return;
    isBooting = false;
    dom.bootOverlay.classList.add("fade-out");
    runSweep(() => {
      if (resumeAutoAfterBoot) startAuto(); else stopAuto();
      scheduleAutoExpandOnLaunch();
    });
  }
  function runBoot() {
    clearTimeout(bootTimer); clearTimeout(sweepTimer1); clearTimeout(sweepTimer2);
    resumeAutoAfterBoot = isAuto;
    preSweepTarget = resumeAutoAfterBoot ? { rpm: 850, speed: 0, ect: 86, volt: 13.8, load: 22, tps: 15 } : { ...target };
    isBooting = true; isSweeping = false;
    dom.bootOverlay.classList.remove("fade-out");
    Object.assign(curr, { rpm: 0, speed: 0, ect: 40, load: 0, tps: 0 });
    Object.assign(target, { rpm: 0, speed: 0, ect: 40, load: 0, tps: 0 });
    bootTimer = setTimeout(finishBoot, 1500);
  }
  dom.bootOverlay.onclick = finishBoot;

  let cleanToastTimer = null, cleanHudTimer = null;
  function showToastMessage(msg) {
    clearTimeout(cleanToastTimer);
    dom.cleanToast.textContent = msg;
    dom.cleanToast.classList.add("show");
    cleanToastTimer = setTimeout(() => dom.cleanToast.classList.remove("show"), 2000);
  }
  function showCleanHud() {
    if (!document.body.classList.contains("clean-mode")) return;
    clearTimeout(cleanHudTimer);
    dom.cleanHud.classList.add("visible");
    cleanHudTimer = setTimeout(() => {
      if (!dom.modal.classList.contains("open") && !dom.obdModal.classList.contains("open")) {
        dom.cleanHud.classList.remove("visible");
      }
    }, 3000);
  }
  function setCleanMode(on) {
    clearTimeout(cleanToastTimer); clearTimeout(cleanHudTimer);
    document.body.classList.toggle("clean-mode", on);
    if (on) {
      dom.cleanToast.textContent = "แตะหน้าจอเพื่อเปิดเมนู หรือกด Esc เพื่อออก";
      dom.cleanToast.classList.add("show");
      function refreshClockPill() {
    if (!dom.clusterClockTime || !dom.clusterClockDate) return;
    const ck = C.formatThaiClock(new Date());
    setText("clkTime", dom.clusterClockTime, ck.time);
    setText("clkDate", dom.clusterClockDate, ck.date);
  }
  refreshClockPill();
  setInterval(refreshClockPill, 15000);

  function openTileMenu() {
    if (!dom.tileMenuModal) return;
    dom.tileMenuModal.classList.add("open");
  }
  function closeTileMenu() {
    if (!dom.tileMenuModal) return;
    dom.tileMenuModal.classList.remove("open");
  }
  if (dom.btnTileMenu) dom.btnTileMenu.onclick = openTileMenu;
  if (dom.hudTileMenu) dom.hudTileMenu.onclick = openTileMenu;
  if (dom.clusterClockBox) dom.clusterClockBox.onclick = openTileMenu;
  if (dom.btnCloseTileMenu) dom.btnCloseTileMenu.onclick = closeTileMenu;
  if (dom.tileMenuModal) {
    dom.tileMenuModal.addEventListener("click", e => { if (e.target === dom.tileMenuModal) closeTileMenu(); });
    dom.tileMenuModal.querySelectorAll(".tile-btn[data-tile]").forEach(btn => {
      btn.onclick = () => {
        const key = btn.dataset.tile;
        closeTileMenu();
        if (key === "obd" || key === "dtc") {
          dom.btnObd.click();
          if (key === "dtc" && dom.obdModal.classList.contains("open") && typeof window.AndroidOBD === "object" && window.AndroidOBD) {
            dom.btnReadDtc.click();
          }
        } else if (key === "battery" || key === "report") {
          modalCtrl.openModal();
          const histTab = dom.settingsTabs.querySelector('[data-stab="history"]');
          if (histTab) histTab.click();
        } else if (key === "track") {
          applyDriveMode("track", true);
          saveJson(C.SETTINGS_KEY, settings);
        } else if (key === "graph") {
          applyDriveMode("graph", true);
          saveJson(C.SETTINGS_KEY, settings);
        } else if (key === "maps") {
          dom.btnSplitMaps.click();
        } else if (key === "settings") {
          modalCtrl.openModal();
        }
      };
    });
  }
  const sendMedia = act => {
    if (hasAndroidBridge && typeof window.AndroidOBD.sendMediaKey === "function") {
      window.AndroidOBD.sendMediaKey(act);
    } else {
      showToastMessage(`🎵 คำสั่งเพลง: ${act.toUpperCase()} (ทำงานบนจอ Android)`);
    }
  };
  if (dom.btnMediaPrev) dom.btnMediaPrev.onclick = () => sendMedia("prev");
  if (dom.btnMediaPlay) dom.btnMediaPlay.onclick = () => sendMedia("play");
  if (dom.btnMediaNext) dom.btnMediaNext.onclick = () => sendMedia("next");

  updateClusterScale();
      showCleanHud();
      cleanToastTimer = setTimeout(() => dom.cleanToast.classList.remove("show"), 2200);
    } else {
      dom.cleanToast.classList.remove("show");
      function refreshClockPill() {
    if (!dom.clusterClockTime || !dom.clusterClockDate) return;
    const ck = C.formatThaiClock(new Date());
    setText("clkTime", dom.clusterClockTime, ck.time);
    setText("clkDate", dom.clusterClockDate, ck.date);
  }
  refreshClockPill();
  setInterval(refreshClockPill, 15000);

  function openTileMenu() {
    if (!dom.tileMenuModal) return;
    dom.tileMenuModal.classList.add("open");
  }
  function closeTileMenu() {
    if (!dom.tileMenuModal) return;
    dom.tileMenuModal.classList.remove("open");
  }
  if (dom.btnTileMenu) dom.btnTileMenu.onclick = openTileMenu;
  if (dom.hudTileMenu) dom.hudTileMenu.onclick = openTileMenu;
  if (dom.clusterClockBox) dom.clusterClockBox.onclick = openTileMenu;
  if (dom.btnCloseTileMenu) dom.btnCloseTileMenu.onclick = closeTileMenu;
  if (dom.tileMenuModal) {
    dom.tileMenuModal.addEventListener("click", e => { if (e.target === dom.tileMenuModal) closeTileMenu(); });
    dom.tileMenuModal.querySelectorAll(".tile-btn[data-tile]").forEach(btn => {
      btn.onclick = () => {
        const key = btn.dataset.tile;
        closeTileMenu();
        if (key === "obd" || key === "dtc") {
          dom.btnObd.click();
          if (key === "dtc" && dom.obdModal.classList.contains("open") && typeof window.AndroidOBD === "object" && window.AndroidOBD) {
            dom.btnReadDtc.click();
          }
        } else if (key === "battery" || key === "report") {
          modalCtrl.openModal();
          const histTab = dom.settingsTabs.querySelector('[data-stab="history"]');
          if (histTab) histTab.click();
        } else if (key === "track") {
          applyDriveMode("track", true);
          saveJson(C.SETTINGS_KEY, settings);
        } else if (key === "graph") {
          applyDriveMode("graph", true);
          saveJson(C.SETTINGS_KEY, settings);
        } else if (key === "maps") {
          dom.btnSplitMaps.click();
        } else if (key === "settings") {
          modalCtrl.openModal();
        }
      };
    });
  }
  const sendMedia = act => {
    if (hasAndroidBridge && typeof window.AndroidOBD.sendMediaKey === "function") {
      window.AndroidOBD.sendMediaKey(act);
    } else {
      showToastMessage(`🎵 คำสั่งเพลง: ${act.toUpperCase()} (ทำงานบนจอ Android)`);
    }
  };
  if (dom.btnMediaPrev) dom.btnMediaPrev.onclick = () => sendMedia("prev");
  if (dom.btnMediaPlay) dom.btnMediaPlay.onclick = () => sendMedia("play");
  if (dom.btnMediaNext) dom.btnMediaNext.onclick = () => sendMedia("next");

  updateClusterScale();
      dom.cleanHud.classList.remove("visible");
    }
  }

  dom.clusterHousing.addEventListener("pointerdown", e => {
    if (document.body.classList.contains("clean-mode") && !e.target.closest(".boot-overlay")) showCleanHud();
  });
  dom.cleanHud.addEventListener("pointerenter", () => clearTimeout(cleanHudTimer));
  dom.cleanHud.addEventListener("pointerleave", showCleanHud);
  dom.hudViewCycle.onclick = () => {
    const next = VIEW_ORDER[(VIEW_ORDER.indexOf(settings.driveMode) + 1) % VIEW_ORDER.length];
    applyDriveMode(next, true);
    saveJson(C.SETTINGS_KEY, settings);
    showCleanHud();
  };
  dom.hudNight.onclick = () => { dom.btnNight.click(); showCleanHud(); };
  dom.hudSettings.onclick = () => { modalCtrl.openModal(); };
  dom.hudExit.onclick = () => setCleanMode(false);

  let lastTap = 0, ignoreDblClickUntil = 0, swipeStart = null;
  dom.cockpitBody.addEventListener("pointerdown", e => {
    if (e.target.closest("button,input,select,.boot-overlay,.summary-card,.turn-pod")) return;
    swipeStart = { x: e.clientX, y: e.clientY, t: Date.now() };
  });
  dom.cockpitBody.addEventListener("pointerup", e => {
    if (!swipeStart) return;
    const dx = e.clientX - swipeStart.x;
    const dy = e.clientY - swipeStart.y;
    const dt = Date.now() - swipeStart.t;
    swipeStart = null;
    if (settings.swipeSwitch && !isBooting && !dom.modal.classList.contains("open") && !dom.obdModal.classList.contains("open") && dt < 600 && Math.abs(dx) >= 75 && Math.abs(dy) <= 45) {
      ignoreDblClickUntil = Date.now() + 450;
      const step = dx < 0 ? 1 : -1;
      const curIdx = Math.max(0, VIEW_ORDER.indexOf(settings.driveMode));
      const next = VIEW_ORDER[(curIdx + step + VIEW_ORDER.length) % VIEW_ORDER.length];
      applyDriveMode(next, true);
      saveJson(C.SETTINGS_KEY, settings);
    }
  });
  dom.cockpitBody.addEventListener("dblclick", e => {
    if (Date.now() < ignoreDblClickUntil) return;
    if (!e.target.closest("button,input,select,.boot-overlay,.summary-card")) {
      setCleanMode(!document.body.classList.contains("clean-mode"));
    }
  });
  dom.cockpitBody.addEventListener("touchend", e => {
    if (Date.now() < ignoreDblClickUntil) return;
    if (e.target.closest("button,input,select,.boot-overlay,.summary-card")) return;
    const now = Date.now();
    if (now - lastTap < 300) {
      e.preventDefault(); ignoreDblClickUntil = now + 500; lastTap = 0;
      setCleanMode(!document.body.classList.contains("clean-mode"));
    } else { lastTap = now; }
  });
  dom.btnClean.onclick = () => setCleanMode(true);

  dom.driveModePills.querySelectorAll(".mode-pill[data-view]").forEach(btn => {
    btn.onclick = () => { applyDriveMode(btn.dataset.view); saveJson(C.SETTINGS_KEY, settings); };
  });
  dom.btnMiniMode.onclick = () => applyDriveMode("mini");
  dom.btnExitMini.onclick = () => applyDriveMode(settings.driveMode);

  document.querySelectorAll(".graph-pill").forEach(btn => {
    btn.onclick = () => {
      const k = btn.dataset.series;
      C.views.enabledSeries[k] = !C.views.enabledSeries[k];
      btn.classList.toggle("active", C.views.enabledSeries[k]);
    };
  });

  dom.btnSimCrank.onclick = () => {
    const sampleDrop = 10.5;
    const demoCurve = [
      { v: 12.6, rpm: 0 }, { v: 12.6, rpm: 0 }, { v: 12.5, rpm: 0 },
      { v: 11.4, rpm: 140 }, { v: 10.5, rpm: 190 }, { v: 10.7, rpm: 240 },
      { v: 11.3, rpm: 360 }, { v: 12.4, rpm: 780 }, { v: 13.6, rpm: 1150 },
      { v: 14.2, rpm: 920 }, { v: 14.3, rpm: 860 }, { v: 14.3, rpm: 850 },
      { v: 14.2, rpm: 850 }, { v: 14.3, rpm: 850 }
    ];
    historyCtrl.gradeCrankVoltage(sampleDrop, {
      crankDurationSec: 0.8,
      restVolt: 12.6,
      chargeAvgVolt: 14.3,
      chargeRippleVolt: 0.06,
      curve: demoCurve
    });
    if (!isAuto) {
      curr.volt = sampleDrop;
      setTimeout(() => { curr.volt = 14.3; }, 700);
    }
  };

  function handleHardwareKey(keyName) {
    if (!settings.swcEnabled) return;
    if (keyName === "nextView" || keyName === "prevView") {
      const step = keyName === "nextView" ? 1 : -1;
      const curIdx = Math.max(0, VIEW_ORDER.indexOf(settings.driveMode));
      const next = VIEW_ORDER[(curIdx + step + VIEW_ORDER.length) % VIEW_ORDER.length];
      applyDriveMode(next, true);
      saveJson(C.SETTINGS_KEY, settings);
    } else if (keyName === "speakStatus") {
      const s = Math.round(curr.speed * (1 + settings.speedCalPct / 100));
      const c = Math.round(curr.ect);
      const v = curr.volt.toFixed(1);
      C.audio.speakClusterText(`ความเร็ว ${s} กิโลเมตรต่อชั่วโมง ความร้อนน้ำ ${c} องศา แบตเตอรี่ ${v} โวลต์ค่ะ`);
    } else if (keyName === "toggleNight") {
      dom.btnNight.click();
    }
  }

  window.addEventListener("keydown", e => {
    if (e.key === "Escape") {
      setCleanMode(false);
      dom.modal.classList.remove("open");
      if (dom.tileMenuModal) dom.tileMenuModal.classList.remove("open");
      obdController.closeObdModal();
      closeTripSummary();
      return;
    }
    if (!settings.swcEnabled || e.target.closest("input,select,textarea") || dom.modal.classList.contains("open") || dom.obdModal.classList.contains("open")) return;
    if (e.key === "ArrowRight") handleHardwareKey("nextView");
    else if (e.key === "ArrowLeft") handleHardwareKey("prevView");
    else if (e.code === "KeyM") handleHardwareKey("speakStatus");
    else if (e.code === "KeyN") handleHardwareKey("toggleNight");
  });

  document.querySelectorAll(".swatch").forEach(b => {
    b.onclick = () => { applyAmbient(b.dataset.preset); saveJson(C.SETTINGS_KEY, settings); };
  });
  dom.btnNight.onclick = () => {
    settings.night = !settings.night;
    if (settings.autoNight) autoNightSuppressedPeriod = isNightTimeNow();
    applySettingsUI();
    saveJson(C.SETTINGS_KEY, settings);
  };
  if (dom.btnLiteMode) {
    dom.btnLiteMode.onclick = () => {
      settings.liteMode = isLiteActive ? "off" : "on";
      applySettingsUI();
      saveJson(C.SETTINGS_KEY, settings);
      showToastMessage(isLiteActive ? "⚡ เปิดโหมดลื่นพิเศษ (เข็ม CSS)" : "✨ ปิดโหมดลื่น (แสดง SVG เต็ม)");
    };
  }
  if (dom.btnRenderFix) {
    dom.btnRenderFix.onclick = () => {
      if (!hasAndroidBridge || typeof window.AndroidOBD.setRenderMode !== "function") return;
      const curLayer = deviceDiag && deviceDiag.activeLayer === "sw" ? "sw" : "hw";
      const nextMode = curLayer === "sw" ? "hw" : "sw";
      settings.renderMode = nextMode;
      const active = window.AndroidOBD.setRenderMode(nextMode);
      applySettingsUI();
      saveJson(C.SETTINGS_KEY, settings);
      showToastMessage(active === "sw" ? "🛡 เปิด Software Render (กันจอกระพริบขาว)" : "🎮 สลับเป็น Hardware GPU Render");
    };
  }
  dom.btnSound.onclick = async () => {
    settings.sound = !settings.sound;
    applySettingsUI();
    saveJson(C.SETTINGS_KEY, settings);
    if (settings.sound) {
      await C.audio.unlockAudio();
      C.audio.playBeep(880, 0.08, 0.09);
    }
  };

  function startAuto() { isAuto = true; isLiveObd = false; dom.btnDemo.textContent = "⏸ หยุดจำลอง"; obdController.updateObdUiState("demo", "โหมดจำลอง (Demo / Slider)", "พร้อมเชื่อมต่อ ELM327 ได้ตลอดเวลา"); }
  function stopAuto() { isAuto = false; dom.btnDemo.textContent = "▶ เริ่มจำลอง"; }
  dom.btnDemo.onclick = () => (isAuto ? stopAuto() : startAuto());
  dom.btnSweep.onclick = () => runSweep();
  dom.btnBoot.onclick = () => runBoot();

  dom.tabTripA.onclick = () => { telemetry.activeTrip = "A"; saveJson(C.TELEMETRY_KEY, telemetry); applySettingsUI(); updateTelemetryDom(); };
  dom.tabTripB.onclick = () => { telemetry.activeTrip = "B"; saveJson(C.TELEMETRY_KEY, telemetry); applySettingsUI(); updateTelemetryDom(); };
  dom.fuelGroup.onclick = () => { settings.fuelUnit = settings.fuelUnit === "kml" ? "l100" : "kml"; saveJson(C.SETTINGS_KEY, settings); updateTelemetryDom(); };

  dom.btnResetTrip.onclick = () => {
    if (telemetry.activeTrip === "A") { telemetry.tripA = 0; telemetry.fuelA = 0; telemetry.driveSecA = 0; }
    else { telemetry.tripB = 0; telemetry.fuelB = 0; telemetry.driveSecB = 0; }
    const s = Math.round(curr.speed * (1 + settings.speedCalPct / 100));
    resetSpeedTimer(accel060, s);
    resetSpeedTimer(accel0100, s);
    resetSpeedTimer(accel80120, s);
    resetQuarterMileTimer(s);
    idleWatch.sec = 0; idleWatch.fuelL = 0; idleWatch.longWarned = false;
    dom.idleWatchPill.style.display = "none";
    saveJson(C.TELEMETRY_KEY, telemetry);
    updateTelemetryDom();
  };

  dom.btnResetPeak.onclick = () => {
    peaks.maxSpeed = Math.round(curr.speed * (1 + settings.speedCalPct / 100));
    peaks.peakRpm = Math.round(curr.rpm);
    peaks.peakEct = Math.round(curr.ect);
    peaks.minVolt = curr.volt;
    peaks.peakLoad = Math.round(curr.load);
    peaks.peakTps = Math.round(curr.tps);
    if (settings.persistPeak) saveJson(C.PEAK_KEY, peaks);
    updateTelemetryDom();
  };

  dom.btnParkSummary.onclick = () => openTripSummary("manual");
  dom.btnCloseSummary.onclick = closeTripSummary;
  dom.btnReplaySummary.onclick = () => {
    C.audio.playEvChime("park");
    const rep = buildSummaryReport("manual");
    if (rep.speech) C.audio.speakClusterText(rep.speech);
  };
  dom.btnSummaryResetTrip.onclick = () => {
    dom.btnResetTrip.click();
    driveMonitor.hasDriven = false;
    driveMonitor.stationarySec = 0;
    driveMonitor.parkShownForTrip = false;
    closeTripSummary();
  };

  C.SLIDER_KEYS.forEach(k => {
    dom.sliders[k].addEventListener("input", e => {
      if (isAuto) stopAuto();
      const val = parseFloat(e.target.value);
      if (isSweeping && preSweepTarget) preSweepTarget[k.toLowerCase()] = val;
      else target[k.toLowerCase()] = val;
      setText(`lbl_${k}`, dom.sliderLabels[k], k === "Volt" ? val.toFixed(1) : String(Math.round(val)));
    });
  });

  window.addEventListener("pagehide", () => {
    if (!isAuto) {
      saveJson(C.TELEMETRY_KEY, telemetry);
      if (settings.persistPeak) saveJson(C.PEAK_KEY, peaks);
    }
  });

  const obdController = C.obd.initObd(dom, {
    isLiveObd: () => isLiveObd,
    setLiveObd: v => { isLiveObd = Boolean(v); },
    canOpenModal: checkSafetyGate,
    onModalClosed: showCleanHud,
    onRecordEvent: (kind, msg) => historyCtrl.recordEvent(kind, msg),
    onHardwareKey: handleHardwareKey,
    onCanTestSignal: decoded => {
      turnSignals.left = Boolean(decoded.turnLeft);
      turnSignals.right = Boolean(decoded.turnRight);
      turnSignals.hazard = Boolean(decoded.hazard);
      turnSignals.phaseStartMs = lastFrameMs;
      turnSignals.prevBlinkOn = false;
      syncTurnButtons();
      syncTurnPodsImmediate();
      if (typeof decoded.handbrake === "boolean") setHandbrakeState(decoded.handbrake);
    },
    onTelemetry: data => {
      if (!data || typeof data !== "object") return;
      isLiveObd = true;
      if (isAuto) stopAuto();
      if (typeof data.rpm === "number" && Number.isFinite(data.rpm)) target.rpm = clamp(data.rpm, 0, 8000, target.rpm);
      if (typeof data.speed === "number" && Number.isFinite(data.speed)) target.speed = clamp(data.speed, 0, 280, target.speed);
      if (typeof data.ect === "number" && Number.isFinite(data.ect)) target.ect = clamp(data.ect, 40, 120, target.ect);
      if (typeof data.volt === "number" && Number.isFinite(data.volt)) target.volt = clamp(data.volt, 10.5, 15.0, target.volt);
      if (typeof data.load === "number" && Number.isFinite(data.load)) target.load = clamp(data.load, 0, 100, target.load);
      if (typeof data.tps === "number" && Number.isFinite(data.tps)) target.tps = clamp(data.tps, 0, 100, target.tps);
      if (typeof data.stft === "number" && Number.isFinite(data.stft)) fuelTrim.stft = clamp(data.stft, -35, 35, fuelTrim.stft);
      if (typeof data.ltft === "number" && Number.isFinite(data.ltft)) fuelTrim.ltft = clamp(data.ltft, -35, 35, fuelTrim.ltft);
      if (typeof data.mapKpa === "number" && Number.isFinite(data.mapKpa)) fuelTrim.mapKpa = clamp(data.mapKpa, 0, 255, fuelTrim.mapKpa);
      if (typeof data.turnLeft === "boolean" || typeof data.turnRight === "boolean" || typeof data.hazard === "boolean") {
        const prevAny = turnSignals.left || turnSignals.right || turnSignals.hazard;
        if (typeof data.turnLeft === "boolean") turnSignals.left = data.turnLeft;
        if (typeof data.turnRight === "boolean") turnSignals.right = data.turnRight;
        if (typeof data.hazard === "boolean") turnSignals.hazard = data.hazard;
        const nextAny = turnSignals.left || turnSignals.right || turnSignals.hazard;
        if (!prevAny && nextAny) { turnSignals.phaseStartMs = lastFrameMs; turnSignals.prevBlinkOn = false; }
        syncTurnButtons();
        syncTurnPodsImmediate();
      }
      if (typeof data.handbrake === "boolean") {
        setHandbrakeState(data.handbrake);
      }
      if (!isSweeping && !isBooting && !isLiteActive) syncSlidersToTarget();
    }
  });

  function refreshClockPill() {
    if (!dom.clusterClockTime || !dom.clusterClockDate) return;
    const ck = C.formatThaiClock(new Date());
    setText("clkTime", dom.clusterClockTime, ck.time);
    setText("clkDate", dom.clusterClockDate, ck.date);
  }
  refreshClockPill();
  setInterval(refreshClockPill, 15000);

  function openTileMenu() {
    if (!dom.tileMenuModal) return;
    dom.tileMenuModal.classList.add("open");
  }
  function closeTileMenu() {
    if (!dom.tileMenuModal) return;
    dom.tileMenuModal.classList.remove("open");
  }
  if (dom.btnTileMenu) dom.btnTileMenu.onclick = openTileMenu;
  if (dom.hudTileMenu) dom.hudTileMenu.onclick = openTileMenu;
  if (dom.clusterClockBox) dom.clusterClockBox.onclick = openTileMenu;
  if (dom.btnCloseTileMenu) dom.btnCloseTileMenu.onclick = closeTileMenu;
  if (dom.tileMenuModal) {
    dom.tileMenuModal.addEventListener("click", e => { if (e.target === dom.tileMenuModal) closeTileMenu(); });
    dom.tileMenuModal.querySelectorAll(".tile-btn[data-tile]").forEach(btn => {
      btn.onclick = () => {
        const key = btn.dataset.tile;
        closeTileMenu();
        if (key === "obd" || key === "dtc") {
          dom.btnObd.click();
          if (key === "dtc" && dom.obdModal.classList.contains("open") && typeof window.AndroidOBD === "object" && window.AndroidOBD) {
            dom.btnReadDtc.click();
          }
        } else if (key === "battery" || key === "report") {
          modalCtrl.openModal();
          const histTab = dom.settingsTabs.querySelector('[data-stab="history"]');
          if (histTab) histTab.click();
        } else if (key === "track") {
          applyDriveMode("track", true);
          saveJson(C.SETTINGS_KEY, settings);
        } else if (key === "graph") {
          applyDriveMode("graph", true);
          saveJson(C.SETTINGS_KEY, settings);
        } else if (key === "maps") {
          dom.btnSplitMaps.click();
        } else if (key === "settings") {
          modalCtrl.openModal();
        }
      };
    });
  }
  const sendMedia = act => {
    if (hasAndroidBridge && typeof window.AndroidOBD.sendMediaKey === "function") {
      window.AndroidOBD.sendMediaKey(act);
    } else {
      showToastMessage(`🎵 คำสั่งเพลง: ${act.toUpperCase()} (ทำงานบนจอ Android)`);
    }
  };
  if (dom.btnMediaPrev) dom.btnMediaPrev.onclick = () => sendMedia("prev");
  if (dom.btnMediaPlay) dom.btnMediaPlay.onclick = () => sendMedia("play");
  if (dom.btnMediaNext) dom.btnMediaNext.onclick = () => sendMedia("next");

  updateClusterScale();
  evaluateAutoNight();
  applyAmbient(settings.ambient);
  applySettingsUI();
  updateTelemetryDom();
  syncSlidersToTarget();
  obdController.syncGpsMonitor(settings.useGpsCompare);
  requestAnimationFrame(loop);
  runBoot();
})();
