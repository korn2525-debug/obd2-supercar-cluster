package com.attrage.obd2cluster

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothGattDescriptor
import android.bluetooth.BluetoothProfile
import android.content.Context
import android.os.Build
import java.io.Closeable
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.util.Locale
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Wraps a BLE GATT UART session (FFF0/FFE0/18F0/E781...) into standard blocking
 * InputStream / OutputStream objects so it shares Elm327Client's polling loop.
 */
@SuppressLint("MissingPermission")
class BleElmStreamTransport private constructor(
    private val gatt: BluetoothGatt,
    private val rxChar: BluetoothGattCharacteristic,
    private val txChar: BluetoothGattCharacteristic
) : Closeable {

    private val closed = AtomicBoolean(false)
    private val lock = Object()
    private val rxQueue = ArrayDeque<Byte>(512)
    private var writeLatch: CountDownLatch? = null
    private var writeLock = Object()

    val inputStream: InputStream = object : InputStream() {
        override fun available(): Int {
            synchronized(lock) {
                return rxQueue.size
            }
        }

        override fun read(): Int {
            synchronized(lock) {
                while (rxQueue.isEmpty() && !closed.get()) {
                    try {
                        lock.wait(250L)
                    } catch (_: InterruptedException) {
                        return -1
                    }
                }
                if (rxQueue.isEmpty() && closed.get()) return -1
                return rxQueue.removeFirst().toInt() and 0xFF
            }
        }

        override fun read(b: ByteArray, off: Int, len: Int): Int {
            if (len <= 0) return 0
            synchronized(lock) {
                while (rxQueue.isEmpty() && !closed.get()) {
                    try {
                        lock.wait(250L)
                    } catch (_: InterruptedException) {
                        return -1
                    }
                }
                if (rxQueue.isEmpty() && closed.get()) return -1
                val count = minOf(len, rxQueue.size)
                for (i in 0 until count) {
                    b[off + i] = rxQueue.removeFirst()
                }
                return count
            }
        }
    }

    val outputStream: OutputStream = object : OutputStream() {
        override fun write(b: Int) {
            write(byteArrayOf(b.toByte()), 0, 1)
        }

        override fun write(b: ByteArray, off: Int, len: Int) {
            if (closed.get()) throw IOException("BLE GATT closed")
            if (len <= 0) return
            val payload = b.copyOfRange(off, off + len)
            var idx = 0
            while (idx < payload.size && !closed.get()) {
                val end = minOf(idx + 20, payload.size)
                val chunk = payload.copyOfRange(idx, end)
                idx = end
                writeChunk(chunk)
            }
        }
    }

    private fun pushIncoming(bytes: ByteArray?) {
        if (bytes == null || bytes.isEmpty()) return
        synchronized(lock) {
            for (bt in bytes) {
                if (rxQueue.size < 4096) rxQueue.addLast(bt)
            }
            lock.notifyAll()
        }
    }

    private fun onWriteAck() {
        writeLatch?.countDown()
    }

    @Suppress("DEPRECATION")
    private fun writeChunk(chunk: ByteArray) {
        synchronized(writeLock) {
            if (closed.get()) throw IOException("BLE GATT closed")
            val useNoResp = (txChar.properties and BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0 &&
                (txChar.properties and BluetoothGattCharacteristic.PROPERTY_WRITE) == 0
            val writeType = if (useNoResp) {
                BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE
            } else {
                BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT
            }

            val latch = CountDownLatch(1)
            writeLatch = latch
            val ok = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                gatt.writeCharacteristic(txChar, chunk, writeType) == android.bluetooth.BluetoothStatusCodes.SUCCESS
            } else {
                txChar.writeType = writeType
                txChar.value = chunk
                gatt.writeCharacteristic(txChar)
            }
            if (!ok) {
                writeLatch = null
                throw IOException("BLE writeCharacteristic failed")
            }
            try {
                latch.await(900L, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                Thread.currentThread().interrupt()
                throw IOException("BLE write interrupted")
            } finally {
                writeLatch = null
            }
            if (useNoResp) {
                try {
                    Thread.sleep(15L)
                } catch (_: InterruptedException) {
                }
            }
        }
    }

    override fun close() {
        if (closed.compareAndSet(false, true)) {
            synchronized(lock) {
                lock.notifyAll()
            }
            writeLatch?.countDown()
            try {
                gatt.disconnect()
            } catch (_: Exception) {
            }
            try {
                gatt.close()
            } catch (_: Exception) {
            }
        }
    }

    companion object {
        private val CCCD_UUID: UUID = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb")
        private val PREFERRED_SERVICES = listOf(
            "0000fff0-0000-1000-8000-00805f9b34fb",
            "0000ffe0-0000-1000-8000-00805f9b34fb",
            "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
            "000018f0-0000-1000-8000-00805f9b34fb",
            "49535343-fe7d-4ae5-8fa9-9fafd205e455",
            "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
        )

        @Suppress("DEPRECATION")
        fun connect(context: Context, device: BluetoothDevice, timeoutMs: Long = 9000L): BleElmStreamTransport {
            val readyLatch = CountDownLatch(1)
            var errorMsg: String? = null
            var transportRef: BleElmStreamTransport? = null
            var gattHolder: BluetoothGatt? = null

            val cb = object : BluetoothGattCallback() {
                override fun onConnectionStateChange(gatt: BluetoothGatt, status: Int, newState: Int) {
                    if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                        gatt.discoverServices()
                    } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                        errorMsg = "BLE disconnected (status=$status)"
                        transportRef?.close()
                        readyLatch.countDown()
                    }
                }

                override fun onServicesDiscovered(gatt: BluetoothGatt, status: Int) {
                    if (status != BluetoothGatt.GATT_SUCCESS) {
                        errorMsg = "BLE service discovery failed ($status)"
                        readyLatch.countDown()
                        return
                    }
                    val pair = findUartCharacteristics(gatt)
                    if (pair == null) {
                        errorMsg = "ไม่พบ GATT UART Characteristic บนอุปกรณ์นี้"
                        readyLatch.countDown()
                        return
                    }
                    val (rx, tx) = pair
                    val transport = BleElmStreamTransport(gatt, rx, tx)
                    transportRef = transport
                    gatt.setCharacteristicNotification(rx, true)
                    val desc = rx.getDescriptor(CCCD_UUID)
                    if (desc != null) {
                        val enableVal = if ((rx.properties and BluetoothGattCharacteristic.PROPERTY_NOTIFY) != 0) {
                            BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
                        } else {
                            BluetoothGattDescriptor.ENABLE_INDICATION_VALUE
                        }
                        val ok = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            gatt.writeDescriptor(desc, enableVal) == android.bluetooth.BluetoothStatusCodes.SUCCESS
                        } else {
                            desc.value = enableVal
                            gatt.writeDescriptor(desc)
                        }
                        if (!ok) {
                            readyLatch.countDown()
                        }
                    } else {
                        readyLatch.countDown()
                    }
                }

                override fun onDescriptorWrite(gatt: BluetoothGatt, descriptor: BluetoothGattDescriptor, status: Int) {
                    readyLatch.countDown()
                }

                override fun onCharacteristicWrite(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic, status: Int) {
                    transportRef?.onWriteAck()
                }

                @Deprecated("Deprecated in API 33")
                override fun onCharacteristicChanged(gatt: BluetoothGatt, characteristic: BluetoothGattCharacteristic) {
                    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) {
                        transportRef?.pushIncoming(characteristic.value)
                    }
                }

                override fun onCharacteristicChanged(
                    gatt: BluetoothGatt,
                    characteristic: BluetoothGattCharacteristic,
                    value: ByteArray
                ) {
                    transportRef?.pushIncoming(value)
                }
            }

            gattHolder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                device.connectGatt(context.applicationContext, false, cb, BluetoothDevice.TRANSPORT_LE)
            } else {
                device.connectGatt(context.applicationContext, false, cb)
            }
            if (gattHolder == null) {
                throw IOException("Cannot open BLE GATT")
            }

            val completed = try {
                readyLatch.await(timeoutMs, TimeUnit.MILLISECONDS)
            } catch (_: InterruptedException) {
                false
            }
            val built = transportRef
            if (!completed || built == null) {
                try {
                    gattHolder.disconnect()
                    gattHolder.close()
                } catch (_: Exception) {
                }
                throw IOException(errorMsg ?: "BLE GATT timeout")
            }
            return built
        }

        private fun findUartCharacteristics(gatt: BluetoothGatt): Pair<BluetoothGattCharacteristic, BluetoothGattCharacteristic>? {
            val services = gatt.services ?: return null
            val ordered = services.sortedBy { svc ->
                val idx = PREFERRED_SERVICES.indexOf(svc.uuid.toString().lowercase(Locale.US))
                if (idx >= 0) idx else PREFERRED_SERVICES.size
            }
            for (svc in ordered) {
                var rx: BluetoothGattCharacteristic? = null
                var tx: BluetoothGattCharacteristic? = null
                for (c in svc.characteristics) {
                    val p = c.properties
                    val canNotify = (p and (BluetoothGattCharacteristic.PROPERTY_NOTIFY or BluetoothGattCharacteristic.PROPERTY_INDICATE)) != 0
                    val canWrite = (p and (BluetoothGattCharacteristic.PROPERTY_WRITE or BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE)) != 0
                    if (canNotify && rx == null) rx = c
                    if (canWrite && tx == null) tx = c
                }
                if (rx != null && tx != null) {
                    return rx to tx
                }
            }
            return null
        }
    }
}
