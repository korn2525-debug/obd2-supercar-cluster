package com.attrage.obd2cluster

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

class MainActivity : AppCompatActivity(), Elm327Client.Listener, TextToSpeech.OnInitListener {

    private lateinit var webView: WebView
    private var bluetoothAdapter: BluetoothAdapter? = null
    private lateinit var elmClient: Elm327Client
    private var tts: TextToSpeech? = null

    @Volatile
    private var ttsReady = false

    @Volatile
    private var pendingBtAddress: String? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        enableImmersiveFullscreen()

        val btManager = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        bluetoothAdapter = btManager?.adapter
        elmClient = Elm327Client(bluetoothAdapter, this)
        tts = TextToSpeech(this, this)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#020305"))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = true
                useWideViewPort = true
                loadWithOverviewMode = true
                mediaPlaybackRequiresUserGesture = false
                cacheMode = WebSettings.LOAD_DEFAULT
            }
            webChromeClient = WebChromeClient()
            webViewClient = WebViewClient()
            addJavascriptInterface(ObdJsBridge(), "AndroidOBD")
            loadUrl("file:///android_asset/index.html")
        }
        setContentView(webView)

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                moveTaskToBack(true)
            }
        })

        ensureBluetoothPermissions(requestIfMissing = true)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) enableImmersiveFullscreen()
    }

    override fun onDestroy() {
        tts?.stop()
        tts?.shutdown()
        tts = null
        elmClient.disconnect()
        webView.destroy()
        super.onDestroy()
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            val thai = Locale("th", "TH")
            val res = tts?.setLanguage(thai)
            if (res == TextToSpeech.LANG_MISSING_DATA || res == TextToSpeech.LANG_NOT_SUPPORTED) {
                tts?.setLanguage(Locale.getDefault())
            }
            ttsReady = true
        } else {
            ttsReady = false
        }
    }

    private fun enableImmersiveFullscreen() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        val controller = WindowInsetsControllerCompat(window, window.decorView)
        controller.systemBarsBehavior =
            WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        controller.hide(WindowInsetsCompat.Type.systemBars())
    }

    private fun requiredBtPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN
            )
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }
    }

    private fun hasBluetoothPermissions(): Boolean {
        return requiredBtPermissions().all { perm ->
            ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun ensureBluetoothPermissions(requestIfMissing: Boolean): Boolean {
        if (hasBluetoothPermissions()) return true
        if (requestIfMissing) {
            ActivityCompat.requestPermissions(this, requiredBtPermissions(), REQ_BT_PERMS)
        }
        return false
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQ_BT_PERMS) return
        if (hasBluetoothPermissions()) {
            val pairedJson = buildPairedDevicesJson()
            evalJs("window.OBD2Cluster && window.OBD2Cluster.onPairedDevices(${JSONObject.quote(pairedJson)})")
            val pending = pendingBtAddress
            pendingBtAddress = null
            if (!pending.isNullOrBlank()) {
                elmClient.connectBluetooth(pending)
            }
        } else {
            val err = JSONObject().apply {
                put("state", "error")
                put("title", "ยังไม่ได้รับสิทธิ์ Bluetooth")
                put("message", "กรุณากดอนุญาตสิทธิ์ Bluetooth เพื่อเชื่อม ELM327")
            }
            onStatus(err)
        }
    }

    @SuppressLint("MissingPermission")
    private fun buildPairedDevicesJson(): String {
        val arr = JSONArray()
        val adapter = bluetoothAdapter ?: return "[]"
        if (!hasBluetoothPermissions()) return "[]"
        val bonded = try {
            adapter.bondedDevices
        } catch (_: SecurityException) {
            emptySet()
        }
        for (dev in bonded) {
            val name = dev.name ?: "Bluetooth Device"
            val upper = name.uppercase(Locale.US)
            val isObd = upper.contains("OBD") || upper.contains("ELM") || upper.contains("VGATE") || upper.contains("V-LINK")
            arr.put(JSONObject().apply {
                put("name", name)
                put("address", dev.address ?: "")
                put("isObdHint", isObd)
            })
        }
        return arr.toString()
    }

    override fun onTelemetry(data: JSONObject) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onTelemetry($data)")
    }

    override fun onStatus(status: JSONObject) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onStatus($status)")
    }

    override fun onDtcResult(result: JSONObject) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onDtcResult($result)")
    }

    private fun evalJs(script: String) {
        runOnUiThread {
            if (!isFinishing && !isDestroyed) {
                webView.evaluateJavascript(script, null)
            }
        }
    }

    private inner class ObdJsBridge {
        @JavascriptInterface
        fun getPairedDevices(): String {
            if (!ensureBluetoothPermissions(requestIfMissing = true)) {
                return "[]"
            }
            return buildPairedDevicesJson()
        }

        @JavascriptInterface
        fun connectBluetooth(address: String) {
            if (!ensureBluetoothPermissions(requestIfMissing = true)) {
                pendingBtAddress = address
                return
            }
            elmClient.connectBluetooth(address)
        }

        @JavascriptInterface
        fun connectWifi(host: String, port: Int) {
            elmClient.connectWifi(host, port)
        }

        @JavascriptInterface
        fun disconnect() {
            pendingBtAddress = null
            elmClient.disconnect()
        }

        @JavascriptInterface
        fun readDtc() {
            elmClient.requestReadDtc()
        }

        @JavascriptInterface
        fun clearDtc() {
            elmClient.requestClearDtc()
        }

        @JavascriptInterface
        fun openBluetoothSettings() {
            runOnUiThread {
                try {
                    startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun speak(text: String) {
            if (!ttsReady || text.isBlank()) return
            runOnUiThread {
                try {
                    tts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "obd_tts")
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun stopSpeak() {
            runOnUiThread {
                try {
                    tts?.stop()
                } catch (_: Exception) {
                }
            }
        }
    }

    companion object {
        private const val REQ_BT_PERMS = 1001
    }
}
