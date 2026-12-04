package com.toomasmg.sloth.celu

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.content.pm.PackageInstaller
import android.os.Build
import androidx.core.content.IntentCompat

/** Donde `PackageInstaller` contesta. No está exportado: solo le llega lo que Android manda por el pedido de la app. */
class InstalacionReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    Actualizador.alResponder(
      context,
      intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1),
      intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE),
      IntentCompat.getParcelableExtra(intent, Intent.EXTRA_INTENT, Intent::class.java),
    )
  }

  companion object {
    fun respuesta(c: Context, sesion: Int): IntentSender {
      // Android completa el resultado dentro del intent: tiene que ser mutable.
      val mutable = if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0
      return PendingIntent.getBroadcast(c, sesion, Intent(c, InstalacionReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or mutable).intentSender
    }
  }
}
