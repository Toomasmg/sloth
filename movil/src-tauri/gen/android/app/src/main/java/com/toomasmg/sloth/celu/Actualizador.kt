package com.toomasmg.sloth.celu

import android.content.Context
import android.content.Intent
import android.content.SharedPreferences
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.widget.Toast
import androidx.core.content.pm.PackageInfoCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ProcessLifecycleOwner
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Busca, baja, verifica e instala las versiones nuevas de la app, con las reglas de `Actualizacion`. Todo corre en un
 * hilo propio, de a un paso. Nada de acá recibe una dirección ni un archivo de la página.
 */
object Actualizador {
  const val ACTUALIZAR = "com.toomasmg.sloth.celu.ACTUALIZAR"
  private const val ETIQUETA = "Actualizador"
  private const val BAJANDO = "bajando"
  private const val INSTALANDO = "instalando"
  private const val CONFIRMAR = "confirmar"
  private const val ERROR = "error"
  // Un momento después de salir: `ProcessLifecycleOwner` tarda en enterarse y volver enseguida no tiene que cortar nada.
  private const val GRACIA_MS = 3000L

  private val hilo = Executors.newSingleThreadScheduledExecutor()
  private val enCola = AtomicBoolean(false)
  @Volatile private var fase = ""
  @Volatile private var detalle = ""

  private fun datos(c: Context) = c.getSharedPreferences("actualiza", Context.MODE_PRIVATE)

  fun solo(c: Context): Boolean = datos(c).getBoolean("solo", true)

  fun fijarSolo(c: Context, si: Boolean) {
    datos(c).edit().putBoolean("solo", si).remove("avisada").apply()
    ciclo(c)
  }

  /** Al abrir la app se busca sin esperar a que toque. */
  fun alAbrir(c: Context) = encolar(c.applicationContext, conPersona = false, buscar = true)

  /** Desde el servicio, en cada vuelta: casi siempre no hace nada. */
  fun ciclo(c: Context) {
    if (!enCola.compareAndSet(false, true)) return
    val app = c.applicationContext
    hilo.execute {
      enCola.set(false)
      correr(app, conPersona = false, buscar = false)
    }
  }

  fun alOcultarse(c: Context) {
    val app = c.applicationContext
    hilo.schedule({ correr(app, conPersona = false, buscar = false) }, GRACIA_MS, TimeUnit.MILLISECONDS)
  }

  /** La persona tocó «Actualizar». */
  fun pedir(c: Context) {
    fase = BAJANDO
    detalle = ""
    encolar(c.applicationContext, conPersona = true, buscar = false)
  }

  /** Lo que muestran la pantalla de inicio y la página. `pide`: hay una versión que espera a la persona. */
  fun estado(c: Context): String {
    val nueva = guardada(c)
    val pide = nueva != null && (!solo(c) || intento(datos(c))?.version == nueva.version)
    return JSONObject().put("solo", solo(c)).put("version", nueva?.version.orEmpty()).put("pide", pide)
      .put("fase", fase).put("detalle", detalle).toString()
  }

