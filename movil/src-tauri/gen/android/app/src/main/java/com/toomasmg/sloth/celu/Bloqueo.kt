package com.toomasmg.sloth.celu

import android.content.Context
import android.os.SystemClock
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Toast
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricManager.Authenticators.BIOMETRIC_WEAK
import androidx.biometric.BiometricManager.Authenticators.DEVICE_CREDENTIAL
import androidx.biometric.BiometricPrompt
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.lifecycle.Lifecycle

/** Cuándo se vuelve a pedir la huella. */
object ReglaBloqueo {
  const val GRACIA_MS = 60_000L

  /** `salioEn` null: arranque en frío. Los tiempos son de `elapsedRealtime`, que no cambia si tocan la hora. */
  fun pide(activo: Boolean, salioEn: Long?, ahora: Long): Boolean = activo && (salioEn == null || ahora - salioEn > GRACIA_MS)
}

/**
 * El bloqueo con huella o PIN: mientras está puesto, una vista de la app tapa el WebView, que queda invisible y sin
 * teclado. La página puede pedir prenderlo o sacarlo, pero las dos cosas las confirma la persona autenticándose.
 */
class Bloqueo(private val actividad: MainActivity) {
  private lateinit var pedido: BiometricPrompt
  private var web: View? = null
  private var tapa: View? = null
  /** Ya se pidió solo en esta visita: cancelar no lo reabre. */
  private var intentado = false
  private var pidiendo = false
  /** Se salió de la app con el cartel abierto. */
  private var seFue = false

  private val respuesta = object : BiometricPrompt.AuthenticationCallback() {
    override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
      pidiendo = false
      cambio?.let(::guardar)
      cambio = null
      abrir()
    }

    // Bloqueada por intentos o con el sensor ocupado, queda como estaba y con el botón para probar de nuevo.
    override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
      pidiendo = false
      cambio = null
      // El que cancela Android al salir no lo canceló la persona: al volver se pide de nuevo. La respuesta puede llegar
      // ya de vuelta, y pedir dentro del mismo aviso se pierde.
      if (seFue && errorCode == BiometricPrompt.ERROR_CANCELED && cerrado) {
        seFue = false
        intentado = false
        actividad.window.decorView.post { if (actividad.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) alVolver() }
        return
      }
      if (errorCode != BiometricPrompt.ERROR_USER_CANCELED && errorCode != BiometricPrompt.ERROR_CANCELED) avisar(errString)
    }
  }

  /** En `onCreate`: si la actividad se rearmó con el pedido abierto, la respuesta tiene que llegar a esta. */
  fun alCrear() {
    pedido = BiometricPrompt(actividad, ContextCompat.getMainExecutor(actividad), respuesta)
    asegurar()
  }

  fun alPonerContenido(vista: View) {
    web = vista
    pintar()
  }

  fun alMostrarse() {
    cerrado = cerrado || ReglaBloqueo.pide(activo(actividad), salioEn, SystemClock.elapsedRealtime())
    pintar()
  }

  fun alVolver() {
    if (cerrado && !intentado && !pidiendo) desbloquear()
  }

  fun alSalir() {
    salioEn = SystemClock.elapsedRealtime()
    seFue = pidiendo
    // En Android viejo el pedido del PIN es otra actividad: eso no cuenta como una visita nueva.
    if (!pidiendo) intentado = false
  }

  fun cambiar(si: Boolean) {
    // Pedido con la actividad ya guardada, Android no contesta nunca.
    if (cerrado || pidiendo || si == activo(actividad) || actividad.supportFragmentManager.isStateSaved) return
    if (si && !puede(actividad)) return avisar("Poné un bloqueo de pantalla en el teléfono para usar esto.")
    cambio = si
    pedir(if (si) "Para pedirlo cada vez que abras la app" else "Para dejar de pedirlo al abrir")
  }

  private fun desbloquear() {
    intentado = true
    cambio = null
    pedir(null)
  }

  private fun pedir(motivo: String?) {
    if (BiometricManager.from(actividad).canAuthenticate(AUTENTICADORES) == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED) {
      // Sin bloqueo de pantalla no hay contra qué autenticar, y sacarlo ya pidió el PIN: no se deja a nadie afuera.
      guardar(false)
      cambio = null
      abrir()
      return avisar("El teléfono ya no tiene bloqueo de pantalla: Sloth dejó de pedirlo.")
    }
    pidiendo = true
    seFue = false
    pedido.authenticate(cartel(motivo))
  }

  private fun abrir() {
    cerrado = false
    // La gracia corre desde acá: el resultado del PIN puede llegar antes de que la actividad vuelva a mostrarse.
    salioEn = SystemClock.elapsedRealtime()
    pintar()
  }

  private fun pintar() {
    web?.visibility = if (cerrado) View.INVISIBLE else View.VISIBLE
    if (!cerrado) {
      tapa?.let { (it.parent as? ViewGroup)?.removeView(it) }
      return
    }
    val contenido = actividad.findViewById<ViewGroup>(android.R.id.content)
    val vista = tapa ?: actividad.layoutInflater.inflate(R.layout.bloqueo, contenido, false).also {
      it.findViewById<View>(R.id.desbloquear).setOnClickListener { desbloquear() }
      tapa = it
    }
    if (vista.parent == null) contenido.addView(vista)
    web?.clearFocus()
    WindowCompat.getInsetsController(actividad.window, contenido).hide(WindowInsetsCompat.Type.ime())
  }

  private fun guardar(si: Boolean) {
    datos(actividad).edit().putBoolean("activo", si).apply()
    asegurar()
  }

  /** Con el bloqueo prendido, ni la vista de recientes ni una captura muestran la app. */
  private fun asegurar() {
    if (activo(actividad)) actividad.window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
    else actividad.window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
  }

  private fun avisar(texto: CharSequence) = Toast.makeText(actividad, texto, Toast.LENGTH_LONG).show()

  companion object {
    private const val AUTENTICADORES = BIOMETRIC_WEAK or DEVICE_CREDENTIAL

    // Del proceso y no de la actividad: si Android la rearma, no se pierde si estaba bloqueada ni cuándo se salió.
    private var cerrado = false
    private var salioEn: Long? = null
    /** Prender o sacar el bloqueo, mientras se espera que la persona se autentique. */
    private var cambio: Boolean? = null

    private fun datos(c: Context) = c.getSharedPreferences("bloqueo", Context.MODE_PRIVATE)

    fun activo(c: Context): Boolean = datos(c).getBoolean("activo", false)

    fun cartel(motivo: String?): BiometricPrompt.PromptInfo =
      BiometricPrompt.PromptInfo.Builder()
        .setTitle("Desbloqueá Sloth")
        .setSubtitle(motivo)
        .setAllowedAuthenticators(AUTENTICADORES)
        .build()

    fun puede(c: Context): Boolean = BiometricManager.from(c).canAuthenticate(AUTENTICADORES) == BiometricManager.BIOMETRIC_SUCCESS
  }
}
