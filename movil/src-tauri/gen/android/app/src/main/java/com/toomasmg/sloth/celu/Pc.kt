package com.toomasmg.sloth.celu

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer

/** La PC a la que se le pregunta y la clave de este celu. Queda en los datos privados de la app. */
class Pc(val base: String, private val sello: Sello) {
  class Respuesta(val codigo: Int, val cuerpo: JSONObject?)

  /** Host y puerto, para mostrar. */
  val equipo get() = base.substringAfter("://")

  fun pedir(ruta: String, objeto: JSONObject): Respuesta {
    val pedido = sello.sellar(ruta, JSONObject().put("t", System.currentTimeMillis()).put("b", objeto).toString())
    val c = conectar(ruta, "text/plain", 10000)
    try {
      c.outputStream.use { it.write(pedido.sobre.toByteArray()) }
      val codigo = c.responseCode
      if (codigo != 200) return Respuesta(codigo, null)
      val texto = c.inputStream.use { it.readNBytesCompat(MAX_RESPUESTA) }
      val plano = sello.abrir(pedido.iv, texto) ?: return Respuesta(0, null)
      return Respuesta(codigo, JSONObject(plano))
    } finally {
      c.disconnect()
    }
  }

  /** Un audio o una foto para la terminal `id`. Si la PC dice que no, el motivo viene sellado en el cuerpo. */
  fun subir(id: String, tipo: String, bytes: ByteArray): Respuesta {
    val pedido = sello.sellarBytes(SUBIR, claro(System.currentTimeMillis(), id, tipo, bytes))
    // La PC decide con esto, antes de leer el cuerpo, si le guarda lugar.
    val permiso = sello.sellar(PERMISO, permiso(System.currentTimeMillis(), pedido.sobre.size))
    // La PC contesta un audio recién cuando terminó de transcribirlo, y lo corta a los 270 s.
    val c = conectar(SUBIR, "application/octet-stream", 300000)
    try {
      c.setRequestProperty("x-sloth-permiso", permiso.sobre)
      c.setFixedLengthStreamingMode(pedido.sobre.size)
      c.outputStream.use { it.write(pedido.sobre) }
      val codigo = c.responseCode
      if (codigo != 200 && codigo !in CON_MOTIVO) return Respuesta(codigo, null)
      val cuerpo = if (codigo == 200) c.inputStream else c.errorStream
      val texto = cuerpo?.use { it.readNBytesCompat(MAX_RESPUESTA) }
      // Si la PC no llegó a leer el cuerpo, contesta atado al iv del permiso.
      val plano = texto?.let { sello.abrir(pedido.iv, it) ?: sello.abrir(permiso.iv, it) }
      return if (plano != null) Respuesta(codigo, JSONObject(plano)) else Respuesta(if (codigo == 200) 0 else codigo, null)
    } finally {
      c.disconnect()
    }
  }

  private fun conectar(ruta: String, tipo: String, esperaMs: Int) = (URL(base + ruta).openConnection() as HttpURLConnection).apply {
    requestMethod = "POST"
    connectTimeout = 5000
    readTimeout = esperaMs
    instanceFollowRedirects = false
    doOutput = true
    setRequestProperty("content-type", tipo)
  }

  private fun java.io.InputStream.readNBytesCompat(max: Int): String {
    val salida = java.io.ByteArrayOutputStream()
    val tramo = ByteArray(8192)
    while (salida.size() <= max) {
      val n = read(tramo)
      if (n < 0) return salida.toString("UTF-8")
      salida.write(tramo, 0, n)
    }
    throw java.io.IOException("respuesta demasiado grande")
  }

  companion object {
    private const val MAX_RESPUESTA = 262144
    private const val SUBIR = "/api/subir"
    private const val PERMISO = "/api/subir/permiso"
    private val CON_MOTIVO = setOf(400, 403, 404, 409, 413, 429)
    private const val PREFS = "vigia"
    private val PRIVADA = Regex("(10\\.\\d+|192\\.168|172\\.(1[6-9]|2\\d|3[01])|100\\.(6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\.\\d+\\.\\d+")

    fun permiso(t: Long, largo: Int) = JSONObject().put("t", t).put("largo", largo).toString()

    /** Lo que se sella al subir, como lo lee `adjuntos.rs`: largo de la cabecera, cabecera y bytes. */
    fun claro(t: Long, id: String, tipo: String, bytes: ByteArray): ByteArray {
      val cabecera = JSONObject().put("t", t).put("b", JSONObject().put("id", id).put("tipo", tipo)).toString().toByteArray(Charsets.UTF_8)
      return ByteBuffer.allocate(4 + cabecera.size + bytes.size).putInt(cabecera.size).put(cabecera).put(bytes).array()
    }

    /** Solo una PC de la red de casa o de Tailscale, las mismas direcciones que acepta `enlace.rs`. */
    fun aceptable(esquema: String?, host: String?) =
      host != null && ((esquema == "http" && PRIVADA.matches(host)) || (esquema == "https" && host.endsWith(".ts.net")))

    fun leer(c: Context): Pc? {
      val p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
      val base = p.getString("base", null) ?: return null
      return Sello.de(p.getString("clave", null) ?: return null)?.let { Pc(base, it) }
    }

    fun guardar(c: Context, base: String, clave: String) =
      c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("base", base).putString("clave", clave).apply()

    fun borrar(c: Context) = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
  }
}
