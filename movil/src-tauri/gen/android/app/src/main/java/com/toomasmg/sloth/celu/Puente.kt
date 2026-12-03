package com.toomasmg.sloth.celu

import android.Manifest
import android.net.Uri
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.app.ActivityCompat

/**
 * Lo único que la página puede pedirle a Android: que avise con la app cerrada. La dirección no la elige la página,
 * sale de la que está abierta; así solo puede anotarse a sí misma.
 */
class Puente(private val actividad: MainActivity, private val web: WebView) {
  @JavascriptInterface
  fun activo(): Boolean = Pc.leer(actividad) != null

  @JavascriptInterface
  fun vigilar(clave: String) {
    if (Sello.de(clave) == null) return
    actividad.runOnUiThread {
      val url = Uri.parse(web.url ?: return@runOnUiThread)
      if (!Pc.aceptable(url.scheme, url.host)) return@runOnUiThread
      if (Build.VERSION.SDK_INT >= 33) ActivityCompat.requestPermissions(actividad, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 1)
      Pc.guardar(actividad, "${url.scheme}://${url.encodedAuthority}", clave)
      VigiaService.arrancar(actividad)
    }
  }

  @JavascriptInterface
  fun probar() {
    Avisos.canales(actividad)
    // Un momento de espera para ver el cartel aparecer, no ya puesto.
    web.postDelayed({ Avisos.suelto(actividad, "Así te va a avisar cuando un agente te necesite.") }, 1500)
  }

  @JavascriptInterface
  fun ajustes() = actividad.runOnUiThread { Avisos.ajustes(actividad) }

  @JavascriptInterface
  fun apagar() = VigiaService.apagar(actividad)
}
