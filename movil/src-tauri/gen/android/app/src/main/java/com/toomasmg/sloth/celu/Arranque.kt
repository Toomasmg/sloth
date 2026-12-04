package com.toomasmg.sloth.celu

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Después de reiniciar el celu o instalar una versión nueva nadie más vuelve a prender los avisos. */
class Arranque : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED || intent.action == Intent.ACTION_MY_PACKAGE_REPLACED) VigiaService.revivir(context)
  }
}
