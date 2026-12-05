package com.iqraverse.iqraverse

import android.os.SystemClock
import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    private var secureChannel: MethodChannel? = null
    private var secureEnabled = false
    private var awaySince: Long? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        secureChannel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "iqraverse/secure_window")
        secureChannel?.setMethodCallHandler { call, result ->
            if (call.method != "setSecure") {
                result.notImplemented()
            } else {
                val enabled = call.arguments as? Boolean
                if (enabled == null) {
                    result.error("INVALID_ARGUMENT", "Expected boolean", null)
                } else {
                    if (enabled) window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                    else window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                    secureEnabled = enabled
                    if (!enabled) awaySince = null
                    result.success(true)
                }
            }
        }
    }

    override fun onPause() {
        if (secureEnabled && awaySince == null) awaySince = SystemClock.elapsedRealtime()
        super.onPause()
    }

    override fun onResume() {
        super.onResume()
        val since = awaySince
        awaySince = null
        if (secureEnabled && since != null) {
            secureChannel?.invokeMethod("screenAway", SystemClock.elapsedRealtime() - since)
        }
    }
}
