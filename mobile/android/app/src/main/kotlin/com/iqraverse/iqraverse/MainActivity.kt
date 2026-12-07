package com.iqraverse.iqraverse

import android.os.SystemClock
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialManagerCallback
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetCredentialResponse
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import java.util.concurrent.Executor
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
        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "iqraverse/google_auth")
            .setMethodCallHandler { call, result ->
                if (call.method == "signIn") googleSignIn(call.arguments as? String, result)
                else result.notImplemented()
            }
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

    private fun googleSignIn(clientId: String?, result: MethodChannel.Result) {
        if (clientId.isNullOrBlank() || secureEnabled) {
            result.error("GOOGLE_UNAVAILABLE", "Google sign-in is unavailable", null)
            return
        }
        try {
            val option = GetSignInWithGoogleOption.Builder(clientId).build()
            val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
            CredentialManager.create(this).getCredentialAsync(
                this, request, null, Executor { command -> runOnUiThread(command) },
                object : CredentialManagerCallback<GetCredentialResponse, GetCredentialException> {
                    override fun onResult(response: GetCredentialResponse) {
                        try {
                            val credential = response.credential
                            if (credential is CustomCredential &&
                                credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
                                result.success(GoogleIdTokenCredential.createFrom(credential.data).idToken)
                            } else {
                                result.error("GOOGLE_UNAVAILABLE", "Unexpected Google credential", null)
                            }
                        } catch (_: Exception) {
                            result.error("GOOGLE_UNAVAILABLE", "Unable to read Google credential", null)
                        }
                    }
                    override fun onError(e: GetCredentialException) {
                        if (e is GetCredentialCancellationException) {
                            result.error("GOOGLE_CANCELLED", "Google credential request ended without a token", null)
                        } else {
                            result.error("GOOGLE_PROVIDER_ERROR", "Google credential provider failed", e.javaClass.simpleName)
                        }
                    }
                }
            )
        } catch (_: Exception) {
            result.error("GOOGLE_UNAVAILABLE", "Unable to start Google sign-in", null)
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
