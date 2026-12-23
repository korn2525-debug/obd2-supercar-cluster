package com.attrage.obd2cluster

import org.json.JSONObject
import java.util.Locale

data class CanDecodeConfig(
    val enabled: Boolean = false,
    val turnId: String = "",
    val turnByte: Int = 1,
    val leftMask: Int = 0x01,
    val rightMask: Int = 0x02,
    val gearId: String = "",
    val gearByte: Int = 0,
    val brakeId: String = "",
    val brakeByte: Int = 2,
    val brakeMask: Int = 0x04
)

data class DecodedCanResult(
    val turnLeft: Boolean? = null,
    val turnRight: Boolean? = null,
    val hazard: Boolean? = null,
    val handbrake: Boolean? = null,
    val canGearHex: String? = null
)

/**
 * Pure-Kotlin OBD-II, VIN, DTC, and CAN frame parsers (unit-testable on JVM).
 */
object ElmParsers {

    fun parsePidValues(pid: String, raw: String): Map<String, Any> {
        val out = LinkedHashMap<String, Any>()
        val hexOnly = raw.uppercase(Locale.US).replace(Regex("[^0-9A-F\n]"), "")
        val lines = hexOnly.split('\n').filter { it.isNotEmpty() }
        val expectedHeader = "41" + pid.substring(2)
        for (line in lines) {
            val idx = line.indexOf(expectedHeader)
            if (idx < 0) continue
            val data = line.substring(idx + expectedHeader.length)
            when (pid) {
                "010C" -> if (data.length >= 4) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    val b = data.substring(2, 4).toIntOrNull(16)
                    if (a != null && b != null) out["rpm"] = ((a * 256) + b) / 4.0
                }
                "010D" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out["speed"] = a
                }
                "0105" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out["ect"] = a - 40
                }
                "0104" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out["load"] = (a * 100.0) / 255.0
                }
                "0111" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out["tps"] = (a * 100.0) / 255.0
                }
                "0106" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out["stft"] = ((a - 128) * 100.0) / 128.0
                }
                "0107" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out["ltft"] = ((a - 128) * 100.0) / 128.0
                }
                "010B" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out["mapKpa"] = a
                }
            }
        }
        return out
    }

    fun parseVoltValue(raw: String): Double? {
        val match = Regex("""(\d{1,2}\.\d+)\s*V?""", RegexOption.IGNORE_CASE).find(raw) ?: return null
        val v = match.groupValues[1].toDoubleOrNull() ?: return null
        return if (v in 6.0..18.0) v else null
    }

    fun parseDtcCodes(raw: String): List<String> {
        val codes = LinkedHashSet<String>()
        val hexOnly = raw.uppercase(Locale.US).replace(Regex("[^0-9A-F\n]"), "")
        val lines = hexOnly.split('\n').filter { it.isNotEmpty() }
        for (line in lines) {
            val idx = line.indexOf("43")
            if (idx < 0) continue
            var data = line.substring(idx + 2)
            // CAN (ISO 15765) prefixes 43 with a 1-byte DTC count (leaving 2 + 4*N hex chars)
            if (data.length >= 6 && data.length % 4 == 2) {
                data = data.substring(2)
            }
            var pos = 0
            while (pos + 4 <= data.length) {
                val word = data.substring(pos, pos + 4)
                pos += 4
                if (word == "0000") continue
                val b1 = word.substring(0, 2).toIntOrNull(16) ?: continue
                val b2 = word.substring(2, 4).toIntOrNull(16) ?: continue
                val prefix = when ((b1 shr 6) and 0x03) {
                    0 -> 'P'
                    1 -> 'C'
                    2 -> 'B'
                    else -> 'U'
                }
                val d1 = (b1 shr 4) and 0x03
                val d2 = (b1 and 0x0F).toString(16).uppercase(Locale.US)
                val d34 = String.format(Locale.US, "%02X", b2)
                codes.add("$prefix$d1$d2$d34")
            }
        }
        return codes.toList()
    }

    fun parseVinString(raw: String): String {
        if (raw.contains("NO DATA", ignoreCase = true) || raw.contains("ERROR", ignoreCase = true)) return ""
        val clean = raw.uppercase(Locale.US)
            .replace(Regex("""\b\d+:"""), " ")
            .replace(Regex("[^0-9A-F]"), "")
        val idx = clean.indexOf("4902")
        if (idx < 0) return ""
        var data = clean.substring(idx + 4)
        if (data.startsWith("01")) data = data.substring(2)
        val sb = StringBuilder()
        var p = 0
        while (p + 2 <= data.length && sb.length < 17) {
            val b = data.substring(p, p + 2).toIntOrNull(16) ?: break
            p += 2
            if (b in 0x30..0x39 || b in 0x41..0x5A) {
                sb.append(b.toChar())
            }
        }
        val vin = sb.toString()
        return if (vin.length >= 11) vin else ""
    }

    fun decodeCanFrame(line: String, cfg: CanDecodeConfig): DecodedCanResult? {
        val tokens = line.trim().uppercase(Locale.US).split(Regex("\\s+")).filter { it.isNotEmpty() }
        if (tokens.size < 2) return null
        val frameId = tokens[0]
        var tLeft: Boolean? = null
        var tRight: Boolean? = null
        var haz: Boolean? = null
        var hBrake: Boolean? = null
        var gearHex: String? = null
        var matched = false

        if (cfg.turnId.isNotEmpty() && frameId == cfg.turnId && tokens.size > 1 + cfg.turnByte) {
            val bVal = tokens[1 + cfg.turnByte].toIntOrNull(16)
            if (bVal != null) {
                val lOn = (bVal and cfg.leftMask) != 0
                val rOn = (bVal and cfg.rightMask) != 0
                tLeft = lOn
                tRight = rOn
                haz = lOn && rOn
                matched = true
            }
        }
        if (cfg.brakeId.isNotEmpty() && frameId == cfg.brakeId && tokens.size > 1 + cfg.brakeByte) {
            val bVal = tokens[1 + cfg.brakeByte].toIntOrNull(16)
            if (bVal != null) {
                hBrake = (bVal and cfg.brakeMask) != 0
                matched = true
            }
        }
        if (cfg.gearId.isNotEmpty() && frameId == cfg.gearId && tokens.size > 1 + cfg.gearByte) {
            gearHex = tokens[1 + cfg.gearByte]
            matched = true
        }
        return if (matched) DecodedCanResult(tLeft, tRight, haz, hBrake, gearHex) else null
    }

    fun parseCanConfig(jsonStr: String): CanDecodeConfig {
        val obj = JSONObject(jsonStr)
        val cleanHex = { s: String -> s.trim().uppercase(Locale.US).replace(Regex("[^0-9A-F]"), "") }
        return CanDecodeConfig(
            enabled = obj.optBoolean("enabled", false),
            turnId = cleanHex(obj.optString("turnId", "")),
            turnByte = obj.optInt("turnByte", 1).coerceIn(0, 7),
            leftMask = cleanHex(obj.optString("leftMask", "01")).toIntOrNull(16) ?: 0x01,
            rightMask = cleanHex(obj.optString("rightMask", "02")).toIntOrNull(16) ?: 0x02,
            gearId = cleanHex(obj.optString("gearId", "")),
            gearByte = obj.optInt("gearByte", 0).coerceIn(0, 7),
            brakeId = cleanHex(obj.optString("brakeId", "")),
            brakeByte = obj.optInt("brakeByte", 2).coerceIn(0, 7),
            brakeMask = cleanHex(obj.optString("brakeMask", "04")).toIntOrNull(16) ?: 0x04
        )
    }

    private val OBD_NAME_HINTS = listOf(
        "OBD", "ELM", "VGATE", "V-LINK", "VLINK", "KONNWEI", "VEEPEAK", "TONWON", "CARISTA", "IOSCAR"
    )

    private val AC8227L_HINTS = listOf(
        "8227", "AC8227", "MT8127", "YT921", "XYAUTO", "ALPS", "FULL_8227", "TS10", "TS7"
    )

    fun isObdDeviceHint(name: String?): Boolean {
        val upper = (name ?: "").uppercase(Locale.US)
        return OBD_NAME_HINTS.any { upper.contains(it) }
    }

    fun isAc8227lHardware(vararg props: String?): Boolean {
        val combined = props.filterNotNull().joinToString(" ").uppercase(Locale.US)
        return AC8227L_HINTS.any { combined.contains(it) }
    }

    fun shouldUseSoftwareRender(
        mode: String?,
        isAc8227: Boolean,
        webviewMajor: Int,
        rendererCrashed: Boolean
    ): Boolean {
        return when (mode?.lowercase(Locale.US)) {
            "sw" -> true
            "hw" -> false
            else -> isAc8227 || (webviewMajor in 1..95) || rendererCrashed
        }
    }

    fun shouldAutoStartOverlayOnHome(
        mode: String?,
        isObdConnected: Boolean,
        hasOverlayPerm: Boolean,
        suppressed: Boolean
    ): Boolean {
        if (suppressed || !hasOverlayPerm) return false
        return when (mode?.lowercase(Locale.US)) {
            "off" -> false
            "obd" -> isObdConnected
            else -> true
        }
    }

    fun extractChromeMajorVersion(versionName: String?): Int {
        if (versionName.isNullOrBlank()) return 0
        val head = versionName.trim().substringBefore('.')
        return head.toIntOrNull() ?: 0
    }

    /**
     * Decodes OBD-II Mode 01 supported PID bitmask responses (0100, 0120, 0140, 0160, 0180).
     * Unions across multiple responding ECUs (e.g., ECM + TCM) and returns sorted "01XX" strings.
     */
    fun parseSupportedPidBitmask(basePid: String, raw: String): List<String> {
        val cleanPid = basePid.trim().uppercase(Locale.US)
        if (cleanPid.length != 4 || !cleanPid.startsWith("01")) return emptyList()
        val baseNum = cleanPid.substring(2).toIntOrNull(16) ?: return emptyList()
        val expectedHeader = "41" + cleanPid.substring(2)
        val hexOnly = raw.uppercase(Locale.US).replace(Regex("[^0-9A-F\n]"), "")
        val lines = hexOnly.split('\n').filter { it.isNotEmpty() }
        val found = LinkedHashSet<Int>()

        for (line in lines) {
            var start = 0
            while (true) {
                val idx = line.indexOf(expectedHeader, start)
                if (idx < 0) break
                val data = line.substring(idx + expectedHeader.length)
                if (data.length >= 8) {
                    val mask = data.substring(0, 8).toLongOrNull(16)
                    if (mask != null) {
                        for (bit in 0 until 32) {
                            if (((mask ushr (31 - bit)) and 1L) != 0L) {
                                found.add(baseNum + bit + 1)
                            }
                        }
                    }
                }
                start = idx + expectedHeader.length
            }
        }
        return found.sorted().map { String.format(Locale.US, "01%02X", it) }
    }

    /**
     * Formats a single-line human-readable sample for common Mode 01 PIDs in capability scans.
     */
    fun formatCapabilityPidSample(pid: String, raw: String): String {
        val cleanPid = pid.trim().uppercase(Locale.US)
        if (cleanPid.length != 4 || !cleanPid.startsWith("01")) return ""
        val expectedHeader = "41" + cleanPid.substring(2)
        val hexOnly = raw.uppercase(Locale.US).replace(Regex("[^0-9A-F\n]"), "")
        val line = hexOnly.split('\n').firstOrNull { it.contains(expectedHeader) } ?: return ""
        val data = line.substring(line.indexOf(expectedHeader) + expectedHeader.length)
        val a = if (data.length >= 2) data.substring(0, 2).toIntOrNull(16) else null
        val b = if (data.length >= 4) data.substring(2, 4).toIntOrNull(16) else null
        if (a == null) return ""

        return when (cleanPid) {
            "0101" -> {
                val mil = (a and 0x80) != 0
                val cnt = a and 0x7F
                if (mil) "MIL ON ($cnt DTC)" else "MIL OFF ($cnt DTC)"
            }
            "0104" -> String.format(Locale.US, "%.0f%%", (a * 100.0) / 255.0)
            "0105" -> "${a - 40}°C"
            "0106", "0107" -> String.format(Locale.US, "%.1f%%", ((a - 128) * 100.0) / 128.0)
            "010B" -> "$a kPa"
            "010C" -> if (b != null) "${((a * 256) + b) / 4} RPM" else ""
            "010D" -> "$a km/h"
            "010E" -> String.format(Locale.US, "%.1f°", (a / 2.0) - 64.0)
            "010F" -> "${a - 40}°C"
            "0111" -> String.format(Locale.US, "%.0f%%", (a * 100.0) / 255.0)
            "011F" -> if (b != null) "${(a * 256) + b} s" else ""
            "012F" -> String.format(Locale.US, "%.0f%%", (a * 100.0) / 255.0)
            "0133" -> "$a kPa"
            "0142" -> if (b != null) String.format(Locale.US, "%.2fV", ((a * 256) + b) / 1000.0) else ""
            "0146" -> "${a - 40}°C"
            "0149" -> String.format(Locale.US, "%.0f%%", (a * 100.0) / 255.0)
            "015C" -> "${a - 40}°C"
            else -> data.take(8)
        }
    }

    /**
     * Classifies an active UDS/Mode-21 ECU probe response:
     * - "OK" when positive response (61/62/41/50) is present
     * - "ALIVE_NRC" when ECU replied with negative response 7F (proves ECU exists on bus)
     * - "NONE" when NO DATA, ERROR, ?, or blank
     */
    fun classifyActiveProbeResponse(raw: String): String {
        val clean = raw.uppercase(Locale.US).replace(Regex("\\s+"), " ").trim()
        if (clean.isEmpty() ||
            clean.contains("NO DATA") ||
            clean.contains("ERROR") ||
            clean.contains("UNABLE") ||
            clean.contains("STOPPED") ||
            clean == "?"
        ) {
            return "NONE"
        }
        val hex = clean.replace(Regex("[^0-9A-F]"), "")
        if (hex.length < 4) return "NONE"
        if (hex.contains("7F21") || hex.contains("7F22") || hex.contains("7F10")) {
            return "ALIVE_NRC"
        }
        if (hex.startsWith("61") || hex.startsWith("62") || hex.startsWith("41") || hex.startsWith("50") ||
            hex.contains("61") || hex.contains("62")
        ) {
            return "OK"
        }
        return "ALIVE_OTHER"
    }
}
