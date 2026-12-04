package com.toomasmg.sloth.celu

import android.Manifest
import android.net.Uri
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.app.ActivityCompat

/**
 * Lo único que la página puede pedirle a Android: que avise con la app cerrada y que le mande a la PC un audio o una
 * foto. La dirección no la elige la página, sale de la que está abierta; así solo puede anotarse y mandarse a sí misma.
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

  @JavascriptInterface
  fun grabar(clave: String, id: String) = conDestino(clave, id) { actividad.adjuntos.grabar(it) }

  @JavascriptInterface
  fun soltar() = actividad.runOnUiThread { actividad.adjuntos.soltar() }

  @JavascriptInterface
  fun cancelar() = actividad.runOnUiThread { actividad.adjuntos.cancelar() }

  @JavascriptInterface
  fun foto(clave: String, id: String, origen: String) {
    if (origen != "camara" && origen != "galeria") return
    conDestino(clave, id) { actividad.adjuntos.foto(it, origen == "camara") }
  }

  private fun conDestino(clave: String, id: String, seguir: (Adjuntos.Destino) -> Unit) {
    val sello = Sello.de(clave) ?: return
    if (!ID.matches(id)) return
    actividad.runOnUiThread {
      val url = Uri.parse(web.url ?: return@runOnUiThread)
      if (!Pc.aceptable(url.scheme, url.host)) return@runOnUiThread
      seguir(Adjuntos.Destino(web, Pc("${url.scheme}://${url.encodedAuthority}", sello), id))
    }
  }

  private companion object {
    val ID = Regex("[A-Za-z0-9_-]{1,80}")
  }
}
