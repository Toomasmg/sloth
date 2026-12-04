package com.toomasmg.sloth.celu

import android.Manifest
import android.annotation.SuppressLint
import android.content.ActivityNotFoundException
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.ExifInterface
import android.media.MediaRecorder
import android.net.Uri
import android.util.Log
import android.webkit.WebView
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.activity.result.contract.ActivityResultContracts.RequestPermission
import androidx.activity.result.contract.ActivityResultContracts.TakePicture
import androidx.appcompat.app.AlertDialog
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import com.google.android.material.dialog.MaterialAlertDialogBuilder
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import kotlin.concurrent.thread

/**
 * Graba un audio o consigue una foto para la terminal que se está mirando, lo sube a la PC y le devuelve a la página lo
 * que contestó. La página nunca ve los bytes. Todo se llama desde el hilo de la interfaz y se crea antes de que la
 * actividad arranque, que es cuando Android deja anotar los pedidos con resultado.
 */
class Adjuntos(private val actividad: MainActivity) {
  /** A qué PC y terminal va. La clave queda solo en memoria. */
  class Destino(val web: WebView, val pc: Pc, val id: String)

  private class Grabacion(val destino: Destino) {
    @Volatile var seguir = true
    var descartada = false
  }

  val llave = Llave()

  /** Desde que se acepta un pedido hasta que la PC contesta o se abandona: de a un adjunto. */
  private var ocupado = false
    set(valor) {
      field = valor
      enUso = valor
    }
  private var grabacion: Grabacion? = null
  private var dialogo: AlertDialog? = null
  private var esperaMicrofono: Destino? = null
  private var esperaFoto: Destino? = null
  private var archivoFoto: File? = null

  // Si Android rearmó la actividad, lo que haya quedado a medias de la anterior ya no tiene adónde volver.
  init {
    enUso = false
  }

  private val permisoMicrofono = actividad.registerForActivityResult(RequestPermission()) { dado ->
    val d = esperaMicrofono ?: return@registerForActivityResult
    esperaMicrofono = null
    if (dado) empezar(d) else fallar(d, AUDIO, "Sloth no tiene permiso para usar el micrófono.")
  }

  private val permisoCamara = actividad.registerForActivityResult(RequestPermission()) { dado ->
    val d = esperaFoto ?: return@registerForActivityResult
    if (dado) return@registerForActivityResult abrirCamara(d)
    esperaFoto = null
    fallar(d, FOTO, "Sloth no tiene permiso para usar la cámara.")
  }

  private val camara = actividad.registerForActivityResult(TakePicture()) { sacada ->
    val d = esperaFoto
    val archivo = archivoFoto
    esperaFoto = null
    archivoFoto = null
    if (d != null && archivo != null && sacada) {
      mandarFoto(d, { archivo.inputStream() }, archivo)
    } else {
      archivo?.delete()
      if (d != null) ocupado = false
    }
  }

  private val galeria = actividad.registerForActivityResult(PickVisualMedia()) { elegida ->
    val d = esperaFoto ?: return@registerForActivityResult
    esperaFoto = null
    if (elegida == null) ocupado = false else mandarFoto(d, { actividad.contentResolver.openInputStream(elegida)!! }, null)
  }

  /**
   * La página solo puede proponer grabar: el micrófono se abre cuando la persona toca «Grabar» en este cartel de la app,
   * y mientras graba lo que se ve y lo que corta también son de la app.
   */
  fun grabar(d: Destino) {
    if (!tomar(d, AUDIO)) return
    mostrar("¿Grabar un audio?", "Lo va a recibir tu PC (${d.pc.equipo}).", "Grabar", { pedirMicrofono(d) }, "Cancelar", { ocupado = false })
  }

  private fun pedirMicrofono(d: Destino) {
    if (permitido(Manifest.permission.RECORD_AUDIO)) return empezar(d)
    esperaMicrofono = d
    permisoMicrofono.launch(Manifest.permission.RECORD_AUDIO)
  }

  private fun soltar() {
    val g = grabacion ?: return
    grabacion = null
    g.seguir = false
    avisar(g.destino, "mandando", AUDIO)
  }

  /** Abandona lo que se esté por grabar o grabando; lo que ya se está mandando sigue. */
  fun cancelar() {
    if (grabacion == null && esperaMicrofono == null && dialogo == null) return
    cerrarDialogo()
    esperaMicrofono = null
    grabacion?.let {
      it.descartada = true
      it.seguir = false
    }
    grabacion = null
    ocupado = false
  }

  /** La app dejó de verse: no se sigue escuchando de fondo. */
  fun cortar() {
    val d = grabacion?.destino
    if (d == null && dialogo == null) return
    cancelar()
    if (d != null) fallar(d, AUDIO, "Se cortó la grabación porque saliste de la app.")
  }

