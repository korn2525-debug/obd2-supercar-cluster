(function () {
  const C = window.ClusterApp;
  const hasAndroidObd = () => typeof window.AndroidOBD === "object" && window.AndroidOBD !== null;

  let obdWs = null;
  let bleDevice = null;
  let bleRxChar = null;
  let bleTxChar = null;
  let blePollTimer = null;
  let clearDtcConfirmUntil = 0;

  let snifferActive = false;
  let demoSniffTimer = null;
  const sniffLines = [];
  let gpsWatchId = null;
  let otaReleasesCache = [];
  let wizardStep = "idle";
  let wizardBaseFrames = [];
  let lastCapReport = null;
  const wizardFindings = {};
  const diagCache = { dtcCodes: [], freezeFrame: null };

  function initObd(dom, hooks) {
    function updateAdapterDiagram(state, info) {
      if (!dom.adpNodeObd || !dom.adpNodeEcu) return;
      const d = info && typeof info === "object" ? info : {};
      const isConn = state === "connected";
      const isTrying = state === "connecting";
      const ecuOk = Boolean(d.ecuOk) || (isConn && Number(d.pidCount) > 0);

      dom.adpNodeObd.className = "adapter-node " + (isConn ? "ok" : (isTrying ? "warn" : (state === "error" ? "err" : "")));
      dom.adpLinkBt.className = "adapter-link " + (isConn ? "ok" : (isTrying ? "warn" : ""));
      dom.adpNodeEcu.className = "adapter-node " + (isConn ? (ecuOk ? "ok" : "warn") : "");
      dom.adpLinkEcu.className = "adapter-link " + (isConn ? (ecuOk ? "ok" : "warn") : "");

      if (d.chip && dom.adpChip) dom.adpChip.textContent = d.chip;
      if (d.protocol && dom.adpProto) dom.adpProto.textContent = d.protocol;
      if (typeof d.pidCount === "number" && d.pidCount >= 0 && dom.adpPidCnt) dom.adpPidCnt.textContent = `${d.pidCount} ค่า`;
      if (typeof d.latencyMs === "number" && d.latencyMs >= 0 && dom.adpLatency) dom.adpLatency.textContent = `${d.latencyMs} ms`;
      if (d.hz && dom.adpHz) dom.adpHz.textContent = `${d.hz} ครั้ง/วิ`;
      if (typeof d.uptimeSec === "number" && d.uptimeSec >= 0 && dom.adpUptime) dom.adpUptime.textContent = C.formatDriveTime(d.uptimeSec);
      if (typeof d.disconnectCount === "number" && dom.adpDrops) dom.adpDrops.textContent = `${d.disconnectCount} ครั้ง`;
      if (!isConn && !isTrying) {
        if (dom.adpHz) dom.adpHz.textContent = "-- ครั้ง/วิ";
        if (dom.adpLatency) dom.adpLatency.textContent = "-- ms";
      }
    }

    function updateObdUiState(state, mainMsg, subMsg, statusInfo) {
      if (state === "connected") {
        dom.btnObd.textContent = "🟢 OBD2: เชื่อมต่อแล้ว";
        dom.btnObd.className = "btn btn-active-obd";
        dom.hudObd.textContent = "🟢 OBD2";
      } else if (state === "connecting") {
        dom.btnObd.textContent = "🟡 OBD2: กำลังเชื่อม...";
        dom.btnObd.className = "btn btn-warn-obd";
        dom.hudObd.textContent = "🟡 OBD2";
      } else if (state === "error" || state === "disconnected") {
        dom.btnObd.textContent = "🔴 OBD2: ไม่เชื่อมต่อ";
        dom.btnObd.className = "btn btn-dark";
        dom.hudObd.textContent = "🔴 OBD2";
      } else {
        dom.btnObd.textContent = "🔌 OBD2: จำลอง";
        dom.btnObd.className = "btn btn-dark";
        dom.hudObd.textContent = "🔌 OBD2";
      }
      if (mainMsg) dom.obdStatusMain.textContent = mainMsg;
      if (subMsg !== undefined) dom.obdStatusSub.textContent = subMsg;
      updateAdapterDiagram(state, statusInfo);
    }

    function renderPairedDevices(list, isScanning = false) {
      C.clearElement(dom.obdPairedList);
      if (dom.obdScanStatus) {
        dom.obdScanStatus.textContent = isScanning
          ? "🔍 กำลังสแกนหา Bluetooth Classic & BLE รอบรถ..."
          : `พบรายการทั้งหมด ${Array.isArray(list) ? list.length : 0} อุปกรณ์`;
      }
      if (!Array.isArray(list) || list.length === 0) {
        const empty = document.createElement("div");
        empty.className = "obd-status-sub";
        empty.textContent = isScanning
          ? "กำลังค้นหาอุปกรณ์ OBDII / ELM327 ใกล้เคียง (รอสักครู่)..."
          : "ไม่พบอุปกรณ์ — กด \"📡 สแกน BT/BLE ในแอป\" หรือเปิด Location/Bluetooth ของจอ แล้วลองใหม่";
        dom.obdPairedList.appendChild(empty);
        return;
      }
      const sorted = list.slice().sort((a, b) => ((b.isObdHint ? 2 : 0) + (b.bonded ? 1 : 0)) - ((a.isObdHint ? 2 : 0) + (a.bonded ? 1 : 0)));
      sorted.forEach(dev => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "obd-dev-btn" + (dev.isObdHint ? " hint" : "");
        const left = document.createElement("span");
        const tag = dev.transport === "ble" ? "[BLE] " : "[BT] ";
        const pairedTag = dev.bonded ? " • จับคู่แล้ว" : "";
        left.textContent = (dev.isObdHint ? "⭐ " : "") + tag + (dev.name || "Unknown Device") + pairedTag;
        const right = document.createElement("span");
        right.className = "obd-dev-mac";
        right.textContent = dev.address || "";
        btn.appendChild(left);
        btn.appendChild(right);
        btn.onclick = () => {
          const isBle = dev.transport === "ble";
          C.settings.obdLastType = isBle ? "ble" : "bt";
          C.settings.obdLastAddress = dev.address || "";
          C.saveJson(C.SETTINGS_KEY, C.settings);
          updateObdUiState("connecting", `กำลังเชื่อมต่อ ${dev.name || dev.address}...`, isBle ? "กำลังเชื่อม BLE GATT..." : "กำลังจับสัญญาณ Bluetooth SPP...");
          if (hasAndroidObd()) {
            if (isBle && typeof window.AndroidOBD.connectBle === "function") {
              window.AndroidOBD.connectBle(dev.address || "");
            } else {
              window.AndroidOBD.connectBluetooth(dev.address || "");
            }
          }
        };
        dom.obdPairedList.appendChild(btn);
      });
    }

    function refreshAndroidDiagnostics() {
      if (!hasAndroidObd() || !dom.obdDiagBox || typeof window.AndroidOBD.getDeviceDiagnostics !== "function") return null;
      try {
        const d = JSON.parse(window.AndroidOBD.getDeviceDiagnostics() || "{}");
        const parts = [
          `เครื่อง: ${d.model || d.hardware || "Android"} (API ${d.sdkInt || "?"})`,
          `WebView: Chrome ${d.webviewMajor || "?"}`,
          `Render: ${String(d.activeLayer || "hw").toUpperCase()}`
        ];
        if (!d.btEnabled) parts.push("⚠ Bluetooth ปิดอยู่");
        if (d.locationEnabled === false) parts.push("⚠ Location ปิด (สแกน BT อาจไม่เจอ)");
        if (d.lastWebError) parts.push(`WebErr: ${d.lastWebError}`);
        dom.obdDiagBox.textContent = parts.join(" • ");
        if (dom.btnOpenLocSys) {
          dom.btnOpenLocSys.style.display = d.locationEnabled === false ? "inline-block" : "none";
        }
        return d;
      } catch {
        return null;
      }
    }

    function refreshAndroidBtList() {
      if (!hasAndroidObd()) return;
      refreshAndroidDiagnostics();
      try {
        renderPairedDevices(JSON.parse(window.AndroidOBD.getPairedDevices() || "[]"), false);
      } catch {
        renderPairedDevices([], false);
      }
    }

    function appendSniffLines(lines) {
      if (!Array.isArray(lines) || lines.length === 0) return;
      lines.forEach(l => {
        sniffLines.push(l);
        if (C.settings.canMap && C.settings.canMap.enabled) {
          const decoded = C.evaluateCanFrame(l, C.settings.canMap);
          if (decoded && (typeof decoded.turnLeft === "boolean" || typeof decoded.turnRight === "boolean" || typeof decoded.handbrake === "boolean")) {
            hooks.onTelemetry(decoded);
          }
        }
      });
      while (sniffLines.length > 120) sniffLines.shift();
      dom.canSnifferBox.textContent = sniffLines.join("\n");
      dom.canSnifferBox.scrollTop = dom.canSnifferBox.scrollHeight;
    }

    function stopCanSniffer() {
      snifferActive = false;
      clearInterval(demoSniffTimer);
      demoSniffTimer = null;
      if (hasAndroidObd() && typeof window.AndroidOBD.stopCanSniffer === "function") {
        try { window.AndroidOBD.stopCanSniffer(); } catch {}
      } else if (obdWs && obdWs.readyState === 1) {
        obdWs.send(JSON.stringify({ cmd: "stopSniffer" }));
      }
    }

    function startCanSniffer() {
      stopCanSniffer();
      snifferActive = true;
      const filter = dom.canFilterInput.value.trim().toUpperCase().replace(/[^0-9A-F]/g, "");
      dom.canFilterInput.value = filter;
      appendSniffLines([`--- START CAN SNIFFER (filter=${filter || "ALL"}) ---`]);

      if (hasAndroidObd() && typeof window.AndroidOBD.startCanSniffer === "function") {
        window.AndroidOBD.startCanSniffer(filter);
      } else if (obdWs && obdWs.readyState === 1) {
        obdWs.send(JSON.stringify({ cmd: "startSniffer", filter }));
      } else {
        // Offline demo frames preview when testing on PC without ELM327
        let seq = 0;
        demoSniffTimer = setInterval(() => {
          if (!snifferActive) return;
          seq++;
          const blinkByte = (seq % 4 < 2) ? "01" : "00";
          const ids = [
            `218 00 ${blinkByte} 10 00 4A 00 00 00`,
            `312 0D 40 00 28 00 00 12 80`,
            `412 80 00 05 00 00 00 00 01`
          ].filter(line => !filter || line.indexOf(filter) === 0);
          appendSniffLines(ids.length ? ids : [`${filter} 00 ${blinkByte} 00 00`]);
        }, 250);
      }
    }

    function syncCanMapUi() {
      const m = C.sanitizeCanMap(C.settings.canMap);
      dom.canMapEnabled.checked = Boolean(m.enabled);
      dom.canTurnId.value = m.turnId;
      dom.canTurnByte.value = String(m.turnByte);
      dom.canLeftMask.value = m.leftMask;
      dom.canRightMask.value = m.rightMask;
      dom.canGearId.value = m.gearId;
      dom.canGearByte.value = String(m.gearByte);
      dom.canBrakeId.value = m.brakeId;
      dom.canBrakeByte.value = String(m.brakeByte);
      dom.canBrakeMask.value = m.brakeMask;
      dom.canMapStatus.textContent = m.enabled ? `กำลังถอดรหัส Turn:${m.turnId} • Brake:${m.brakeId} สด` : "ยังไม่เปิดถอดรหัสสด";
    }

    function openObdModal() {
      if (hooks.canOpenModal && !hooks.canOpenModal("เมนู OBD2 / CAN")) return;
      const android = hasAndroidObd();
      dom.obdAndroidPanel.style.display = android ? "flex" : "none";
      dom.obdBrowserPanel.style.display = android ? "none" : "flex";
      dom.setObdAutoConnect.checked = C.settings.obdAutoConnect;
      dom.obdWifiHost.value = C.settings.obdLastHost;
      dom.obdWifiPort.value = C.settings.obdLastPort;
      if (C.settings.obdLastAddress) dom.obdManualMac.value = C.settings.obdLastAddress;
      syncCanMapUi();
      if (android) refreshAndroidBtList();
      dom.obdModal.classList.add("open");
    }

    function closeObdModal() {
      stopCanSniffer();
      dom.obdModal.classList.remove("open");
      hooks.onModalClosed();
    }

    // Modal tabs
    dom.obdTabs.querySelectorAll(".modal-tab").forEach(btn => {
      btn.onclick = () => {
        const key = btn.dataset.otab;
        if (key !== "sniffer") stopCanSniffer();
        dom.obdTabs.querySelectorAll(".modal-tab").forEach(b => b.classList.toggle("active", b === btn));
        ["conn", "sniffer", "guide"].forEach(k => {
          const pane = document.getElementById(`otab_${k}`);
          if (pane) pane.classList.toggle("active", k === key);
        });
      };
    });

    dom.btnObd.onclick = openObdModal;
    dom.hudObd.onclick = openObdModal;
    dom.btnCloseObd.onclick = closeObdModal;
    dom.obdModal.addEventListener("click", e => { if (e.target === dom.obdModal) closeObdModal(); });

    dom.setObdAutoConnect.onchange = () => {
      C.settings.obdAutoConnect = Boolean(dom.setObdAutoConnect.checked);
      C.saveJson(C.SETTINGS_KEY, C.settings);
    };

    dom.btnRefreshBt.onclick = refreshAndroidBtList;
    if (dom.btnScanBt) {
      dom.btnScanBt.onclick = () => {
        if (!hasAndroidObd()) return;
        refreshAndroidDiagnostics();
        if (dom.btnScanBt) dom.btnScanBt.textContent = "⏳ กำลังสแกน...";
        if (typeof window.AndroidOBD.startBtDiscovery === "function") {
          window.AndroidOBD.startBtDiscovery();
        } else {
          refreshAndroidBtList();
        }
      };
    }
    if (dom.btnOpenLocSys) {
      dom.btnOpenLocSys.onclick = () => {
        if (hasAndroidObd() && typeof window.AndroidOBD.openLocationSettings === "function") {
          window.AndroidOBD.openLocationSettings();
        }
      };
    }
    dom.btnOpenBtSys.onclick = () => { if (hasAndroidObd()) window.AndroidOBD.openBluetoothSettings(); };
    dom.btnConnectMac.onclick = () => {
      const mac = dom.obdManualMac.value.trim();
      if (!mac || !hasAndroidObd()) return;
      C.settings.obdLastType = "bt";
      C.settings.obdLastAddress = mac;
      C.saveJson(C.SETTINGS_KEY, C.settings);
      updateObdUiState("connecting", `กำลังเชื่อมต่อ ${mac}...`, "กำลังลองเชื่อมต่อ Bluetooth SPP...");
      window.AndroidOBD.connectBluetooth(mac);
    };
    dom.btnConnectWifi.onclick = () => {
      const host = dom.obdWifiHost.value.trim() || "192.168.0.10";
      const port = C.clamp(dom.obdWifiPort.value, 1, 65535, 35000);
      if (!hasAndroidObd()) return;
      C.settings.obdLastType = "wifi";
      C.settings.obdLastHost = host;
      C.settings.obdLastPort = port;
      C.saveJson(C.SETTINGS_KEY, C.settings);
      updateObdUiState("connecting", `กำลังเชื่อมต่อ Wi-Fi ${host}:${port}...`, "กำลังเชื่อม ELM327 TCP Socket...");
      window.AndroidOBD.connectWifi(host, port);
    };

    function disconnectAllObd() {
      stopCanSniffer();
      if (hasAndroidObd()) {
        try { window.AndroidOBD.disconnect(); } catch {}
      }
      if (obdWs) {
        try { obdWs.close(); } catch {}
        obdWs = null;
      }
      clearInterval(blePollTimer);
      blePollTimer = null;
      if (bleDevice && bleDevice.gatt && bleDevice.gatt.connected) {
        try { bleDevice.gatt.disconnect(); } catch {}
      }
      hooks.setLiveObd(false);
      updateObdUiState("disconnected", "สถานะ: ตัดการเชื่อมต่อแล้ว", "สามารถสลับกลับไปโหมดจำลอง หรือเลือกเชื่อมต่อใหม่ได้");
    }
    dom.btnObdDisconnect.onclick = disconnectAllObd;

    dom.btnReadDtc.onclick = () => {
      dom.obdDtcBox.textContent = "กำลังส่งคำสั่ง 03 เพื่ออ่านโค้ด...";
      if (hasAndroidObd()) window.AndroidOBD.readDtc();
      else if (obdWs && obdWs.readyState === 1) obdWs.send(JSON.stringify({ cmd: "readDtc" }));
      else dom.obdDtcBox.textContent = "กรุณาเชื่อมต่อ ELM327 ก่อนอ่านโค้ด";
    };

    dom.btnFreezeFrame.onclick = () => {
      dom.obdDtcBox.textContent = "กำลังส่งคำสั่ง Mode 02 อ่าน Freeze Frame...";
      if (hasAndroidObd() && typeof window.AndroidOBD.requestFreezeFrame === "function") {
        window.AndroidOBD.requestFreezeFrame();
      } else {
        window.OBD2Cluster.onFreezeFrame({
          ok: true,
          dtc: "NONE (DEMO)",
          rpm: 2150,
          speed: 58,
          ect: 91,
          load: 42
        });
      }
    };

    dom.btnReadVin.onclick = () => {
      if (hasAndroidObd() && typeof window.AndroidOBD.requestVin === "function") {
        dom.obdDtcBox.textContent = "กำลังส่งคำสั่ง 0902 อ่านเลขตัวถัง VIN...";
        window.AndroidOBD.requestVin();
      } else {
        const sampleVin = C.telemetry.vin || "MMCXTA13A0H000001 (DEMO)";
        window.OBD2Cluster.onVehicleInfo({ vin: sampleVin, protocol: "DEMO CAN 11bit" });
        dom.obdDtcBox.textContent = `VIN: ${sampleVin}`;
      }
    };

    dom.btnClearDtc.onclick = () => {
      const now = Date.now();
      if (now > clearDtcConfirmUntil) {
        clearDtcConfirmUntil = now + 4000;
        dom.btnClearDtc.textContent = "⚠ กดอีกครั้งเพื่อยืนยันลบ";
        setTimeout(() => {
          if (Date.now() > clearDtcConfirmUntil) dom.btnClearDtc.textContent = "🧹 ลบโค้ด";
        }, 4100);
        return;
      }
      clearDtcConfirmUntil = 0;
      dom.btnClearDtc.textContent = "🧹 ลบโค้ด";
      dom.obdDtcBox.textContent = "กำลังส่งคำสั่ง 04 เพื่อลบโค้ด...";
      if (hasAndroidObd()) window.AndroidOBD.clearDtc();
      else if (obdWs && obdWs.readyState === 1) obdWs.send(JSON.stringify({ cmd: "clearDtc" }));
      else dom.obdDtcBox.textContent = "กรุณาเชื่อมต่อ ELM327 ก่อนลบโค้ด";
    };

    dom.btnSaveCanMap.onclick = () => {
      C.settings.canMap = C.sanitizeCanMap({
        enabled: Boolean(dom.canMapEnabled.checked),
        turnId: dom.canTurnId.value,
        turnByte: dom.canTurnByte.value,
        leftMask: dom.canLeftMask.value,
        rightMask: dom.canRightMask.value,
        gearId: dom.canGearId.value,
        gearByte: dom.canGearByte.value,
        brakeId: dom.canBrakeId.value,
        brakeByte: dom.canBrakeByte.value,
        brakeMask: dom.canBrakeMask.value
      });
      C.saveJson(C.SETTINGS_KEY, C.settings);
      syncCanMapUi();
      if (hasAndroidObd() && typeof window.AndroidOBD.setCanMapConfig === "function") {
        window.AndroidOBD.setCanMapConfig(JSON.stringify(C.settings.canMap));
      }
    };

    dom.btnTestCanMap.onclick = () => {
      const tempMap = C.sanitizeCanMap({
        enabled: true,
        turnId: dom.canTurnId.value,
        turnByte: dom.canTurnByte.value,
        leftMask: dom.canLeftMask.value,
        rightMask: dom.canRightMask.value,
        gearId: dom.canGearId.value,
        gearByte: dom.canGearByte.value,
        brakeId: dom.canBrakeId.value,
        brakeByte: dom.canBrakeByte.value,
        brakeMask: dom.canBrakeMask.value
      });
      const turnBytes = ["00", "00", "00", "00", "00", "00", "00", "00"];
      turnBytes[tempMap.turnByte] = tempMap.leftMask;
      const turnLine = `${tempMap.turnId} ${turnBytes.join(" ")}`;
      const brakeBytes = ["00", "00", "00", "00", "00", "00", "00", "00"];
      brakeBytes[tempMap.brakeByte] = tempMap.brakeMask;
      const brakeLine = `${tempMap.brakeId} ${brakeBytes.join(" ")}`;

      const decTurn = C.evaluateCanFrame(turnLine, tempMap) || {};
      const decBrake = C.evaluateCanFrame(brakeLine, tempMap) || {};
      const combined = { ...decTurn, ...decBrake };
      dom.canMapStatus.textContent = `ทดสอบ [${tempMap.turnId}/${tempMap.brakeId}] → L:${Boolean(combined.turnLeft)} R:${Boolean(combined.turnRight)} P:${Boolean(combined.handbrake)}`;
      if (hooks.onCanTestSignal) hooks.onCanTestSignal(combined);
    };

    function applyWizardCandidates(candidates) {
      const tgt = dom.canWizardTarget.value;
      const meta = (C.CAN_WIZARD_TARGETS && C.CAN_WIZARD_TARGETS[tgt]) || { label: tgt };
      wizardFindings[tgt] = Array.isArray(candidates) ? candidates.slice(0, 5) : [];
      if (!candidates || candidates.length === 0) {
        dom.canWizardStatus.textContent = `[${meta.label}] ไม่พบบิตที่เปลี่ยนค่าชัด — ลองสแกนใหม่ หรืออาจไม่ได้ส่งผ่านพอร์ต OBD-II`;
        return;
      }
      const best = candidates[0];
      let autoSaved = false;
      if (tgt === "brake") {
        dom.canBrakeId.value = best.id;
        dom.canBrakeByte.value = String(best.byteIdx);
        dom.canBrakeMask.value = best.maskHex;
        autoSaved = true;
      } else if (tgt === "turnL") {
        dom.canTurnId.value = best.id;
        dom.canTurnByte.value = String(best.byteIdx);
        dom.canLeftMask.value = best.maskHex;
        autoSaved = true;
      } else if (tgt === "turnR") {
        dom.canTurnId.value = best.id;
        dom.canTurnByte.value = String(best.byteIdx);
        dom.canRightMask.value = best.maskHex;
        autoSaved = true;
      } else if (tgt === "gear") {
        dom.canGearId.value = best.id;
        dom.canGearByte.value = String(best.byteIdx);
        autoSaved = true;
      }
      if (autoSaved) {
        dom.canMapEnabled.checked = true;
        dom.btnSaveCanMap.click();
      }
      dom.canWizardStatus.textContent = `พบ [${meta.label}] → ID ${best.id} Byte ${best.byteIdx} Mask ${best.maskHex}${autoSaved ? " (บันทึกแล้ว)" : " (เก็บลงรายงานแล้ว)"}`;
    }

    function synthesizeDemoSnapshot(tag) {
      const tgt = dom.canWizardTarget.value;
      const demoMap = {
        brake:      { id: "3A0", base: "00 00 00 00 10 00 00 00", active: "00 00 04 00 10 00 00 00" },
        turnL:      { id: "218", base: "00 00 10 00 4A 00 00 00", active: "00 01 10 00 4A 00 00 00" },
        turnR:      { id: "218", base: "00 00 10 00 4A 00 00 00", active: "00 02 10 00 4A 00 00 00" },
        door:       { id: "424", base: "00 00 00 00 00 00 00 00", active: "00 08 00 00 00 00 00 00" },
        headlight:  { id: "424", base: "00 00 00 00 00 00 00 00", active: "00 00 20 00 00 00 00 00" },
        highbeam:   { id: "424", base: "00 00 00 00 00 00 00 00", active: "00 00 40 00 00 00 00 00" },
        brakePedal: { id: "208", base: "00 00 00 00 00 00 00 00", active: "00 00 00 10 00 00 00 00" },
        gear:       { id: "312", base: "00 40 00 28 00 00 12 80", active: "04 40 00 28 00 00 12 80" }
      };
      const entry = demoMap[tgt] || demoMap.brake;
      const data = tag === "active" ? entry.active : entry.base;
      return [
        "312 0D 40 00 28 00 00 12 80",
        `${entry.id} ${data}`,
        `${entry.id} ${data}`
      ];
    }

    dom.btnStartCanWizard.onclick = () => {
      stopCanSniffer();
      const tgt = dom.canWizardTarget.value;
      const meta = (C.CAN_WIZARD_TARGETS && C.CAN_WIZARD_TARGETS[tgt]) || { label: tgt, basePrompt: "ให้อยู่ในสถานะปกติ", activePrompt: "เปิดสัญญาณค้างไว้" };
      if (wizardStep === "idle") {
        wizardStep = "capturing_base";
        dom.btnStartCanWizard.textContent = "⏳ กำลังเก็บค่าปกติ...";
        dom.canWizardStatus.textContent = `ขั้น 1/2 [${meta.label}]: ${meta.basePrompt} (กำลังเก็บ Baseline)`;
        if (hasAndroidObd() && typeof window.AndroidOBD.captureCanSnapshot === "function") {
          window.AndroidOBD.captureCanSnapshot("base");
        } else {
          setTimeout(() => window.OBD2Cluster.onCanSnapshot("base", synthesizeDemoSnapshot("base")), 220);
        }
      } else if (wizardStep === "wait_active") {
        wizardStep = "capturing_active";
        dom.btnStartCanWizard.textContent = "⏳ กำลังเทียบค่า...";
        dom.canWizardStatus.textContent = `ขั้น 2/2 [${meta.label}]: กำลังจับเฟรมเทียบกับค่าปกติ...`;
        if (hasAndroidObd() && typeof window.AndroidOBD.captureCanSnapshot === "function") {
          window.AndroidOBD.captureCanSnapshot("active");
        } else {
          setTimeout(() => window.OBD2Cluster.onCanSnapshot("active", synthesizeDemoSnapshot("active")), 220);
        }
      }
    };

    if (dom.btnScanCapabilities) {
      dom.btnScanCapabilities.onclick = () => {
        stopCanSniffer();
        dom.btnScanCapabilities.textContent = "⏳ กำลังสแกน ECM + CVT + ETACS...";
        if (dom.capScanBox) {
          dom.capScanBox.textContent = "กำลังสแกน 7E0 (ECM) + 7E1 (CVT7) + 620/680/710/712/740/760 (ETACS/ตัวถัง) + CAN (รอประมาณ 6-10 วินาที)...";
        }
        if (hasAndroidObd() && typeof window.AndroidOBD.requestCapabilityScan === "function") {
          window.AndroidOBD.requestCapabilityScan();
        } else {
          setTimeout(() => {
            window.OBD2Cluster.onCapabilityScan({
              ok: true,
              protocol: "DEMO ISO 15765-4 CAN (11bit 500k)",
              vin: C.telemetry.vin || "MMTSTA13AEH026934 (DEMO)",
              supportedPids: ["0101", "0104", "0105", "0106", "0107", "010B", "010C", "010D", "010E", "010F", "0111", "011F", "012F", "0133", "0142", "0149"],
              samples: {
                "0101": "MIL OFF (0 DTC)",
                "0104": "22%",
                "0105": "86°C",
                "0106": "0.0%",
                "0107": "-1.6%",
                "010B": "32 kPa",
                "010C": "850 RPM",
                "010D": "0 km/h",
                "010E": "12.5°",
                "010F": "38°C",
                "0111": "15%",
                "011F": "420 s",
                "012F": "68%",
                "0133": "101 kPa",
                "0142": "14.19V",
                "0149": "16%"
              },
              cvtProbe: { "2101": "OK: 6101FFFF (DEMO)", "2110": "OK: 61100052 (DEMO)" },
              etacsProbe: {
                "620 (ETACS (Doors/Lights/Turn))": "OK: 61010820 (DEMO)",
                "680 (Meter Cluster (Handbrake/ODO))": "ALIVE_NRC: 7F2112 (DEMO)",
                "710 (ABS/ASC (Brake Pedal))": "NO DATA"
              },
              canIds: ["208", "218", "312", "3A0", "412", "424"],
              canBufferFull: false,
              totalCanFrames: 42
            });
          }, 300);
        }
      };
    }

    if (dom.btnExportCapReport) {
      dom.btnExportCapReport.onclick = () => {
        const text = C.formatCapabilityReportText(lastCapReport, wizardFindings);
        const fname = `vehicle-capability-${Date.now()}.txt`;
        const res = C.downloadTextFile(fname, text, "text/plain;charset=utf-8");
        if (dom.capScanBox) {
          const note = res && res.ok
            ? `[✓ บันทึกไฟล์แล้ว: ${res.path || fname}]\n\n`
            : `[⚠ บันทึกไม่สำเร็จ: ${(res && res.message) || "error"}]\n\n`;
          dom.capScanBox.textContent = note + text;
          dom.capScanBox.scrollTop = 0;
        }
      };
    }

    if (dom.btnShareCapReport) {
      dom.btnShareCapReport.onclick = () => {
        const text = C.formatCapabilityReportText(lastCapReport, wizardFindings);
        if (hasAndroidObd() && typeof window.AndroidOBD.shareTextReport === "function") {
          window.AndroidOBD.shareTextReport("OBD2 Vehicle Capability Report", text);
        } else if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => {
            if (dom.capScanBox) dom.capScanBox.textContent = "[✓ คัดลอกรายงานลงคลิปบอร์ดแล้ว]\n\n" + text;
          }).catch(() => {});
        }
      };
    }

    dom.btnStartSniff.onclick = startCanSniffer;
    dom.btnStopSniff.onclick = stopCanSniffer;
    dom.btnClearSniff.onclick = () => {
      sniffLines.length = 0;
      dom.canSnifferBox.textContent = "ล้างหน้าจอแล้ว — กด \"เริ่มสแกน\" เพื่อดักฟังใหม่";
    };
    dom.btnSaveSniff.onclick = () => {
      C.downloadTextFile(`can-sniff-${Date.now()}.txt`, sniffLines.join("\n"), "text/plain;charset=utf-8");
    };

    dom.btnObdWs.onclick = () => {
      const url = dom.obdWsUrl.value.trim();
      if (!url) return;
      disconnectAllObd();
      updateObdUiState("connecting", `กำลังเชื่อมต่อ ${url}...`, "กำลังเชื่อม WebSocket Bridge...");
      try {
        obdWs = new WebSocket(url);
        obdWs.onopen = () => updateObdUiState("connected", `เชื่อมต่อ WebSocket แล้ว (${url})`, "รับข้อมูล Telemetry แบบเรียลไทม์");
        obdWs.onmessage = ev => {
          try {
            const msg = JSON.parse(ev.data);
            if (msg && msg.type === "dtc") window.OBD2Cluster.onDtcResult(msg);
            else if (msg && msg.type === "status") window.OBD2Cluster.onStatus(msg);
            else if (msg && msg.type === "can" && Array.isArray(msg.lines)) window.OBD2Cluster.onCanFrames(msg.lines);
            else if (msg) window.OBD2Cluster.onTelemetry(msg);
          } catch {}
        };
        obdWs.onerror = () => updateObdUiState("error", "เชื่อม WebSocket ไม่สำเร็จ", "ตรวจสอบว่า Bridge Server เปิดทำงานอยู่");
        obdWs.onclose = () => {
          if (hooks.isLiveObd()) updateObdUiState("disconnected", "WebSocket ตัดการเชื่อมต่อ", "ขาดการเชื่อมต่อจากเซิร์ฟเวอร์");
          hooks.setLiveObd(false);
        };
      } catch (err) {
        updateObdUiState("error", "URL ไม่ถูกต้อง", String(err.message || err));
      }
    };

    dom.btnObdBle.onclick = async () => {
      if (!navigator.bluetooth) {
        updateObdUiState("error", "เบราว์เซอร์ไม่รองรับ Web Bluetooth", "ใช้ Chrome บน Android/Windows (ผ่าน HTTPS/localhost) หรือใช้แอป Android APK");
        return;
      }
      disconnectAllObd();
      updateObdUiState("connecting", "กำลังสแกนหา ELM327 BLE...", "เลือกอุปกรณ์ ELM327 BLE จากหน้าต่างป๊อปอัป");
      try {
        const services = [
          "0000ffe0-0000-1000-8000-00805f9b34fb",
          "0000fff0-0000-1000-8000-00805f9b34fb",
          "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
          "000018f0-0000-1000-8000-00805f9b34fb"
        ];
        bleDevice = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: services });
        const server = await bleDevice.gatt.connect();
        const gattServices = await server.getPrimaryServices();
        bleRxChar = null; bleTxChar = null;
        for (let i = 0; i < gattServices.length; i++) {
          const chars = await gattServices[i].getCharacteristics();
          for (let j = 0; j < chars.length; j++) {
            const c = chars[j];
            if (c.properties.notify && !bleRxChar) bleRxChar = c;
            if ((c.properties.write || c.properties.writeWithoutResponse) && !bleTxChar) bleTxChar = c;
          }
        }
        if (!bleRxChar || !bleTxChar) throw new Error("ไม่พบ GATT Characteristic สำหรับ UART");
        let bleBuf = "";
        const dec = new TextDecoder();
        await bleRxChar.startNotifications();
        bleRxChar.addEventListener("characteristicvaluechanged", e => {
          bleBuf += dec.decode(e.target.value);
          if (bleBuf.indexOf(">") !== -1) {
            const parsed = C.parseElmPidResponse(bleBuf);
            bleBuf = "";
            if (Object.keys(parsed).length > 0) window.OBD2Cluster.onTelemetry(parsed);
          }
        });
        const enc = new TextEncoder();
        const sendCmd = async cmd => { await bleTxChar.writeValue(enc.encode(cmd + "\r")); };
        await sendCmd("ATZ");
        await new Promise(r => setTimeout(r, 700));
        for (const cmd of ["ATE0", "ATL0", "ATS0", "ATH0", "ATSP0"]) {
          await sendCmd(cmd);
          await new Promise(r => setTimeout(r, 150));
        }
        const pids = ["010C", "010D", "0111", "0104", "0105", "0106", "0107", "010B", "ATRV"];
        let idx = 0;
        blePollTimer = setInterval(() => {
          sendCmd(pids[idx]).catch(() => {});
          idx = (idx + 1) % pids.length;
        }, 120);
        updateObdUiState("connected", `เชื่อมต่อ BLE: ${bleDevice.name || "ELM327"}`, "กำลังดึงข้อมูล OBD2 แบบเรียลไทม์");
      } catch (err) {
        updateObdUiState("error", "เชื่อม BLE ไม่สำเร็จ", String(err.message || err));
      }
    };

    // GPS Speed Monitor
    function syncGpsMonitor(enabled) {
      dom.gpsSpeedTag.style.display = enabled ? "inline" : "none";
      if (hasAndroidObd() && typeof window.AndroidOBD.setGpsEnabled === "function") {
        try { window.AndroidOBD.setGpsEnabled(Boolean(enabled)); } catch {}
        return;
      }
      if (!enabled) {
        if (gpsWatchId !== null && navigator.geolocation) {
          navigator.geolocation.clearWatch(gpsWatchId);
          gpsWatchId = null;
        }
        return;
      }
      if (navigator.geolocation && gpsWatchId === null) {
        gpsWatchId = navigator.geolocation.watchPosition(
          pos => {
            const spdMs = pos.coords && typeof pos.coords.speed === "number" ? pos.coords.speed : null;
            const kmh = spdMs !== null && spdMs >= 0 ? Math.round(spdMs * 3.6) : null;
            if (kmh !== null) window.OBD2Cluster.onGpsSpeed(kmh);
          },
          () => { dom.gpsSpeedTag.textContent = "GPS: ไม่มีสัญญาณ"; },
          { enableHighAccuracy: true, maximumAge: 1000 }
        );
      }
    }

    // OTA Version Picker & Install
    function updateSelectedOtaHint() {
      if (!dom.otaVersionSelect || otaReleasesCache.length === 0) return;
      const selTag = dom.otaVersionSelect.value;
      const item = otaReleasesCache.find(r => r.tag === selTag) || otaReleasesCache[0];
      if (!item) return;
      const sizeMb = item.sizeBytes > 0 ? `${(item.sizeBytes / 1048576).toFixed(1)} MB` : "";
      const rel = item.relation || C.classifyReleaseRelation(item.tag, C.APP_VERSION);
      const shaTxt = item.hasSha256 ? " • SHA-256 ✓" : "";
      const dateTxt = item.publishedAt ? ` • ${String(item.publishedAt).slice(0, 10)}` : "";

      if (rel === "newer") {
        dom.btnInstallOta.textContent = `⬇ อัปเดตเป็น ${item.tag}`;
        dom.btnInstallOta.className = "btn btn-accent";
        if (dom.otaVersionHint) {
          dom.otaVersionHint.textContent = `✨ เวอร์ชันใหม่กว่าปัจจุบัน (${item.apkName}${sizeMb ? " • " + sizeMb : ""}${shaTxt}${dateTxt}) — กดติดตั้งทับได้ทันที`;
        }
      } else if (rel === "older") {
        dom.btnInstallOta.textContent = `⏪ ย้อนกลับเป็น ${item.tag}`;
        dom.btnInstallOta.className = "btn btn-dark";
        if (dom.otaVersionHint) {
          dom.otaVersionHint.textContent = `⚠ เวอร์ชันเก่ากว่าปัจจุบัน (${item.apkName}${sizeMb ? " • " + sizeMb : ""}${shaTxt}${dateTxt}) — Android ไม่อนุญาตให้ลงทับเวอร์ชันใหม่กว่า แนะนำกด Export JSON สำรองค่าแล้วถอนตัวปัจจุบันก่อนลงรุ่นนี้`;
        }
      } else {
        dom.btnInstallOta.textContent = `🔁 ติดตั้งซ้ำ ${item.tag}`;
        dom.btnInstallOta.className = "btn btn-dark";
        if (dom.otaVersionHint) {
          dom.otaVersionHint.textContent = `✓ ตรงกับเวอร์ชันปัจจุบัน (${item.apkName}${sizeMb ? " • " + sizeMb : ""}${shaTxt}${dateTxt})`;
        }
      }
      if (dom.otaVersionHint) dom.otaVersionHint.style.display = "block";
      dom.btnInstallOta.style.display = "inline-block";
    }

    function renderOtaReleaseList(list) {
      otaReleasesCache = Array.isArray(list) ? list : [];
      if (!dom.otaVersionSelect) return;
      C.clearElement(dom.otaVersionSelect);
      if (otaReleasesCache.length === 0) {
        dom.otaVersionSelect.style.display = "none";
        if (dom.otaVersionHint) dom.otaVersionHint.style.display = "none";
        dom.btnInstallOta.style.display = "none";
        return;
      }
      otaReleasesCache.forEach(item => {
        const opt = document.createElement("option");
        opt.value = item.tag;
        const rel = item.relation || C.classifyReleaseRelation(item.tag, C.APP_VERSION);
        const badge = rel === "newer" ? "ใหม่กว่า" : (rel === "older" ? "เก่ากว่า" : "ปัจจุบัน");
        const pre = item.prerelease ? " [Pre]" : "";
        const sz = item.sizeBytes > 0 ? ` (${(item.sizeBytes / 1048576).toFixed(1)} MB)` : "";
        opt.textContent = `${item.tag}${pre} — ${badge}${sz}`;
        dom.otaVersionSelect.appendChild(opt);
      });
      dom.otaVersionSelect.style.display = "inline-block";
      updateSelectedOtaHint();
    }

    if (dom.otaVersionSelect) {
      dom.otaVersionSelect.onchange = updateSelectedOtaHint;
    }

    async function checkOtaUpdate() {
      dom.otaStatusMain.textContent = `กำลังโหลดรายการเวอร์ชัน (ปัจจุบัน v${C.APP_VERSION})...`;
      dom.otaStatusSub.textContent = `เชื่อมต่อ github.com/${C.OTA_REPO}/releases`;
      dom.btnInstallOta.style.display = "none";
      if (hasAndroidObd() && typeof window.AndroidOBD.checkOtaUpdate === "function") {
        window.AndroidOBD.checkOtaUpdate();
        return;
      }
      try {
        const res = await fetch(`https://api.github.com/repos/${C.OTA_REPO}/releases?per_page=12`, { cache: "no-store" });
        if (!res.ok) {
          dom.otaStatusMain.textContent = res.status === 404 ? `ปัจจุบัน v${C.APP_VERSION} (ยังไม่มี Release บน GitHub)` : `เช็กอัปเดตไม่สำเร็จ (HTTP ${res.status})`;
          return;
        }
        const arr = await res.json();
        const parsed = [];
        if (Array.isArray(arr)) {
          arr.forEach(rel => {
            if (!rel || rel.draft) return;
            const tag = String(rel.tag_name || "").trim();
            if (!tag) return;
            const apkAsset = Array.isArray(rel.assets)
              ? rel.assets.find(a => String(a.name || "").toLowerCase().endsWith(".apk") && String(a.browser_download_url || "").startsWith("https://"))
              : null;
            if (!apkAsset) return;
            parsed.push({
              tag,
              name: String(rel.name || tag),
              publishedAt: String(rel.published_at || ""),
              apkName: String(apkAsset.name || ""),
              apkUrl: String(apkAsset.browser_download_url || ""),
              sizeBytes: Number(apkAsset.size) || 0,
              prerelease: Boolean(rel.prerelease),
              relation: C.classifyReleaseRelation(tag, C.APP_VERSION),
              hasSha256: typeof apkAsset.digest === "string" && apkAsset.digest.indexOf("sha256:") === 0
            });
          });
        }
        renderOtaReleaseList(parsed);
        if (parsed.length === 0) {
          dom.otaStatusMain.textContent = `ไม่พบไฟล์ .apk บน GitHub Releases`;
          dom.otaStatusSub.textContent = `เวอร์ชันปัจจุบัน: v${C.APP_VERSION}`;
          return;
        }
        const newest = parsed.find(r => !r.prerelease) || parsed[0];
        if (newest.relation === "newer") {
          dom.otaStatusMain.textContent = `พบเวอร์ชันใหม่ ${newest.tag}!`;
          dom.otaStatusSub.textContent = `พบทั้งหมด ${parsed.length} เวอร์ชัน — เลือกเวอร์ชันที่ต้องการติดตั้งด้านล่าง`;
        } else {
          dom.otaStatusMain.textContent = `เป็นเวอร์ชันล่าสุดแล้ว (v${C.APP_VERSION})`;
          dom.otaStatusSub.textContent = `พบ ${parsed.length} เวอร์ชันบน GitHub — เลือกเวอร์ชันอื่นเพื่อดาวน์โหลดหรือย้อนรุ่นได้`;
        }
      } catch (err) {
        dom.otaStatusMain.textContent = "ไม่สามารถเชื่อมต่อ GitHub Releases";
        dom.otaStatusSub.textContent = String(err.message || err);
      }
    }

    dom.btnCheckOta.onclick = checkOtaUpdate;
    dom.btnInstallOta.onclick = () => {
      const selTag = dom.otaVersionSelect && dom.otaVersionSelect.value ? dom.otaVersionSelect.value : "";
      if (hasAndroidObd()) {
        if (selTag && typeof window.AndroidOBD.installOtaTag === "function") {
          window.AndroidOBD.installOtaTag(selTag);
        } else if (typeof window.AndroidOBD.installLatestOta === "function") {
          window.AndroidOBD.installLatestOta();
        }
        return;
      }
      const item = otaReleasesCache.find(r => r.tag === selTag) || otaReleasesCache[0];
      if (item && item.apkUrl && item.apkUrl.indexOf("https://") === 0) {
        window.open(item.apkUrl, "_blank", "noopener,noreferrer");
      }
    };

    window.OBD2Cluster = {
      onTelemetry(data) {
        if (data && typeof data.volt === "number" && Number.isFinite(data.volt) && dom.adpVolt) {
          dom.adpVolt.textContent = `${data.volt.toFixed(1)}V`;
        }
        hooks.onTelemetry(data);
      },
      onStatus(info) {
        if (!info || typeof info !== "object") return;
        const st = info.state || "disconnected";
        if (st === "connected") hooks.setLiveObd(true);
        else if (st === "disconnected" || st === "error") hooks.setLiveObd(false);
        const sub = [info.message || "", info.protocol ? `โปรโตคอล: ${info.protocol}` : "", info.hz ? `${info.hz} Hz` : ""].filter(Boolean).join(" • ");
        updateObdUiState(st, info.title || `สถานะ: ${st}`, sub, info);
      },
      onPairedDevices(devices) {
        try {
          const list = typeof devices === "string" ? JSON.parse(devices) : devices;
          renderPairedDevices(list, false);
        } catch {}
      },
      onDiscoveredDevices(payload) {
        try {
          const obj = typeof payload === "string" ? JSON.parse(payload) : payload;
          const scanning = Boolean(obj && obj.scanning);
          const list = obj && Array.isArray(obj.devices) ? obj.devices : [];
          if (dom.btnScanBt) {
            dom.btnScanBt.textContent = scanning ? "⏳ กำลังสแกน..." : "📡 สแกน BT/BLE ในแอป";
          }
          renderPairedDevices(list, scanning);
        } catch {}
      },
      onDtcResult(res) {
        if (!res) return;
        if (!res.ok) {
          dom.obdDtcBox.textContent = res.message || "อ่าน/ลบโค้ดไม่สำเร็จ";
          return;
        }
        if (res.cleared) {
          diagCache.dtcCodes = [];
          dom.obdDtcBox.textContent = "ส่งคำสั่งลบโค้ด DTC เรียบร้อยแล้ว";
          return;
        }
        const codes = Array.isArray(res.codes) ? res.codes : [];
        diagCache.dtcCodes = codes.slice();
        if (codes.length > 0 && hooks.onRecordEvent) {
          hooks.onRecordEvent("dtc", `พบโค้ด DTC: ${codes.join(", ")}`);
        }
        dom.obdDtcBox.textContent = codes.length > 0
          ? `พบโค้ดผิดปกติ (${codes.length}): ${codes.map(c => `${c} (${C.describeDtcThai(c)})`).join(", ")}`
          : "ไม่พบโค้ดผิดปกติ (No DTC)";
      },
      onVehicleInfo(info) {
        if (!info || typeof info !== "object") return;
        if (info.vin) {
          C.telemetry.vin = String(info.vin);
          C.saveJson(C.TELEMETRY_KEY, C.telemetry);
          dom.valVin.textContent = `VIN: ${C.telemetry.vin}${info.protocol ? ` (${info.protocol})` : ""}`;
          dom.obdDtcBox.textContent = `VIN: ${C.telemetry.vin}`;
          if (hooks.onRecordEvent) hooks.onRecordEvent("vin", `อ่านเลข VIN: ${C.telemetry.vin}`);
        } else if (info.protocol) {
          dom.valVin.textContent = `VIN: ไม่พบ (${info.protocol})`;
        }
      },
      onFreezeFrame(res) {
        if (!res) return;
        if (!res.ok) {
          dom.obdDtcBox.textContent = res.message || "ไม่สามารถอ่าน Freeze Frame ได้";
          return;
        }
        diagCache.freezeFrame = res;
        const parts = [`Freeze Frame DTC: ${res.dtc || "NONE"}`];
        if (typeof res.rpm === "number") parts.push(`RPM: ${Math.round(res.rpm)}`);
        if (typeof res.speed === "number") parts.push(`Speed: ${Math.round(res.speed)} km/h`);
        if (typeof res.ect === "number") parts.push(`ECT: ${Math.round(res.ect)}°C`);
        if (typeof res.load === "number") parts.push(`Load: ${Math.round(res.load)}%`);
        dom.obdDtcBox.textContent = parts.join(" • ");
      },
      onHardwareKey(keyName) {
        if (hooks.onHardwareKey) hooks.onHardwareKey(keyName);
      },
      onCanSnapshot(tag, frames) {
        const list = Array.isArray(frames) ? frames : [];
        const tgt = dom.canWizardTarget.value;
        const meta = (C.CAN_WIZARD_TARGETS && C.CAN_WIZARD_TARGETS[tgt]) || { label: tgt, activePrompt: "เปิดสัญญาณค้างไว้" };
        if (tag === "base") {
          wizardBaseFrames = list;
          wizardStep = "wait_active";
          dom.btnStartCanWizard.className = "btn btn-accent";
          dom.btnStartCanWizard.textContent = "👉 ขั้น 2/2: เปิดค้างแล้วกด";
          dom.canWizardStatus.textContent = `เก็บปกติแล้ว ${list.length} เฟรม — ${meta.activePrompt} แล้วกดปุ่มอีกครั้ง`;
        } else if (tag === "active") {
          wizardStep = "idle";
          dom.btnStartCanWizard.className = "btn btn-dark";
          dom.btnStartCanWizard.textContent = "🔎 ขั้น 1/2: เก็บค่าปกติ";
          const cands = C.diffCanSnapshots(wizardBaseFrames, list);
          applyWizardCandidates(cands);
        }
      },
      onCapabilityScan(report) {
        if (dom.btnScanCapabilities) dom.btnScanCapabilities.textContent = "🔎 สแกน ECU & ETACS";
        if (!report || !report.ok) {
          if (dom.capScanBox) {
            dom.capScanBox.textContent = `สแกนไม่สำเร็จ: ${(report && report.message) || "กรุณาเชื่อมต่อ ELM327 ก่อนสแกน"}`;
          }
          return;
        }
        lastCapReport = report;
        if (dom.capScanBox) {
          dom.capScanBox.textContent = C.formatCapabilityReportText(report, wizardFindings);
          dom.capScanBox.scrollTop = 0;
        }
      },
      onCanFrames(lines) {
        appendSniffLines(Array.isArray(lines) ? lines : [String(lines || "")]);
      },
      onGpsSpeed(kmh) {
        if (typeof kmh === "number" && Number.isFinite(kmh)) {
          dom.gpsSpeedTag.textContent = `GPS: ${Math.round(kmh)} km/h`;
        }
      },
      onOtaStatus(info) {
        if (!info || typeof info !== "object") return;
        if (info.title) dom.otaStatusMain.textContent = info.title;
        if (info.message !== undefined) dom.otaStatusSub.textContent = info.message;
        if (Array.isArray(info.releases)) {
          renderOtaReleaseList(info.releases);
        } else {
          dom.btnInstallOta.style.display = info.canInstall ? "inline-block" : "none";
        }
      }
    };

    if (hasAndroidObd()) {
      try {
        if (typeof window.AndroidOBD.setPollingMode === "function") window.AndroidOBD.setPollingMode(C.settings.pollingMode);
        if (typeof window.AndroidOBD.setSwcEnabled === "function") window.AndroidOBD.setSwcEnabled(C.settings.swcEnabled);
        if (typeof window.AndroidOBD.setBootAutoLaunch === "function") window.AndroidOBD.setBootAutoLaunch(C.settings.bootAutoLaunch);
        if (typeof window.AndroidOBD.setCanMapConfig === "function") window.AndroidOBD.setCanMapConfig(JSON.stringify(C.settings.canMap));
      } catch {}
      updateObdUiState("disconnected", "พร้อมใช้งานบน Android App", "เลือกอุปกรณ์ หรือกด \"📡 สแกน BT/BLE ในแอป\" เพื่อค้นหา ELM327");
      refreshAndroidDiagnostics();
      if (C.settings.obdAutoConnect) {
        setTimeout(() => {
          if (C.settings.obdLastType === "wifi" && C.settings.obdLastHost) {
            updateObdUiState("connecting", `กำลังเชื่อมต่ออัตโนมัติ ${C.settings.obdLastHost}...`, "Auto-Connect Wi-Fi");
            window.AndroidOBD.connectWifi(C.settings.obdLastHost, C.settings.obdLastPort);
          } else if (C.settings.obdLastType === "ble" && C.settings.obdLastAddress && typeof window.AndroidOBD.connectBle === "function") {
            updateObdUiState("connecting", `กำลังเชื่อมต่ออัตโนมัติ BLE ${C.settings.obdLastAddress}...`, "Auto-Connect BLE GATT");
            window.AndroidOBD.connectBle(C.settings.obdLastAddress);
          } else if (C.settings.obdLastAddress) {
            updateObdUiState("connecting", `กำลังเชื่อมต่ออัตโนมัติ ${C.settings.obdLastAddress}...`, "Auto-Connect Bluetooth SPP");
            window.AndroidOBD.connectBluetooth(C.settings.obdLastAddress);
          }
        }, 1800);
      }
    }

    return {
      updateObdUiState,
      syncGpsMonitor,
      closeObdModal,
      refreshAndroidDiagnostics,
      getDiagCache: () => ({ dtcCodes: diagCache.dtcCodes.slice(), freezeFrame: diagCache.freezeFrame })
    };
  }

  C.obd = { initObd };
})();
