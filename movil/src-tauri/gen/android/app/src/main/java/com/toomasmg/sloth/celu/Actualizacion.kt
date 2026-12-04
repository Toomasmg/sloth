package com.toomasmg.sloth.celu

import org.json.JSONArray
import org.json.JSONException
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.net.HttpURLConnection
import java.net.URI
import java.net.URISyntaxException
import java.net.URL

/**
 * La app no está en Google Play: acá se decide de dónde sale una versión nueva, qué se acepta bajar e instalar y cuándo.
 * Sin Android, para poder probarlo en la PC.
 */
object Actualizacion {
  const val RELEASES = "https://api.github.com/repos/Toomasmg/sloth/releases?per_page=100&page="
  const val REVISAR_MS = 6 * 60 * 60_000L
  const val REINTENTAR_MS = 24 * 60 * 60_000L
  // Más larga, Android puede congelar el proceso antes de que llegue a instalar.
  const val GRACIA_MS = 30_000L
  const val MAX_APK = 128L * 1024 * 1024
  private const val MAX_RELEASES = 4L * 1024 * 1024
  private const val POR_PAGINA = 100
  private const val MAX_PAGINAS = 10
  private const val MAX_SALTOS = 5
  // Sin plazo total, una descarga que llega de a gotas ocuparía el hilo para siempre.
  private const val PLAZO_MS = 10 * 60_000L
  private const val ETIQUETA = "celu-v"
  private val VERSION = Regex("(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})")
  private val DESCARGA = Regex("/Toomasmg/sloth/releases/download/celu-v\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}/[A-Za-z0-9_-][A-Za-z0-9._-]*\\.apk")
  /** Adonde GitHub manda las descargas de una release. */
  private val ALMACENES = setOf("release-assets.githubusercontent.com", "objects.githubusercontent.com")
  private val REDIRECCIONES = setOf(301, 302, 303, 307, 308)

  data class Nueva(val version: String, val url: String)

  /** La última vez que se intentó instalar `version`. `definitivo`: sola no se vuelve a probar. */
  data class Intento(val version: String, val cuando: Long, val definitivo: Boolean)

  data class Apk(val nombre: String, val codigo: Long, val firmas: Set<String>)

  enum class Paso { NADA, AVISAR, BAJAR, INSTALAR, ESPERAR }

  private fun numero(version: String): Int? =
    VERSION.matchEntire(version)?.destructured?.let { (a, b, c) -> a.toInt() * 1_000_000 + b.toInt() * 1000 + c.toInt() }

  fun masNueva(version: String, instalada: String): Boolean {
    val nueva = numero(version) ?: return false
    return nueva > (numero(instalada) ?: return false)
  }

  private fun https(url: String): URI? = try {
    URI(url).takeIf { it.scheme == "https" && it.rawUserInfo == null && (it.port == -1 || it.port == 443) }
  } catch (e: URISyntaxException) {
    null
  }

  /** Solo un APK de una release de la app en el repo de Sloth. */
  fun esDescarga(url: String): Boolean {
    val u = https(url) ?: return false
    return u.host == "github.com" && u.rawQuery == null && u.rawFragment == null && DESCARGA.matches(u.rawPath.orEmpty())
  }

  fun esSalto(url: String): Boolean = esDescarga(url) || https(url)?.host?.let { it in ALMACENES } == true

  private fun lista(releases: String): JSONArray? = try {
    JSONArray(releases)
  } catch (e: JSONException) {
    null
  }

  private fun deLaApp(lista: JSONArray): List<Nueva> = (0 until lista.length()).mapNotNull { i ->
    val r = lista.optJSONObject(i) ?: return@mapNotNull null
    val etiqueta = r.optString("tag_name")
    if (r.optBoolean("draft") || r.optBoolean("prerelease") || !etiqueta.startsWith(ETIQUETA)) return@mapNotNull null
    val archivos = r.optJSONArray("assets") ?: return@mapNotNull null
    val url = (0 until archivos.length()).mapNotNull { archivos.optJSONObject(it)?.optString("browser_download_url") }.firstOrNull(::esDescarga)
    url?.let { Nueva(etiqueta.removePrefix(ETIQUETA), it) }
  }

  private fun mayor(instalada: String, publicadas: List<Nueva>): Nueva? =
    publicadas.filter { masNueva(it.version, instalada) }.maxByOrNull { numero(it.version) ?: 0 }

  /** La versión más alta publicada para la app que sea más nueva que la instalada. */
  fun elegir(instalada: String, releases: String): Nueva? = lista(releases)?.let { mayor(instalada, deLaApp(it)) }

  /** El repo comparte las releases con la PC, que salen mucho más seguido: se pagina hasta dar con alguna de la app. */
  fun buscar(instalada: String, abrir: (URL) -> HttpURLConnection): Nueva? {
    for (n in 1..MAX_PAGINAS) {
      val pagina = lista(releases(n, abrir)) ?: return null
      val publicadas = deLaApp(pagina)
      if (publicadas.isNotEmpty() || pagina.length() < POR_PAGINA) return mayor(instalada, publicadas)
    }
    return null
  }

