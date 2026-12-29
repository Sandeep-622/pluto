package com.medeula.googlecredentials

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import androidx.credentials.ClearCredentialStateRequest
import androidx.credentials.CredentialManager
import androidx.credentials.CredentialOption
import androidx.credentials.CustomCredential
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialException
import androidx.credentials.exceptions.GetCredentialProviderConfigurationException
import androidx.credentials.exceptions.GetCredentialUnsupportedException
import androidx.credentials.exceptions.NoCredentialException
import com.google.android.libraries.identity.googleid.GetGoogleIdOption
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.types.Enumerable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

// Some versions of Google Play services never answer a bottom sheet request. The button flow has no limit, because
// adding an account to the phone can take minutes.
private const val SHEET_TIMEOUT_MS = 60_000L

enum class CredentialStyle(val value: String) : Enumerable {
  SHEET("sheet"),
  RETURNING("returning"),
  BUTTON("button")
}

// The answers match CredentialResult in src/auth/google-credentials.ts, which decides what each failure means.
class GoogleCredentialsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("GoogleCredentials")

    AsyncFunction("getIdToken") Coroutine { serverClientId: String, style: CredentialStyle ->
      withContext(Dispatchers.Main) { getIdToken(serverClientId, style) }
    }

    AsyncFunction("clear") Coroutine { ->
      CredentialManager.create(context).clearCredentialState(ClearCredentialStateRequest())
    }
  }

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private suspend fun getIdToken(serverClientId: String, style: CredentialStyle): Map<String, Any> {
    val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
    val request = GetCredentialRequest.Builder().addCredentialOption(optionFor(serverClientId, style)).build()
    return try {
      val manager = CredentialManager.create(activity)
      val response = if (style == CredentialStyle.BUTTON) {
        manager.getCredential(activity, request)
      } else {
        withTimeoutOrNull(SHEET_TIMEOUT_MS) { manager.getCredential(activity, request) }
          ?: return failure("unknown", "The bottom sheet did not answer.")
      }
      val credential = response.credential
      if (credential is CustomCredential && credential.type == GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL) {
        mapOf("idToken" to GoogleIdTokenCredential.createFrom(credential.data).idToken)
      } else {
        failure("unknown", "Unexpected credential type.")
      }
    } catch (error: GetCredentialException) {
      failure(kindOf(error), error.message ?: "")
    }
  }

  private fun optionFor(serverClientId: String, style: CredentialStyle): CredentialOption = when (style) {
    CredentialStyle.BUTTON -> GetSignInWithGoogleOption.Builder(serverClientId).build()
    CredentialStyle.SHEET, CredentialStyle.RETURNING -> GetGoogleIdOption.Builder()
      .setServerClientId(serverClientId)
      .setFilterByAuthorizedAccounts(style == CredentialStyle.RETURNING)
      .setAutoSelectEnabled(style == CredentialStyle.RETURNING)
      .build()
  }

  private fun kindOf(error: GetCredentialException) = when (error) {
    is GetCredentialCancellationException -> "cancelled"
    is NoCredentialException -> "noCredential"
    is GetCredentialProviderConfigurationException, is GetCredentialUnsupportedException -> "unavailable"
    else -> "unknown"
  }

  private fun failure(kind: String, message: String) = mapOf("failure" to kind, "message" to message, "online" to isOnline())

  private fun isOnline(): Boolean {
    val connectivity = context.getSystemService(ConnectivityManager::class.java) ?: return true
    val network = connectivity.getNetworkCapabilities(connectivity.activeNetwork) ?: return false
    return network.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
  }
}
