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
