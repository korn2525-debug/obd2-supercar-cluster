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

  // Rolling 60s diagnostic history (~5 samples/sec = 300 points)
  const MAX_SAMPLES = 300;
  const graphHistory = [];
  let lastSampleMs = 0;
  const enabledSeries = { rpm: true, ect: true, volt: true, load: true };

  function pushGraphSample(nowMs, r, s, c, vNum, l, t) {
    if (nowMs - lastSampleMs < 200) return false;
    lastSampleMs = nowMs;
    graphHistory.push({
      ts: Date.now(),
      rpm: Math.round(r),
      speed: s,
      ect: c,
      volt: Number(vNum.toFixed(2)),
      load: l,
      tps: t
    });
    if (graphHistory.length > MAX_SAMPLES) graphHistory.shift();
    return true;
  }

  function renderGraphView(dom, r, c, vNum, l) {
    dom.gStatRpm.textContent = String(Math.round(r));
    dom.gStatEct.textContent = `${c}°C`;
    dom.gStatVolt.textContent = `${vNum.toFixed(1)}V`;
    dom.gStatLoad.textContent = `${l}%`;

    const canvas = dom.diagCanvas;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Background grid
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
      { key: "load", color: "#34d399", min: 0, max: 100 }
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
        const x = (i / (MAX_SAMPLES - 1)) * w;
        const y = h - 10 - norm * (h - 20);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });
  }

  function exportGraphCsv() {
    const header = "timestamp,rpm,speed_kmh,ect_c,volt,load_pct,tps_pct\n";
    const rows = graphHistory.map(p =>
      `${new Date(p.ts).toISOString()},${p.rpm},${p.speed},${p.ect},${p.volt},${p.load},${p.tps}`
    ).join("\n");
    C.downloadTextFile(`obd2-log-${Date.now()}.csv`, header + rows, "text/csv;charset=utf-8");
  }

  function renderTrackView(dom, shiftLeds, r, s, c, v, l, t, gearText, ectStage, isOverSpeed, fuelStr, setText, setClass) {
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
    pushGraphSample,
    renderGraphView,
    exportGraphCsv,
    renderTrackView,
    renderMiniView,
    enabledSeries
  };
})();
