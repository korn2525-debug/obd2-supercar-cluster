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
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/** Pure-Kotlin semantic version comparator supporting optional pre-release tags. */
object OtaVersionUtils {
    fun compareSemver(a: String, b: String): Int {
        val (aCore, aPre) = splitCoreAndPre(a)
        val (bCore, bPre) = splitCoreAndPre(b)
        val len = maxOf(aCore.size, bCore.size)
        for (i in 0 until len) {
            val diff = aCore.getOrElse(i) { 0 } - bCore.getOrElse(i) { 0 }
            if (diff != 0) return if (diff > 0) 1 else -1
        }
        // Stable release (empty pre) is newer than any pre-release with same core
        if (aPre.isEmpty() && bPre.isNotEmpty()) return 1
        if (aPre.isNotEmpty() && bPre.isEmpty()) return -1
        return aPre.compareTo(bPre, ignoreCase = true).coerceIn(-1, 1)
    }

    private fun splitCoreAndPre(raw: String): Pair<List<Int>, String> {
        val cleaned = raw.trim().removePrefix("v").removePrefix("V")
        val parts = cleaned.split('-', limit = 2)
        val core = parts[0].split('.').map { it.toIntOrNull() ?: 0 }
        val pre = if (parts.size > 1) parts[1] else ""
        return core to pre
    }
}

