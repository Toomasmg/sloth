package com.toomasmg.sloth.celu

import android.graphics.Color
import android.os.Bundle
import android.view.View
import android.webkit.WebView
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

class MainActivity : TauriActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    val barras = SystemBarStyle.dark(Color.TRANSPARENT)
    enableEdgeToEdge(statusBarStyle = barras, navigationBarStyle = barras)
    super.onCreate(savedInstanceState)
    // El margen se pone acá y no en CSS: el WebView no siempre informa safe-area ni se achica con el teclado,
    // y la página que sirve la PC es la que tiene el campo para escribirle a la terminal.
    val contenido = findViewById<View>(android.R.id.content)
    contenido.setBackgroundColor(Color.rgb(9, 10, 14))
    ViewCompat.setOnApplyWindowInsetsListener(contenido) { vista, insets ->
      val libre = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime())
      vista.setPadding(libre.left, libre.top, libre.right, libre.bottom)
      WindowInsetsCompat.CONSUMED
    }
  }

  // La página que sirve la PC reconoce la app por esta marca y le ofrece volver a escanear.
  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    webView.settings.userAgentString = webView.settings.userAgentString + " SlothApp"
    webView.addJavascriptInterface(Puente(this, webView), "SlothAvisos")
  }
}
