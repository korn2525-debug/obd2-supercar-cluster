package com.attrage.obd2cluster

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Optionally auto-launches MainActivity when the AC8227L Android head unit finishes booting.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        ) {
            val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            if (!prefs.getBoolean(KEY_BOOT_AUTO_LAUNCH, false)) return

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            }
            try {
                context.startActivity(launchIntent)
            } catch (_: Exception) {
            }
        }
    }

    companion object {
        const val PREFS_NAME = "obd2_cluster_prefs"
        const val KEY_BOOT_AUTO_LAUNCH = "boot_auto_launch"
    }
}