  fun foto(d: Destino, deCamara: Boolean) {
    if (!tomar(d, FOTO)) return
    esperaFoto = d
    if (!deCamara) lanzar(d) { galeria.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }
    else if (permitido(Manifest.permission.CAMERA)) abrirCamara(d)
    else permisoCamara.launch(Manifest.permission.CAMERA)
  }

  fun rechazar(web: WebView, id: String, tipo: String, error: String) = entregar(web, id, "error", tipo, "error" to error)

  private fun tomar(d: Destino, tipo: String): Boolean {
    if (ocupado) {
      avisar(d, "ocupado", tipo, "error" to "Esperá a que termine el envío anterior.")
      return false
    }
    ocupado = true
    return true
  }

  private fun mostrar(titulo: String, mensaje: String, si: String, alSi: () -> Unit, no: String, alNo: () -> Unit) {
    dialogo = MaterialAlertDialogBuilder(actividad)
      .setTitle(titulo)
      .setMessage(mensaje)
      .setCancelable(false)
      .setPositiveButton(si) { _, _ ->
        dialogo = null
        alSi()
      }
      .setNegativeButton(no) { _, _ ->
        dialogo = null
        alNo()
      }
      .show()
  }

  private fun cerrarDialogo() {
    dialogo?.dismiss()
    dialogo = null
  }

  private fun permitido(permiso: String) = ContextCompat.checkSelfPermission(actividad, permiso) == PackageManager.PERMISSION_GRANTED

  private fun abrirCamara(d: Destino) = lanzar(d) {
    // De a un adjunto: lo que quede con este nombre es de una vez que la app murió con la cámara abierta.
    actividad.cacheDir.listFiles { f -> f.name.startsWith(PREFIJO_FOTO) }?.forEach { it.delete() }
    val archivo = File.createTempFile(PREFIJO_FOTO, ".jpg", actividad.cacheDir)
    archivoFoto = archivo
    camara.launch(FileProvider.getUriForFile(actividad, "${actividad.packageName}.fileprovider", archivo))
  }

  private fun lanzar(d: Destino, abrir: () -> Unit) {
    try {
      abrir()
    } catch (e: ActivityNotFoundException) {
      esperaFoto = null
      fallar(d, FOTO, "Este teléfono no tiene una app para eso.")
    } catch (e: IOException) {
      Log.w(ETIQUETA, "no se pudo preparar la cámara", e)
      esperaFoto = null
      fallar(d, FOTO, "No pude preparar la cámara.")
    }
  }

  @SuppressLint("MissingPermission")
  private fun empezar(d: Destino) {
    val minimo = AudioRecord.getMinBufferSize(Wav.HZ, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
    val micro = try {
      AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, Wav.HZ, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(minimo, Wav.HZ))
        .also { it.startRecording() }
    } catch (e: RuntimeException) {
      Log.w(ETIQUETA, "no se pudo abrir el micrófono", e)
      null
    }
    if (micro == null || micro.recordingState != AudioRecord.RECORDSTATE_RECORDING) {
      micro?.release()
      return fallar(d, AUDIO, "No pude usar el micrófono.")
    }
    val g = Grabacion(d)
    grabacion = g
    mostrar("Grabando…", "Va a tu PC (${d.pc.equipo}). A los 2 minutos se manda sola.", "Terminar y mandar", { soltar() }, "Descartar", { cancelar() })
    thread {
      val pcm = ByteArrayOutputStream()
      val tramo = ByteArray(3200)
      try {
        while (g.seguir && pcm.size() < Wav.MAX_PCM) {
          val n = micro.read(tramo, 0, minOf(tramo.size, Wav.MAX_PCM - pcm.size()))
          if (n <= 0) break
          pcm.write(tramo, 0, n)
        }
      } finally {
        micro.release()
      }
      val wav = Wav.armar(pcm.toByteArray())
      actividad.runOnUiThread {
        // Sigue siendo la actual: paró sola, sin que nadie toque el cartel.
        if (grabacion === g) {
          cerrarDialogo()
          soltar()
        }
        if (!g.descartada) thread { mandar(d, AUDIO, wav) }
      }
    }
  }

  private fun mandarFoto(d: Destino, abrir: () -> InputStream, borrar: File?) {
    // Preparar la foto tarda unos segundos: la página tiene que mostrarlo desde ya.
    avisar(d, "mandando", FOTO)
    thread {
      val jpeg = try {
        achicar(abrir)
      } catch (e: Exception) {
        Log.w(ETIQUETA, "no se pudo leer la foto", e)
        null
      } catch (e: OutOfMemoryError) {
        Log.w(ETIQUETA, "la foto no entra en memoria", e)
        null
      } finally {
        borrar?.delete()
      }
      if (jpeg == null) fallar(d, FOTO, "No pude preparar esa foto.") else mandar(d, FOTO, jpeg)
    }
  }

