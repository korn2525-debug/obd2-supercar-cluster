package com.attrage.obd2cluster

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import androidx.core.app.NotificationCompat
import java.util.Locale

/**
 * Foreground draggable floating HUD card that stays alive over Google Maps / media apps.
 */
class OverlayHudService : Service() {

    private var windowManager: WindowManager? = null
    private var rootView: LinearLayout? = null

    private lateinit var tvGear: TextView
    private lateinit var tvBrake: TextView
    private lateinit var tvSpeed: TextView
    private lateinit var tvRpm: TextView
    private lateinit var tvEct: TextView
    private lateinit var tvVolt: TextView
    private lateinit var tvTurn: TextView

    private val mainHandler = Handler(Looper.getMainLooper())

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        activeInstance = this
        ensureForeground()
        windowManager = getSystemService(WINDOW_SERVICE) as? WindowManager
        createFloatingView()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        ensureForeground()
        return START_STICKY
    }

    override fun onDestroy() {
        if (activeInstance === this) activeInstance = null
        mainHandler.removeCallbacksAndMessages(null)
        rootView?.let { v ->
            try {
                windowManager?.removeView(v)
            } catch (_: Exception) {
            }
        }
        rootView = null
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
            stopForeground(STOP_FOREGROUND_REMOVE)
        } else {
            @Suppress("DEPRECATION")
            stopForeground(true)
        }
        super.onDestroy()
    }

    private fun ensureForeground() {
        val nm = getSystemService(NOTIFICATION_SERVICE) as? NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm != null) {
            if (nm.getNotificationChannel(CHANNEL_ID) == null) {
                val ch = NotificationChannel(
                    CHANNEL_ID,
                    "OBD2 Floating Overlay",
                    NotificationManager.IMPORTANCE_LOW
                ).apply {
                    description = "Keeps the floating speedometer HUD visible over navigation"
                    setShowBadge(false)
                }
                nm.createNotificationChannel(ch)
            }
        }

        val reopenIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        }
        val piFlags = PendingIntent.FLAG_UPDATE_CURRENT or
            (if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0)
        val pendingOpen = PendingIntent.getActivity(this, 0, reopenIntent, piFlags)

        val notif: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_launcher)
            .setContentTitle("OBD2 Supercar Cluster")
            .setContentText("Floating HUD กำลังแสดงบนหน้าจอ — แตะเพื่อขยายเต็มจอ")
            .setOngoing(true)
            .setSilent(true)
            .setContentIntent(pendingOpen)
            .build()

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE)
        } else {
            startForeground(NOTIF_ID, notif)
        }
    }

    private fun dp(v: Int): Int = TypedValue.applyDimension(
        TypedValue.COMPLEX_UNIT_DIP,
        v.toFloat(),
        resources.displayMetrics
    ).toInt()

    @SuppressLint("ClickableViewAccessibility")
    private fun createFloatingView() {
        val wm = windowManager ?: run { stopSelf(); return }

        val bg = GradientDrawable().apply {
            setColor(Color.argb(235, 8, 13, 24))
            cornerRadius = dp(14).toFloat()
            setStroke(dp(2), Color.parseColor("#E2B857"))
        }

        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            background = bg
            setPadding(dp(12), dp(8), dp(12), dp(8))
        }

        val topRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        tvGear = TextView(this).apply {
            text = "GEAR P"
            setTextColor(Color.parseColor("#E2B857"))
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, dp(6), 0)
        }

        tvBrake = TextView(this).apply {
            text = ""
            setTextColor(Color.parseColor("#FF2D20"))
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(0, 0, dp(6), 0)
        }

        tvTurn = TextView(this).apply {
            text = "◀  ▶"
            setTextColor(Color.parseColor("#334155"))
            textSize = 11f
            typeface = Typeface.DEFAULT_BOLD
            layoutParams = LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f)
            gravity = Gravity.CENTER
        }

        val btnExpand = TextView(this).apply {
            text = "⤢"
            setTextColor(Color.parseColor("#F5D061"))
            textSize = 14f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(8), dp(2), dp(8), dp(2))
            setOnClickListener {
                val i = Intent(this@OverlayHudService, MainActivity::class.java).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                }
                startActivity(i)
                stopSelf()
            }
        }

        val btnClose = TextView(this).apply {
            text = "✕"
            setTextColor(Color.parseColor("#94A3B8"))
            textSize = 13f
            typeface = Typeface.DEFAULT_BOLD
            setPadding(dp(6), dp(2), dp(2), dp(2))
            setOnClickListener { stopSelf() }
        }

        topRow.addView(tvGear)
        topRow.addView(tvBrake)
        topRow.addView(tvTurn)
        topRow.addView(btnExpand)
        topRow.addView(btnClose)

        val midRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.BOTTOM
            setPadding(0, dp(2), 0, dp(2))
        }

        tvSpeed = TextView(this).apply {
            text = "0"
            setTextColor(Color.WHITE)
            textSize = 32f
            typeface = Typeface.MONOSPACE
            setTypeface(typeface, Typeface.BOLD)
            setPadding(0, 0, dp(6), 0)
        }

        val unitLbl = TextView(this).apply {
            text = "km/h"
            setTextColor(Color.parseColor("#94A3B8"))
            textSize = 10f
            setPadding(0, 0, dp(12), dp(5))
        }

        tvRpm = TextView(this).apply {
            text = "850 RPM"
            setTextColor(Color.parseColor("#F5D061"))
            textSize = 13f
            typeface = Typeface.MONOSPACE
            setTypeface(typeface, Typeface.BOLD)
            setPadding(0, 0, 0, dp(4))
        }

        midRow.addView(tvSpeed)
        midRow.addView(unitLbl)
        midRow.addView(tvRpm)

        val botRow = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
        }

        tvEct = TextView(this).apply {
            text = "ECT 86°C"
            setTextColor(Color.parseColor("#CBD5E1"))
            textSize = 11.5f
            typeface = Typeface.MONOSPACE
            setPadding(0, 0, dp(12), 0)
        }

        tvVolt = TextView(this).apply {
            text = "13.8V"
            setTextColor(Color.parseColor("#38BDF8"))
            textSize = 11.5f
            typeface = Typeface.MONOSPACE
        }

        botRow.addView(tvEct)
        botRow.addView(tvVolt)

        container.addView(topRow)
        container.addView(midRow)
        container.addView(botRow)

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val prefs = getSharedPreferences(BootReceiver.PREFS_NAME, MODE_PRIVATE)
        val savedX = prefs.getInt(KEY_OVERLAY_X, dp(18))
        val savedY = prefs.getInt(KEY_OVERLAY_Y, dp(18))

        val lp = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = savedX
            y = savedY
        }

        var initialX = 0
        var initialY = 0
        var touchX = 0f
        var touchY = 0f
        var moved = false
        val tapSlop = dp(10)
        container.setOnTouchListener(object : View.OnTouchListener {
            override fun onTouch(v: View?, event: MotionEvent): Boolean {
                when (event.actionMasked) {
                    MotionEvent.ACTION_DOWN -> {
                        initialX = lp.x
                        initialY = lp.y
                        touchX = event.rawX
                        touchY = event.rawY
                        moved = false
                        return true
                    }
                    MotionEvent.ACTION_MOVE -> {
                        val dx = (event.rawX - touchX).toInt()
                        val dy = (event.rawY - touchY).toInt()
                        if (kotlin.math.abs(dx) > tapSlop || kotlin.math.abs(dy) > tapSlop) {
                            moved = true
                        }
                        if (moved) {
                            lp.x = initialX + dx
                            lp.y = initialY + dy
                            try {
                                wm.updateViewLayout(container, lp)
                            } catch (_: Exception) {
                            }
                        }
                        return true
                    }
                    MotionEvent.ACTION_UP -> {
                        if (moved) {
                            prefs.edit()
                                .putInt(KEY_OVERLAY_X, lp.x)
                                .putInt(KEY_OVERLAY_Y, lp.y)
                                .apply()
                        } else {
                            val i = Intent(this@OverlayHudService, MainActivity::class.java).apply {
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
                            }
                            try {
                                startActivity(i)
                            } catch (_: Exception) {
                            }
                            stopSelf()
                        }
                        return true
                    }
                }
                return false
            }
        })

        try {
            wm.addView(container, lp)
            rootView = container
        } catch (_: Exception) {
            stopSelf()
        }
    }

    fun updateTelemetry(
        speed: Int,
        gear: String,
        rpm: Int,
        ect: Int,
        ectStage: String,
        volt: Double,
        turnLeft: Boolean,
        turnRight: Boolean,
        handbrake: Boolean = false
    ) {
        mainHandler.post {
            if (rootView == null) return@post
            tvSpeed.text = speed.toString()
            tvGear.text = gear
            if (handbrake) {
                tvBrake.text = if (speed >= 5) "⚠ (P)!!" else "(P)"
                tvBrake.setTextColor(Color.parseColor("#FF2D20"))
            } else {
                tvBrake.text = ""
            }
            tvRpm.text = "$rpm RPM"
            tvEct.text = "ECT ${ect}°C"
            tvEct.setTextColor(
                when (ectStage) {
                    "critical" -> Color.parseColor("#FF2D20")
                    "prewarn" -> Color.parseColor("#FBBF24")
                    "cold" -> Color.parseColor("#38BDF8")
                    else -> Color.parseColor("#CBD5E1")
                }
            )
            tvVolt.text = String.format(Locale.US, "%.1fV", volt)
            val lTxt = if (turnLeft) "◀" else "·"
            val rTxt = if (turnRight) "▶" else "·"
            tvTurn.text = "$lTxt   $rTxt"
            tvTurn.setTextColor(
                if (turnLeft || turnRight) Color.parseColor("#22C55E") else Color.parseColor("#334155")
            )
        }
    }

    companion object {
        private const val CHANNEL_ID = "obd2_overlay_channel"
        private const val NOTIF_ID = 5201
        private const val KEY_OVERLAY_X = "overlay_pos_x"
        private const val KEY_OVERLAY_Y = "overlay_pos_y"

        @Volatile
        var activeInstance: OverlayHudService? = null
    }
}
