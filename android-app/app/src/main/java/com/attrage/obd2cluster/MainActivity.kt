package com.attrage.obd2cluster

import android.Manifest
import android.annotation.SuppressLint
import android.app.PictureInPictureParams
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Rational
import android.view.KeyEvent
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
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
    private lateinit var otaUpdater: OtaUpdater
    private var tts: TextToSpeech? = null
    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var locationManager: LocationManager? = null
    private var gpsRequested = false
    private var gpsListening = false
    private var swcEnabled = true

    @Volatile private var latestSpeed = 0
    @Volatile private var latestRpm = 850
    @Volatile private var latestEct = 86
    @Volatile private var latestVolt = 13.8
    @Volatile private var latestTurnLeft = false
    @Volatile private var latestTurnRight = false
    @Volatile private var latestHandbrake = false
    @Volatile private var speedCalPct = 0.0
    @Volatile private var gearMode = "cvt"
    @Volatile private var ectPreWarn = 95
    @Volatile private var ectAlert = 100

    @Volatile
    private var ttsReady = false

    @Volatile
    private var pendingBtAddress: String? = null

    private val gpsListener = object : LocationListener {
        override fun onLocationChanged(location: Location) {
            if (location.hasSpeed()) {
                val kmh = location.speed * 3.6
                evalJs("window.OBD2Cluster && window.OBD2Cluster.onGpsSpeed($kmh)")
            }
        }

        @Deprecated("Deprecated in Java")
        override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
        override fun onProviderEnabled(provider: String) {}
        override fun onProviderDisabled(provider: String) {}
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        enableImmersiveFullscreen()

        val btManager = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        bluetoothAdapter = btManager?.adapter
        elmClient = Elm327Client(bluetoothAdapter, this)
        otaUpdater = OtaUpdater(this) { status ->
            evalJs("window.OBD2Cluster && window.OBD2Cluster.onOtaStatus($status)")
        }
        audioManager = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        locationManager = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        tts = TextToSpeech(this, this)

        webView = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#020305"))
            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                useWideViewPort = true
                loadWithOverviewMode = true
                mediaPlaybackRequiresUserGesture = false
                cacheMode = WebSettings.LOAD_DEFAULT
            }
            webChromeClient = WebChromeClient()
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val url = request?.url?.toString() ?: return true
                    if (url.startsWith("file:///android_asset/")) return false
                    if (url.startsWith("https://", ignoreCase = true)) {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        } catch (_: Exception) {
                        }
                    }
                    return true
                }
            }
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
        stopGpsUpdates()
        stopService(Intent(this, OverlayHudService::class.java))
        abandonAudioDuck()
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
            tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) {}
                override fun onDone(utteranceId: String?) { abandonAudioDuck() }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) { abandonAudioDuck() }
                override fun onStop(utteranceId: String?, interrupted: Boolean) { abandonAudioDuck() }
            })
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
        if (requestCode == REQ_GPS_PERMS) {
            if (gpsRequested) startGpsUpdates()
            return
        }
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

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (swcEnabled) {
            val mapped = when (keyCode) {
                KeyEvent.KEYCODE_MEDIA_NEXT, KeyEvent.KEYCODE_F2 -> "nextView"
                KeyEvent.KEYCODE_MEDIA_PREVIOUS, KeyEvent.KEYCODE_F1 -> "prevView"
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, KeyEvent.KEYCODE_MEDIA_PLAY, KeyEvent.KEYCODE_F3 -> "speakStatus"
                KeyEvent.KEYCODE_MUTE, KeyEvent.KEYCODE_F4 -> "toggleNight"
                else -> null
            }
            if (mapped != null) {
                evalJs("window.OBD2Cluster && window.OBD2Cluster.onHardwareKey(${JSONObject.quote(mapped)})")
                return true
            }
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onTelemetry(data: JSONObject) {
        if (data.has("speed")) latestSpeed = kotlin.math.max(0, kotlin.math.round(data.optDouble("speed", latestSpeed.toDouble()) * (1.0 + speedCalPct / 100.0)).toInt())
        if (data.has("rpm")) latestRpm = kotlin.math.round(data.optDouble("rpm", latestRpm.toDouble())).toInt()
        if (data.has("ect")) latestEct = kotlin.math.round(data.optDouble("ect", latestEct.toDouble())).toInt()
        if (data.has("volt")) latestVolt = data.optDouble("volt", latestVolt)
        if (data.has("turnLeft")) latestTurnLeft = data.optBoolean("turnLeft", false)
        if (data.has("turnRight")) latestTurnRight = data.optBoolean("turnRight", false)
        if (data.has("handbrake")) latestHandbrake = data.optBoolean("handbrake", false)
        if (data.optBoolean("hazard", false)) {
            latestTurnLeft = true
            latestTurnRight = true
        }
        pushOverlayTelemetry()
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onTelemetry($data)")
    }

    private fun pushOverlayTelemetry() {
        val gearTxt = when {
            latestSpeed == 0 -> "GEAR P"
            gearMode == "cvt" -> "GEAR D"
            latestSpeed < 35 -> "GEAR 1"
            latestSpeed < 70 -> "GEAR 2"
            latestSpeed < 115 -> "GEAR 3"
            latestSpeed < 165 -> "GEAR 4"
            else -> "GEAR 5"
        }
        val ectStage = when {
            latestEct >= ectAlert -> "critical"
            latestEct >= ectPreWarn -> "prewarn"
            latestEct < 70 -> "cold"
            else -> "normal"
        }
        OverlayHudService.activeInstance?.updateTelemetry(
            latestSpeed, gearTxt, latestRpm, latestEct, ectStage, latestVolt,
            latestTurnLeft, latestTurnRight, latestHandbrake
        )
    }

    override fun onStatus(status: JSONObject) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onStatus($status)")
    }

    override fun onDtcResult(result: JSONObject) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onDtcResult($result)")
    }

    override fun onCanFrames(frames: JSONArray) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onCanFrames($frames)")
    }

    override fun onVehicleInfo(info: JSONObject) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onVehicleInfo($info)")
    }

    override fun onFreezeFrame(info: JSONObject) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onFreezeFrame($info)")
    }

    override fun onCanSnapshot(tag: String, frames: JSONArray) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onCanSnapshot(${JSONObject.quote(tag)}, $frames)")
    }

    private fun requestAudioDuck() {
        val am = audioManager ?: return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                if (audioFocusRequest == null) {
                    val attrs = AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                    audioFocusRequest = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                        .setAudioAttributes(attrs)
                        .build()
                }
                audioFocusRequest?.let { am.requestAudioFocus(it) }
            } else {
                @Suppress("DEPRECATION")
                am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
            }
        } catch (_: Exception) {
        }
    }

    private fun abandonAudioDuck() {
        val am = audioManager ?: return
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioFocusRequest?.let { am.abandonAudioFocusRequest(it) }
            } else {
                @Suppress("DEPRECATION")
                am.abandonAudioFocus(null)
            }
        } catch (_: Exception) {
        }
    }

    @SuppressLint("MissingPermission")
    private fun startGpsUpdates() {
        val lm = locationManager ?: return
        val hasFine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
        val hasCoarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
        if (!hasFine && !hasCoarse) {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                REQ_GPS_PERMS
            )
            return
        }
        runOnUiThread {
            if (gpsListening) return@runOnUiThread
            try {
                val provider = when {
                    lm.isProviderEnabled(LocationManager.GPS_PROVIDER) -> LocationManager.GPS_PROVIDER
                    lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER) -> LocationManager.NETWORK_PROVIDER
                    else -> null
                }
                if (provider != null) {
                    lm.requestLocationUpdates(provider, 800L, 0f, gpsListener)
                    gpsListening = true
                }
            } catch (_: Exception) {
            }
        }
    }

    private fun stopGpsUpdates() {
        runOnUiThread {
            try {
                locationManager?.removeUpdates(gpsListener)
            } catch (_: Exception) {
            }
            gpsListening = false
        }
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
            speakWithDuck(text, false)
        }

        @JavascriptInterface
        fun speakWithDuck(text: String, duck: Boolean) {
            if (!ttsReady || text.isBlank()) return
            runOnUiThread {
                try {
                    if (duck) requestAudioDuck() else abandonAudioDuck()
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
                abandonAudioDuck()
            }
        }

        @JavascriptInterface
        fun startCanSniffer(filterId: String) {
            elmClient.startCanSniffer(filterId)
        }

        @JavascriptInterface
        fun stopCanSniffer() {
            elmClient.stopCanSniffer()
        }

        @JavascriptInterface
        fun setGpsEnabled(enabled: Boolean) {
            gpsRequested = enabled
            if (enabled) startGpsUpdates() else stopGpsUpdates()
        }

        @JavascriptInterface
        fun enterPipMode() {
            runOnUiThread {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                    packageManager.hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)
                ) {
                    try {
                        val params = PictureInPictureParams.Builder()
                            .setAspectRatio(Rational(16, 9))
                            .build()
                        enterPictureInPictureMode(params)
                    } catch (_: Exception) {
                    }
                }
            }
        }

        @JavascriptInterface
        fun checkOtaUpdate() {
            otaUpdater.checkLatest()
        }

        @JavascriptInterface
        fun installLatestOta() {
            otaUpdater.downloadAndInstall()
        }

        @JavascriptInterface
        fun setPollingMode(mode: String) {
            elmClient.setPollingMode(mode)
        }

        @JavascriptInterface
        fun requestVin() {
            elmClient.requestVin()
        }

        @JavascriptInterface
        fun requestFreezeFrame() {
            elmClient.requestFreezeFrame()
        }

        @JavascriptInterface
        fun setCanMapConfig(jsonStr: String) {
            elmClient.setCanMapConfig(jsonStr)
        }

        @JavascriptInterface
        fun captureCanSnapshot(tag: String) {
            elmClient.captureCanSnapshot(tag)
        }

        @JavascriptInterface
        fun setManualHandbrake(active: Boolean) {
            latestHandbrake = active
            pushOverlayTelemetry()
        }

        @JavascriptInterface
        fun setSwcEnabled(enabled: Boolean) {
            swcEnabled = enabled
        }

        @JavascriptInterface
        fun setDisplayThresholds(calPct: Double, gMode: String, preWarn: Int, alert: Int) {
            speedCalPct = calPct
            gearMode = if (gMode == "mt") "mt" else "cvt"
            ectPreWarn = preWarn
            ectAlert = alert
        }

        @JavascriptInterface
        fun setBootAutoLaunch(enabled: Boolean) {
            getSharedPreferences(BootReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(BootReceiver.KEY_BOOT_AUTO_LAUNCH, enabled)
                .apply()
        }

        @JavascriptInterface
        fun hasOverlayPermission(): Boolean {
            return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                Settings.canDrawOverlays(this@MainActivity)
            } else true
        }

        @JavascriptInterface
        fun requestOverlayPermission() {
            runOnUiThread {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this@MainActivity)) {
                    try {
                        val intent = Intent(
                            Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                            Uri.parse("package:$packageName")
                        )
                        startActivity(intent)
                    } catch (_: Exception) {
                    }
                }
            }
        }

        @JavascriptInterface
        fun startFloatingOverlay(minimizeToBg: Boolean) {
            runOnUiThread {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this@MainActivity)) {
                    requestOverlayPermission()
                    return@runOnUiThread
                }
                ContextCompat.startForegroundService(
                    this@MainActivity,
                    Intent(this@MainActivity, OverlayHudService::class.java)
                )
                if (minimizeToBg) {
                    moveTaskToBack(true)
                }
            }
        }

        @JavascriptInterface
        fun stopFloatingOverlay() {
            runOnUiThread {
                stopService(Intent(this@MainActivity, OverlayHudService::class.java))
            }
        }

        @JavascriptInterface
        fun openSplitMaps() {
            runOnUiThread {
                try {
                    val i = Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=")).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                            addFlags(Intent.FLAG_ACTIVITY_LAUNCH_ADJACENT)
                        }
                    }
                    startActivity(i)
                } catch (_: Exception) {
                }
            }
        }
    }

    companion object {
        private const val REQ_BT_PERMS = 1001
        private const val REQ_GPS_PERMS = 1002
    }
}
