import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const C = require("../js/state.js");

test("clamp enforces bounds and handles invalid input", () => {
  assert.equal(C.clamp(50, 0, 100, 10), 50);
  assert.equal(C.clamp(-5, 0, 100, 10), 0);
  assert.equal(C.clamp(250, 0, 100, 10), 100);
  assert.equal(C.clamp("not-a-number", 0, 100, 42), 42);
});

test("parseElmPidResponse decodes OBD PIDs and voltage", () => {
  const res = C.parseElmPidResponse("410C1AF8\n410D52\n410582\n410440\n411180\n410688\n410778\n410B20\n13.9V");
  assert.equal(res.rpm, 1726);
  assert.equal(res.speed, 82);
  assert.equal(res.ect, 90);
  assert.ok(Math.abs(res.load - (64 * 100) / 255) < 0.01);
  assert.ok(Math.abs(res.tps - (128 * 100) / 255) < 0.01);
  assert.equal(res.stft, 6.25);
  assert.equal(res.ltft, -6.25);
  assert.equal(res.mapKpa, 32);
  assert.equal(res.volt, 13.9);
});

test("evaluateCanFrame decodes turn signals, hazard, brake, and gear", () => {
  const map = {
    enabled: true,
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

  assert.deepEqual(C.evaluateCanFrame("218 00 03 10", map), {
    turnLeft: true,
    turnRight: true,
    hazard: true
  });
  assert.deepEqual(C.evaluateCanFrame("3A0 00 00 04 00", map), {
    handbrake: true
  });
  assert.deepEqual(C.evaluateCanFrame("312 0D 40 00", map), {
    gearByteHex: "0D"
  });
  assert.equal(C.evaluateCanFrame("999 00 01", map), null);
});

test("diffCanSnapshots identifies flipped bitmasks between baseline and active frames", () => {
  const base = [
    "312 0D 40 00 28",
    "3A0 00 00 00 00",
    "3A0 00 00 00 00"
  ];
  const active = [
    "312 0D 40 00 28",
    "3A0 00 00 04 00",
    "3A0 00 00 04 00"
  ];
  const cands = C.diffCanSnapshots(base, active);
  assert.equal(cands.length, 1);
  assert.deepEqual(cands[0], {
    id: "3A0",
    byteIdx: 2,
    maskHex: "04",
    hits: 2,
    total: 2
  });
});

test("computeGearLabel handles CVT, MT, and handbrake suffix uniformly", () => {
  assert.equal(C.computeGearLabel(0, "cvt", false), "GEAR P");
  assert.equal(C.computeGearLabel(0, "cvt", true), "GEAR P • 🅿");
  assert.equal(C.computeGearLabel(55, "cvt", false), "GEAR D");
  assert.equal(C.computeGearLabel(55, "mt", false), "GEAR 2");
  assert.equal(C.computeGearLabel(170, "mt", true), "GEAR 5 • 🅿");
});

test("estimateFuelLph cuts fuel on deceleration fuel cut-off", () => {
  assert.equal(C.estimateFuelLph(2200, 10, 1, 60, 1193), 0);
  assert.ok(C.estimateFuelLph(2200, 35, 22, 60, 1193) > 0);
});

test("clearElement removes children without replaceChildren and resolveLiteMode detects AC8227L", () => {
  const children = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const fakeEl = {
    get firstChild() { return children[0] || null; },
    removeChild(ch) {
      const idx = children.indexOf(ch);
      if (idx >= 0) children.splice(idx, 1);
    }
  };
  C.clearElement(fakeEl);
  assert.equal(children.length, 0);

  assert.equal(C.resolveLiteMode("on", null, {}), true);
  assert.equal(C.resolveLiteMode("off", { isAc8227lLikely: true }, { hasAndroidBridge: true }), false);
  assert.equal(C.resolveLiteMode("auto", { isAc8227lLikely: true, webviewMajor: 83 }, {}), true);
  assert.equal(C.resolveLiteMode("auto", { isAc8227lLikely: false, isLowRam: false, webviewMajor: 120, sdkInt: 34 }, {}), false);
  assert.equal(C.resolveLiteMode("auto", null, { hasAndroidBridge: true }), true);
});

test("compareSemver and classifyReleaseRelation support upgrades, rollbacks, and prereleases", () => {
  assert.equal(C.compareSemver("v5.3.0", "5.2.3"), 1);
  assert.equal(C.compareSemver("v5.2.3", "5.2.3"), 0);
  assert.equal(C.compareSemver("v5.2.2", "5.2.3"), -1);
  assert.equal(C.compareSemver("v5.3.0-beta", "v5.3.0"), -1);

  assert.equal(C.classifyReleaseRelation("v5.3.0", "5.2.3"), "newer");
  assert.equal(C.classifyReleaseRelation("v5.2.3", "5.2.3"), "current");
  assert.equal(C.classifyReleaseRelation("v5.2.2", "5.2.3"), "older");

  assert.equal(C.DEFAULT_SETTINGS.autoExpandSec, 5);
  assert.equal(C.DEFAULT_SETTINGS.autoMiniOnHome, "always");
});

test("formatCapabilityReportText formats OBD PIDs, CVT probe, ETACS probe, CAN IDs, and wizard findings", () => {
  const txt = C.formatCapabilityReportText(
    {
      ok: true,
      protocol: "ISO 15765-4 CAN",
      vin: "MMTSTA13AEH026934",
      supportedPids: ["0105", "010F", "0149"],
      samples: { "0105": "86°C", "010F": "38°C", "0149": "16%" },
      cvtProbe: { "2101": "OK: 6101FFFF" },
      etacsProbe: { "620 (ETACS)": "ALIVE_NRC: 7F2112" },
      canIds: ["218", "312", "424"],
      canBufferFull: false,
      totalCanFrames: 18
    },
    {
      door: [{ id: "424", byteIdx: 1, maskHex: "08", hits: 3, total: 3 }],
      headlight: []
    }
  );
  assert.ok(txt.includes(`v${C.APP_VERSION}`));
  assert.ok(txt.includes("0105: อุณหภูมิน้ำหล่อเย็น (ECT) => 86°C"));
  assert.ok(txt.includes("0149: ตำแหน่งแป้นคันเร่ง (Pedal D) => 16%"));
  assert.ok(txt.includes("2101: OK: 6101FFFF"));
  assert.ok(txt.includes("620 (ETACS): ALIVE_NRC: 7F2112"));
  assert.ok(txt.includes("IDs: 218, 312, 424"));
  assert.ok(txt.includes("ประตูเปิด (Door): ID=424 Byte=1 Mask=08 (3/3)"));
  assert.ok(txt.includes("ไฟหน้า / ไฟหรี่ (Headlight): ไม่พบบิตที่เปลี่ยนค่า"));
});

test("evaluateBatteryAndAlternator, describeDtcThai, and Mechanic Report HTML/Text generators work safely", () => {
  assert.equal(C.describeDtcThai("P0300"), "เครื่องยนต์จุดระเบิดผิดจังหวะหลายสูบ (Misfire)");
  assert.ok(C.describeDtcThai("U9999").includes("CAN"));

  const okEval = C.evaluateBatteryAndAlternator({
    lastMinVolt: 10.5, restVolt: 12.6, chargeAvgVolt: 14.3, chargeRippleVolt: 0.06
  }, 9.6);
  assert.equal(okEval.level, "GOOD");

  const badEval = C.evaluateBatteryAndAlternator({
    lastMinVolt: 9.1, restVolt: 12.4, chargeAvgVolt: 14.1, chargeRippleVolt: 0.1
  }, 9.6);
  assert.equal(badEval.level, "BAD");

  const html = C.generateMechanicReportHtml({
    carTitle: "MITSUBISHI ATTRAGE",
    vin: "MMTSTA13AEH026934",
    odoKm: 88123.4,
    symptom: "<script>alert(1)</script> เร่งแล้ววูบ",
    dtcCodes: ["P0171"],
    freezeFrame: { dtc: "P0171", speed: 80, rpm: 2400, load: 72, ect: 92 },
    crankInfo: { lastMinVolt: 10.5, crankDurationSec: 0.8, restVolt: 12.6, chargeAvgVolt: 14.3, chargeRippleVolt: 0.06 },
    crankingAlertV: 9.6,
    live: { speed: 0, rpm: 690, load: 22, tps: 15, ect: 90, volt: 14.2, stft: 0.0, ltft: -1.6, mapKpa: 32 }
  });
  assert.ok(html.includes("รายงานสุขภาพรถ"));
  assert.ok(html.includes("MMTSTA13AEH026934"));
  assert.ok(html.includes("P0171"));
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;"));

  const plain = C.generateMechanicReportText({
    carTitle: "MITSUBISHI ATTRAGE",
    vin: "MMTSTA13AEH026934",
    odoKm: 88123.4,
    dtcCodes: ["P0171"],
    crankInfo: { lastMinVolt: 10.5, crankDurationSec: 0.8, restVolt: 12.6, chargeAvgVolt: 14.3, chargeRippleVolt: 0.06 }
  });
  assert.ok(plain.includes("P0171"));
  assert.ok(plain.includes("10.5V"));
});

test("computeTripPeriodStats and formatThaiClock compute 7d/30d Baht fuel & BE date", () => {
  const now = 1798677220000;
  const hist = [
    { ts: now - 2 * 86400000, distKm: 12.5, driveSec: 900, fuelL: 1.0, costBaht: 36.5 },
    { ts: now - 15 * 86400000, distKm: 30.0, driveSec: 1800, fuelL: 2.2, costBaht: 80.3 },
    { ts: now - 45 * 86400000, distKm: 50.0, driveSec: 3600, fuelL: 4.0, costBaht: 146.0 }
  ];
  const st = C.computeTripPeriodStats(hist, now);
  assert.equal(st.days7.trips, 1);
  assert.equal(st.days7.distKm, 12.5);
  assert.equal(st.days7.costBaht, 36.5);
  assert.equal(st.days30.trips, 2);
  assert.equal(st.days30.distKm, 42.5);

  const ck = C.formatThaiClock(new Date(2026, 11, 31, 7, 45));
  assert.equal(ck.time, "07:45");
  assert.equal(ck.date, "31 ธ.ค. 69");
});
