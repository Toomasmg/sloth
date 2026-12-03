package com.toomasmg.sloth.celu

import android.content.Context
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** La PC a la que se le pregunta y la clave de este celu. Queda en los datos privados de la app. */
class Pc(val base: String, private val sello: Sello) {
  class Respuesta(val codigo: Int, val cuerpo: JSONObject?)

  fun pedir(ruta: String, objeto: JSONObject): Respuesta {
    val pedido = sello.sellar(ruta, JSONObject().put("t", System.currentTimeMillis()).put("b", objeto).toString())
    val c = URL(base + ruta).openConnection() as HttpURLConnection
    try {
      c.requestMethod = "POST"
      c.connectTimeout = 5000
      c.readTimeout = 10000
      c.instanceFollowRedirects = false
      c.doOutput = true
      c.setRequestProperty("content-type", "text/plain")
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
    private const val PREFS = "vigia"
    private val PRIVADA = Regex("(10\\.\\d+|192\\.168|172\\.(1[6-9]|2\\d|3[01])|100\\.(6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))\\.\\d+\\.\\d+")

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
