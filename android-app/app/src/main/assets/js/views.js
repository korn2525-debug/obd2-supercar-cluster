(function () {
  const C = window.ClusterApp;
  const NS = "http://www.w3.org/2000/svg";

  function addSvg(p, t, a) {
    const el = document.createElementNS(NS, t);
    Object.entries(a).forEach(([k, v]) => el.setAttribute(k, v));
    p.appendChild(el);
    return el;
  }

  function initDialsAndTrack(dom) {
    const heroLabels = [];
    const heroMidTicks = [];
    for (let rpm = 0; rpm <= 8000; rpm += 100) {
      const ang = (-135 + (rpm / 8000) * 270) * Math.PI / 180;
      const isMaj = rpm % 1000 === 0;
      const isMid = rpm % 500 === 0 && !isMaj;
      const isRed = rpm >= 6500;
      const line = addSvg(dom.heroTicks, "line", {
        x1: 200 + 180 * Math.sin(ang),
        y1: 200 - 180 * Math.cos(ang),
        x2: 200 + (isMaj ? 155 : isMid ? 163 : 172) * Math.sin(ang),
        y2: 200 - (isMaj ? 155 : isMid ? 163 : 172) * Math.cos(ang),
        stroke: isRed ? "#ef4444" : (isMaj ? "#fff" : isMid ? "#e2b857" : "rgba(255,255,255,0.32)"),
        "stroke-width": isMaj ? 3.5 : isMid ? 2 : 1
      });
      if (isMid && !isRed) heroMidTicks.push(line);
      if (isMaj) {
        const txt = addSvg(dom.heroTicks, "text", {
          x: 200 + 134 * Math.sin(ang),
          y: 208 - 134 * Math.cos(ang),
          fill: isRed ? "#ef4444" : "#64748b",
          "font-size": 24,
          "font-weight": "900",
          "text-anchor": "middle"
        });
        txt.textContent = rpm / 1000;
        heroLabels.push({ rpm, el: txt, isRed, near: false });
      }
    }

    function drawSubTicks(groupId, min, max, step, majStep, redFrom, coldBelow = -999) {
      const g = document.getElementById(groupId);
      for (let v = min; v <= max; v += step) {
        const ang = (-120 + ((v - min) / (max - min)) * 240) * Math.PI / 180;
        const isMaj = (v - min) % majStep === 0;
        const isRed = v >= redFrom;
        const isCold = v < coldBelow;
        addSvg(g, "line", {
          x1: 110 + 96 * Math.sin(ang),
          y1: 110 - 96 * Math.cos(ang),
          x2: 110 + (isMaj ? 80 : 88) * Math.sin(ang),
          y2: 110 - (isMaj ? 80 : 88) * Math.cos(ang),
          stroke: isRed ? "#ef4444" : (isCold ? "#38bdf8" : (isMaj ? "#fff" : "rgba(255,255,255,0.32)")),
          "stroke-width": isMaj ? 2.5 : 1
        });
        if (isMaj) {
          addSvg(g, "text", {
            x: 110 + 66 * Math.sin(ang),
            y: 114 - 66 * Math.cos(ang),
            fill: isRed ? "#f87171" : (isCold ? "#7dd3fc" : "#cbd5e1"),
            "font-size": 11,
            "font-weight": "800",
            "text-anchor": "middle"
          }).textContent = v;
        }
      }
    }

    drawSubTicks("leftTicks", 40, 120, 2, 20, 100, 70);
    drawSubTicks("rightTicks", 0, 100, 5, 25, 85);

    dom.heroTrail.setAttribute("stroke-dasharray", C.HERO_CIRC.toFixed(2));
    dom.heroTrail.setAttribute("stroke-dashoffset", C.HERO_CIRC.toFixed(2));

    const shiftLeds = [];
    for (let i = 0; i < 20; i++) {
      const led = document.createElement("div");
      led.className = "shift-led";
      dom.trackShiftLeds.appendChild(led);
      shiftLeds.push(led);
    }

    return { heroLabels, heroMidTicks, shiftLeds };
  }

  const MAX_SAMPLES = 300;
  const graphHistory = [];
  let lastSampleMs = 0;
  let scrubIdx = -1;
  const enabledSeries = { rpm: true, ect: true, volt: true, load: true, stft: true };

  function bindGraphScrub(dom) {
    const canvas = dom.diagCanvas;
    if (!canvas || canvas.dataset.scrubBound) return;
    canvas.dataset.scrubBound = "1";
    const pickIdx = clientX => {
      if (graphHistory.length < 2) { scrubIdx = -1; return; }
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
      scrubIdx = Math.min(graphHistory.length - 1, Math.max(0, Math.round(ratio * (graphHistory.length - 1))));
    };
    canvas.addEventListener("pointerdown", e => pickIdx(e.clientX));
    canvas.addEventListener("pointermove", e => { if (e.buttons > 0 || e.pointerType === "mouse") pickIdx(e.clientX); });
    canvas.addEventListener("pointerleave", () => { scrubIdx = -1; });
  }

  function pushGraphSample(nowMs, r, s, c, vNum, l, t, stft = 0, ltft = 0, mapKpa = 32) {
    if (nowMs - lastSampleMs < 200) return false;
    lastSampleMs = nowMs;
    graphHistory.push({
      ts: Date.now(),
      rpm: Math.round(r),
      speed: s,
      ect: c,
      volt: Number(vNum.toFixed(2)),
      load: l,
      tps: t,
      stft: Number(stft.toFixed(1)),
      ltft: Number(ltft.toFixed(1)),
      mapKpa: Math.round(mapKpa)
    });
    if (graphHistory.length > MAX_SAMPLES) graphHistory.shift();
    return true;
  }

  function renderGraphView(dom, r, c, vNum, l, stft = 0, mapKpa = 32) {
    dom.gStatRpm.textContent = String(Math.round(r));
    dom.gStatEct.textContent = `${c}°C`;
    dom.gStatVolt.textContent = `${vNum.toFixed(1)}V`;
    dom.gStatLoad.textContent = `${l}%`;
    if (dom.gStatTrim) {
      const sign = stft > 0 ? "+" : "";
      dom.gStatTrim.textContent = `${sign}${stft.toFixed(1)}% / ${Math.round(mapKpa)}`;
    }

    const canvas = dom.diagCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.12)";
    ctx.lineWidth = 1;
    for (let i = 1; i < 5; i++) {
      const y = (h / 5) * i;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }
    for (let i = 1; i < 6; i++) {
      const x = (w / 6) * i;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }

    if (graphHistory.length < 2) return;

    const specs = [
      { key: "rpm", color: "#f5d061", min: 0, max: 8000 },
      { key: "ect", color: "#fb7185", min: 40, max: 120 },
      { key: "volt", color: "#38bdf8", min: 10.5, max: 15.0 },
      { key: "load", color: "#34d399", min: 0, max: 100 },
      { key: "stft", color: "#c084fc", min: -25, max: 25 }
    ];

    specs.forEach(sp => {
      if (!enabledSeries[sp.key]) return;
      ctx.strokeStyle = sp.color;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const len = graphHistory.length;
      for (let i = 0; i < len; i++) {
        const val = graphHistory[i][sp.key];
        const norm = Math.min(1, Math.max(0, (val - sp.min) / (sp.max - sp.min)));
        const x = len <= 1 ? 0 : (i / (len - 1)) * w;
        const y = h - 10 - norm * (h - 20);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });

    const len = graphHistory.length;
    if (scrubIdx >= 0 && scrubIdx < len) {
      const pt = graphHistory[scrubIdx];
      const sx = len <= 1 ? 0 : (scrubIdx / (len - 1)) * w;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.72)";
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, h);
      ctx.stroke();
      ctx.setLineDash([]);
      if (dom.graphScrubInfo) {
        const tStr = new Date(pt.ts).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
        dom.graphScrubInfo.textContent = `📌 [${tStr}] ${pt.speed} km/h • ${pt.rpm} RPM • ${pt.ect}°C • ${pt.volt.toFixed(1)}V • Load ${pt.load}%`;
      }
    } else if (dom.graphScrubInfo) {
      let minSpd = 999, maxSpd = 0, maxRpm = 0, maxEct = 0;
      for (let i = 0; i < len; i++) {
        const p = graphHistory[i];
        if (p.speed < minSpd) minSpd = p.speed;
        if (p.speed > maxSpd) maxSpd = p.speed;
        if (p.rpm > maxRpm) maxRpm = p.rpm;
        if (p.ect > maxEct) maxEct = p.ect;
      }
      dom.graphScrubInfo.textContent = `จิ้มบนกราฟเพื่อดูย้อนหลัง • สูงสุด ${maxSpd} km/h • ${maxRpm} RPM • ${maxEct}°C (ต่ำสุด ${minSpd} km/h)`;
    }
  }

  function exportGraphCsv() {
    const header = "timestamp,rpm,speed_kmh,ect_c,volt,load_pct,tps_pct,stft_pct,ltft_pct,map_kpa\n";
    const rows = graphHistory.map(p =>
      `${new Date(p.ts).toISOString()},${p.rpm},${p.speed},${p.ect},${p.volt},${p.load},${p.tps},${p.stft},${p.ltft},${p.mapKpa}`
    ).join("\n");
    C.downloadTextFile(`obd2-log-${Date.now()}.csv`, header + rows, "text/csv;charset=utf-8");
  }

  function renderTrackView(dom, shiftLeds, r, s, c, v, l, t, stft, ltft, mapKpa, gearText, ectStage, isOverSpeed, fuelStr, setText, setClass) {
    setText("trkGear", dom.trkGear, gearText);
    setText("trkSpeed", dom.trkSpeed, String(s));
    setClass("trkSpeedCls", dom.trkSpeed, "track-speed" + (isOverSpeed ? " speed-warn" : ""));
    setText("trkRpm", dom.trkRpm, String(Math.round(r)));
    setText("trkEct", dom.trkEct, `${c}°C`);
    setClass("trkEctCls", dom.trkEct, "track-val" + (ectStage === "critical" ? " warn-text" : (ectStage === "prewarn" ? " prewarn-text" : (ectStage === "cold" ? " cold-text" : ""))));
    const ectStateText = ectStage === "critical" ? "ร้อนจัด!" : (ectStage === "prewarn" ? "เริ่มร้อน" : (ectStage === "cold" ? "เครื่องเย็น" : "ปกติ"));
    setText("trkEctState", dom.trkEctState, ectStateText);
    setText("trkVolt", dom.trkVolt, `${v}V`);
    setText("trkLoad", dom.trkLoad, `${l}%`);
    setText("trkTps", dom.trkTps, `TPS ${t}%`);
    setText("trkFuel", dom.trkFuel, fuelStr);
    const sSign = stft > 0 ? "+" : "", lSign = ltft > 0 ? "+" : "";
    setText("trkTrim", dom.trkTrim, `STFT ${sSign}${stft.toFixed(1)}% • LTFT ${lSign}${ltft.toFixed(1)}% • MAP ${Math.round(mapKpa)}kPa`);
    setText("trkShiftInfo", dom.trkShiftInfo, `SHIFT ${C.settings.shiftRpm} RPM`);

    const maxScale = Math.max(4000, C.settings.shiftRpm + 500);
    const activeCount = Math.min(20, Math.max(0, Math.round((r / maxScale) * 20)));
    for (let i = 0; i < 20; i++) {
      let cls = "shift-led";
      if (i < activeCount) {
        cls += i < 11 ? " g-on" : (i < 16 ? " a-on" : " r-on");
      }
      if (shiftLeds[i].className !== cls) shiftLeds[i].className = cls;
    }
    dom.trackShiftLeds.classList.toggle("shift-flash", r >= C.settings.shiftRpm);
  }

  function renderStealthView(dom, r, s, c, v, stft, gearText, ectStage, isOverSpeed, setText, setClass) {
    setText("stlGear", dom.stlGear, gearText);
    setText("stlSpeed", dom.stlSpeed, String(s));
    setClass("stlSpeedCls", dom.stlSpeed, "stealth-speed" + (isOverSpeed ? " speed-warn" : ""));
    setText("stlRpm", dom.stlRpm, `${Math.round(r)} RPM`);
    setText("stlEct", dom.stlEct, `${c}°C`);
    setClass("stlEctCls", dom.stlEct, ectStage === "critical" ? "warn-text" : (ectStage === "prewarn" ? "prewarn-text" : (ectStage === "cold" ? "cold-text" : "")));
    setText("stlVolt", dom.stlVolt, `${v}V`);
    const sSign = stft > 0 ? "+" : "";
    setText("stlTrim", dom.stlTrim, `STFT ${sSign}${stft.toFixed(1)}%`);
  }

  function renderMiniView(dom, r, s, c, v, gearText, ectStage, setText, setClass) {
    setText("miniGear", dom.miniGear, gearText);
    setText("miniSpeed", dom.miniSpeed, String(s));
    setText("miniRpm", dom.miniRpm, String(Math.round(r)));
    setText("miniEct", dom.miniEct, `${c}°C`);
    setClass("miniEctCls", dom.miniEct, "mini-val" + (ectStage === "critical" ? " warn-text" : (ectStage === "prewarn" ? " prewarn-text" : (ectStage === "cold" ? " cold-text" : ""))));
    setText("miniVolt", dom.miniVolt, `${v}V`);
  }

  C.views = {
    initDialsAndTrack,
    bindGraphScrub,
    pushGraphSample,
    renderGraphView,
    exportGraphCsv,
    renderTrackView,
    renderStealthView,
    renderMiniView,
    enabledSeries
  };
})();