  /** Un JPEG derecho y de lado máximo 2048. Al recomprimirlo no viajan los metadatos (dónde y con qué se sacó). */
  private fun achicar(abrir: () -> InputStream): ByteArray? {
    val medida = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    abrir().use { BitmapFactory.decodeStream(it, null, medida) }
    var muestra = 1
    while (maxOf(medida.outWidth, medida.outHeight) / (muestra * 2) >= LADO) muestra *= 2
    val leida = abrir().use { BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = muestra }) } ?: return null
    val orientacion = abrir().use { ExifInterface(it).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL) }
    val escala = minOf(1f, LADO.toFloat() / maxOf(leida.width, leida.height))
    val m = Matrix().apply { setScale(escala, escala) }
    when (orientacion) {
      ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> m.postScale(-1f, 1f)
      ExifInterface.ORIENTATION_ROTATE_180 -> m.postRotate(180f)
      ExifInterface.ORIENTATION_FLIP_VERTICAL -> m.postScale(1f, -1f)
      ExifInterface.ORIENTATION_TRANSPOSE -> { m.postRotate(90f); m.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_ROTATE_90 -> m.postRotate(90f)
      ExifInterface.ORIENTATION_TRANSVERSE -> { m.postRotate(270f); m.postScale(-1f, 1f) }
      ExifInterface.ORIENTATION_ROTATE_270 -> m.postRotate(270f)
    }
    val derecha = Bitmap.createBitmap(leida, 0, 0, leida.width, leida.height, m, true)
    for (calidad in 85 downTo 25 step 15) {
      val salida = ByteArrayOutputStream()
      if (derecha.compress(Bitmap.CompressFormat.JPEG, calidad, salida) && salida.size() <= MAX_FOTO) return salida.toByteArray()
    }
    return null
  }

  private fun mandar(d: Destino, tipo: String, bytes: ByteArray) {
    val r = try {
      d.pc.subir(d.id, tipo, bytes)
    } catch (e: Exception) {
      Log.w(ETIQUETA, "no se pudo subir", e)
      null
    }
    val campo = if (tipo == AUDIO) "texto" else "ruta"
    val valor = if (r?.codigo == 200) r.cuerpo?.optString(campo) else null
    if (r?.codigo == 401) actividad.runOnUiThread { llave.olvidar() }
    if (valor.isNullOrEmpty()) fallar(d, tipo, motivo(r)) else terminar(d, "listo", tipo, campo to valor)
  }

  private fun motivo(r: Pc.Respuesta?): String {
    if (r == null) return "No pude hablar con la PC."
    return when (val error = r.cuerpo?.optString("error").orEmpty()) {
      "reloj" -> "La hora del celu y la de la PC no coinciden."
      "repetido" -> "La PC ya había recibido ese envío."
      "" -> when (r.codigo) {
        401 -> "Este celu ya no tiene acceso."
        413 -> "La PC no lo recibe: revisá que la terminal desde el celu siga prendida."
        429 -> "La PC está ocupada con otros adjuntos: probá en un momento."
        else -> "La PC no pudo recibirlo."
      }
      else -> error
    }
  }

  private fun fallar(d: Destino, tipo: String, error: String) = terminar(d, "error", tipo, "error" to error)

  private fun terminar(d: Destino, estado: String, tipo: String, dato: Pair<String, String>) {
    actividad.runOnUiThread { ocupado = false }
    avisar(d, estado, tipo, dato)
  }

  /** Solo si el WebView sigue en la PC que lo pidió: el texto y la ruta no le tocan a otra página. */
  private fun avisar(d: Destino, estado: String, tipo: String, dato: Pair<String, String>? = null) {
    actividad.runOnUiThread {
      val url = Uri.parse(d.web.url ?: return@runOnUiThread)
      if ("${url.scheme}://${url.encodedAuthority}" != d.pc.base) return@runOnUiThread
      entregar(d.web, d.id, estado, tipo, dato)
    }
  }

  private fun entregar(web: WebView, id: String, estado: String, tipo: String, dato: Pair<String, String>?) {
    val json = JSONObject().put("id", id).put("estado", estado).put("tipo", tipo)
    dato?.let { json.put(it.first, it.second) }
    web.evaluateJavascript("window.slothAdjunto && window.slothAdjunto($json)", null)
  }

  companion object {
    /** Hay algo grabándose, eligiéndose o subiendo: instalar una versión en ese momento lo cortaría. */
    @Volatile var enUso = false
      private set
    const val AUDIO = "audio"
    const val FOTO = "foto"
    private const val ETIQUETA = "Adjuntos"
    private const val PREFIJO_FOTO = "foto-para-la-pc"
    private const val LADO = 2048
    private const val MAX_FOTO = 4 * 1024 * 1024
  }
}
