(function () {
  const APP_VERSION = "5.2.6";
  const APP_BUILD = 12;
  const OTA_REPO = "korn2525-debug/obd2-supercar-cluster";

  const SETTINGS_KEY = "obd2_supercar_settings_v3";
  const TELEMETRY_KEY = "obd2_supercar_telemetry_v3";
  const PEAK_KEY = "obd2_supercar_peaks_v3";
  const HISTORY_KEY = "obd2_supercar_history_v5";
  const EVENTS_KEY = "obd2_supercar_events_v5";
  const CRANK_KEY = "obd2_supercar_crank_v5";

  const HERO_RADIUS = 168;
  const HERO_CIRC = 2 * Math.PI * HERO_RADIUS;
  const HERO_SWEEP_ARC = HERO_CIRC * 0.75;

  const DEFAULT_SERVICES = {
    engineOil: { label: "น้ำมันเครื่อง", interval: 10000, used: 0 },
    cvtFluid: { label: "น้ำมันเกียร์ CVT", interval: 40000, used: 0 },
    airFilter: { label: "กรองแอร์/อากาศ", interval: 20000, used: 0 },
    battery: { label: "แบตเตอรี่", interval: 50000, used: 0 }
  };

  const DEFAULT_CAN_MAP = {
    enabled: false,
    turnId: "218",
    turnByte: 1,
    leftMask: "01",
    rightMask: "02",
    gearId: "312",
    gearByte: 0,
    brakeId: "3A0",
    brakeByte: 2,
    brakeMask: "04"
  };

  const DEFAULT_SETTINGS = {
    ambient: "gold",
    liteMode: "auto",
    renderMode: "auto",
    autoExpandSec: 5,
    autoMiniOnHome: "always",
    night: false,
    nightDimPct: 55,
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
    pollingMode: "normal",
    useGpsCompare: false,
    voiceMode: "alerts",
    parkDelaySec: 5,
    warmupReady: true,
    audioDuck: true,
    autoIgnitionOff: true,
    swipeSwitch: true,
    swcEnabled: true,
    crankingAlertV: 9.6,
    brakeAutoPark: true,
    brakeForgetAlert: true,
    parkOnlyLock: false,
    bootAutoLaunch: false,
    useSystemOverlay: true,
    bootTitle: "MITSUBISHI ATTRAGE",
    serviceIntervalKm: 10000,
    obdAutoConnect: true,
    obdLastType: "",
    obdLastAddress: "",
    obdLastHost: "192.168.0.10",
    obdLastPort: 35000,
    canMap: { ...DEFAULT_CAN_MAP }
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
    vin: "",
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

  const DEFAULT_CRANK = {
    lastMinVolt: null,
    lastRunAt: 0,
    status: "WAIT"
  };

  const AMBIENT_PRESETS = {
    gold:    { accent: "#e2b857", soft: "#f5d061", dark: "#b8860b", glow: "rgba(226,184,87,0.48)", ring: "rgba(226,184,87,0.3)" },
    ice:     { accent: "#38bdf8", soft: "#7dd3fc", dark: "#0284c7", glow: "rgba(56,189,248,0.48)", ring: "rgba(56,189,248,0.3)" },
    emerald: { accent: "#34d399", soft: "#6ee7b7", dark: "#059669", glow: "rgba(52,211,153,0.48)", ring: "rgba(52,211,153,0.3)" },
    red:     { accent: "#ef4444", soft: "#fca5a5", dark: "#991b1b", glow: "rgba(239,68,68,0.52)",  ring: "rgba(239,68,68,0.32)" }
  };

  const SLIDER_KEYS = ["Rpm", "Speed", "Ect", "Volt", "Load", "Tps"];

  const OBD_PID_CATALOG = {
    "0101": "สถานะไฟเครื่อง (MIL / DTC)",
    "0103": "สถานะระบบจ่ายน้ำมัน",
    "0104": "ภาระเครื่องยนต์ (Engine Load)",
    "0105": "อุณหภูมิน้ำหล่อเย็น (ECT)",
    "0106": "Short-Term Fuel Trim (STFT)",
    "0107": "Long-Term Fuel Trim (LTFT)",
    "010B": "แรงดันท่อไอดี (MAP)",
    "010C": "รอบเครื่องยนต์ (RPM)",
    "010D": "ความเร็วรถ (Speed)",
    "010E": "องศาไฟจุดระเบิด (Timing)",
    "010F": "อุณหภูมิอากาศเข้า (IAT)",
    "0110": "อัตราไหลอากาศ (MAF)",
    "0111": "ตำแหน่งลิ้นเร่ง (TPS)",
    "011F": "เวลาติดเครื่อง (Runtime)",
    "0121": "ระยะทางตั้งแต่ไฟโชว์",
    "012F": "ระดับน้ำมันในถัง (Fuel Level)",
    "0131": "ระยะทางตั้งแต่ลบโค้ด",
    "0133": "ความดันบรรยากาศ (Baro)",
    "0142": "แรงดันไฟกล่อง ECU",
    "0145": "ตำแหน่งลิ้นเร่งสัมพัทธ์",
    "0146": "อุณหภูมิอากาศภายนอก (Ambient)",
    "0149": "ตำแหน่งแป้นคันเร่ง (Pedal D)",
    "015C": "อุณหภูมิน้ำมันเครื่อง (Oil Temp)"
  };

  const CAN_WIZARD_TARGETS = {
    door:       { label: "ประตูเปิด (Door)", basePrompt: "ปิดประตูทุกบานให้สนิท", activePrompt: "เปิดประตูฝั่งคนขับค้างไว้" },
    headlight:  { label: "ไฟหน้า / ไฟหรี่ (Headlight)", basePrompt: "ปิดไฟหน้าและไฟหรี่ทั้งหมด", activePrompt: "เปิดไฟหน้าค้างไว้" },
    highbeam:   { label: "ไฟสูง (High Beam)", basePrompt: "ปิดไฟสูง", activePrompt: "เปิด/ดึงไฟสูงค้างไว้" },
    turnL:      { label: "ไฟเลี้ยวซ้าย (Turn Left)", basePrompt: "ปิดไฟเลี้ยวทุกดวง", activePrompt: "เปิดไฟเลี้ยวซ้ายค้างไว้" },
    turnR:      { label: "ไฟเลี้ยวขวา (Turn Right)", basePrompt: "ปิดไฟเลี้ยวทุกดวง", activePrompt: "เปิดไฟเลี้ยวขวาค้างไว้" },
    brake:      { label: "เบรกมือ (Handbrake P)", basePrompt: "ปลดเบรกมือลงสุด", activePrompt: "ดึงเบรกมือขึ้นสุดค้างไว้" },
    brakePedal: { label: "แป้นเบรก (Brake Pedal)", basePrompt: "ปล่อยเท้าจากแป้นเบรก", activePrompt: "เหยียบแป้นเบรกค้างไว้" },
    gear:       { label: "ตำแหน่งเกียร์ (P/R/N/D/L)", basePrompt: "เข้าเกียร์ P ปกติ", activePrompt: "เลื่อนไปเกียร์ R หรือ D ค้างไว้" }
  };

  function formatCapabilityReportText(capReport, wizardFindings) {
    const lines = [
      "=== OBD2 SUPERCAR CLUSTER — VEHICLE CAPABILITY REPORT ===",
      `App Version: v${APP_VERSION} (Build ${APP_BUILD})`,
      `Generated: ${new Date().toISOString()}`
    ];
    if (capReport && typeof capReport === "object") {
      lines.push(`Protocol: ${capReport.protocol || "UNKNOWN"}`);
      lines.push(`VIN: ${capReport.vin || "N/A"}`);
      lines.push("");
      const pids = Array.isArray(capReport.supportedPids) ? capReport.supportedPids : [];
      const samples = capReport.samples && typeof capReport.samples === "object" ? capReport.samples : {};
      lines.push(`[1] OBD-II MODE 01 SUPPORTED PIDS (${pids.length}):`);
      if (pids.length === 0) {
        lines.push("  (ยังไม่มีข้อมูล หรือรถไม่ตอบกลับ 0100)");
      } else {
        pids.forEach(pid => {
          const desc = OBD_PID_CATALOG[pid] || "Standard PID";
          const val = samples[pid] ? ` => ${samples[pid]}` : "";
          lines.push(`  - ${pid}: ${desc}${val}`);
        });
      }
      lines.push("");
      lines.push("[2] MITSUBISHI / JATCO CVT7 PROBE (Header 7E1):");
      const cvt = capReport.cvtProbe && typeof capReport.cvtProbe === "object" ? capReport.cvtProbe : {};
      const cvtKeys = Object.keys(cvt);
      if (cvtKeys.length === 0) {
        lines.push("  (ไม่ได้ทดสอบ)");
      } else {
        cvtKeys.forEach(k => lines.push(`  - ${k}: ${cvt[k]}`));
      }
      lines.push("");
      lines.push("[3] MITSUBISHI BODY / ETACS ACTIVE PROBE (620/680/710/712/740/760):");
      const etacs = capReport.etacsProbe && typeof capReport.etacsProbe === "object" ? capReport.etacsProbe : {};
      const etacsKeys = Object.keys(etacs);
      if (etacsKeys.length === 0) {
        lines.push("  (ไม่ได้ทดสอบ)");
      } else {
        etacsKeys.forEach(k => lines.push(`  - ${k}: ${etacs[k]}`));
      }
      lines.push("");
      const ids = Array.isArray(capReport.canIds) ? capReport.canIds : [];
      lines.push(`[4] PASSIVE CAN BUS CHECK (${ids.length} unique IDs, ${capReport.totalCanFrames || 0} frames, bufferFull=${Boolean(capReport.canBufferFull)}):`);
      lines.push(ids.length > 0 ? `  IDs: ${ids.join(", ")}` : "  (ไม่พบเฟรม CAN หรือ ELM327 ไม่รองรับ ATMA)");
    } else {
      lines.push("(ยังไม่ได้รันสแกน OBD-II PID / CVT / ETACS)");
    }

    const wf = wizardFindings && typeof wizardFindings === "object" ? wizardFindings : {};
    const wfKeys = Object.keys(wf);
    lines.push("");
    lines.push(`[5] CAN COMPARE WIZARD FINDINGS (${wfKeys.length}):`);
    if (wfKeys.length === 0) {
      lines.push("  (ยังไม่ได้เทียบสัญญาณประตู/ไฟหน้า/ไฟเลี้ยว/เกียร์)");
    } else {
      wfKeys.forEach(k => {
        const meta = CAN_WIZARD_TARGETS[k];
        const title = meta ? meta.label : k;
        const cands = Array.isArray(wf[k]) ? wf[k] : [];
        if (cands.length === 0) {
          lines.push(`  - ${title}: ไม่พบบิตที่เปลี่ยนค่า`);
        } else {
          const top = cands.slice(0, 3).map(c => `ID=${c.id} Byte=${c.byteIdx} Mask=${c.maskHex} (${c.hits}/${c.total})`).join(" | ");
          lines.push(`  - ${title}: ${top}`);
        }
      });
    }
    return lines.join("\n");
  }

  function clamp(v, min, max, fb) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb;
  }

  function damp(rate60, dt) {
    return 1 - Math.pow(1 - rate60, dt * 60);
  }

  function clearElement(el) {
    if (!el) return;
    while (el.firstChild) {
      el.removeChild(el.firstChild);
    }
  }

  function compareSemver(a, b) {
    const parseParts = raw => {
      const cleaned = String(raw || "").trim().replace(/^v/i, "");
      const [coreStr, pre = ""] = cleaned.split("-", 2);
      const core = coreStr.split(".").map(n => parseInt(n, 10) || 0);
      return { core, pre };
    };
    const pa = parseParts(a);
    const pb = parseParts(b);
    const len = Math.max(pa.core.length, pb.core.length, 3);
    for (let i = 0; i < len; i++) {
      const da = pa.core[i] || 0;
      const db = pb.core[i] || 0;
      if (da > db) return 1;
      if (da < db) return -1;
    }
    if (!pa.pre && pb.pre) return 1;
    if (pa.pre && !pb.pre) return -1;
    if (pa.pre === pb.pre) return 0;
    return pa.pre.toLowerCase() > pb.pre.toLowerCase() ? 1 : -1;
  }

  function classifyReleaseRelation(tag, curVer) {
    const cmp = compareSemver(tag, curVer);
    return cmp > 0 ? "newer" : (cmp < 0 ? "older" : "current");
  }

  function resolveLiteMode(modeVal, diagObj, runtimeEnv) {
    if (modeVal === "on") return true;
    if (modeVal === "off") return false;
    const env = runtimeEnv || (typeof globalThis !== "undefined" ? globalThis : {});
    if (env.hasAndroidBridge) return true;
    const d = diagObj && typeof diagObj === "object" ? diagObj : null;
    if (d) {
      if (d.isAc8227lLikely || d.isLowRam) return true;
      if (typeof d.webviewMajor === "number" && d.webviewMajor > 0 && d.webviewMajor < 90) return true;
      if (typeof d.sdkInt === "number" && d.sdkInt > 0 && d.sdkInt <= 29) return true;
    }
    return false;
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

  function loadSafeArray(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveJson(key, obj) {
    try { localStorage.setItem(key, JSON.stringify(obj)); } catch {}
  }

  function sanitizeCanMap(raw) {
    const m = raw && typeof raw === "object" ? raw : {};
    const cleanHex = (v, maxLen, fb) => {
      const s = String(v || "").toUpperCase().replace(/[^0-9A-F]/g, "").slice(0, maxLen);
      return s || fb;
    };
    return {
      enabled: typeof m.enabled === "boolean" ? m.enabled : DEFAULT_CAN_MAP.enabled,
      turnId: cleanHex(m.turnId, 8, DEFAULT_CAN_MAP.turnId),
      turnByte: Math.round(clamp(m.turnByte, 0, 7, DEFAULT_CAN_MAP.turnByte)),
      leftMask: cleanHex(m.leftMask, 2, DEFAULT_CAN_MAP.leftMask),
      rightMask: cleanHex(m.rightMask, 2, DEFAULT_CAN_MAP.rightMask),
      gearId: cleanHex(m.gearId, 8, DEFAULT_CAN_MAP.gearId),
      gearByte: Math.round(clamp(m.gearByte, 0, 7, DEFAULT_CAN_MAP.gearByte)),
      brakeId: cleanHex(m.brakeId, 8, DEFAULT_CAN_MAP.brakeId),
      brakeByte: Math.round(clamp(m.brakeByte, 0, 7, DEFAULT_CAN_MAP.brakeByte)),
      brakeMask: cleanHex(m.brakeMask, 2, DEFAULT_CAN_MAP.brakeMask)
    };
  }

  function loadSettings() {
    const p = loadSafeObject(SETTINGS_KEY);
    const dm = (p.driveMode === "track" || p.driveMode === "graph" || p.driveMode === "stealth") ? p.driveMode : "dials";
    const vm = (p.voiceMode === "chime" || p.voiceMode === "full") ? p.voiceMode : DEFAULT_SETTINGS.voiceMode;
    const pm = (p.pollingMode === "fast" || p.pollingMode === "eco") ? p.pollingMode : DEFAULT_SETTINGS.pollingMode;
    const ectPreWarn = clamp(p.ectPreWarn, 80, 115, DEFAULT_SETTINGS.ectPreWarn);
    const ectAlert = Math.max(ectPreWarn + 2, clamp(p.ectAlert, 85, 120, DEFAULT_SETTINGS.ectAlert));
    return {
      ambient: AMBIENT_PRESETS[p.ambient] ? p.ambient : DEFAULT_SETTINGS.ambient,
      liteMode: (p.liteMode === "on" || p.liteMode === "off") ? p.liteMode : "auto",
      renderMode: (p.renderMode === "sw" || p.renderMode === "hw") ? p.renderMode : "auto",
      autoExpandSec: Math.round(clamp(p.autoExpandSec, 0, 30, DEFAULT_SETTINGS.autoExpandSec)),
      autoMiniOnHome: (p.autoMiniOnHome === "off" || p.autoMiniOnHome === "obd") ? p.autoMiniOnHome : "always",
      night: typeof p.night === "boolean" ? p.night : DEFAULT_SETTINGS.night,
      nightDimPct: Math.round(clamp(p.nightDimPct, 20, 85, DEFAULT_SETTINGS.nightDimPct)),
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
      pollingMode: pm,
      useGpsCompare: typeof p.useGpsCompare === "boolean" ? p.useGpsCompare : DEFAULT_SETTINGS.useGpsCompare,
      voiceMode: vm,
      parkDelaySec: clamp(p.parkDelaySec, 0, 30, DEFAULT_SETTINGS.parkDelaySec),
      warmupReady: typeof p.warmupReady === "boolean" ? p.warmupReady : DEFAULT_SETTINGS.warmupReady,
      audioDuck: typeof p.audioDuck === "boolean" ? p.audioDuck : DEFAULT_SETTINGS.audioDuck,
      autoIgnitionOff: typeof p.autoIgnitionOff === "boolean" ? p.autoIgnitionOff : DEFAULT_SETTINGS.autoIgnitionOff,
      swipeSwitch: typeof p.swipeSwitch === "boolean" ? p.swipeSwitch : DEFAULT_SETTINGS.swipeSwitch,
      swcEnabled: typeof p.swcEnabled === "boolean" ? p.swcEnabled : DEFAULT_SETTINGS.swcEnabled,
      crankingAlertV: clamp(p.crankingAlertV, 8.5, 11.5, DEFAULT_SETTINGS.crankingAlertV),
      brakeAutoPark: typeof p.brakeAutoPark === "boolean" ? p.brakeAutoPark : DEFAULT_SETTINGS.brakeAutoPark,
      brakeForgetAlert: typeof p.brakeForgetAlert === "boolean" ? p.brakeForgetAlert : DEFAULT_SETTINGS.brakeForgetAlert,
      parkOnlyLock: typeof p.parkOnlyLock === "boolean" ? p.parkOnlyLock : DEFAULT_SETTINGS.parkOnlyLock,
      bootAutoLaunch: typeof p.bootAutoLaunch === "boolean" ? p.bootAutoLaunch : DEFAULT_SETTINGS.bootAutoLaunch,
      useSystemOverlay: typeof p.useSystemOverlay === "boolean" ? p.useSystemOverlay : DEFAULT_SETTINGS.useSystemOverlay,
      bootTitle: typeof p.bootTitle === "string" && p.bootTitle.trim() ? p.bootTitle.trim().slice(0, 28) : DEFAULT_SETTINGS.bootTitle,
      serviceIntervalKm: clamp(p.serviceIntervalKm, 1000, 50000, DEFAULT_SETTINGS.serviceIntervalKm),
      obdAutoConnect: typeof p.obdAutoConnect === "boolean" ? p.obdAutoConnect : DEFAULT_SETTINGS.obdAutoConnect,
      obdLastType: (p.obdLastType === "wifi" || p.obdLastType === "bt" || p.obdLastType === "ble") ? p.obdLastType : "",
      obdLastAddress: typeof p.obdLastAddress === "string" ? p.obdLastAddress.trim().slice(0, 32) : "",
      obdLastHost: typeof p.obdLastHost === "string" && p.obdLastHost.trim() ? p.obdLastHost.trim().slice(0, 64) : DEFAULT_SETTINGS.obdLastHost,
      obdLastPort: clamp(p.obdLastPort, 1, 65535, DEFAULT_SETTINGS.obdLastPort),
      canMap: sanitizeCanMap(p.canMap)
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
      vin: typeof p.vin === "string" ? p.vin.slice(0, 24) : "",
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

  function loadCrankInfo() {
    const p = loadSafeObject(CRANK_KEY);
    return {
      lastMinVolt: typeof p.lastMinVolt === "number" && Number.isFinite(p.lastMinVolt) ? p.lastMinVolt : null,
      lastRunAt: clamp(p.lastRunAt, 0, 9999999999999, 0),
      status: (p.status === "GOOD" || p.status === "WEAK" || p.status === "BAD") ? p.status : "WAIT"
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
      } else if (line.indexOf("4106") === 0 && line.length >= 6) {
        const a = parseInt(line.slice(4, 6), 16);
        if (Number.isFinite(a)) out.stft = ((a - 128) * 100) / 128;
      } else if (line.indexOf("4107") === 0 && line.length >= 6) {
        const a = parseInt(line.slice(4, 6), 16);
        if (Number.isFinite(a)) out.ltft = ((a - 128) * 100) / 128;
      } else if (line.indexOf("410B") === 0 && line.length >= 6) {
        const a = parseInt(line.slice(4, 6), 16);
        if (Number.isFinite(a)) out.mapKpa = a;
      } else {
        const m = line.match(/(\d{1,2}\.\d)V/);
        if (m) out.volt = parseFloat(m[1]);
      }
    });
    return out;
  }

  function evaluateCanFrame(line, canMap) {
    const map = sanitizeCanMap(canMap);
    const tokens = String(line || "").trim().toUpperCase().split(/\s+/).filter(Boolean);
    if (tokens.length < 2) return null;
    const id = tokens[0];
    const dataBytes = tokens.slice(1);
    const res = {};
    let matched = false;
    if (map.turnId && id === map.turnId && map.turnByte < dataBytes.length) {
      const byteVal = parseInt(dataBytes[map.turnByte], 16);
      const lMask = parseInt(map.leftMask, 16) || 0x01;
      const rMask = parseInt(map.rightMask, 16) || 0x02;
      if (Number.isFinite(byteVal)) {
        res.turnLeft = (byteVal & lMask) !== 0;
        res.turnRight = (byteVal & rMask) !== 0;
        res.hazard = Boolean(res.turnLeft && res.turnRight);
        matched = true;
      }
    }
    if (map.gearId && id === map.gearId && map.gearByte < dataBytes.length) {
      res.gearByteHex = dataBytes[map.gearByte];
      matched = true;
    }
    if (map.brakeId && id === map.brakeId && map.brakeByte < dataBytes.length) {
      const bVal = parseInt(dataBytes[map.brakeByte], 16);
      const bMask = parseInt(map.brakeMask, 16) || 0x04;
      if (Number.isFinite(bVal)) {
        res.handbrake = (bVal & bMask) !== 0;
        matched = true;
      }
    }
    return matched ? res : null;
  }

  function diffCanSnapshots(baseLines, activeLines) {
    const parseSet = lines => {
      const byId = {};
      (Array.isArray(lines) ? lines : []).forEach(ln => {
        const toks = String(ln || "").trim().toUpperCase().split(/\s+/).filter(Boolean);
        if (toks.length < 2) return;
        const id = toks[0];
        if (!byId[id]) byId[id] = [];
        byId[id].push(toks.slice(1).map(h => parseInt(h, 16) || 0));
      });
      return byId;
    };
    const baseMap = parseSet(baseLines);
    const activeMap = parseSet(activeLines);
    const candidates = [];

    Object.keys(activeMap).forEach(id => {
      const actFrames = activeMap[id];
      const baseFrames = baseMap[id] || [];
      if (actFrames.length === 0) return;
      const maxBytes = Math.min(8, actFrames[0].length);
      for (let bi = 0; bi < maxBytes; bi++) {
        for (let bit = 0; bit < 8; bit++) {
          const mask = 1 << bit;
          const baseHigh = baseFrames.filter(f => bi < f.length && (f[bi] & mask) !== 0).length;
          const actHigh = actFrames.filter(f => bi < f.length && (f[bi] & mask) !== 0).length;
          if (baseHigh === 0 && actHigh >= Math.max(1, Math.floor(actFrames.length / 2))) {
            candidates.push({
              id,
              byteIdx: bi,
              maskHex: mask.toString(16).toUpperCase().padStart(2, "0"),
              hits: actHigh,
              total: actFrames.length
            });
          }
        }
      }
    });

    candidates.sort((a, b) => (b.hits / b.total) - (a.hits / a.total) || b.hits - a.hits);
    return candidates;
  }

  function computeGearLabel(speed, gearMode, handbrakeActive) {
    const s = Math.max(0, Math.round(Number(speed) || 0));
    let base = "GEAR P";
    if (s > 0) {
      if (gearMode !== "mt") base = "GEAR D";
      else if (s < 35) base = "GEAR 1";
      else if (s < 70) base = "GEAR 2";
      else if (s < 115) base = "GEAR 3";
      else if (s < 165) base = "GEAR 4";
      else base = "GEAR 5";
    }
    return handbrakeActive ? `${base} • 🅿` : base;
  }

  function downloadTextFile(filename, content, mime) {
    try {
      if (typeof window !== "undefined" && window.AndroidOBD && typeof window.AndroidOBD.saveTextFile === "function") {
        const resStr = window.AndroidOBD.saveTextFile(filename, String(content || ""));
        try { return JSON.parse(resStr || "{}"); } catch { return { ok: true, path: filename }; }
      }
      const blob = new Blob([content], { type: mime || "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return { ok: true, path: filename };
    } catch (e) {
      return { ok: false, message: String((e && e.message) || e) };
    }
  }

  const settings = loadSettings();
  const telemetry = loadTelemetry(settings);
  const peaks = loadPeaks(settings.persistPeak);
  const tripHistory = loadSafeArray(HISTORY_KEY).slice(0, 20);
  const eventLog = loadSafeArray(EVENTS_KEY).slice(0, 40);
  const crankInfo = loadCrankInfo();

  const exported = {
    APP_VERSION,
    APP_BUILD,
    OTA_REPO,
    SETTINGS_KEY,
    TELEMETRY_KEY,
    PEAK_KEY,
    HISTORY_KEY,
    EVENTS_KEY,
    CRANK_KEY,
    HERO_RADIUS,
    HERO_CIRC,
    HERO_SWEEP_ARC,
    DEFAULT_SERVICES,
    DEFAULT_CAN_MAP,
    DEFAULT_SETTINGS,
    DEFAULT_TELEMETRY,
    DEFAULT_PEAKS,
    DEFAULT_CRANK,
    AMBIENT_PRESETS,
    SLIDER_KEYS,
    OBD_PID_CATALOG,
    CAN_WIZARD_TARGETS,
    formatCapabilityReportText,
    clamp,
    damp,
    clearElement,
    compareSemver,
    classifyReleaseRelation,
    resolveLiteMode,
    saveJson,
    sanitizeCanMap,
    loadSettings,
    loadTelemetry,
    loadPeaks,
    loadCrankInfo,
    getNearestService,
    formatDriveTime,
    estimateFuelLph,
    parseElmPidResponse,
    evaluateCanFrame,
    diffCanSnapshots,
    computeGearLabel,
    downloadTextFile,
    settings,
    telemetry,
    peaks,
    tripHistory,
    eventLog,
    crankInfo
  };

  if (typeof window !== "undefined") window.ClusterApp = exported;
  else globalThis.ClusterApp = exported;
  if (typeof module !== "undefined" && module.exports) module.exports = exported;
})();
