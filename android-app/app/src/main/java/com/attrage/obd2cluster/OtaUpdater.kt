package com.attrage.obd2cluster

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Checks GitHub Releases for newer APK versions, downloads into cache/ota/,
 * and triggers Android's package installer via FileProvider.
 */
class OtaUpdater(
    private val activity: Activity,
    private val repo: String = "korn2525-debug/obd2-supercar-cluster",
    private val onStatus: (JSONObject) -> Unit
) {
    private val busy = AtomicBoolean(false)

    @Volatile
    private var latestApkUrl: String? = null

    @Volatile
    private var latestTag: String = ""

    fun checkLatest() {
        if (!busy.compareAndSet(false, true)) return
        Thread({
            try {
                val curVer = currentVersionName()
                emit("กำลังตรวจสอบอัปเดต (ปัจจุบัน v$curVer)...", "เชื่อมต่อ github.com/$repo/releases/latest", false)

                val conn = openConnection("https://api.github.com/repos/$repo/releases/latest", 8000, 8000).apply {
                    setRequestProperty("Accept", "application/vnd.github+json")
                }
                val code = conn.responseCode
                if (code == 404) {
                    emit("ปัจจุบัน v$curVer (ยังไม่มี Release บน GitHub)", "เผยแพร่ Release ก่อนใช้งาน OTA", false)
                    return@Thread
                }
                if (code !in 200..299) {
                    emit("เช็กอัปเดตไม่สำเร็จ (HTTP $code)", "ตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่", false)
                    return@Thread
                }

                val body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                conn.disconnect()

                val rel = JSONObject(body)
                val tag = rel.optString("tag_name", "").trim()
                val relName = rel.optString("name", tag).trim()
                val assets = rel.optJSONArray("assets")

                var apkUrl: String? = null
                var apkSize = 0L
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val a = assets.optJSONObject(i) ?: continue
                        val name = a.optString("name", "")
                        if (name.endsWith(".apk", ignoreCase = true)) {
                            apkUrl = a.optString("browser_download_url", "").ifEmpty { null }
                            apkSize = a.optLong("size", 0L)
                            break
                        }
                    }
                }

                if (compareSemver(tag, curVer) > 0 && apkUrl != null) {
                    latestApkUrl = apkUrl
                    latestTag = tag
                    val sizeTxt = if (apkSize > 0L) {
                        String.format(Locale.US, " (%.1f MB)", apkSize / 1048576.0)
                    } else ""
                    emit("พบเวอร์ชันใหม่ $tag!", "${relName.ifEmpty { "OBD2 Supercar Cluster" }}$sizeTxt — พร้อมติดตั้ง", true)
                } else {
                    latestApkUrl = null
                    latestTag = tag
                    val sub = if (tag.isNotEmpty()) "Release ล่าสุด: $tag" else "ไม่พบเวอร์ชันที่ใหม่กว่า"
                    emit("เป็นเวอร์ชันล่าสุดแล้ว (v$curVer)", sub, false)
                }
            } catch (e: Exception) {
                emit("ไม่สามารถเชื่อมต่อ GitHub Releases", e.message ?: "Network error", false)
            } finally {
                busy.set(false)
            }
        }, "OTA-Check").start()
    }

    fun downloadAndInstall() {
        val url = latestApkUrl
        if (url.isNullOrBlank()) {
            emit("ยังไม่มีไฟล์อัปเดต", "กดปุ่มเช็กอัปเดตก่อนติดตั้ง", false)
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !activity.packageManager.canRequestPackageInstalls()
        ) {
            emit("กรุณาอนุญาตสิทธิ์ติดตั้งแอป", "เปิด \"อนุญาตจากแหล่งนี้\" แล้วกดติดตั้งอีกครั้ง", true)
            activity.runOnUiThread {
                try {
                    val intent = Intent(
                        Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:${activity.packageName}")
                    )
                    activity.startActivity(intent)
                } catch (_: Exception) {
                }
            }
            return
        }

        if (!busy.compareAndSet(false, true)) return
        Thread({
            try {
                emit("กำลังดาวน์โหลด $latestTag...", "เริ่มต้นดาวน์โหลดไฟล์ติดตั้ง (.apk)", false)
                val otaDir = File(activity.cacheDir, "ota").apply { mkdirs() }
                val tmpFile = File(otaDir, "update.apk.tmp")
                val apkFile = File(otaDir, "update.apk")

                val conn = openWithRedirects(url)
                val code = conn.responseCode
                if (code !in 200..299) {
                    emit("ดาวน์โหลดไม่สำเร็จ (HTTP $code)", "ลองเช็กอัปเดตและดาวน์โหลดใหม่อีกครั้ง", true)
                    conn.disconnect()
                    return@Thread
                }

                val totalBytes = conn.contentLengthLong
                var downloaded = 0L
                var lastPct = -5

                conn.inputStream.use { input ->
                    FileOutputStream(tmpFile).use { output ->
                        val buf = ByteArray(16 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n < 0) break
                            output.write(buf, 0, n)
                            downloaded += n
                            if (totalBytes > 0L) {
                                val pct = ((downloaded * 100L) / totalBytes).toInt()
                                if (pct >= lastPct + 5 || pct == 100) {
                                    lastPct = pct
                                    emit("กำลังดาวน์โหลด $latestTag ($pct%)", String.format(Locale.US, "%.1f / %.1f MB", downloaded / 1048576.0, totalBytes / 1048576.0), false)
                                }
                            }
                        }
                        output.flush()
                    }
                }
                conn.disconnect()

                if (apkFile.exists()) apkFile.delete()
                if (!tmpFile.renameTo(apkFile)) {
                    tmpFile.copyTo(apkFile, overwrite = true)
                    tmpFile.delete()
                }

                val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", apkFile)
                emit("ดาวน์โหลดสำเร็จ!", "กำลังเปิดหน้าติดตั้ง Android...", true)

                activity.runOnUiThread {
                    try {
                        val installIntent = Intent(Intent.ACTION_VIEW).apply {
                            setDataAndType(uri, "application/vnd.android.package-archive")
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        }
                        activity.startActivity(installIntent)
                    } catch (e: Exception) {
                        emit("เปิดหน้าติดตั้งไม่สำเร็จ", e.message ?: "Installer error", true)
                    }
                }
            } catch (e: Exception) {
                emit("ดาวน์โหลดไฟล์อัปเดตล้มเหลว", e.message ?: "Download error", true)
            } finally {
                busy.set(false)
            }
        }, "OTA-Download").start()
    }

    private fun openWithRedirects(startUrl: String): HttpURLConnection {
        var currentUrl = startUrl
        repeat(6) {
            val conn = openConnection(currentUrl, 12000, 20000)
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                if (!loc.isNullOrBlank()) {
                    currentUrl = URL(URL(currentUrl), loc).toString()
                    return@repeat
                }
            }
            return conn
        }
        return openConnection(currentUrl, 12000, 20000)
    }

    private fun openConnection(urlStr: String, connectMs: Int, readMs: Int): HttpURLConnection {
        return (URL(urlStr).openConnection() as HttpURLConnection).apply {
            instanceFollowRedirects = true
            connectTimeout = connectMs
            readTimeout = readMs
            setRequestProperty("User-Agent", "OBD2-Supercar-Cluster")
        }
    }

    private fun currentVersionName(): String {
        return try {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                activity.packageManager.getPackageInfo(activity.packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                activity.packageManager.getPackageInfo(activity.packageName, 0)
            }
            info.versionName ?: "4.0"
        } catch (_: Exception) {
            "4.0"
        }
    }

    private fun compareSemver(a: String, b: String): Int {
        val pa = a.trim().removePrefix("v").removePrefix("V").split(Regex("[.-]")).map { it.toIntOrNull() ?: 0 }
        val pb = b.trim().removePrefix("v").removePrefix("V").split(Regex("[.-]")).map { it.toIntOrNull() ?: 0 }
        val len = maxOf(pa.size, pb.size)
        for (i in 0 until len) {
            val diff = (pa.getOrElse(i) { 0 }) - (pb.getOrElse(i) { 0 })
            if (diff != 0) return if (diff > 0) 1 else -1
        }
        return 0
    }

    private fun emit(title: String, message: String, canInstall: Boolean) {
        onStatus(JSONObject().apply {
            put("title", title)
            put("message", message)
            put("canInstall", canInstall)
        })
    }
}
