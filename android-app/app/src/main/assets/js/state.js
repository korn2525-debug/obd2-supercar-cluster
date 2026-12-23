(function () {
  const APP_VERSION = "4.0";
  const APP_BUILD = 3;
  const OTA_REPO = "korn2525-debug/obd2-supercar-cluster";

  const SETTINGS_KEY = "obd2_supercar_settings_v3";
  const TELEMETRY_KEY = "obd2_supercar_telemetry_v3";
  const PEAK_KEY = "obd2_supercar_peaks_v3";

  const HERO_RADIUS = 168;
  const HERO_CIRC = 2 * Math.PI * HERO_RADIUS;
  const HERO_SWEEP_ARC = HERO_CIRC * 0.75;

  const DEFAULT_SERVICES = {
    engineOil: { label: "น้ำมันเครื่อง", interval: 10000, used: 0 },
    cvtFluid: { label: "น้ำมันเกียร์ CVT", interval: 40000, used: 0 },
    airFilter: { label: "กรองแอร์/อากาศ", interval: 20000, used: 0 },
    battery: { label: "แบตเตอรี่", interval: 50000, used: 0 }
  };

  const DEFAULT_SETTINGS = {
    ambient: "gold",
    night: false,
    autoNight: false,
    sound: true,
    demoBeep: false,
    persistPeak: true,
    driveMode: "dials",
    gearMode: "cvt",
    shiftRpm: 6200,
    ectPreWarn: 95,
    ectAlert: 100,
    speedLimit: 120,
    voltAlert: 11.8,
    engineCc: 1193,
    fuelUnit: "kml",
    speedCalPct: 0,
    useGpsCompare: false,
    voiceMode: "alerts",
    parkDelaySec: 5,
    warmupReady: true,
    audioDuck: true,
    bootTitle: "MITSUBISHI ATTRAGE",
    serviceIntervalKm: 10000,
    obdAutoConnect: true,
    obdLastType: "",
    obdLastAddress: "",
    obdLastHost: "192.168.0.10",
    obdLastPort: 35000
  };

  const DEFAULT_TELEMETRY = {
    activeTrip: "A",
    tripA: 0,
    tripB: 0,
    fuelA: 0,
    fuelB: 0,
    odoKm: 0,
    driveSecA: 0,
    driveSecB: 0,
    serviceUsedKm: 0,
    services: JSON.parse(JSON.stringify(DEFAULT_SERVICES))
  };

  const DEFAULT_PEAKS = {
    maxSpeed: 0,
    peakRpm: 850,
    peakEct: 86,
    minVolt: 13.8,
    peakLoad: 22,
    peakTps: 15
  };

  const AMBIENT_PRESETS = {
    gold:    { accent: "#e2b857", soft: "#f5d061", dark: "#b8860b", glow: "rgba(226,184,87,0.48)", ring: "rgba(226,184,87,0.3)" },
    ice:     { accent: "#38bdf8", soft: "#7dd3fc", dark: "#0284c7", glow: "rgba(56,189,248,0.48)", ring: "rgba(56,189,248,0.3)" },
    emerald: { accent: "#34d399", soft: "#6ee7b7", dark: "#059669", glow: "rgba(52,211,153,0.48)", ring: "rgba(52,211,153,0.3)" },
    red:     { accent: "#ef4444", soft: "#fca5a5", dark: "#991b1b", glow: "rgba(239,68,68,0.52)",  ring: "rgba(239,68,68,0.32)" }
  };

  const SLIDER_KEYS = ["Rpm", "Speed", "Ect", "Volt", "Load", "Tps"];

  function clamp(v, min, max, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
  }

  function damp(rate60, dt) {
    return 1 - Math.pow(1 - rate60, dt * 60);
  }

  function loadSafeObject(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveJson(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch {}
  }

  function loadSettings() {
    const p = loadSafeObject(SETTINGS_KEY);
    const dm = (p.driveMode === "track" || p.driveMode === "graph") ? p.driveMode : "dials";
    const vm = (p.voiceMode === "chime" || p.voiceMode === "full") ? p.voiceMode : DEFAULT_SETTINGS.voiceMode;
    const ectPreWarn = clamp(p.ectPreWarn, 80, 115, DEFAULT_SETTINGS.ectPreWarn);
    const ectAlert = Math.max(ectPreWarn + 2, clamp(p.ectAlert, 85, 120, DEFAULT_SETTINGS.ectAlert));
    return {
      ambient: AMBIENT_PRESETS[p.ambient] ? p.ambient : DEFAULT_SETTINGS.ambient,
      night: typeof p.night === "boolean" ? p.night : DEFAULT_SETTINGS.night,
      autoNight: typeof p.autoNight === "boolean" ? p.autoNight : DEFAULT_SETTINGS.autoNight,
      sound: typeof p.sound === "boolean" ? p.sound : DEFAULT_SETTINGS.sound,
      demoBeep: typeof p.demoBeep === "boolean" ? p.demoBeep : DEFAULT_SETTINGS.demoBeep,
      persistPeak: typeof p.persistPeak === "boolean" ? p.persistPeak : DEFAULT_SETTINGS.persistPeak,
      driveMode: dm,
      gearMode: p.gearMode === "mt" ? "mt" : "cvt",
      shiftRpm: clamp(p.shiftRpm, 3000, 7800, DEFAULT_SETTINGS.shiftRpm),
      ectPreWarn,
      ectAlert,
      speedLimit: clamp(p.speedLimit, 60, 280, DEFAULT_SETTINGS.speedLimit),
      voltAlert: clamp(p.voltAlert, 10.5, 13.5, DEFAULT_SETTINGS.voltAlert),
      engineCc: clamp(p.engineCc, 600, 6000, DEFAULT_SETTINGS.engineCc),
      fuelUnit: p.fuelUnit === "l100" ? "l100" : "kml",
      speedCalPct: clamp(p.speedCalPct, -15, 15, DEFAULT_SETTINGS.speedCalPct),
      useGpsCompare: typeof p.useGpsCompare === "boolean" ? p.useGpsCompare : DEFAULT_SETTINGS.useGpsCompare,
      voiceMode: vm,
      parkDelaySec: clamp(p.parkDelaySec, 0, 30, DEFAULT_SETTINGS.parkDelaySec),
      warmupReady: typeof p.warmupReady === "boolean" ? p.warmupReady : DEFAULT_SETTINGS.warmupReady,
      audioDuck: typeof p.audioDuck === "boolean" ? p.audioDuck : DEFAULT_SETTINGS.audioDuck,
      bootTitle: typeof p.bootTitle === "string" && p.bootTitle.trim() ? p.bootTitle.trim().slice(0, 28) : DEFAULT_SETTINGS.bootTitle,
      serviceIntervalKm: clamp(p.serviceIntervalKm, 1000, 50000, DEFAULT_SETTINGS.serviceIntervalKm),
      obdAutoConnect: typeof p.obdAutoConnect === "boolean" ? p.obdAutoConnect : DEFAULT_SETTINGS.obdAutoConnect,
      obdLastType: p.obdLastType === "wifi" ? "wifi" : (p.obdLastType === "bt" ? "bt" : ""),
      obdLastAddress: typeof p.obdLastAddress === "string" ? p.obdLastAddress.trim().slice(0, 32) : "",
      obdLastHost: typeof p.obdLastHost === "string" && p.obdLastHost.trim() ? p.obdLastHost.trim().slice(0, 64) : DEFAULT_SETTINGS.obdLastHost,
      obdLastPort: clamp(p.obdLastPort, 1, 65535, DEFAULT_SETTINGS.obdLastPort)
    };
  }

  function loadTelemetry(settingsObj) {
    const p = loadSafeObject(TELEMETRY_KEY);
    const savedSvcs = p.services && typeof p.services === "object" ? p.services : {};
    const services = {};
    Object.keys(DEFAULT_SERVICES).forEach(k => {
      const def = DEFAULT_SERVICES[k];
      const item = savedSvcs[k] && typeof savedSvcs[k] === "object" ? savedSvcs[k] : {};
      const fallbackUsed = k === "engineOil" ? clamp(p.serviceUsedKm, 0, 999999, 0) : 0;
      const fallbackInterval = k === "engineOil" && settingsObj ? settingsObj.serviceIntervalKm : def.interval;
      services[k] = {
        label: def.label,
        interval: clamp(item.interval, 1000, 200000, fallbackInterval),
        used: clamp(item.used, 0, 999999, fallbackUsed)
      };
    });
    return {
      activeTrip: p.activeTrip === "B" ? "B" : "A",
      tripA: clamp(p.tripA, 0, 999999, 0),
      tripB: clamp(p.tripB, 0, 999999, 0),
      fuelA: clamp(p.fuelA, 0, 999999, 0),
      fuelB: clamp(p.fuelB, 0, 999999, 0),
      odoKm: clamp(p.odoKm, 0, 999999, 0),
      driveSecA: clamp(p.driveSecA, 0, 99999999, 0),
      driveSecB: clamp(p.driveSecB, 0, 99999999, 0),
      serviceUsedKm: services.engineOil.used,
      services
    };
  }

  function loadPeaks(useSaved) {
    if (!useSaved) return { ...DEFAULT_PEAKS };
    const p = loadSafeObject(PEAK_KEY);
    return {
      maxSpeed: clamp(p.maxSpeed, 0, 350, DEFAULT_PEAKS.maxSpeed),
      peakRpm: clamp(p.peakRpm, 0, 9000, DEFAULT_PEAKS.peakRpm),
      peakEct: clamp(p.peakEct, 0, 150, DEFAULT_PEAKS.peakEct),
      minVolt: clamp(p.minVolt, 8, 16, DEFAULT_PEAKS.minVolt),
      peakLoad: clamp(p.peakLoad, 0, 100, DEFAULT_PEAKS.peakLoad),
      peakTps: clamp(p.peakTps, 0, 100, DEFAULT_PEAKS.peakTps)
    };
  }

  function getNearestService(telemetryObj) {
    let bestKey = "engineOil";
    let bestLeft = Infinity;
    let bestLabel = "SVC";
    const svcs = telemetryObj.services || {};
    Object.keys(svcs).forEach(k => {
      const s = svcs[k];
      const left = s.interval - s.used;
      if (left < bestLeft) {
        bestLeft = left;
        bestKey = k;
        bestLabel = s.label;
      }
    });
    return { key: bestKey, label: bestLabel, leftKm: bestLeft === Infinity ? 10000 : bestLeft };
  }

  function formatDriveTime(sec) {
    const total = Math.max(0, Math.floor(sec));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const pad = n => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }

  function estimateFuelLph(rpm, loadPct, tpsPct, speedKmh, engineCc) {
    if (rpm < 250) return 0;
    if (tpsPct <= 2 && speedKmh >= 25 && rpm >= 1300) return 0;
    const dispL = (engineCc || 1193) / 1000;
    const ve = 0.78 + (loadPct / 100) * 0.14;
    const effLoad = Math.max(8, loadPct) / 100;
    const airLPerSec = (dispL * rpm / 120) * effLoad * ve;
    const afr = tpsPct > 70 ? 12.6 : 14.7;
    const fuelGPerSec = (airLPerSec * 1.18) / afr;
    return (fuelGPerSec / 745) * 3600;
  }

  function parseElmPidResponse(raw) {
    const clean = String(raw || "").replace(/[^0-9A-Fa-f.\r\nV]/g, "").toUpperCase();
    const lines = clean.split(/[\r\n]+/).filter(Boolean);
    const out = {};
    lines.forEach(line => {
      if (line.indexOf("410C") === 0 && line.length >= 8) {
        const a = parseInt(line.slice(4, 6), 16), b = parseInt(line.slice(6, 8), 16);
        if (Number.isFinite(a) && Number.isFinite(b)) out.rpm = ((a * 256) + b) / 4;
      } else if (line.indexOf("410D") === 0 && line.length >= 6) {
        const a = parseInt(line.slice(4, 6), 16);
        if (Number.isFinite(a)) out.speed = a;
      } else if (line.indexOf("4105") === 0 && line.length >= 6) {
        const a = parseInt(line.slice(4, 6), 16);
        if (Number.isFinite(a)) out.ect = a - 40;
      } else if (line.indexOf("4104") === 0 && line.length >= 6) {
        const a = parseInt(line.slice(4, 6), 16);
        if (Number.isFinite(a)) out.load = (a * 100) / 255;
      } else if (line.indexOf("4111") === 0 && line.length >= 6) {
        const a = parseInt(line.slice(4, 6), 16);
        if (Number.isFinite(a)) out.tps = (a * 100) / 255;
      } else {
        const m = line.match(/(\d{1,2}\.\d)V/);
        if (m) out.volt = parseFloat(m[1]);
      }
    });
    return out;
  }

  function downloadTextFile(filename, content, mime) {
    try {
      const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {}
  }

  const settings = loadSettings();
  const telemetry = loadTelemetry(settings);
  const peaks = loadPeaks(settings.persistPeak);

  window.ClusterApp = {
    APP_VERSION,
    APP_BUILD,
    OTA_REPO,
    SETTINGS_KEY,
    TELEMETRY_KEY,
    PEAK_KEY,
    HERO_RADIUS,
    HERO_CIRC,
    HERO_SWEEP_ARC,
    DEFAULT_SERVICES,
    DEFAULT_SETTINGS,
    DEFAULT_TELEMETRY,
    DEFAULT_PEAKS,
    AMBIENT_PRESETS,
    SLIDER_KEYS,
    clamp,
    damp,
    saveJson,
    loadSettings,
    loadTelemetry,
    loadPeaks,
    getNearestService,
    formatDriveTime,
    estimateFuelLph,
    parseElmPidResponse,
    downloadTextFile,
    settings,
    telemetry,
    peaks
  };
})();
