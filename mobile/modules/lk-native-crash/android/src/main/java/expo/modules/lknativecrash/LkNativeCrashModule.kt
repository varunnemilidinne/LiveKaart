package expo.modules.lknativecrash

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Reads ApplicationExitInfo (Android 11+): why earlier runs of the app ended.
// Returns crashes, native crashes and ANRs newer than the last one reported.
class LkNativeCrashModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("LkNativeCrash")

    AsyncFunction("takeReports") {
      val out = mutableListOf<Map<String, Any?>>()
      val ctx = appContext.reactContext ?: return@AsyncFunction out
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return@AsyncFunction out
      val am = ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
      val prefs = ctx.getSharedPreferences("lk_native_crash", Context.MODE_PRIVATE)
      val last = prefs.getLong("last_ts", 0L)
      val infos = am.getHistoricalProcessExitReasons(null, 0, 30)
      val version = try {
        ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName
      } catch (e: Exception) { null }
      for (info in infos) {
        if (info.timestamp <= last) continue
        val kind = when (info.reason) {
          ApplicationExitInfo.REASON_CRASH -> "crash"
          ApplicationExitInfo.REASON_CRASH_NATIVE -> "crash_native"
          ApplicationExitInfo.REASON_ANR -> "anr"
          else -> null
        } ?: continue
        out.add(mapOf("kind" to kind, "reason" to (info.description ?: kind), "ts" to info.timestamp.toDouble(), "version" to version))
      }
      infos.maxOfOrNull { it.timestamp }?.let { prefs.edit().putLong("last_ts", it).apply() }
      out
    }
  }
}
