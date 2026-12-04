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
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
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
    @Volatile var descartada = false
  }

  private var grabacion: Grabacion? = null
  private var esperaMicrofono: Destino? = null
  private var esperaFoto: Destino? = null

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
    esperaFoto = null
    val archivo = archivoDeCamara()
    if (d != null && sacada) mandarFoto(d, { archivo.inputStream() }, archivo) else archivo.delete()
  }

  private val galeria = actividad.registerForActivityResult(PickVisualMedia()) { elegida ->
    val d = esperaFoto
    esperaFoto = null
    if (d != null && elegida != null) mandarFoto(d, { actividad.contentResolver.openInputStream(elegida)!! }, null)
  }

  fun grabar(d: Destino) {
    if (grabacion != null) return
    if (permitido(Manifest.permission.RECORD_AUDIO)) return empezar(d)
    esperaMicrofono = d
    permisoMicrofono.launch(Manifest.permission.RECORD_AUDIO)
  }

  /** Termina de grabar y manda. */
  fun soltar() {
    grabacion?.seguir = false
    grabacion = null
  }

  /** Tira lo que se estaba grabando. */
  fun cancelar() {
    esperaMicrofono = null
    grabacion?.descartada = true
    soltar()
  }

  /** La app dejó de verse: no se sigue escuchando de fondo. */
  fun cortar() {
    val d = grabacion?.destino ?: return
    cancelar()
    fallar(d, AUDIO, "Se cortó la grabación porque saliste de la app.")
  }

  fun foto(d: Destino, deCamara: Boolean) {
    esperaFoto = d
    if (!deCamara) lanzar(d) { galeria.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) }
    else if (permitido(Manifest.permission.CAMERA)) abrirCamara(d)
    else permisoCamara.launch(Manifest.permission.CAMERA)
  }

  private fun permitido(permiso: String) = ContextCompat.checkSelfPermission(actividad, permiso) == PackageManager.PERMISSION_GRANTED

  private fun archivoDeCamara() = File(actividad.cacheDir, "foto-para-la-pc.jpg")

  private fun abrirCamara(d: Destino) {
    val archivo = archivoDeCamara()
    archivo.delete()
    lanzar(d) { camara.launch(FileProvider.getUriForFile(actividad, "${actividad.packageName}.fileprovider", archivo)) }
  }

  private fun lanzar(d: Destino, abrir: () -> Unit) {
    try {
      abrir()
    } catch (e: ActivityNotFoundException) {
      esperaFoto = null
      fallar(d, FOTO, "Este teléfono no tiene una app para eso.")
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
    avisar(d, "grabando", AUDIO)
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
      actividad.runOnUiThread { if (grabacion === g) grabacion = null }
      if (!g.descartada) mandar(d, AUDIO, Wav.armar(pcm.toByteArray()))
    }
  }

  private fun mandarFoto(d: Destino, abrir: () -> InputStream, borrar: File?) {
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
    avisar(d, "mandando", tipo)
    val r = try {
      d.pc.subir(d.id, tipo, bytes)
    } catch (e: Exception) {
      Log.w(ETIQUETA, "no se pudo subir", e)
      null
    }
    val campo = if (tipo == AUDIO) "texto" else "ruta"
    val valor = if (r?.codigo == 200) r.cuerpo?.optString(campo) else null
    if (valor.isNullOrEmpty()) fallar(d, tipo, motivo(r)) else avisar(d, "listo", tipo, campo to valor)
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

  private fun fallar(d: Destino, tipo: String, error: String) = avisar(d, "error", tipo, "error" to error)

  /** Solo si el WebView sigue en la PC que lo pidió: el texto y la ruta no le tocan a otra página. */
  private fun avisar(d: Destino, estado: String, tipo: String, dato: Pair<String, String>? = null) {
    val json = JSONObject().put("id", d.id).put("estado", estado).put("tipo", tipo)
    dato?.let { json.put(it.first, it.second) }
    actividad.runOnUiThread {
      val url = Uri.parse(d.web.url ?: return@runOnUiThread)
      if ("${url.scheme}://${url.encodedAuthority}" != d.pc.base) return@runOnUiThread
      d.web.evaluateJavascript("window.slothAdjunto && window.slothAdjunto($json)", null)
    }
  }

  private companion object {
    const val ETIQUETA = "Adjuntos"
    const val AUDIO = "audio"
    const val FOTO = "foto"
    const val LADO = 2048
    const val MAX_FOTO = 4 * 1024 * 1024
  }
}
