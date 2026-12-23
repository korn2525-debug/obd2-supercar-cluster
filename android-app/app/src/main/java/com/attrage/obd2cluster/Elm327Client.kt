package com.attrage.obd2cluster

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothSocket
import org.json.JSONArray
import org.json.JSONObject
import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.InetSocketAddress
import java.net.Socket
import java.util.Locale
import java.util.UUID
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import java.util.concurrent.atomic.AtomicReference

/**
 * ELM327 transport & OBD-II protocol client supporting Bluetooth Classic SPP
 * (with AC8227L insecure/reflection fallback) and Wi-Fi TCP sockets.
 */
class Elm327Client(
    private val bluetoothAdapter: BluetoothAdapter?,
    private val listener: Listener
) {
    interface Listener {
        fun onTelemetry(data: JSONObject)
        fun onStatus(status: JSONObject)
        fun onDtcResult(result: JSONObject)
        fun onCanFrames(frames: JSONArray)
        fun onVehicleInfo(info: JSONObject)
        fun onFreezeFrame(info: JSONObject)
        fun onCanSnapshot(tag: String, frames: JSONArray)
    }

    private val sessionGen = AtomicLong(0L)
    private val pendingDtcAction = AtomicReference<String?>(null)
    private val pendingVinRequest = AtomicBoolean(false)
    private val pendingSnapshotTag = AtomicReference<String?>(null)
    private val snifferActive = AtomicBoolean(false)
    private val snifferFilter = AtomicReference("")
    private val pollingMode = AtomicReference("normal")
    private val pollingDirty = AtomicBoolean(false)

    @Volatile private var canDecodeEnabled = false
    @Volatile private var canTurnId = ""
    @Volatile private var canTurnByte = 1
    @Volatile private var canLeftMask = 0x01
    @Volatile private var canRightMask = 0x02
    @Volatile private var canGearId = ""
    @Volatile private var canGearByte = 0
    @Volatile private var canBrakeId = ""
    @Volatile private var canBrakeByte = 2
    @Volatile private var canBrakeMask = 0x04

    @Volatile
    private var activeCloseable: Closeable? = null

    @Volatile
    private var workerThread: Thread? = null

    fun connectBluetooth(address: String) {
        val cleanAddr = address.trim()
        if (cleanAddr.isEmpty()) {
            emitStatus("error", "ไม่ได้ระบุที่อยู่ Bluetooth", "กรุณาเลือกอุปกรณ์ ELM327")
            return
        }
        val gen = startNewSession()
        workerThread = Thread({
            runBluetoothSession(gen, cleanAddr)
        }, "OBD-BT-Worker").apply { start() }
    }

    fun connectWifi(host: String, port: Int) {
        val cleanHost = host.trim().ifEmpty { "192.168.0.10" }
        val cleanPort = port.coerceIn(1, 65535)
        val gen = startNewSession()
        workerThread = Thread({
            runWifiSession(gen, cleanHost, cleanPort)
        }, "OBD-WiFi-Worker").apply { start() }
    }

    fun requestReadDtc() {
        pendingDtcAction.set("READ")
    }

    fun requestClearDtc() {
        pendingDtcAction.set("CLEAR")
    }

    fun requestFreezeFrame() {
        pendingDtcAction.set("FREEZE")
    }

    fun requestVin() {
        pendingVinRequest.set(true)
    }

    fun captureCanSnapshot(tag: String) {
        pendingSnapshotTag.set(tag.trim().ifEmpty { "snap" })
    }

    fun setPollingMode(mode: String) {
        val norm = when (mode.lowercase(Locale.US)) {
            "fast" -> "fast"
            "eco" -> "eco"
            else -> "normal"
        }
        if (pollingMode.getAndSet(norm) != norm) {
            pollingDirty.set(true)
        }
    }

    fun setCanMapConfig(jsonStr: String) {
        try {
            val obj = JSONObject(jsonStr)
            canDecodeEnabled = obj.optBoolean("enabled", false)
            canTurnId = obj.optString("turnId", "").trim().uppercase(Locale.US).replace(Regex("[^0-9A-F]"), "")
            canTurnByte = obj.optInt("turnByte", 1).coerceIn(0, 7)
            canLeftMask = obj.optString("leftMask", "01").toIntOrNull(16) ?: 0x01
            canRightMask = obj.optString("rightMask", "02").toIntOrNull(16) ?: 0x02
            canGearId = obj.optString("gearId", "").trim().uppercase(Locale.US).replace(Regex("[^0-9A-F]"), "")
            canGearByte = obj.optInt("gearByte", 0).coerceIn(0, 7)
            canBrakeId = obj.optString("brakeId", "").trim().uppercase(Locale.US).replace(Regex("[^0-9A-F]"), "")
            canBrakeByte = obj.optInt("brakeByte", 2).coerceIn(0, 7)
            canBrakeMask = obj.optString("brakeMask", "04").toIntOrNull(16) ?: 0x04
        } catch (_: Exception) {
        }
    }

    fun startCanSniffer(filterId: String) {
        val clean = filterId.trim().uppercase(Locale.US).replace(Regex("[^0-9A-F]"), "")
        snifferFilter.set(clean)
        snifferActive.set(true)
    }

    fun stopCanSniffer() {
        snifferActive.set(false)
    }

    fun disconnect() {
        sessionGen.incrementAndGet()
        snifferActive.set(false)
        pendingDtcAction.set(null)
        closeQuietly(activeCloseable)
        activeCloseable = null
        workerThread?.interrupt()
        workerThread = null
        emitStatus("disconnected", "ตัดการเชื่อมต่อแล้ว", "พร้อมเชื่อมต่อใหม่หรือสลับโหมดจำลอง")
    }

    private fun startNewSession(): Long {
        val next = sessionGen.incrementAndGet()
        snifferActive.set(false)
        pendingDtcAction.set(null)
        closeQuietly(activeCloseable)
        activeCloseable = null
        workerThread?.interrupt()
        return next
    }

    @SuppressLint("MissingPermission")
    private fun runBluetoothSession(gen: Long, address: String) {
        val adapter = bluetoothAdapter
        if (adapter == null) {
            emitStatus("error", "อุปกรณ์ไม่มี Bluetooth", "ลองใช้หัวอ่านแบบ Wi-Fi หรือ USB")
            return
        }
        if (!adapter.isEnabled) {
            emitStatus("error", "Bluetooth ปิดอยู่", "กรุณาเปิด Bluetooth ในการตั้งค่าจอรถ")
            return
        }

        val device: BluetoothDevice = try {
            adapter.getRemoteDevice(address)
        } catch (e: IllegalArgumentException) {
            emitStatus("error", "MAC Address ไม่ถูกต้อง", address)
            return
        }

        val deviceLabel = try {
            device.name ?: address
        } catch (_: SecurityException) {
            address
        }

        while (sessionGen.get() == gen) {
            var socket: BluetoothSocket? = null
            try {
                emitStatus("connecting", "กำลังเชื่อมต่อ $deviceLabel...", "ลองจับสัญญาณ Bluetooth SPP")
                try {
                    adapter.cancelDiscovery()
                } catch (_: SecurityException) {
                }

                socket = openBluetoothSocketWithFallback(device)
                activeCloseable = socket
                runElmPollingLoop(
                    gen = gen,
                    input = socket.inputStream,
                    output = socket.outputStream,
                    deviceLabel = deviceLabel
                )
            } catch (e: SecurityException) {
                emitStatus("error", "ไม่มีสิทธิ์ใช้งาน Bluetooth", "กรุณาอนุญาตสิทธิ์ Bluetooth ในระบบ")
                return
            } catch (e: Exception) {
                if (sessionGen.get() != gen) return
                emitStatus(
                    "disconnected",
                    "เชื่อมต่อ $deviceLabel ไม่สำเร็จ",
                    "กำลังลองเชื่อมต่อใหม่ใน 3 วินาที (${e.message ?: "BT Error"})"
                )
            } finally {
                closeQuietly(socket)
                if (activeCloseable === socket) activeCloseable = null
            }

            if (!sleepInterruptibly(gen, 3000L)) return
        }
    }

    @SuppressLint("MissingPermission")
    private fun openBluetoothSocketWithFallback(device: BluetoothDevice): BluetoothSocket {
        // 1) Standard secure RFCOMM SPP
        try {
            val s = device.createRfcommSocketToServiceRecord(SPP_UUID)
            s.connect()
            return s
        } catch (firstErr: IOException) {
            // 2) Insecure RFCOMM (helps on many AC8227L head units and blue mini clones)
            try {
                val s = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID)
                s.connect()
                return s
            } catch (secondErr: IOException) {
                // 3) Reflection channel 1 fallback for stubborn MTK/AC8227L stacks
                try {
                    val method = device.javaClass.getMethod("createRfcommSocket", Int::class.javaPrimitiveType)
                    val s = method.invoke(device, 1) as BluetoothSocket
                    s.connect()
                    return s
                } catch (thirdErr: Exception) {
                    throw IOException("BT connect failed (${thirdErr.message ?: firstErr.message})")
                }
            }
        }
    }

    private fun runWifiSession(gen: Long, host: String, port: Int) {
        val label = "Wi-Fi $host:$port"
        while (sessionGen.get() == gen) {
            var socket: Socket? = null
            try {
                emitStatus("connecting", "กำลังเชื่อมต่อ $label...", "เชื่อมต่อ ELM327 TCP Socket")
                socket = Socket()
                socket.soTimeout = 2500
                socket.connect(InetSocketAddress(host, port), 4000)
                activeCloseable = socket
                runElmPollingLoop(
                    gen = gen,
                    input = socket.getInputStream(),
                    output = socket.getOutputStream(),
                    deviceLabel = label
                )
            } catch (e: Exception) {
                if (sessionGen.get() != gen) return
                emitStatus(
                    "disconnected",
                    "เชื่อมต่อ $label ไม่สำเร็จ",
                    "ลองเชื่อมต่อใหม่ใน 3 วินาที (${e.message ?: "TCP Error"})"
                )
            } finally {
                closeQuietly(socket)
                if (activeCloseable === socket) activeCloseable = null
            }

            if (!sleepInterruptibly(gen, 3000L)) return
        }
    }

    private fun runElmPollingLoop(
        gen: Long,
        input: InputStream,
        output: OutputStream,
        deviceLabel: String
    ) {
        sendCommand(input, output, "ATZ", 1600L)
        sleepInterruptibly(gen, 250L)
        sendCommand(input, output, "ATE0", 700L)
        sendCommand(input, output, "ATL0", 700L)
        sendCommand(input, output, "ATS0", 700L)
        sendCommand(input, output, "ATH0", 700L)
        applyPollingTiming(input, output, pollingMode.get())
        pollingDirty.set(false)
        sendCommand(input, output, "ATSP0", 900L)
        val protoResp = sendCommand(input, output, "ATDP", 800L)
        val protocol = protoResp.replace("AUTO,", "").trim().ifEmpty { "AUTO OBD-II" }

        val bootVin = readVinString(input, output)
        listener.onVehicleInfo(JSONObject().apply {
            put("vin", bootVin)
            put("protocol", protocol)
        })

        emitStatus("connected", "เชื่อมต่อ $deviceLabel แล้ว", "อ่านค่า OBD2 จริงเรียลไทม์", protocol = protocol)

        var cycle = 0
        var framesInWindow = 0
        var windowStartMs = System.currentTimeMillis()
        var currentHz = ""
        val missCounts = HashMap<String, Int>()

        while (sessionGen.get() == gen && !Thread.currentThread().isInterrupted) {
            if (snifferActive.get()) {
                runCanSnifferLoop(gen, input, output, deviceLabel, protocol)
                windowStartMs = System.currentTimeMillis()
                framesInWindow = 0
                continue
            }

            val snapTag = pendingSnapshotTag.getAndSet(null)
            if (snapTag != null) {
                val snapFrames = captureSnapshotBurst(gen, input, output, 1600L)
                listener.onCanSnapshot(snapTag, snapFrames)
            }

            if (pollingDirty.getAndSet(false)) {
                applyPollingTiming(input, output, pollingMode.get())
            }

            if (pendingVinRequest.getAndSet(false)) {
                val vin = readVinString(input, output)
                listener.onVehicleInfo(JSONObject().apply {
                    put("vin", vin)
                    put("protocol", protocol)
                })
            }

            val dtcAction = pendingDtcAction.getAndSet(null)
            if (dtcAction == "READ") {
                val rawDtc = sendCommand(input, output, "03", 2500L)
                val codes = parseDtcCodes(rawDtc)
                val res = JSONObject().apply {
                    put("ok", true)
                    put("codes", JSONArray(codes))
                    put("raw", rawDtc)
                }
                listener.onDtcResult(res)
            } else if (dtcAction == "CLEAR") {
                val rawClr = sendCommand(input, output, "04", 2500L)
                val ok = rawClr.contains("44") || !rawClr.contains("ERROR", ignoreCase = true)
                val res = JSONObject().apply {
                    put("ok", ok)
                    put("cleared", ok)
                    if (!ok) put("message", "ECU ไม่ตอบรับคำสั่งลบโค้ด ($rawClr)")
                }
                listener.onDtcResult(res)
            } else if (dtcAction == "FREEZE") {
                listener.onFreezeFrame(readFreezeFrame(input, output))
            }

            val payload = JSONObject()
            parsePidInto("010C", sendCommand(input, output, "010C", 850L), payload)
            parsePidInto("010D", sendCommand(input, output, "010D", 850L), payload)
            pollOptionalPid("0111", input, output, payload, missCounts)
            pollOptionalPid("0104", input, output, payload, missCounts)

            if (cycle % 5 == 0) {
                parsePidInto("0105", sendCommand(input, output, "0105", 850L), payload)
                parseVoltInto(sendCommand(input, output, "ATRV", 850L), payload)
                pollOptionalPid("0106", input, output, payload, missCounts)
                pollOptionalPid("0107", input, output, payload, missCounts)
                pollOptionalPid("010B", input, output, payload, missCounts)
            }

            if (canDecodeEnabled && canTurnId.isNotEmpty() && cycle % 4 == 0) {
                peekCanSignals(input, output, canTurnId, payload)
            }
            if (canDecodeEnabled && canBrakeId.isNotEmpty() && canBrakeId != canTurnId && cycle % 4 == 2) {
                peekCanSignals(input, output, canBrakeId, payload)
            }
            cycle++

            if (payload.length() > 0) {
                listener.onTelemetry(payload)
                framesInWindow++
            }

            val now = System.currentTimeMillis()
            if (now - windowStartMs >= 2000L) {
                val sec = (now - windowStartMs) / 1000.0
                val hz = framesInWindow / sec
                currentHz = String.format(Locale.US, "%.1f", hz)
                framesInWindow = 0
                windowStartMs = now
                emitStatus("connected", "เชื่อมต่อ $deviceLabel แล้ว", "อ่านค่า OBD2 จริงเรียลไทม์", protocol = protocol, hz = currentHz)
            }
        }
    }

    private fun runCanSnifferLoop(
        gen: Long,
        input: InputStream,
        output: OutputStream,
        deviceLabel: String,
        protocol: String
    ) {
        val filter = snifferFilter.get()
        emitStatus("connected", "กำลังสแกน CAN Bus ($deviceLabel)", "โหมด ATMA Filter: ${filter.ifEmpty { "ALL" }}", protocol = protocol)

        sendCommand(input, output, "ATH1", 600L)
        sendCommand(input, output, "ATS1", 600L)
        if (filter.length == 3 || filter.length == 8) {
            sendCommand(input, output, "ATCRA $filter", 600L)
        }

        while (input.available() > 0) input.read()
        output.write("ATMA\r".toByteArray(Charsets.US_ASCII))
        output.flush()

        val lineBuf = StringBuilder()
        val byteBuf = ByteArray(512)
        var batch = JSONArray()
        var lastEmitMs = System.currentTimeMillis()

        while (sessionGen.get() == gen && snifferActive.get() && !Thread.currentThread().isInterrupted) {
            val avail = input.available()
            if (avail > 0) {
                val n = input.read(byteBuf, 0, minOf(avail, byteBuf.size))
                if (n < 0) throw IOException("Stream closed")
                val chunk = String(byteBuf, 0, n, Charsets.US_ASCII)
                for (ch in chunk) {
                    if (ch == '\r' || ch == '\n' || ch == '>') {
                        val line = lineBuf.toString().trim()
                        lineBuf.setLength(0)
                        if (line.contains("BUFFER FULL", ignoreCase = true) || line.contains("STOPPED", ignoreCase = true)) {
                            batch.put("[!] $line — restarting ATMA")
                            output.write("\r".toByteArray(Charsets.US_ASCII))
                            output.flush()
                            if (!sleepInterruptibly(gen, 60L)) break
                            while (input.available() > 0) input.read()
                            output.write("ATMA\r".toByteArray(Charsets.US_ASCII))
                            output.flush()
                        } else if (line.isNotEmpty() && line != "ATMA" && line != "OK") {
                            if (filter.isEmpty() || line.uppercase(Locale.US).startsWith(filter)) {
                                batch.put(line)
                            }
                        }
                    } else {
                        lineBuf.append(ch)
                    }
                }
            } else {
                if (!sleepInterruptibly(gen, 20L)) break
            }

            val now = System.currentTimeMillis()
            if (batch.length() >= 12 || (batch.length() > 0 && now - lastEmitMs >= 160L)) {
                listener.onCanFrames(batch)
                batch = JSONArray()
                lastEmitMs = now
            }
        }

        if (batch.length() > 0) {
            listener.onCanFrames(batch)
        }

        // Exit monitor mode cleanly and restore compact OBD-II polling format
        try {
            output.write("\r".toByteArray(Charsets.US_ASCII))
            output.flush()
            Thread.sleep(60L)
            sendCommand(input, output, "ATPC", 400L)
            if (filter.length == 3 || filter.length == 8) {
                sendCommand(input, output, "ATCRA", 400L)
            }
            sendCommand(input, output, "ATH0", 500L)
            sendCommand(input, output, "ATS0", 500L)
            sendCommand(input, output, "ATL0", 500L)
            emitStatus("connected", "เชื่อมต่อ $deviceLabel แล้ว", "อ่านค่า OBD2 จริงเรียลไทม์", protocol = protocol)
        } catch (_: Exception) {
        }
    }

    private fun sendCommand(input: InputStream, output: OutputStream, cmd: String, timeoutMs: Long): String {
        // Drain any stale buffered bytes before sending command
        while (input.available() > 0) {
            input.read()
        }
        output.write((cmd + "\r").toByteArray(Charsets.US_ASCII))
        output.flush()

        val sb = StringBuilder()
        val buf = ByteArray(256)
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            val avail = input.available()
            if (avail > 0) {
                val n = input.read(buf, 0, minOf(avail, buf.size))
                if (n < 0) throw IOException("Stream closed")
                val chunk = String(buf, 0, n, Charsets.US_ASCII)
                sb.append(chunk)
                if (sb.indexOf(">") >= 0) break
            } else {
                try {
                    Thread.sleep(15L)
                } catch (e: InterruptedException) {
                    throw IOException("Interrupted")
                }
            }
        }
        return sb.toString()
            .replace(">", "")
            .replace("\r", "\n")
            .trim()
    }

    private fun parsePidInto(pid: String, raw: String, out: JSONObject) {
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
                    if (a != null && b != null) out.put("rpm", ((a * 256) + b) / 4.0)
                }
                "010D" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out.put("speed", a)
                }
                "0105" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out.put("ect", a - 40)
                }
                "0104" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out.put("load", (a * 100.0) / 255.0)
                }
                "0111" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out.put("tps", (a * 100.0) / 255.0)
                }
                "0106" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out.put("stft", ((a - 128) * 100.0) / 128.0)
                }
                "0107" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out.put("ltft", ((a - 128) * 100.0) / 128.0)
                }
                "010B" -> if (data.length >= 2) {
                    val a = data.substring(0, 2).toIntOrNull(16)
                    if (a != null) out.put("mapKpa", a)
                }
            }
        }
    }

    private fun applyPollingTiming(input: InputStream, output: OutputStream, mode: String) {
        when (mode) {
            "fast" -> {
                sendCommand(input, output, "ATAT2", 450L)
                sendCommand(input, output, "ATST 10", 450L)
            }
            "eco" -> {
                sendCommand(input, output, "ATAT0", 450L)
                sendCommand(input, output, "ATST 64", 450L)
            }
            else -> {
                sendCommand(input, output, "ATAT1", 450L)
                sendCommand(input, output, "ATST 32", 450L)
            }
        }
    }

    private fun pollOptionalPid(
        pid: String,
        input: InputStream,
        output: OutputStream,
        out: JSONObject,
        missCounts: HashMap<String, Int>
    ) {
        val misses = missCounts[pid] ?: 0
        if (misses >= 4) return
        val raw = sendCommand(input, output, pid, 800L)
        val before = out.length()
        parsePidInto(pid, raw, out)
        if (out.length() > before) {
            missCounts[pid] = 0
        } else if (raw.contains("NO DATA", ignoreCase = true) || raw.contains("?")) {
            missCounts[pid] = misses + 1
        }
    }

    private fun readVinString(input: InputStream, output: OutputStream): String {
        return try {
            val raw = sendCommand(input, output, "0902", 2000L)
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
            if (vin.length >= 11) vin else ""
        } catch (_: Exception) {
            ""
        }
    }

    private fun readFreezeFrame(input: InputStream, output: OutputStream): JSONObject {
        val res = JSONObject()
        return try {
            val rawDtc = sendCommand(input, output, "020200", 1200L)
            val dtcHex = rawDtc.uppercase(Locale.US).replace(Regex("[^0-9A-F]"), "")
            val dtcIdx = dtcHex.indexOf("420200")
            var dtcCode = "NONE"
            if (dtcIdx >= 0 && dtcIdx + 10 <= dtcHex.length) {
                val word = dtcHex.substring(dtcIdx + 6, dtcIdx + 10)
                if (word != "0000") {
                    val b1 = word.substring(0, 2).toIntOrNull(16) ?: 0
                    val b2 = word.substring(2, 4).toIntOrNull(16) ?: 0
                    val prefix = when ((b1 shr 6) and 0x03) { 0 -> 'P'; 1 -> 'C'; 2 -> 'B'; else -> 'U' }
                    val d1 = (b1 shr 4) and 0x03
                    val d2 = (b1 and 0x0F).toString(16).uppercase(Locale.US)
                    dtcCode = "$prefix$d1$d2${String.format(Locale.US, "%02X", b2)}"
                }
            }
            res.put("ok", true)
            res.put("dtc", dtcCode)
            parsePidInto("0105", sendCommand(input, output, "020500", 900L).replace("420500", "4105"), res)
            parsePidInto("010C", sendCommand(input, output, "020C00", 900L).replace("420C00", "410C"), res)
            parsePidInto("010D", sendCommand(input, output, "020D00", 900L).replace("420D00", "410D"), res)
            parsePidInto("0104", sendCommand(input, output, "020400", 900L).replace("420400", "4104"), res)
            res
        } catch (e: Exception) {
            res.put("ok", false)
            res.put("message", e.message ?: "Freeze Frame error")
            res
        }
    }

    private fun peekCanSignals(input: InputStream, output: OutputStream, targetId: String, payload: JSONObject) {
        try {
            sendCommand(input, output, "ATH1", 350L)
            sendCommand(input, output, "ATS1", 350L)
            if (targetId.length == 3 || targetId.length == 8) {
                sendCommand(input, output, "ATCRA $targetId", 350L)
            }
            while (input.available() > 0) input.read()
            output.write("ATMA\r".toByteArray(Charsets.US_ASCII))
            output.flush()

            val sb = StringBuilder()
            val buf = ByteArray(256)
            val deadline = System.currentTimeMillis() + 75L
            var matchedLine: String? = null
            while (System.currentTimeMillis() < deadline) {
                val avail = input.available()
                if (avail > 0) {
                    val n = input.read(buf, 0, minOf(avail, buf.size))
                    if (n <= 0) break
                    sb.append(String(buf, 0, n, Charsets.US_ASCII))
                    val lines = sb.toString().split('\r', '\n')
                    for (ln in lines) {
                        val trimmed = ln.trim().uppercase(Locale.US)
                        if (trimmed.startsWith(targetId) && trimmed.length > targetId.length + 2) {
                            matchedLine = trimmed
                            break
                        }
                    }
                    if (matchedLine != null) break
                } else {
                    Thread.sleep(10L)
                }
            }
            output.write("\r".toByteArray(Charsets.US_ASCII))
            output.flush()
            Thread.sleep(35L)
            sendCommand(input, output, "ATPC", 300L)
            sendCommand(input, output, "ATCRA", 300L)
            sendCommand(input, output, "ATH0", 300L)
            sendCommand(input, output, "ATS0", 300L)

            if (matchedLine != null) {
                val tokens = matchedLine.split(Regex("\\s+")).filter { it.isNotEmpty() }
                if (targetId == canTurnId && tokens.size > 1 + canTurnByte) {
                    val bVal = tokens[1 + canTurnByte].toIntOrNull(16)
                    if (bVal != null) {
                        val lOn = (bVal and canLeftMask) != 0
                        val rOn = (bVal and canRightMask) != 0
                        payload.put("turnLeft", lOn)
                        payload.put("turnRight", rOn)
                        payload.put("hazard", lOn && rOn)
                    }
                }
                if (targetId == canBrakeId && tokens.size > 1 + canBrakeByte) {
                    val bVal = tokens[1 + canBrakeByte].toIntOrNull(16)
                    if (bVal != null) {
                        payload.put("handbrake", (bVal and canBrakeMask) != 0)
                    }
                }
            }
        } catch (_: Exception) {
        }
    }

    private fun captureSnapshotBurst(
        gen: Long,
        input: InputStream,
        output: OutputStream,
        durationMs: Long
    ): JSONArray {
        val frames = JSONArray()
        try {
            sendCommand(input, output, "ATH1", 400L)
            sendCommand(input, output, "ATS1", 400L)
            while (input.available() > 0) input.read()
            output.write("ATMA\r".toByteArray(Charsets.US_ASCII))
            output.flush()

            val sb = StringBuilder()
            val buf = ByteArray(512)
            val deadline = System.currentTimeMillis() + durationMs
            while (sessionGen.get() == gen && System.currentTimeMillis() < deadline && !Thread.currentThread().isInterrupted) {
                val avail = input.available()
                if (avail > 0) {
                    val n = input.read(buf, 0, minOf(avail, buf.size))
                    if (n <= 0) break
                    val chunk = String(buf, 0, n, Charsets.US_ASCII)
                    for (ch in chunk) {
                        if (ch == '\r' || ch == '\n' || ch == '>') {
                            val ln = sb.toString().trim().uppercase(Locale.US)
                            sb.setLength(0)
                            if (ln.isNotEmpty() && ln != "ATMA" && ln != "OK" &&
                                !ln.contains("BUFFER FULL") && !ln.contains("STOPPED")
                            ) {
                                frames.put(ln)
                            }
                        } else {
                            sb.append(ch)
                        }
                    }
                } else {
                    Thread.sleep(15L)
                }
            }
            output.write("\r".toByteArray(Charsets.US_ASCII))
            output.flush()
            Thread.sleep(45L)
            sendCommand(input, output, "ATPC", 350L)
            sendCommand(input, output, "ATH0", 350L)
            sendCommand(input, output, "ATS0", 350L)
            sendCommand(input, output, "ATL0", 350L)
        } catch (_: Exception) {
        }
        return frames
    }

    private fun parseVoltInto(raw: String, out: JSONObject) {
        val match = Regex("""(\d{1,2}\.\d+)\s*V?""", RegexOption.IGNORE_CASE).find(raw) ?: return
        val v = match.groupValues[1].toDoubleOrNull() ?: return
        if (v in 6.0..18.0) out.put("volt", v)
    }

    private fun parseDtcCodes(raw: String): List<String> {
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

    private fun emitStatus(
        state: String,
        title: String,
        message: String,
        protocol: String = "",
        hz: String = ""
    ) {
        val obj = JSONObject().apply {
            put("state", state)
            put("title", title)
            put("message", message)
            if (protocol.isNotEmpty()) put("protocol", protocol)
            if (hz.isNotEmpty()) put("hz", hz)
        }
        listener.onStatus(obj)
    }

    private fun sleepInterruptibly(gen: Long, ms: Long): Boolean {
        return try {
            Thread.sleep(ms)
            sessionGen.get() == gen
        } catch (_: InterruptedException) {
            false
        }
    }

    private fun closeQuietly(c: Closeable?) {
        try {
            c?.close()
        } catch (_: Exception) {
        }
    }

    companion object {
        private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    }
}
