package com.attrage.obd2cluster

import android.Manifest
import android.annotation.SuppressLint
import android.app.ActivityManager
import android.app.PictureInPictureParams
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.le.BluetoothLeScanner
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.content.BroadcastReceiver
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import android.provider.Settings
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.util.Rational
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.ConsoleMessage
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

class MainActivity : AppCompatActivity(), Elm327Client.Listener, TextToSpeech.OnInitListener {

    private lateinit var rootContainer: FrameLayout
    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader

    private var bluetoothAdapter: BluetoothAdapter? = null
    private var bleScanner: BluetoothLeScanner? = null
    private lateinit var elmClient: Elm327Client
    private lateinit var otaUpdater: OtaUpdater
    private var tts: TextToSpeech? = null
    private var audioManager: AudioManager? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var locationManager: LocationManager? = null

    private val mainHandler = Handler(Looper.getMainLooper())
    private val discoveredMap = LinkedHashMap<String, JSONObject>()

    private var gpsRequested = false
    private var gpsListening = false
    private var swcEnabled = true
    private var btReceiverRegistered = false
    private var bleScanActive = false

    @Volatile private var lastWebError = ""
    @Volatile private var renderMode = "auto"
    @Volatile private var autoMiniOnHome = "always"
    @Volatile private var suppressAutoMiniOnce = false
    @Volatile private var isObdConnected = false
    @Volatile private var activeLayer = "hw"
    @Volatile private var rendererCrashed = false
    private var renderRecoveryCount = 0

    private val telemetryLock = Any()
    private var pendingTelemetry: JSONObject? = null
    private var telemetryFlushQueued = false
    private var lastTelemetryDispatchMs = 0L

    @Volatile private var pendingBtAddress: String? = null
    @Volatile private var pendingBleAddress: String? = null
    @Volatile private var pendingBtScan = false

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
    @Volatile private var ttsReady = false

    private val scanTimeoutRunnable = Runnable { stopBtAndBleScanInternal(emitDone = true) }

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

