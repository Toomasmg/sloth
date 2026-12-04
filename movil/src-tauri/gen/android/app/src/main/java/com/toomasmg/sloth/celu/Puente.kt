package com.toomasmg.sloth.celu

import android.Manifest
import android.net.Uri
import android.os.Build
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.app.ActivityCompat

/**
 * Lo único que la página puede pedirle a Android: que avise con la app cerrada, que le mande a la PC un audio o una
 * foto y que pida huella para abrir. Para los avisos la dirección sale de la página abierta, así solo puede anotarse a
 * sí misma. Los adjuntos van solamente a la PC vinculada por la app, y solo si la página abierta es esa. El bloqueo es de
 * la app entera y no mira la página: cada cambio lo confirma la persona autenticándose.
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

  /** La clave de este celu, para los adjuntos. Solo la anota la página de la PC vinculada. */
  @JavascriptInterface
  fun anotar(clave: String) = actividad.runOnUiThread { vinculadaAbierta()?.let { actividad.adjuntos.llave.anotar(it, clave) } }

  @JavascriptInterface
  fun grabar(id: String) = conDestino(id, Adjuntos.AUDIO) { actividad.adjuntos.grabar(it) }

  @JavascriptInterface
  fun cancelar() = actividad.runOnUiThread { actividad.adjuntos.cancelar() }

  @JavascriptInterface
  fun foto(id: String, origen: String) {
    if (origen != "camara" && origen != "galeria") return
    conDestino(id, Adjuntos.FOTO) { actividad.adjuntos.foto(it, origen == "camara") }
  }

  @JavascriptInterface
  fun bloqueo(): Boolean = Bloqueo.activo(actividad)

  @JavascriptInterface
  fun puedeBloquear(): Boolean = Bloqueo.puede(actividad)

  @JavascriptInterface
  fun bloquear(si: Boolean) = actividad.runOnUiThread { actividad.bloqueo.cambiar(si) }

  private fun vinculadaAbierta(): String? {
    val url = Uri.parse(web.url ?: return null)
    return Vinculo.leer(actividad)?.takeIf { it == "${url.scheme}://${url.encodedAuthority}" }
  }

  private fun conDestino(id: String, tipo: String, seguir: (Adjuntos.Destino) -> Unit) {
    if (!ID.matches(id)) return
    actividad.runOnUiThread {
      val base = vinculadaAbierta()
        ?: return@runOnUiThread actividad.adjuntos.rechazar(web, id, tipo, "Esta página no es la de la PC vinculada: volvé a escanear el QR.")
      val sello = actividad.adjuntos.llave.para(base)
        ?: return@runOnUiThread actividad.adjuntos.rechazar(web, id, tipo, "Falta la clave de este celu: recargá la página.")
      seguir(Adjuntos.Destino(web, Pc(base, sello), id))
    }
  }

  private companion object {
    val ID = Regex("[A-Za-z0-9_-]{1,80}")
  }
}
