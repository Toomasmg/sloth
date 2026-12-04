package com.toomasmg.sloth.celu

import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity

/** «Aprobar» desde la notificación con el bloqueo prendido: que el teléfono esté desbloqueado no alcanza. */
class AprobarActivity : FragmentActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(savedInstanceState)
    val pedido = intent.data
    // Rearmada porque Android mató el proceso, ya no tiene cartel: quedaría invisible tapando la pantalla.
    if (pedido == null || savedInstanceState != null) return finish()
    val respuesta = object : BiometricPrompt.AuthenticationCallback() {
      override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
        sendBroadcast(Intent(this@AprobarActivity, RespuestaReceiver::class.java).setData(pedido).putExtra(RespuestaReceiver.DESBLOQUEADO, true))
        finish()
      }

      override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
        if (errorCode != BiometricPrompt.ERROR_USER_CANCELED && errorCode != BiometricPrompt.ERROR_CANCELED) {
          Toast.makeText(applicationContext, errString, Toast.LENGTH_LONG).show()
        }
        finish()
      }
    }
    BiometricPrompt(this, ContextCompat.getMainExecutor(this), respuesta).authenticate(Bloqueo.cartel("Para aprobar el pedido en la PC"))
  }
}