    private val btReceiver = object : BroadcastReceiver() {
        @SuppressLint("MissingPermission")
        override fun onReceive(context: Context?, intent: Intent?) {
            val action = intent?.action ?: return
            when (action) {
                BluetoothDevice.ACTION_FOUND -> {
                    val dev: BluetoothDevice? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
                    } else {
                        @Suppress("DEPRECATION")
                        intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
                    }
                    if (dev != null) {
                        val addr = dev.address ?: return
                        val name = try { dev.name } catch (_: SecurityException) { null }
                        val devType = try { dev.type } catch (_: SecurityException) { BluetoothDevice.DEVICE_TYPE_CLASSIC }
                        val transport = if (devType == BluetoothDevice.DEVICE_TYPE_LE) "ble" else "bt"
                        val bonded = try { dev.bondState == BluetoothDevice.BOND_BONDED } catch (_: SecurityException) { false }
                        recordDiscoveredDevice(addr, name, transport, bonded)
                        pushDiscoveredDevicesToJs(scanning = true)
                    }
                }
                BluetoothAdapter.ACTION_DISCOVERY_FINISHED -> {
                    if (!bleScanActive) {
                        pushDiscoveredDevicesToJs(scanning = false)
                    }
                }
                BluetoothDevice.ACTION_BOND_STATE_CHANGED -> {
                    val pairedJson = buildPairedDevicesJson()
                    evalJs("window.OBD2Cluster && window.OBD2Cluster.onPairedDevices(${JSONObject.quote(pairedJson)})")
                }
            }
        }
    }

    private val bleScanCallback = object : ScanCallback() {
        @SuppressLint("MissingPermission")
        override fun onScanResult(callbackType: Int, result: ScanResult?) {
            val dev = result?.device ?: return
            val addr = dev.address ?: return
            val name = result.scanRecord?.deviceName ?: try { dev.name } catch (_: SecurityException) { null }
            val bonded = try { dev.bondState == BluetoothDevice.BOND_BONDED } catch (_: SecurityException) { false }
            recordDiscoveredDevice(addr, name, "ble", bonded)
            pushDiscoveredDevicesToJs(scanning = true)
        }

        override fun onScanFailed(errorCode: Int) {
            bleScanActive = false
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        try {
            window.setBackgroundDrawable(ColorDrawable(Color.parseColor("#020305")))
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        } catch (_: Exception) {
        }
        val prefs = getSharedPreferences(BootReceiver.PREFS_NAME, Context.MODE_PRIVATE)
        renderMode = prefs.getString(KEY_RENDER_MODE, "auto") ?: "auto"
        autoMiniOnHome = prefs.getString(KEY_AUTO_MINI_HOME, "always") ?: "always"
        enableImmersiveFullscreen()

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        val btManager = getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager
        bluetoothAdapter = btManager?.adapter
        elmClient = Elm327Client(bluetoothAdapter, this)
        otaUpdater = OtaUpdater(
            activity = this,
            onBeforeExternalActivity = { suppressAutoMiniOnce = true }
        ) { status ->
            evalJs("window.OBD2Cluster && window.OBD2Cluster.onOtaStatus($status)")
        }
        audioManager = getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        locationManager = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        try {
            tts = TextToSpeech(this, this)
        } catch (_: Exception) {
            tts = null
        }

        rootContainer = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#020305"))
        }
        setContentView(rootContainer)
        createAndAttachWebView()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                moveTaskToBack(true)
            }
        })

        ensureBluetoothPermissions(requestIfMissing = true)
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun createAndAttachWebView() {
        val wv = WebView(this).apply {
            setBackgroundColor(Color.parseColor("#020305"))
            overScrollMode = View.OVER_SCROLL_NEVER
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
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
            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: ConsoleMessage?): Boolean {
                    if (consoleMessage?.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                        lastWebError = "${consoleMessage.sourceId()}:${consoleMessage.lineNumber()} ${consoleMessage.message()}"
                            .take(240)
                    }
                    return super.onConsoleMessage(consoleMessage)
                }
            }
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(
                    view: WebView?,
                    request: WebResourceRequest?
                ): WebResourceResponse? {
                    val uri = request?.url ?: return null
                    return assetLoader.shouldInterceptRequest(uri)
                }

                override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                    val url = request?.url?.toString() ?: return true
                    if (url.startsWith(ASSET_BASE_URL) || url.startsWith("file:///android_asset/")) {
                        return false
                    }
                    if (url.startsWith("https://", ignoreCase = true)) {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
                        } catch (_: Exception) {
                        }
                    }
                    return true
                }

                override fun onReceivedError(
                    view: WebView?,
                    request: WebResourceRequest?,
                    error: WebResourceError?
                ) {
                    if (request?.isForMainFrame == true) {
                        val desc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                            error?.description?.toString() ?: "Load error"
                        } else {
                            "Load error"
                        }
                        lastWebError = desc.take(180)
                    }
                }

                override fun onRenderProcessGone(
                    view: WebView?,
                    detail: RenderProcessGoneDetail?
                ): Boolean {
                    rendererCrashed = true
                    lastWebError = "WebView renderer restarted (switched to SW render)"
                    renderRecoveryCount++
                    if (renderRecoveryCount <= 3) {
                        mainHandler.postDelayed({
                            if (!isFinishing && !isDestroyed) {
                                try {
                                    rootContainer.removeAllViews()
                                    view?.destroy()
                                } catch (_: Exception) {
                                }
                                createAndAttachWebView()
                            }
                        }, 250L)
                    }
                    return true
                }
            }
            addJavascriptInterface(ObdJsBridge(), "AndroidOBD")
        }

        applyWebViewLayerType(wv)
        webView = wv
        rootContainer.removeAllViews()
        rootContainer.addView(
            wv,
            FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
        )
        wv.loadUrl("${ASSET_BASE_URL}index.html")
    }

    override fun onResume() {
        super.onResume()
        suppressAutoMiniOnce = false
        if (OverlayHudService.activeInstance != null) {
            try {
                stopService(Intent(this, OverlayHudService::class.java))
            } catch (_: Exception) {
            }
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        val wasSuppressed = suppressAutoMiniOnce
        suppressAutoMiniOnce = false
        val hasPerm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            Settings.canDrawOverlays(this)
        } else true
        if (!ElmParsers.shouldAutoStartOverlayOnHome(autoMiniOnHome, isObdConnected, hasPerm, wasSuppressed)) {
            return
        }
        try {
            ContextCompat.startForegroundService(
                this,
                Intent(this, OverlayHudService::class.java)
            )
            mainHandler.postDelayed({ pushOverlayTelemetry() }, 180L)
        } catch (_: Exception) {
        }
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) enableImmersiveFullscreen()
    }

    override fun onDestroy() {
        stopBtAndBleScanInternal(emitDone = false)
        unregisterBtReceiver()
        stopGpsUpdates()
        try {
            stopService(Intent(this, OverlayHudService::class.java))
        } catch (_: Exception) {
        }
        abandonAudioDuck()
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (_: Exception) {
        }
        tts = null
        elmClient.disconnect()
        try {
            rootContainer.removeAllViews()
            webView.destroy()
        } catch (_: Exception) {
        }
        super.onDestroy()
    }

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            try {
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
            } catch (_: Exception) {
                ttsReady = false
            }
        } else {
            ttsReady = false
        }
    }

    private fun enableImmersiveFullscreen() {
        try {
            WindowCompat.setDecorFitsSystemWindows(window, false)
            val controller = WindowInsetsControllerCompat(window, window.decorView)
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            controller.hide(WindowInsetsCompat.Type.systemBars())
        } catch (_: Exception) {
        }
    }

    private fun requiredBtPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN,
                Manifest.permission.ACCESS_FINE_LOCATION
            )
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }
    }

    private fun hasCoreBtPermissions(): Boolean {
        val core = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN)
        } else {
            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION)
        }
        return core.all { perm ->
            ContextCompat.checkSelfPermission(this, perm) == PackageManager.PERMISSION_GRANTED
        }
    }

    private fun hasLocationPermission(): Boolean {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED ||
            ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) ==
            PackageManager.PERMISSION_GRANTED
    }

    private fun ensureBluetoothPermissions(requestIfMissing: Boolean): Boolean {
        if (hasCoreBtPermissions()) return true
        if (requestIfMissing) {
            suppressAutoMiniOnce = true
            ActivityCompat.requestPermissions(this, requiredBtPermissions(), REQ_BT_PERMS)
        }
        return false
    }

    private fun ensureBtReceiverRegistered() {
        if (btReceiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(BluetoothDevice.ACTION_FOUND)
            addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED)
            addAction(BluetoothDevice.ACTION_BOND_STATE_CHANGED)
        }
        try {
            ContextCompat.registerReceiver(this, btReceiver, filter, ContextCompat.RECEIVER_EXPORTED)
            btReceiverRegistered = true
        } catch (_: Exception) {
        }
    }

    private fun unregisterBtReceiver() {
        if (!btReceiverRegistered) return
        try {
            unregisterReceiver(btReceiver)
        } catch (_: Exception) {
        }
        btReceiverRegistered = false
    }

    private fun recordDiscoveredDevice(address: String, name: String?, transport: String, bonded: Boolean) {
        synchronized(discoveredMap) {
            val prev = discoveredMap[address]
            val finalName = if (!name.isNullOrBlank()) name else prev?.optString("name", "").orEmpty().ifEmpty { "Unknown ($address)" }
            val finalTransport = if (prev?.optString("transport") == "ble" || transport == "ble") {
                if (prev?.optString("transport") == "bt" && transport == "bt") "bt" else transport
            } else "bt"
            val obj = JSONObject().apply {
                put("name", finalName)
                put("address", address)
                put("transport", finalTransport)
                put("bonded", bonded || (prev?.optBoolean("bonded", false) == true))
                put("isObdHint", ElmParsers.isObdDeviceHint(finalName))
            }
            discoveredMap[address] = obj
        }
    }

    private fun pushDiscoveredDevicesToJs(scanning: Boolean) {
        val arr = JSONArray()
        synchronized(discoveredMap) {
            for (v in discoveredMap.values) {
                arr.put(v)
            }
        }
        val payload = JSONObject().apply {
            put("scanning", scanning)
            put("devices", arr)
        }
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onDiscoveredDevices($payload)")
    }

    @SuppressLint("MissingPermission")
    private fun startBtAndBleScanInternal() {
        val adapter = bluetoothAdapter
        if (adapter == null) {
            onStatus(JSONObject().apply {
                put("state", "error")
                put("title", "เครื่องนี้ไม่มีฮาร์ดแวร์ Bluetooth")
                put("message", "ลองใช้ ELM327 Wi-Fi (192.168.0.10:35000)")
            })
            return
        }
        if (!adapter.isEnabled) {
            onStatus(JSONObject().apply {
                put("state", "error")
                put("title", "Bluetooth ปิดอยู่")
                put("message", "กรุณาเปิด Bluetooth ในตั้งค่าจอรถก่อนสแกน")
            })
            return
        }

        ensureBtReceiverRegistered()
        stopBtAndBleScanInternal(emitDone = false)
        synchronized(discoveredMap) { discoveredMap.clear() }

        // Seed currently bonded devices first
        try {
            for (dev in adapter.bondedDevices) {
                val addr = dev.address ?: continue
                val name = dev.name ?: "Paired Device"
                val isLe = dev.type == BluetoothDevice.DEVICE_TYPE_LE
                recordDiscoveredDevice(addr, name, if (isLe) "ble" else "bt", bonded = true)
            }
        } catch (_: SecurityException) {
        }
        pushDiscoveredDevicesToJs(scanning = true)

        try {
            if (adapter.isDiscovering) adapter.cancelDiscovery()
            adapter.startDiscovery()
        } catch (_: Exception) {
        }

        try {
            if (packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)) {
                val scanner = adapter.bluetoothLeScanner
                if (scanner != null) {
                    bleScanner = scanner
                    bleScanActive = true
                    scanner.startScan(bleScanCallback)
                }
            }
        } catch (_: Exception) {
            bleScanActive = false
        }

        mainHandler.removeCallbacks(scanTimeoutRunnable)
        mainHandler.postDelayed(scanTimeoutRunnable, 10000L)
    }

    @SuppressLint("MissingPermission")
    private fun stopBtAndBleScanInternal(emitDone: Boolean) {
        mainHandler.removeCallbacks(scanTimeoutRunnable)
        try {
            if (hasCoreBtPermissions() && bluetoothAdapter?.isDiscovering == true) {
                bluetoothAdapter?.cancelDiscovery()
            }
        } catch (_: Exception) {
        }
        if (bleScanActive) {
            try {
                bleScanner?.stopScan(bleScanCallback)
            } catch (_: Exception) {
            }
            bleScanActive = false
        }
        if (emitDone) {
            pushDiscoveredDevicesToJs(scanning = false)
        }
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
        if (hasCoreBtPermissions()) {
            val pairedJson = buildPairedDevicesJson()
            evalJs("window.OBD2Cluster && window.OBD2Cluster.onPairedDevices(${JSONObject.quote(pairedJson)})")
            val pendingBt = pendingBtAddress
            pendingBtAddress = null
            val pendingBle = pendingBleAddress
            pendingBleAddress = null
            val wantScan = pendingBtScan
            pendingBtScan = false
            when {
                wantScan -> startBtAndBleScanInternal()
                !pendingBle.isNullOrBlank() -> elmClient.connectBle(pendingBle, this)
                !pendingBt.isNullOrBlank() -> elmClient.connectBluetooth(pendingBt)
            }
        } else {
            pendingBtScan = false
            pendingBtAddress = null
            pendingBleAddress = null
            val err = JSONObject().apply {
                put("state", "error")
                put("title", "ยังไม่ได้รับสิทธิ์ Bluetooth / Location")
                put("message", "กรุณากดอนุญาตสิทธิ์ตำแหน่งและอุปกรณ์ใกล้เคียงเพื่อค้นหา ELM327")
            }
            onStatus(err)
        }
    }

    @SuppressLint("MissingPermission")
    private fun buildPairedDevicesJson(): String {
        val arr = JSONArray()
        val adapter = bluetoothAdapter ?: return "[]"
        if (!hasCoreBtPermissions()) return "[]"
        val bonded = try {
            adapter.bondedDevices
        } catch (_: SecurityException) {
            emptySet()
        }
        for (dev in bonded) {
            val name = dev.name ?: "Bluetooth Device"
            val isLe = try { dev.type == BluetoothDevice.DEVICE_TYPE_LE } catch (_: SecurityException) { false }
            arr.put(JSONObject().apply {
                put("name", name)
                put("address", dev.address ?: "")
                put("transport", if (isLe) "ble" else "bt")
                put("bonded", true)
                put("isObdHint", ElmParsers.isObdDeviceHint(name))
            })
        }
        return arr.toString()
    }

    private fun buildDiagnosticsJson(): String {
        val wvPkg = try { WebViewCompat.getCurrentWebViewPackage(this) } catch (_: Exception) { null }
        val wvVer = wvPkg?.versionName ?: ""
        val wvMajor = ElmParsers.extractChromeMajorVersion(wvVer)
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val lowRam = am?.isLowRamDevice ?: false
        val isAc8227 = ElmParsers.isAc8227lHardware(
            Build.MODEL, Build.HARDWARE, Build.BOARD, Build.PRODUCT, Build.DEVICE, Build.BRAND, Build.FINGERPRINT
        ) || lowRam || (wvMajor in 1..85)
        val locEnabled = locationManager?.let {
            try { LocationManagerCompat.isLocationEnabled(it) } catch (_: Exception) { true }
        } ?: true

        return JSONObject().apply {
            put("sdkInt", Build.VERSION.SDK_INT)
            put("release", Build.VERSION.RELEASE ?: "")
            put("model", Build.MODEL ?: "")
            put("hardware", Build.HARDWARE ?: "")
            put("webviewPkg", wvPkg?.packageName ?: "")
            put("webviewVersion", wvVer)
            put("webviewMajor", wvMajor)
            put("isLowRam", lowRam)
            put("isAc8227lLikely", isAc8227)
            put("renderMode", renderMode)
            put("activeLayer", activeLayer)
            put("btSupported", bluetoothAdapter != null)
            put("btEnabled", bluetoothAdapter?.isEnabled == true)
            put("locationEnabled", locEnabled)
            put("hasBtPerm", hasCoreBtPermissions())
            put("hasLocationPerm", hasLocationPermission())
            put("lastWebError", lastWebError)
        }.toString()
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

    private fun computeShouldUseSwRender(): Boolean {
        val wvPkg = try { WebViewCompat.getCurrentWebViewPackage(this) } catch (_: Exception) { null }
        val wvMajor = ElmParsers.extractChromeMajorVersion(wvPkg?.versionName)
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val lowRam = am?.isLowRamDevice ?: false
        val isAc8227 = ElmParsers.isAc8227lHardware(
            Build.MODEL, Build.HARDWARE, Build.BOARD, Build.PRODUCT, Build.DEVICE, Build.BRAND, Build.FINGERPRINT
        ) || lowRam
        return ElmParsers.shouldUseSoftwareRender(renderMode, isAc8227, wvMajor, rendererCrashed)
    }

    private fun applyWebViewLayerType(wv: WebView): String {
        val useSw = computeShouldUseSwRender()
        activeLayer = if (useSw) "sw" else "hw"
        try {
            wv.setLayerType(if (useSw) View.LAYER_TYPE_SOFTWARE else View.LAYER_TYPE_HARDWARE, null)
        } catch (_: Exception) {
        }
        return activeLayer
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

        val delayMs: Long
        synchronized(telemetryLock) {
            val merged = pendingTelemetry ?: JSONObject()
            val keys = data.keys()
            while (keys.hasNext()) {
                val k = keys.next()
                merged.put(k, data.opt(k))
            }
            pendingTelemetry = merged
            if (telemetryFlushQueued) return
            telemetryFlushQueued = true
            val elapsed = System.currentTimeMillis() - lastTelemetryDispatchMs
            delayMs = if (elapsed >= 45L) 0L else (45L - elapsed)
        }

        mainHandler.postDelayed({
            val toSend: JSONObject?
            synchronized(telemetryLock) {
                telemetryFlushQueued = false
                toSend = pendingTelemetry
                pendingTelemetry = null
                lastTelemetryDispatchMs = System.currentTimeMillis()
            }
            if (toSend != null && !isFinishing && !isDestroyed && ::webView.isInitialized) {
                try {
                    webView.evaluateJavascript("window.OBD2Cluster && window.OBD2Cluster.onTelemetry($toSend)", null)
                } catch (_: Exception) {
                }
            }
        }, delayMs)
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
        val st = status.optString("state", "")
        if (st == "connected") isObdConnected = true
        else if (st == "disconnected" || st == "error") isObdConnected = false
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

    override fun onCapabilityScan(report: JSONObject) {
        evalJs("window.OBD2Cluster && window.OBD2Cluster.onCapabilityScan($report)")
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
        if (!hasLocationPermission()) {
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
            if (!isFinishing && !isDestroyed && ::webView.isInitialized) {
                try {
                    webView.evaluateJavascript(script, null)
                } catch (_: Exception) {
                }
            }
        }
    }

    private inner class ObdJsBridge {
        @JavascriptInterface
        fun getDeviceDiagnostics(): String = buildDiagnosticsJson()

        @JavascriptInterface
        fun setRenderMode(mode: String): String {
            val clean = when (mode.lowercase(Locale.US)) {
                "sw" -> "sw"
                "hw" -> "hw"
                else -> "auto"
            }
            renderMode = clean
            getSharedPreferences(BootReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_RENDER_MODE, clean)
                .apply()
            runOnUiThread {
                if (::webView.isInitialized) {
                    applyWebViewLayerType(webView)
                }
            }
            return if (computeShouldUseSwRender()) "sw" else "hw"
        }

        @JavascriptInterface
        fun getPairedDevices(): String {
            if (!ensureBluetoothPermissions(requestIfMissing = true)) {
                return "[]"
            }
            return buildPairedDevicesJson()
        }

        @JavascriptInterface
        fun startBtDiscovery() {
            if (!ensureBluetoothPermissions(requestIfMissing = true)) {
                pendingBtScan = true
                return
            }
            runOnUiThread { startBtAndBleScanInternal() }
        }

        @JavascriptInterface
        fun stopBtDiscovery() {
            runOnUiThread { stopBtAndBleScanInternal(emitDone = true) }
        }

        @JavascriptInterface
        fun connectBluetooth(address: String) {
            runOnUiThread { stopBtAndBleScanInternal(emitDone = false) }
            if (!ensureBluetoothPermissions(requestIfMissing = true)) {
                pendingBtAddress = address
                return
            }
            elmClient.connectBluetooth(address)
        }

        @JavascriptInterface
        fun connectBle(address: String) {
            runOnUiThread { stopBtAndBleScanInternal(emitDone = false) }
            if (!ensureBluetoothPermissions(requestIfMissing = true)) {
                pendingBleAddress = address
                return
            }
            elmClient.connectBle(address, this@MainActivity)
        }

        @JavascriptInterface
        fun connectWifi(host: String, port: Int) {
            runOnUiThread { stopBtAndBleScanInternal(emitDone = false) }
            elmClient.connectWifi(host, port)
        }

        @JavascriptInterface
        fun disconnect() {
            pendingBtAddress = null
            pendingBleAddress = null
            pendingBtScan = false
            runOnUiThread { stopBtAndBleScanInternal(emitDone = false) }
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
                    suppressAutoMiniOnce = true
                    startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
                } catch (_: Exception) {
                }
            }
        }

        @JavascriptInterface
        fun openLocationSettings() {
            runOnUiThread {
                try {
                    suppressAutoMiniOnce = true
                    startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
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
        fun installOtaTag(tag: String) {
            otaUpdater.downloadAndInstallTag(tag)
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
        fun requestCapabilityScan() {
            elmClient.requestCapabilityScan()
        }

        @JavascriptInterface
        fun saveTextFile(filename: String, content: String): String {
            val safeName = filename.replace(Regex("[^A-Za-z0-9._-]"), "_").ifBlank { "obd-report.txt" }
            val mime = when {
                safeName.endsWith(".html", ignoreCase = true) -> "text/html"
                safeName.endsWith(".json", ignoreCase = true) -> "application/json"
                safeName.endsWith(".csv", ignoreCase = true) -> "text/csv"
                else -> "text/plain"
            }
            return try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Downloads.DISPLAY_NAME, safeName)
                        put(MediaStore.Downloads.MIME_TYPE, mime)
                        put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS)
                    }
                    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                        ?: throw IllegalStateException("Cannot create Downloads entry")
                    contentResolver.openOutputStream(uri)?.use { os ->
                        os.write(content.toByteArray(Charsets.UTF_8))
                    } ?: throw IllegalStateException("Cannot open Downloads stream")
                    JSONObject().apply {
                        put("ok", true)
                        put("path", "Downloads/$safeName")
                    }.toString()
                } else {
                    val dir = getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: filesDir
                    val outFile = java.io.File(dir, safeName)
                    outFile.writeText(content, Charsets.UTF_8)
                    JSONObject().apply {
                        put("ok", true)
                        put("path", outFile.absolutePath)
                    }.toString()
                }
            } catch (e: Exception) {
                JSONObject().apply {
                    put("ok", false)
                    put("message", e.message ?: "Save failed")
                }.toString()
            }
        }

        @JavascriptInterface
        fun shareTextReport(title: String, content: String) {
            runOnUiThread {
                try {
                    suppressAutoMiniOnce = true
                    val sendIntent = Intent(Intent.ACTION_SEND).apply {
                        type = "text/plain"
                        putExtra(Intent.EXTRA_SUBJECT, title.ifBlank { "OBD2 Capability Report" })
                        putExtra(Intent.EXTRA_TEXT, content)
                    }
                    startActivity(Intent.createChooser(sendIntent, title.ifBlank { "แชร์รายงาน OBD2" }))
                } catch (_: Exception) {
                }
            }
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
        fun setAutoMiniOnHome(mode: String) {
            val clean = when (mode.lowercase(Locale.US)) {
                "off" -> "off"
                "obd" -> "obd"
                else -> "always"
            }
            autoMiniOnHome = clean
            getSharedPreferences(BootReceiver.PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString(KEY_AUTO_MINI_HOME, clean)
                .apply()
        }

        @JavascriptInterface
        fun requestOverlayPermission() {
            runOnUiThread {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(this@MainActivity)) {
                    try {
                        suppressAutoMiniOnce = true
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
                try {
                    stopService(Intent(this@MainActivity, OverlayHudService::class.java))
                } catch (_: Exception) {
                }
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

        @JavascriptInterface
        fun sendMediaKey(action: String) {
            val am = audioManager ?: return
            val code = when (action.lowercase(Locale.US)) {
                "prev" -> KeyEvent.KEYCODE_MEDIA_PREVIOUS
                "next" -> KeyEvent.KEYCODE_MEDIA_NEXT
                else -> KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
            }
            try {
                val now = android.os.SystemClock.uptimeMillis()
                am.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_DOWN, code, 0))
                am.dispatchMediaKeyEvent(KeyEvent(now, now, KeyEvent.ACTION_UP, code, 0))
            } catch (_: Exception) {
            }
        }
    }

    companion object {
        private const val ASSET_BASE_URL = "https://appassets.androidplatform.net/assets/"
        private const val KEY_RENDER_MODE = "render_mode"
        private const val KEY_AUTO_MINI_HOME = "auto_mini_on_home"
        private const val REQ_BT_PERMS = 1001
        private const val REQ_GPS_PERMS = 1002
    }
}
