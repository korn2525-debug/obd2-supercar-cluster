package com.attrage.obd2cluster

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ElmAndOtaUnitTest {

    @Test
    fun parsesCoreAndExtendedObdPids() {
        val rpm = ElmParsers.parsePidValues("010C", "410C1AF8")
        assertEquals(1726.0, rpm["rpm"] as Double, 0.01)

        val spd = ElmParsers.parsePidValues("010D", "410D52")
        assertEquals(82, spd["speed"])

        val ect = ElmParsers.parsePidValues("0105", "410582")
        assertEquals(90, ect["ect"])

        val stft = ElmParsers.parsePidValues("0106", "410688")
        assertEquals(6.25, stft["stft"] as Double, 0.01)

        val map = ElmParsers.parsePidValues("010B", "410B20")
        assertEquals(32, map["mapKpa"])
    }

    @Test
    fun parsesVoltageWithBounds() {
        assertEquals(13.8, ElmParsers.parseVoltValue("13.8V")!!, 0.01)
        assertNull(ElmParsers.parseVoltValue("0.5V"))
        assertNull(ElmParsers.parseVoltValue("NO DATA"))
    }

    @Test
    fun parsesIsoCanAndLegacyDtcCodes() {
        val codes = ElmParsers.parseDtcCodes("43020133C0400000")
        assertEquals(listOf("P0133", "U0040"), codes)
    }

    @Test
    fun parsesMultiFrameVinString() {
        val raw = "014\n0: 49 02 01 4D 4D 43\n1: 58 54 41 31 33 41 30\n2: 48 30 30 30 30 30 31"
        assertEquals("MMCXTA13A0H000001", ElmParsers.parseVinString(raw))
        assertEquals("", ElmParsers.parseVinString("NO DATA"))
    }

    @Test
    fun decodesCanTurnBrakeAndGearFrames() {
        val cfg = CanDecodeConfig(
            enabled = true,
            turnId = "218",
            turnByte = 1,
            leftMask = 0x01,
            rightMask = 0x02,
            gearId = "312",
            gearByte = 0,
            brakeId = "3A0",
            brakeByte = 2,
            brakeMask = 0x04
        )

        val turnRes = ElmParsers.decodeCanFrame("218 00 03 10 00 4A", cfg)!!
        assertTrue(turnRes.turnLeft!!)
        assertTrue(turnRes.turnRight!!)
        assertTrue(turnRes.hazard!!)

        val brakeRes = ElmParsers.decodeCanFrame("3A0 00 00 04 00 10", cfg)!!
        assertTrue(brakeRes.handbrake!!)

        val brakeOff = ElmParsers.decodeCanFrame("3A0 00 00 00 00 10", cfg)!!
        assertFalse(brakeOff.handbrake!!)

        val gearRes = ElmParsers.decodeCanFrame("312 0D 40 00 28", cfg)!!
        assertEquals("0D", gearRes.canGearHex)
    }

    @Test
    fun comparesSemverIncludingPrerelease() {
        assertEquals(1, OtaVersionUtils.compareSemver("v5.2", "5.1"))
        assertEquals(-1, OtaVersionUtils.compareSemver("v5.2-beta", "5.2"))
        assertEquals(0, OtaVersionUtils.compareSemver("v5.2.0", "5.2"))
        assertEquals(-1, OtaVersionUtils.compareSemver("5.1", "5.2"))
        assertEquals(1, OtaVersionUtils.compareSemver("v5.2.1", "5.2"))

        assertEquals("newer", OtaVersionUtils.classifyRelation("v5.3.0", "5.2.3"))
        assertEquals("current", OtaVersionUtils.classifyRelation("v5.2.3", "5.2.3"))
        assertEquals("older", OtaVersionUtils.classifyRelation("v5.2.2", "5.2.3"))

        assertTrue(OtaVersionUtils.isValidHttpsApkUrl("https://github.com/a/b/releases/download/v5.2.3/app.apk"))
        assertFalse(OtaVersionUtils.isValidHttpsApkUrl("http://github.com/a/b/app.apk"))
        assertFalse(OtaVersionUtils.isValidHttpsApkUrl("https://github.com/a/b/readme.txt"))
    }

    @Test
    fun detectsObdDeviceNamesAndAc8227lHardware() {
        assertTrue(ElmParsers.isObdDeviceHint("OBDII"))
        assertTrue(ElmParsers.isObdDeviceHint("Vgate iCar Pro BLE"))
        assertFalse(ElmParsers.isObdDeviceHint("My Phone Speaker"))

        assertTrue(ElmParsers.isAc8227lHardware("8227L_demo", "ac8227l", "mt8127"))
        assertFalse(ElmParsers.isAc8227lHardware("Pixel 8", "tensor", "shiba"))

        assertEquals(83, ElmParsers.extractChromeMajorVersion("83.0.4103.106"))
        assertEquals(120, ElmParsers.extractChromeMajorVersion("120.0.6099.43"))
        assertEquals(0, ElmParsers.extractChromeMajorVersion(null))

        assertTrue(ElmParsers.shouldUseSoftwareRender("sw", false, 120, false))
        assertFalse(ElmParsers.shouldUseSoftwareRender("hw", true, 79, true))
        assertTrue(ElmParsers.shouldUseSoftwareRender("auto", true, 120, false))
        assertTrue(ElmParsers.shouldUseSoftwareRender("auto", false, 90, false))
        assertTrue(ElmParsers.shouldUseSoftwareRender("auto", false, 120, true))
        assertFalse(ElmParsers.shouldUseSoftwareRender("auto", false, 120, false))

        assertTrue(ElmParsers.shouldAutoStartOverlayOnHome("always", false, true, false))
        assertFalse(ElmParsers.shouldAutoStartOverlayOnHome("always", false, false, false))
        assertFalse(ElmParsers.shouldAutoStartOverlayOnHome("always", true, true, true))
        assertFalse(ElmParsers.shouldAutoStartOverlayOnHome("obd", false, true, false))
        assertTrue(ElmParsers.shouldAutoStartOverlayOnHome("obd", true, true, false))
        assertFalse(ElmParsers.shouldAutoStartOverlayOnHome("off", true, true, false))
    }

    @Test
    fun parsesSupportedPidBitmaskAndCapabilitySamples() {
        // 0xBE1FA813 -> bits: 01,03,04,05,06,07,0C,0D,0E,0F,10,11,13,15,1C,1F,20
        val pids = ElmParsers.parseSupportedPidBitmask("0100", "4100BE1FA813")
        assertTrue(pids.contains("0101"))
        assertTrue(pids.contains("0105"))
        assertTrue(pids.contains("010C"))
        assertTrue(pids.contains("010D"))
        assertTrue(pids.contains("010F"))
        assertTrue(pids.contains("0111"))
        assertTrue(pids.contains("0120"))
        assertFalse(pids.contains("0102"))

        // Multi-ECU union
        val multi = ElmParsers.parseSupportedPidBitmask("0120", "412080000001\n412000020000")
        assertEquals(listOf("0121", "012F", "0140"), multi)

        // Live sample formatting
        assertEquals("MIL OFF (0 DTC)", ElmParsers.formatCapabilityPidSample("0101", "410100076500"))
        assertEquals("MIL ON (2 DTC)", ElmParsers.formatCapabilityPidSample("0101", "410182076500"))
        assertEquals("38°C", ElmParsers.formatCapabilityPidSample("010F", "410F4E"))
        assertEquals("13.85V", ElmParsers.formatCapabilityPidSample("0142", "4142361A"))
        assertEquals("75%", ElmParsers.formatCapabilityPidSample("012F", "412FBF"))
        assertEquals("20%", ElmParsers.formatCapabilityPidSample("0149", "414933"))

        assertEquals("OK", ElmParsers.classifyActiveProbeResponse("6101FFFF"))
        assertEquals("ALIVE_NRC", ElmParsers.classifyActiveProbeResponse("7F 21 12"))
        assertEquals("NONE", ElmParsers.classifyActiveProbeResponse("NO DATA"))
        assertEquals("NONE", ElmParsers.classifyActiveProbeResponse("?"))
    }
}
