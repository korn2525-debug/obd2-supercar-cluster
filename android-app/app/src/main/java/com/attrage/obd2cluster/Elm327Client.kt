package com.attrage.obd2cluster

import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothSocket
import android.content.Context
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
import java.util.concurrent.atomic.AtomicInteger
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
        fun onCapabilityScan(report: JSONObject)
    }

    private val sessionGen = AtomicLong(0L)
    private val disconnectCount = AtomicInteger(0)
    private val pendingDtcAction = AtomicReference<String?>(null)
    private val pendingVinRequest = AtomicBoolean(false)
    private val pendingSnapshotTag = AtomicReference<String?>(null)
    private val pendingCapabilityScan = AtomicBoolean(false)
    private val snifferActive = AtomicBoolean(false)
    private val snifferFilter = AtomicReference("")
    private val pollingMode = AtomicReference("normal")
    private val pollingDirty = AtomicBoolean(false)

    @Volatile
    private var canConfig = CanDecodeConfig()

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

    fun connectBle(address: String, context: Context) {
        val cleanAddr = address.trim()
        if (cleanAddr.isEmpty()) {
            emitStatus("error", "ไม่ได้ระบุที่อยู่ BLE", "กรุณาเลือกอุปกรณ์ ELM327 BLE")
            return
        }
        val appCtx = context.applicationContext
        val gen = startNewSession()
        workerThread = Thread({
            runBleSession(gen, cleanAddr, appCtx)
        }, "OBD-BLE-Worker").apply { start() }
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

    fun requestCapabilityScan() {
        pendingCapabilityScan.set(true)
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
            canConfig = ElmParsers.parseCanConfig(jsonStr)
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
        stopActiveWorker()
        emitStatus("disconnected", "ตัดการเชื่อมต่อแล้ว", "พร้อมเชื่อมต่อใหม่หรือสลับโหมดจำลอง")
    }

    private fun startNewSession(): Long {
        stopActiveWorker()
        return sessionGen.get()
    }

    private fun stopActiveWorker() {
        sessionGen.incrementAndGet()
        snifferActive.set(false)
        pendingDtcAction.set(null)
        pendingVinRequest.set(false)
        pendingSnapshotTag.set(null)
        pendingCapabilityScan.set(false)
        val oldThread = workerThread
        workerThread = null
        closeQuietly(activeCloseable)
        activeCloseable = null
        oldThread?.interrupt()
        if (oldThread != null && oldThread !== Thread.currentThread()) {
            try {
                oldThread.join(450L)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
            }
        }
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
                disconnectCount.incrementAndGet()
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
                disconnectCount.incrementAndGet()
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

    @SuppressLint("MissingPermission")
    private fun runBleSession(gen: Long, address: String, context: Context) {
        val adapter = bluetoothAdapter
        if (adapter == null || !adapter.isEnabled) {
            emitStatus("error", "Bluetooth ปิดอยู่หรือไม่พร้อมใช้งาน", "กรุณาเปิด Bluetooth ในจอรถ")
            return
        }
        val device = try {
            adapter.getRemoteDevice(address)
        } catch (_: IllegalArgumentException) {
            emitStatus("error", "MAC Address BLE ไม่ถูกต้อง", address)
            return
        }
        val label = try {
            device.name ?: address
        } catch (_: SecurityException) {
            address
        }
        while (sessionGen.get() == gen) {
            var bleTransport: BleElmStreamTransport? = null
            try {
                emitStatus("connecting", "กำลังเชื่อมต่อ BLE $label...", "ค้นหา GATT UART Service...")
                try {
                    adapter.cancelDiscovery()
                } catch (_: SecurityException) {
                }
                bleTransport = BleElmStreamTransport.connect(context, device)
                activeCloseable = bleTransport
                runElmPollingLoop(
                    gen = gen,
                    input = bleTransport.inputStream,
                    output = bleTransport.outputStream,
                    deviceLabel = "BLE $label"
                )
            } catch (e: SecurityException) {
                emitStatus("error", "ไม่มีสิทธิ์ใช้งาน BLE", "กรุณาอนุญาตสิทธิ์ Bluetooth / Location")
                return
            } catch (e: Exception) {
                if (sessionGen.get() != gen) return
                disconnectCount.incrementAndGet()
                emitStatus(
                    "disconnected",
                    "เชื่อมต่อ BLE $label ไม่สำเร็จ",
                    "ลองเชื่อมต่อใหม่ใน 3 วินาที (${e.message ?: "BLE Error"})"
                )
            } finally {
                closeQuietly(bleTransport)
                if (activeCloseable === bleTransport) activeCloseable = null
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
        val atiRaw = sendCommand(input, output, "ATI", 700L)
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(32)
        val chipVersion = if (atiRaw.isNotEmpty() && !atiRaw.contains("?") && !atiRaw.contains("ERROR", ignoreCase = true)) {
            atiRaw
        } else {
            "ELM327"
        }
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

        val connectedAtMs = System.currentTimeMillis()
        emitStatus(
            "connected",
            "เชื่อมต่อ $deviceLabel แล้ว",
            "อ่านค่า OBD2 จริงเรียลไทม์",
            protocol = protocol,
            chip = chipVersion,
            ecuOk = false,
            uptimeSec = 0
        )

        var cycle = 0
        var emptyCycles = 0
        var framesInWindow = 0
        var windowStartMs = System.currentTimeMillis()
        var currentHz: String
        var latencySumMs = 0L
        var latencySamples = 0
        val seenPidKeys = LinkedHashSet<String>()
        val missCounts = HashMap<String, Int>()

        while (sessionGen.get() == gen && !Thread.currentThread().isInterrupted) {
            if (snifferActive.get()) {
                runCanSnifferLoop(gen, input, output, deviceLabel, protocol)
                windowStartMs = System.currentTimeMillis()
                framesInWindow = 0
                emptyCycles = 0
                continue
            }

            val snapTag = pendingSnapshotTag.getAndSet(null)
            if (snapTag != null) {
                val snapFrames = captureSnapshotBurst(gen, input, output, 1600L)
                listener.onCanSnapshot(snapTag, snapFrames)
            }

            if (pendingCapabilityScan.getAndSet(false)) {
                val capReport = runCapabilityScan(gen, input, output, protocol, bootVin)
                listener.onCapabilityScan(capReport)
                windowStartMs = System.currentTimeMillis()
                framesInWindow = 0
                emptyCycles = 0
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
                val codes = ElmParsers.parseDtcCodes(rawDtc)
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
            val t0 = System.currentTimeMillis()
            parsePidInto("010C", sendCommand(input, output, "010C", 850L), payload)
            latencySumMs += (System.currentTimeMillis() - t0).coerceIn(1L, 2000L)
            latencySamples++
            parsePidInto("010D", sendCommand(input, output, "010D", 850L), payload)
            val gotCore = payload.has("rpm") || payload.has("speed")
            pollOptionalPid("0111", input, output, payload, missCounts)
            pollOptionalPid("0104", input, output, payload, missCounts)

            if (cycle % 5 == 0) {
                parsePidInto("0105", sendCommand(input, output, "0105", 850L), payload)
                ElmParsers.parseVoltValue(sendCommand(input, output, "ATRV", 850L))?.let {
                    payload.put("volt", it)
                }
                pollOptionalPid("0106", input, output, payload, missCounts)
                pollOptionalPid("0107", input, output, payload, missCounts)
                pollOptionalPid("010B", input, output, payload, missCounts)
            }

            val pKeys = payload.keys()
            while (pKeys.hasNext()) {
                seenPidKeys.add(pKeys.next())
            }

            val cfg = canConfig
            if (cfg.enabled && cycle % 4 == 0) {
                val targets = LinkedHashSet<String>().apply {
                    if (cfg.turnId.isNotEmpty()) add(cfg.turnId)
                    if (cfg.brakeId.isNotEmpty()) add(cfg.brakeId)
                    if (cfg.gearId.isNotEmpty() && cycle % 8 == 0) add(cfg.gearId)
                }
                for (id in targets) {
                    peekCanSignals(gen, input, output, id, cfg, payload)
                }
            }
            cycle++

            if (gotCore) {
                emptyCycles = 0
            } else {
                emptyCycles++
                if (emptyCycles >= 8) {
                    throw IOException("OBD link timed out after 8 empty polling cycles")
                }
            }

            if (payload.length() > 0) {
                listener.onTelemetry(payload)
                framesInWindow++
            }

            val now = System.currentTimeMillis()
            if (now - windowStartMs >= 2000L) {
                val sec = (now - windowStartMs) / 1000.0
                val hz = framesInWindow / sec
                currentHz = String.format(Locale.US, "%.1f", hz)
                val avgLat = if (latencySamples > 0) (latencySumMs / latencySamples).toInt() else 0
                val upSec = ((now - connectedAtMs) / 1000L).toInt().coerceAtLeast(0)
                framesInWindow = 0
                latencySumMs = 0L
                latencySamples = 0
                windowStartMs = now
                emitStatus(
                    "connected",
                    "เชื่อมต่อ $deviceLabel แล้ว",
                    "อ่านค่า OBD2 จริงเรียลไทม์",
                    protocol = protocol,
                    hz = currentHz,
                    chip = chipVersion,
                    latencyMs = avgLat,
                    pidCount = seenPidKeys.size,
                    uptimeSec = upSec,
                    ecuOk = gotCore || seenPidKeys.isNotEmpty()
                )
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
        for ((k, v) in ElmParsers.parsePidValues(pid, raw)) {
            out.put(k, v)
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
            ElmParsers.parseVinString(sendCommand(input, output, "0902", 2000L))
        } catch (_: Exception) {
            ""
        }
    }

    private fun readFreezeFrame(input: InputStream, output: OutputStream): JSONObject {
        val res = JSONObject()
        return try {
            val rawDtc = sendCommand(input, output, "020200", 1200L)
            val normalizedDtc = rawDtc.uppercase(Locale.US).replace("420200", "43")
            val dtcCode = ElmParsers.parseDtcCodes(normalizedDtc).firstOrNull() ?: "NONE"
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

    private fun peekCanSignals(
        gen: Long,
        input: InputStream,
        output: OutputStream,
        targetId: String,
        cfg: CanDecodeConfig,
        payload: JSONObject
    ) {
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
            while (sessionGen.get() == gen && System.currentTimeMillis() < deadline && !Thread.currentThread().isInterrupted) {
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
                    if (!sleepInterruptibly(gen, 10L)) break
                }
            }
            output.write("\r".toByteArray(Charsets.US_ASCII))
            output.flush()
            sleepInterruptibly(gen, 35L)
            sendCommand(input, output, "ATPC", 300L)
            sendCommand(input, output, "ATCRA", 300L)
            sendCommand(input, output, "ATH0", 300L)
            sendCommand(input, output, "ATS0", 300L)

            if (matchedLine != null) {
                ElmParsers.decodeCanFrame(matchedLine, cfg)?.let { decoded ->
                    decoded.turnLeft?.let { payload.put("turnLeft", it) }
                    decoded.turnRight?.let { payload.put("turnRight", it) }
                    decoded.hazard?.let { payload.put("hazard", it) }
                    decoded.handbrake?.let { payload.put("handbrake", it) }
                    decoded.canGearHex?.let { payload.put("canGearHex", it) }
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
                    if (!sleepInterruptibly(gen, 15L)) break
                }
            }
            output.write("\r".toByteArray(Charsets.US_ASCII))
            output.flush()
            sleepInterruptibly(gen, 45L)
            sendCommand(input, output, "ATPC", 350L)
            sendCommand(input, output, "ATH0", 350L)
            sendCommand(input, output, "ATS0", 350L)
            sendCommand(input, output, "ATL0", 350L)
        } catch (_: Exception) {
        }
        return frames
    }

    private fun runCapabilityScan(
        gen: Long,
        input: InputStream,
        output: OutputStream,
        protocol: String,
        cachedVin: String
    ): JSONObject {
        val report = JSONObject()
        val supported = LinkedHashSet<String>()
        val samples = JSONObject()
        val cvtProbe = JSONObject()
        val etacsProbe = JSONObject()
        val canIds = LinkedHashSet<String>()
        var canBufferFull = false
        var totalCanFrames = 0

        try {
            // 1) Scan ECM (7E0) Mode 01 supported PID bitmasks (0100..0180) so TCM doesn't mask ECM
            try {
                sendCommand(input, output, "ATSH 7E0", 450L)
                val blocks = listOf("0100", "0120", "0140", "0160", "0180")
                for (i in blocks.indices) {
                    val basePid = blocks[i]
                    if (i > 0 && !supported.contains(basePid)) break
                    val raw = sendCommand(input, output, basePid, 1200L)
                    supported.addAll(ElmParsers.parseSupportedPidBitmask(basePid, raw))
                }
                // Fallback to broadcast 7DF if 7E0 returned nothing (e.g. non-CAN protocol)
                if (supported.isEmpty()) {
                    sendCommand(input, output, "ATSH 7DF", 450L)
                    for (i in blocks.indices) {
                        val basePid = blocks[i]
                        if (i > 0 && !supported.contains(basePid)) break
                        val raw = sendCommand(input, output, basePid, 1200L)
                        supported.addAll(ElmParsers.parseSupportedPidBitmask(basePid, raw))
                    }
                }

                // 2) Sample useful supported Mode 01 PIDs once
                val sampleCandidates = listOf(
                    "0101", "0104", "0105", "0106", "0107", "010B", "010C", "010D",
                    "010E", "010F", "0110", "0111", "011F", "012F", "0133", "0142",
                    "0146", "0149", "015C"
                )
                for (pid in sampleCandidates) {
                    if (sessionGen.get() != gen) break
                    if (supported.contains(pid)) {
                        val raw = sendCommand(input, output, pid, 700L)
                        val valStr = ElmParsers.formatCapabilityPidSample(pid, raw)
                        if (valStr.isNotEmpty()) {
                            samples.put(pid, valStr)
                        }
                    }
                }

                // 3) Sweep Mitsubishi / JATCO CVT7 TCM (header 7E1, Mode 21)
                sendCommand(input, output, "ATSH 7E1", 450L)
                val cvtCmds = listOf(
                    "2101", "2102", "2103", "2104", "2105", "2106", "2108", "2109",
                    "210A", "210B", "2110", "2111", "2112", "2113", "2114", "2115",
                    "2116", "2117", "2118", "2119", "2120", "2121", "2122", "2123",
                    "2124", "2125"
                )
                for (cmd in cvtCmds) {
                    if (sessionGen.get() != gen) break
                    val raw = sendCommand(input, output, cmd, 400L)
                        .replace(Regex("\\s+"), " ")
                        .trim()
                        .take(96)
                    val cls = ElmParsers.classifyActiveProbeResponse(raw)
                    if (cls != "NONE" || cmd == "2101") {
                        cvtProbe.put(cmd, if (cls == "NONE") "NO DATA" else "$cls: $raw")
                    }
                }

                // 4) Active knock on Mitsubishi Body / ETACS / Meter / ABS / EPS / AC ECUs
                val ecuTargets = listOf(
                    "620" to "ETACS (Doors/Lights/Turn)",
                    "680" to "Meter Cluster (Handbrake/ODO)",
                    "710" to "ABS/ASC (Brake Pedal)",
                    "712" to "EPS (Steering)",
                    "740" to "A/C Climate",
                    "760" to "KOS/Immo"
                )
                for ((hdr, label) in ecuTargets) {
                    if (sessionGen.get() != gen) break
                    sendCommand(input, output, "ATSH $hdr", 350L)
                    var raw = sendCommand(input, output, "2101", 450L)
                        .replace(Regex("\\s+"), " ")
                        .trim()
                        .take(96)
                    var cls = ElmParsers.classifyActiveProbeResponse(raw)
                    if (cls == "NONE") {
                        raw = sendCommand(input, output, "2100", 350L)
                            .replace(Regex("\\s+"), " ")
                            .trim()
                            .take(96)
                        cls = ElmParsers.classifyActiveProbeResponse(raw)
                    }
                    etacsProbe.put("$hdr ($label)", if (cls == "NONE") "NO DATA" else "$cls: $raw")
                }
            } finally {
                try {
                    sendCommand(input, output, "ATSH 7DF", 450L)
                } catch (_: Exception) {
                }
            }

            // 5) Quick passive CAN Bus ID scan (550ms ATMA burst)
            try {
                sendCommand(input, output, "ATH1", 350L)
                sendCommand(input, output, "ATS1", 350L)
                while (input.available() > 0) input.read()
                output.write("ATMA\r".toByteArray(Charsets.US_ASCII))
                output.flush()

                val sb = StringBuilder()
                val buf = ByteArray(512)
                val deadline = System.currentTimeMillis() + 550L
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
                                if (ln.contains("BUFFER FULL")) {
                                    canBufferFull = true
                                } else if (ln.isNotEmpty() && ln != "ATMA" && ln != "OK" && !ln.contains("STOPPED")) {
                                    val tok = ln.substringBefore(' ').trim()
                                    if (tok.matches(Regex("^[0-9A-F]{3}$")) || tok.matches(Regex("^[0-9A-F]{8}$"))) {
                                        canIds.add(tok)
                                        totalCanFrames++
                                    }
                                }
                            } else {
                                sb.append(ch)
                            }
                        }
                    } else {
                        if (!sleepInterruptibly(gen, 15L)) break
                    }
                }
            } finally {
                try {
                    output.write("\r".toByteArray(Charsets.US_ASCII))
                    output.flush()
                    sleepInterruptibly(gen, 45L)
                    sendCommand(input, output, "ATPC", 350L)
                    sendCommand(input, output, "ATH0", 350L)
                    sendCommand(input, output, "ATS0", 350L)
                    sendCommand(input, output, "ATL0", 350L)
                } catch (_: Exception) {
                }
            }

            report.put("ok", true)
            report.put("protocol", protocol)
            report.put("vin", cachedVin)
            report.put("supportedPids", JSONArray(supported.toList()))
            report.put("samples", samples)
            report.put("cvtProbe", cvtProbe)
            report.put("etacsProbe", etacsProbe)
            report.put("canIds", JSONArray(canIds.sorted()))
            report.put("canBufferFull", canBufferFull)
            report.put("totalCanFrames", totalCanFrames)
        } catch (e: Exception) {
            report.put("ok", false)
            report.put("message", e.message ?: "Capability scan error")
        }
        return report
    }

    private fun emitStatus(
        state: String,
        title: String,
        message: String,
        protocol: String = "",
        hz: String = "",
        chip: String = "",
        latencyMs: Int = -1,
        pidCount: Int = -1,
        uptimeSec: Int = -1,
        ecuOk: Boolean? = null
    ) {
        val obj = JSONObject().apply {
            put("state", state)
            put("title", title)
            put("message", message)
            if (protocol.isNotEmpty()) put("protocol", protocol)
            if (hz.isNotEmpty()) put("hz", hz)
            if (chip.isNotEmpty()) put("chip", chip)
            if (latencyMs >= 0) put("latencyMs", latencyMs)
            if (pidCount >= 0) put("pidCount", pidCount)
            if (uptimeSec >= 0) put("uptimeSec", uptimeSec)
            if (ecuOk != null) put("ecuOk", ecuOk)
            put("disconnectCount", disconnectCount.get())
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