/**
 * Checks GitHub Releases for newer APK versions, downloads over HTTPS into cache/ota/,
 * verifies SHA-256 asset digest when provided, and launches Android's installer via FileProvider.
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
    private var latestApkSha256: String? = null

    @Volatile
    private var latestTag: String = ""

    fun checkLatest() {
        if (!busy.compareAndSet(false, true)) return
        Thread({
            var conn: HttpURLConnection? = null
            try {
                val curVer = currentVersionName()
                emit("กำลังตรวจสอบอัปเดต (ปัจจุบัน v$curVer)...", "เชื่อมต่อ github.com/$repo/releases/latest", false)

                conn = openHttpsConnection("https://api.github.com/repos/$repo/releases/latest", 8000, 8000).apply {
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
                val rel = JSONObject(body)
                val tag = rel.optString("tag_name", "").trim()
                val relName = rel.optString("name", tag).trim()
                val assets = rel.optJSONArray("assets")

                var apkUrl: String? = null
                var apkSize = 0L
                var apkSha: String? = null
                if (assets != null) {
                    for (i in 0 until assets.length()) {
                        val a = assets.optJSONObject(i) ?: continue
                        val name = a.optString("name", "")
                        if (name.endsWith(".apk", ignoreCase = true)) {
                            val candidateUrl = a.optString("browser_download_url", "").trim()
                            if (candidateUrl.startsWith("https://", ignoreCase = true)) {
                                apkUrl = candidateUrl
                                apkSize = a.optLong("size", 0L)
                                val dig = a.optString("digest", "").trim()
                                apkSha = if (dig.startsWith("sha256:", ignoreCase = true)) {
                                    dig.substring(7).lowercase(Locale.US)
                                } else null
                                break
                            }
                        }
                    }
                }

                if (OtaVersionUtils.compareSemver(tag, curVer) > 0 && apkUrl != null) {
                    latestApkUrl = apkUrl
                    latestApkSha256 = apkSha
                    latestTag = tag
                    val sizeTxt = if (apkSize > 0L) {
                        String.format(Locale.US, " (%.1f MB)", apkSize / 1048576.0)
                    } else ""
                    emit("พบเวอร์ชันใหม่ $tag!", "${relName.ifEmpty { "OBD2 Supercar Cluster" }}$sizeTxt — พร้อมติดตั้ง", true)
                } else {
                    latestApkUrl = null
                    latestApkSha256 = null
                    latestTag = tag
                    val sub = if (tag.isNotEmpty()) "Release ล่าสุด: $tag" else "ไม่พบเวอร์ชันที่ใหม่กว่า"
                    emit("เป็นเวอร์ชันล่าสุดแล้ว (v$curVer)", sub, false)
                }
            } catch (e: Exception) {
                emit("ไม่สามารถเชื่อมต่อ GitHub Releases", e.message ?: "Network error", false)
            } finally {
                conn?.disconnect()
                busy.set(false)
            }
        }, "OTA-Check").start()
    }

    fun downloadAndInstall() {
        val url = latestApkUrl
        if (url.isNullOrBlank() || !url.startsWith("https://", ignoreCase = true)) {
            emit("ยังไม่มีไฟล์อัปเดต HTTPS", "กดปุ่มเช็กอัปเดตก่อนติดตั้ง", false)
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
            var conn: HttpURLConnection? = null
            val otaDir = File(activity.cacheDir, "ota").apply { mkdirs() }
            val tmpFile = File(otaDir, "update.apk.tmp")
            val apkFile = File(otaDir, "update.apk")
            try {
                emit("กำลังดาวน์โหลด $latestTag...", "เริ่มต้นดาวน์โหลดไฟล์ติดตั้ง (.apk)", false)

                conn = openHttpsWithRedirects(url)
                val code = conn.responseCode
                if (code !in 200..299) {
                    emit("ดาวน์โหลดไม่สำเร็จ (HTTP $code)", "ลองเช็กอัปเดตและดาวน์โหลดใหม่อีกครั้ง", true)
                    return@Thread
                }

                val totalBytes = conn.contentLengthLong
                var downloaded = 0L
                var lastPct = -5
                val digest = MessageDigest.getInstance("SHA-256")

                conn.inputStream.use { input ->
                    FileOutputStream(tmpFile).use { output ->
                        val buf = ByteArray(16 * 1024)
                        while (true) {
                            val n = input.read(buf)
                            if (n < 0) break
                            output.write(buf, 0, n)
                            digest.update(buf, 0, n)
                            downloaded += n
                            if (totalBytes > 0L) {
                                val pct = ((downloaded * 100L) / totalBytes).toInt()
                                if (pct >= lastPct + 5 || pct == 100) {
                                    lastPct = pct
                                    emit(
                                        "กำลังดาวน์โหลด $latestTag ($pct%)",
                                        String.format(Locale.US, "%.1f / %.1f MB", downloaded / 1048576.0, totalBytes / 1048576.0),
                                        false
                                    )
                                }
                            }
                        }
                        output.flush()
                    }
                }

                val expectedSha = latestApkSha256
                if (!expectedSha.isNullOrBlank()) {
                    val actualSha = digest.digest().joinToString("") { String.format(Locale.US, "%02x", it) }
                    if (!actualSha.equals(expectedSha, ignoreCase = true)) {
                        tmpFile.delete()
                        emit("ตรวจความถูกต้องไฟล์ไม่ผ่าน (SHA-256 mismatch)", "ไฟล์ที่โหลดอาจเสียหาย กรุณาลองใหม่อีกครั้ง", true)
                        return@Thread
                    }
                }

                if (apkFile.exists()) apkFile.delete()
                if (!tmpFile.renameTo(apkFile)) {
                    tmpFile.copyTo(apkFile, overwrite = true)
                    tmpFile.delete()
                }

                val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", apkFile)
                emit("ดาวน์โหลดและตรวจสอบ SHA-256 ผ่าน!", "กำลังเปิดหน้าติดตั้ง Android...", true)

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
                tmpFile.delete()
                emit("ดาวน์โหลดไฟล์อัปเดตล้มเหลว", e.message ?: "Download error", true)
            } finally {
                conn?.disconnect()
                busy.set(false)
            }
        }, "OTA-Download").start()
    }

    private fun openHttpsWithRedirects(startUrl: String): HttpURLConnection {
        var currentUrl = startUrl
        repeat(6) {
            require(currentUrl.startsWith("https://", ignoreCase = true)) {
                "Blocked non-HTTPS OTA URL"
            }
            val conn = openHttpsConnection(currentUrl, 12000, 20000)
            conn.instanceFollowRedirects = false
            val code = conn.responseCode
            if (code in 300..399) {
                val loc = conn.getHeaderField("Location")
                conn.disconnect()
                require(!loc.isNullOrBlank()) { "Empty redirect target" }
                val nextUrl = URL(URL(currentUrl), loc).toString()
                require(nextUrl.startsWith("https://", ignoreCase = true)) {
                    "Blocked non-HTTPS redirect"
                }
                currentUrl = nextUrl
                return@repeat
            }
            return conn
        }
        throw IllegalStateException("Too many redirects during OTA download")
    }

    private fun openHttpsConnection(urlStr: String, connectMs: Int, readMs: Int): HttpURLConnection {
        require(urlStr.startsWith("https://", ignoreCase = true)) { "HTTPS required" }
        return (URL(urlStr).openConnection() as HttpURLConnection).apply {
            instanceFollowRedirects = false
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
            info.versionName ?: BuildConfig.VERSION_NAME
        } catch (_: Exception) {
            BuildConfig.VERSION_NAME
        }
    }

    private fun emit(title: String, message: String, canInstall: Boolean) {
        onStatus(JSONObject().apply {
            put("title", title)
            put("message", message)
            put("canInstall", canInstall)
        })
    }
}