  /** Lo que contesta Android sobre la instalación pedida. */
  fun alResponder(c: Context, sesion: Int, estado: Int, confirmar: Intent?) {
    val datos = datos(c)
    // Una sesión abandonada para pedir otra también contesta.
    if (sesion != datos.getInt("sesion", -1)) return
    val version = intento(datos)?.version ?: return
    when (estado) {
      PackageInstaller.STATUS_PENDING_USER_ACTION -> {
        if (confirmar == null) return
        // Ya se le pidió el toque: sola no se vuelve a intentar esta versión.
        anotar(c, version, definitivo = true)
        fase = CONFIRMAR
        if (aLaVista()) c.startActivity(confirmar.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        else Avisos.confirmarVersion(c, version, confirmar)
      }
      PackageInstaller.STATUS_SUCCESS -> fase = ""
      else -> {
        Log.w(ETIQUETA, "la instalación falló: $estado")
        anotar(c, version, definitivo = estado != PackageInstaller.STATUS_FAILURE_STORAGE)
        Avisos.retirarVersion(c)
        fallo(
          when (estado) {
            PackageInstaller.STATUS_FAILURE_ABORTED -> "Se canceló la instalación."
            PackageInstaller.STATUS_FAILURE_STORAGE -> "No hay lugar en el teléfono para instalarla."
            PackageInstaller.STATUS_FAILURE_BLOCKED -> "El teléfono bloqueó la instalación."
            else -> "Android no pudo instalar la versión nueva."
          },
        )
        if (aLaVista()) avisar(c, detalle)
      }
    }
  }

  private fun encolar(app: Context, conPersona: Boolean, buscar: Boolean) {
    hilo.execute { correr(app, conPersona, buscar) }
  }

  private fun correr(c: Context, conPersona: Boolean, buscar: Boolean) {
    // Una excepción suelta en este hilo cerraría la app, y con ella los avisos.
    try {
      avanzar(c, conPersona, buscar)
    } catch (e: Exception) {
      Log.w(ETIQUETA, "no se pudo actualizar", e)
      guardada(c)?.let { anotar(c, it.version, definitivo = false) }
      fallo("No pude actualizar Sloth.")
    }
    if (conPersona && fase == ERROR) avisar(c, detalle)
  }

  private fun avanzar(c: Context, conPersona: Boolean, buscar: Boolean) {
    val datos = datos(c)
    val ahora = System.currentTimeMillis()
    if (buscar || Actualizacion.tocaRevisar(ahora, datos.getLong("revisada", 0))) revisar(c, datos, ahora)
    val nueva = guardada(c)
    if (nueva == null) {
      if (carpeta(c).exists()) {
        carpeta(c).deleteRecursively()
        Avisos.retirarVersion(c)
      }
      if (conPersona) fase = ""
      return
    }
    val apk = File(carpeta(c), "sloth-${nueva.version}.apk")
    val frenada = Actualizacion.frenada(nueva.version, intento(datos), ahora)
    when (Actualizacion.paso(solo(c), conPersona, frenada, apk.isFile, aLaVista(), Adjuntos.enUso)) {
      Actualizacion.Paso.NADA -> Unit
      Actualizacion.Paso.AVISAR -> if (datos.getString("avisada", null) != nueva.version) {
        datos.edit().putString("avisada", nueva.version).apply()
        Avisos.hayVersion(c, nueva.version)
      }
      Actualizacion.Paso.BAJAR -> if (bajar(c, nueva, apk)) avanzar(c, conPersona, false)
      Actualizacion.Paso.INSTALAR -> {
        if (conPersona) avisar(c, "Instalando: si Sloth se cierra, volvé a abrirlo.")
        instalar(c, nueva.version, apk)
      }
      Actualizacion.Paso.ESPERAR -> {
        if (conPersona) fallo("Terminá de grabar o de mandar y tocá «Actualizar» de nuevo.")
        else if (fase == BAJANDO) fase = ""
      }
    }
  }

  private fun revisar(c: Context, datos: SharedPreferences, ahora: Long) {
    datos.edit().putLong("revisada", ahora).apply()
    val lista = try {
      Actualizacion.releases(::conectar)
    } catch (e: IOException) {
      Log.w(ETIQUETA, "no pude buscar versiones: ${e.javaClass.simpleName}")
      return
    }
    val nueva = Actualizacion.elegir(instalada(c), lista)
    datos.edit().putString("version", nueva?.version).putString("url", nueva?.url).apply()
  }

  private fun bajar(c: Context, nueva: Actualizacion.Nueva, apk: File): Boolean {
    fase = BAJANDO
    detalle = ""
    val carpeta = carpeta(c)
    carpeta.deleteRecursively()
    carpeta.mkdirs()
    val parte = File(carpeta, "bajando.apk")
    try {
      Actualizacion.bajar(nueva.url, parte, ::conectar)
      val rechazo = revisarApk(c, parte)
      if (rechazo == null) {
        if (!parte.renameTo(apk)) throw IOException("no se pudo guardar la descarga")
        return true
      }
      descartar(c, nueva.version, parte, rechazo)
    } catch (e: IOException) {
      Log.w(ETIQUETA, "no pude bajar la versión nueva", e)
      parte.delete()
      anotar(c, nueva.version, definitivo = false)
      fallo("No pude bajar la versión nueva. Revisá la conexión.")
    }
    return false
  }

  private fun descartar(c: Context, version: String, archivo: File, motivo: String) {
    Log.w(ETIQUETA, "descarga rechazada: $motivo")
    archivo.delete()
    anotar(c, version, definitivo = true)
    fallo(motivo)
  }

  private fun instalar(c: Context, version: String, apk: File) {
    // Se mira de nuevo justo antes: desde la bajada la app instalada pudo cambiar.
    revisarApk(c, apk)?.let { return descartar(c, version, apk, it) }
    // Anotado antes de pedirla: aunque Android no conteste nunca, las vueltas siguientes no la repiten.
    anotar(c, version, definitivo = false)
    fase = INSTALANDO
    detalle = ""
    val instalador = c.packageManager.packageInstaller
    val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL)
    params.setAppPackageName(c.packageName)
    params.setSize(apk.length())
    if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED)
    val id = instalador.createSession(params)
    datos(c).edit().putInt("sesion", id).apply()
    try {
      instalador.mySessions.filter { it.sessionId != id }.forEach { abandonar(instalador, it.sessionId) }
      instalador.openSession(id).use { sesion ->
        sesion.openWrite("sloth.apk", 0, apk.length()).use { salida ->
          apk.inputStream().use { it.copyTo(salida) }
          sesion.fsync(salida)
        }
        sesion.commit(InstalacionReceiver.respuesta(c, id))
      }
    } catch (e: Exception) {
      abandonar(instalador, id)
      throw e
    }
  }

  private fun abandonar(instalador: PackageInstaller, id: Int) {
    try {
      instalador.abandonSession(id)
    } catch (e: SecurityException) {
      // Android contesta así cuando la sesión ya no existe.
      Log.i(ETIQUETA, "la sesión $id ya estaba cerrada", e)
    }
  }

  private fun conectar(url: URL) = url.openConnection() as HttpURLConnection

  private fun carpeta(c: Context) = File(c.noBackupFilesDir, "actualizacion")

  private fun instalada(c: Context) = c.packageManager.getPackageInfo(c.packageName, 0).versionName.orEmpty()

  /** La última versión encontrada, mientras siga siendo más nueva que la instalada. */
  private fun guardada(c: Context): Actualizacion.Nueva? {
    val datos = datos(c)
    val version = datos.getString("version", null) ?: return null
    val url = datos.getString("url", null) ?: return null
    return Actualizacion.Nueva(version, url).takeIf { Actualizacion.masNueva(version, instalada(c)) }
  }

  private fun intento(datos: SharedPreferences): Actualizacion.Intento? {
    val version = datos.getString("intento", null) ?: return null
    return Actualizacion.Intento(version, datos.getLong("intento-cuando", 0), datos.getBoolean("intento-definitivo", false))
  }

  private fun anotar(c: Context, version: String, definitivo: Boolean) =
    datos(c).edit().putString("intento", version).putLong("intento-cuando", System.currentTimeMillis())
      .putBoolean("intento-definitivo", definitivo).apply()

  // Con `GET_SIGNING_CERTIFICATES` solo, algunos Android 9 no leen la firma de un APK sin instalar.
  @Suppress("DEPRECATION")
  private fun revisarApk(c: Context, archivo: File): String? {
    val pm = c.packageManager
    val pedido = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES or PackageManager.GET_SIGNATURES else PackageManager.GET_SIGNATURES
    return Actualizacion.rechazo(leer(pm.getPackageInfo(c.packageName, pedido)), pm.getPackageArchiveInfo(archivo.path, pedido)?.let(::leer))
  }

  @Suppress("DEPRECATION")
  private fun leer(p: PackageInfo): Actualizacion.Apk {
    val firmas = (if (Build.VERSION.SDK_INT >= 28) p.signingInfo?.apkContentsSigners else null) ?: p.signatures
    return Actualizacion.Apk(p.packageName, PackageInfoCompat.getLongVersionCode(p), firmas.orEmpty().map { it.toCharsString() }.toSet())
  }

  private fun aLaVista() = ProcessLifecycleOwner.get().lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)

  private fun fallo(motivo: String) {
    detalle = motivo
    fase = ERROR
  }

  private fun avisar(c: Context, texto: String) {
    Handler(Looper.getMainLooper()).post { Toast.makeText(c, texto, Toast.LENGTH_LONG).show() }
  }
}