  fun tocaRevisar(ahora: Long, revisada: Long): Boolean = ahora - revisada !in 0 until REVISAR_MS

  fun frenada(version: String, intento: Intento?, ahora: Long): Boolean =
    intento != null && intento.version == version && (intento.definitivo || ahora - intento.cuando in 0 until REINTENTAR_MS)

  /** Recién salida cuenta como a la vista: quien va a copiar algo a otra app y vuelve no se encuentra Sloth reiniciada. */
  fun enUso(aLaVista: Boolean, ahora: Long, ocultaDesde: Long?): Boolean =
    aLaVista || (ocultaDesde != null && ahora - ocultaDesde < GRACIA_MS)

  /**
   * Si al abrir hay que ofrecerle la versión a la persona. `quedo`: ya estaba bajada y sin instalar; salir con Atrás
   * cierra el proceso antes de que se instale sola, y sin esto no habría ningún botón.
   */
  fun pide(solo: Boolean, version: String, intento: Intento?, quedo: Boolean): Boolean =
    !solo || quedo || intento?.version == version

  /** Qué hacer con una versión nueva. `conPersona`: alguien tocó «Actualizar» y está mirando. */
  fun paso(solo: Boolean, conPersona: Boolean, frenada: Boolean, bajada: Boolean, aLaVista: Boolean, ocupada: Boolean): Paso = when {
    !conPersona && !solo -> Paso.AVISAR
    !conPersona && frenada -> Paso.NADA
    !bajada -> Paso.BAJAR
    // Instalar cierra la app: nunca en medio de una grabación o un envío, y sola solamente si nadie la está mirando.
    ocupada || (aLaVista && !conPersona) -> Paso.ESPERAR
    else -> Paso.INSTALAR
  }

  /** Por qué no se instala lo bajado, o null si es una versión más nueva de esta misma app, firmada igual. */
  fun rechazo(propia: Apk, bajada: Apk?): String? = when {
    bajada == null -> "Lo que se bajó no es un APK."
    bajada.nombre != propia.nombre -> "Ese APK no es de Sloth."
    bajada.codigo <= propia.codigo -> "Ese APK no es más nuevo que el que tenés."
    propia.firmas.isEmpty() || bajada.firmas != propia.firmas -> "Ese APK está firmado con otra clave."
    else -> null
  }

  private fun releases(pagina: Int, abrir: (URL) -> HttpURLConnection): String {
    val c = preparar(abrir(URL("$RELEASES$pagina")))
    try {
      c.setRequestProperty("accept", "application/vnd.github+json")
      if (c.responseCode != 200) throw IOException("GitHub contestó ${c.responseCode}")
      val salida = ByteArrayOutputStream()
      c.inputStream.use { copiar(it, salida, MAX_RELEASES) }
      return salida.toString("UTF-8")
    } finally {
      c.disconnect()
    }
  }

  /** Las redirecciones se siguen a mano para mirar cada destino antes de pedirle nada. */
  fun bajar(url: String, destino: File, abrir: (URL) -> HttpURLConnection, tope: Long = MAX_APK) {
    if (!esDescarga(url)) throw IOException("la dirección no es una descarga de Sloth")
    var direccion = url
    repeat(MAX_SALTOS + 1) {
      val c = preparar(abrir(URL(direccion)))
      try {
        val codigo = c.responseCode
        if (codigo !in REDIRECCIONES) {
          if (codigo != 200) throw IOException("GitHub contestó $codigo")
          val largo = c.getHeaderField("content-length")?.toLongOrNull()
          if (largo != null && largo > tope) throw IOException("la descarga es demasiado grande")
          val escritos = c.inputStream.use { entrada -> destino.outputStream().use { copiar(entrada, it, tope) } }
          if (largo != null && escritos != largo) throw IOException("la descarga quedó cortada")
          return
        }
        direccion = URL(URL(direccion), c.getHeaderField("location") ?: throw IOException("redirección sin destino")).toString()
        if (!esSalto(direccion)) throw IOException("redirección fuera de GitHub")
      } finally {
        c.disconnect()
      }
    }
    throw IOException("demasiadas redirecciones")
  }

  private fun preparar(c: HttpURLConnection) = c.apply {
    instanceFollowRedirects = false
    connectTimeout = 10_000
    readTimeout = 30_000
    setRequestProperty("user-agent", "Sloth-celu")
  }

  private fun copiar(entrada: InputStream, salida: OutputStream, tope: Long): Long {
    val limite = System.nanoTime() + PLAZO_MS * 1_000_000
    val tramo = ByteArray(65536)
    var total = 0L
    while (true) {
      val n = entrada.read(tramo)
      if (n < 0) return total
      total += n
      if (total > tope) throw IOException("la descarga es demasiado grande")
      if (System.nanoTime() > limite) throw IOException("la descarga tardó demasiado")
      salida.write(tramo, 0, n)
    }
  }
}
