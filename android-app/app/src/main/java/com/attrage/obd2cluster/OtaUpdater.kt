package com.attrage.obd2cluster

import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean

/** Pure-Kotlin semantic version & OTA URL helpers (unit-testable on JVM). */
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

    fun classifyRelation(tag: String, currentVersion: String): String {
        val cmp = compareSemver(tag, currentVersion)
        return when {
            cmp > 0 -> "newer"
            cmp < 0 -> "older"
            else -> "current"
        }
    }

    fun isValidHttpsApkUrl(url: String?): Boolean {
        if (url.isNullOrBlank()) return false
        val trimmed = url.trim()
        return trimmed.startsWith("https://", ignoreCase = true) &&
            trimmed.lowercase(Locale.US).contains(".apk")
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
 * Fetches GitHub Releases so the user can pick any available APK version (upgrade, reinstall,
 * or rollback), downloads over HTTPS into cache/ota/, verifies SHA-256 asset digest when
 * provided, and launches Android's installer via FileProvider.
 */
class OtaUpdater(
    private val activity: Activity,
    private val repo: String = "korn2525-debug/obd2-supercar-cluster",
    private val onBeforeExternalActivity: () -> Unit = {},
    private val onStatus: (JSONObject) -> Unit
) {
    private data class CachedRelease(
        val tag: String,
        val name: String,
        val publishedAt: String,
        val apkName: String,
        val apkUrl: String,
        val sizeBytes: Long,
        val sha256: String?,
        val prerelease: Boolean,
        val relation: String
    )

    private val busy = AtomicBoolean(false)
    private val cacheLock = Any()
    private val cachedReleases = LinkedHashMap<String, CachedRelease>()

    @Volatile
    private var defaultTag: String = ""

    fun checkLatest() {
        if (!busy.compareAndSet(false, true)) return
        Thread({
            var conn: HttpURLConnection? = null
            try {
                val curVer = currentVersionName()
                emit("กำลังโหลดรายการเวอร์ชัน (ปัจจุบัน v$curVer)...", "เชื่อมต่อ github.com/$repo/releases", false)

                conn = openHttpsConnection("https://api.github.com/repos/$repo/releases?per_page=12", 8000, 8000).apply {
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
                val arr = JSONArray(body)
                val parsed = ArrayList<CachedRelease>()

                for (idx in 0 until arr.length()) {
                    val rel = arr.optJSONObject(idx) ?: continue
                    if (rel.optBoolean("draft", false)) continue
                    val tag = rel.optString("tag_name", "").trim()
                    if (tag.isEmpty()) continue
                    val relName = rel.optString("name", tag).trim()
                    val pubAt = rel.optString("published_at", "").trim()
                    val isPre = rel.optBoolean("prerelease", false)
                    val assets = rel.optJSONArray("assets") ?: continue

                    for (i in 0 until assets.length()) {
                        val a = assets.optJSONObject(i) ?: continue
                        val name = a.optString("name", "")
                        val candidateUrl = a.optString("browser_download_url", "").trim()
                        if (name.endsWith(".apk", ignoreCase = true) && OtaVersionUtils.isValidHttpsApkUrl(candidateUrl)) {
                            val size = a.optLong("size", 0L)
                            val dig = a.optString("digest", "").trim()
                            val sha = if (dig.startsWith("sha256:", ignoreCase = true)) {
                                dig.substring(7).lowercase(Locale.US)
                            } else null
                            parsed.add(
                                CachedRelease(
                                    tag = tag,
                                    name = relName.ifEmpty { tag },
                                    publishedAt = pubAt,
                                    apkName = name,
                                    apkUrl = candidateUrl,
                                    sizeBytes = size,
                                    sha256 = sha,
                                    prerelease = isPre,
                                    relation = OtaVersionUtils.classifyRelation(tag, curVer)
                                )
                            )
                            break
                        }
                    }
                }

                val jsonList = JSONArray()
                synchronized(cacheLock) {
                    cachedReleases.clear()
                    for (item in parsed) {
                        cachedReleases[item.tag] = item
                        jsonList.put(JSONObject().apply {
                            put("tag", item.tag)
                            put("name", item.name)
                            put("publishedAt", item.publishedAt)
                            put("apkName", item.apkName)
                            put("sizeBytes", item.sizeBytes)
                            put("prerelease", item.prerelease)
                            put("relation", item.relation)
                            put("hasSha256", !item.sha256.isNullOrBlank())
                        })
                    }
                }

                if (parsed.isEmpty()) {
                    defaultTag = ""
                    emit("ไม่พบไฟล์ .apk บน GitHub Releases", "ปัจจุบัน v$curVer", false, jsonList)
                    return@Thread
                }

                val newest = parsed.firstOrNull { !it.prerelease } ?: parsed.first()
                defaultTag = newest.tag
                val newestSize = if (newest.sizeBytes > 0L) {
                    String.format(Locale.US, " (%.1f MB)", newest.sizeBytes / 1048576.0)
                } else ""

                if (newest.relation == "newer") {
                    emit(
                        "พบเวอร์ชันใหม่ ${newest.tag}!",
                        "พบทั้งหมด ${parsed.size} เวอร์ชัน — ล่าสุด ${newest.tag}$newestSize เลือกติดตั้งด้านล่างได้",
                        true,
                        jsonList
                    )
                } else {
                    emit(
                        "เป็นเวอร์ชันล่าสุดแล้ว (v$curVer)",
                        "พบ ${parsed.size} เวอร์ชันบน GitHub — สามารถเลือกเวอร์ชันอื่นเพื่อทดสอบหรือย้อนรุ่นได้",
                        true,
                        jsonList
                    )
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
        downloadAndInstallTag(defaultTag)
    }

    fun downloadAndInstallTag(requestedTag: String) {
        val cleanTag = requestedTag.trim().ifEmpty { defaultTag }
        val entry = synchronized(cacheLock) { cachedReleases[cleanTag] }
        if (entry == null || !OtaVersionUtils.isValidHttpsApkUrl(entry.apkUrl)) {
            emit("ยังไม่ได้โหลดรายการเวอร์ชัน", "กด \"🔄 โหลดรายการเวอร์ชัน\" ก่อนเลือกติดตั้ง", false)
            return
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            !activity.packageManager.canRequestPackageInstalls()
        ) {
            emit("กรุณาอนุญาตสิทธิ์ติดตั้งแอป", "เปิด \"อนุญาตจากแหล่งนี้\" แล้วกดติดตั้งอีกครั้ง", true)
            activity.runOnUiThread {
                try {
                    onBeforeExternalActivity()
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
                emit("กำลังดาวน์โหลด ${entry.tag}...", "ไฟล์ ${entry.apkName}", false)

                conn = openHttpsWithRedirects(entry.apkUrl)
                val code = conn.responseCode
                if (code !in 200..299) {
                    emit("ดาวน์โหลดไม่สำเร็จ (HTTP $code)", "ลองโหลดรายการเวอร์ชันและดาวน์โหลดใหม่", true)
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
                                        "กำลังดาวน์โหลด ${entry.tag} ($pct%)",
                                        String.format(Locale.US, "%.1f / %.1f MB", downloaded / 1048576.0, totalBytes / 1048576.0),
                                        false
                                    )
                                }
                            }
                        }
                        output.flush()
                    }
                }

                val expectedSha = entry.sha256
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
                val readyMsg = if (entry.relation == "older") {
                    "เปิดหน้าติดตั้ง ${entry.tag} (หากย้อนรุ่นไม่ได้ ให้ Export JSON แล้วลบตัวปัจจุบันก่อน)"
                } else {
                    "กำลังเปิดหน้าติดตั้ง ${entry.tag}..."
                }
                emit("ดาวน์โหลดและตรวจสอบ SHA-256 ผ่าน!", readyMsg, true)

                activity.runOnUiThread {
                    try {
                        onBeforeExternalActivity()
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

    private fun emit(title: String, message: String, canInstall: Boolean, releases: JSONArray? = null) {
        onStatus(JSONObject().apply {
            put("title", title)
            put("message", message)
            put("canInstall", canInstall)
            if (releases != null) put("releases", releases)
        })
    }
}
