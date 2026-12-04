package com.toomasmg.sloth.celu

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  lateinit var adjuntos: Adjuntos
    private set
  lateinit var bloqueo: Bloqueo
    private set

  override fun onCreate(savedInstanceState: Bundle?) {
    // Antes de `super`: ahí ya puede nacer el WebView con su puente.
    adjuntos = Adjuntos(this)
    bloqueo = Bloqueo(this)
    val barras = SystemBarStyle.dark(Color.TRANSPARENT)
    enableEdgeToEdge(statusBarStyle = barras, navigationBarStyle = barras)
    super.onCreate(savedInstanceState)
    bloqueo.alCrear()
    // El margen se pone acá y no en CSS: el WebView no siempre informa safe-area ni se achica con el teclado,
    // y la página que sirve la PC es la que tiene el campo para escribirle a la terminal.
    val contenido = findViewById<View>(android.R.id.content)
    contenido.setBackgroundColor(Color.rgb(9, 10, 14))
    ViewCompat.setOnApplyWindowInsetsListener(contenido) { vista, insets ->
      val libre = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      vista.setPadding(libre.left, libre.top, libre.right, libre.bottom)
      WindowInsetsCompat.CONSUMED
    }
    // Si el teléfono mató el servicio sin reponerlo, abrir la app alcanza para que vuelva.
    VigiaService.revivir(this)
    Actualizador.alAbrir(this)
    if (savedInstanceState == null) atender(intent)
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    atender(intent)
  }

  /** El «Actualizar» de la notificación entra por un alias sin exportar: otra app no lo puede mandar. */
  private fun atender(intent: Intent) {
    if (intent.component?.className != Actualizador.POR_AVISO) return
    // Reabrir desde recientes repite el intent con el que nació la tarea: eso no es un toque.
    if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY == 0) Actualizador.pedir(this)
    setIntent(Intent(this, MainActivity::class.java))
  }

  // Tauri pone el WebView como contenido, y eso saca lo que hubiera: la tapa del bloqueo se vuelve a poner encima.
  override fun setContentView(view: View?) {
    super.setContentView(view)
    view?.let { bloqueo.alPonerContenido(it) }
  }

  override fun onStart() {
    super.onStart()
    bloqueo.alMostrarse()
  }

  override fun onResume() {
    super.onResume()
    bloqueo.alVolver()
  }

  override fun onStop() {
    adjuntos.cortar()
    bloqueo.alSalir()
    Actualizador.alOcultarse(this)
    super.onStop()
  }

  // La página que sirve la PC reconoce la app por esta marca y le ofrece volver a escanear.
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.settings.userAgentString = webView.settings.userAgentString + " SlothApp"
    // Sin esto Android agranda la letra según el ajuste del sistema y la grilla de la terminal sale encimada.
    // Para leer más grande está «Tamaño del texto» en los ajustes de la página.
    webView.settings.textZoom = 100
    webView.addJavascriptInterface(Puente(this, webView), "SlothAvisos")
  }
}
