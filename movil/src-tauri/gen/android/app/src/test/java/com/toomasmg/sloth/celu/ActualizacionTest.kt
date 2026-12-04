package com.toomasmg.sloth.celu

import com.toomasmg.sloth.celu.Actualizacion.Apk
import com.toomasmg.sloth.celu.Actualizacion.Intento
import com.toomasmg.sloth.celu.Actualizacion.Paso
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

class ActualizacionTest {
  @get:Rule val carpeta = TemporaryFolder()

  private val descargas = "https://github.com/Toomasmg/sloth/releases/download/celu-v"

  private fun descarga(v: String) = "$descargas$v/Sloth-celu-$v.apk"

  private fun release(tag: String, url: String, extra: String = "") =
    """{$extra"tag_name":"$tag","assets":[{"browser_download_url":"$url"}]}"""

  private fun deLaApp(v: String, extra: String = "") = release("celu-v$v", descarga(v), extra)

  @Test
  fun eligeLaVersionMasAltaQueLaInstalada() {
    val lista = "[${deLaApp("0.2.0")},${deLaApp("0.10.0")},${release("v9.0.0", "https://github.com/Toomasmg/sloth/releases/download/v9.0.0/Sloth.exe")}]"
    assertEquals(Actualizacion.Nueva("0.10.0", descarga("0.10.0")), Actualizacion.elegir("0.2.0", lista))
    assertNull(Actualizacion.elegir("0.10.0", lista))
  }

  @Test
  fun unaRespuestaRaraUnBorradorOUnaPreviaNoOfrecenNada() {
    assertNull(Actualizacion.elegir("0.1.0", """{"message":"rate limit"}"""))
    assertNull(Actualizacion.elegir("0.1.0", "[${deLaApp("2.0.0", "\"draft\":true,")},${deLaApp("3.0.0", "\"prerelease\":true,")},7]"))
    assertNull(Actualizacion.elegir("0.1.0", "[${release("celu-v9.0.0", "https://ejemplo.com/Sloth.apk")}]"))
    assertNull(Actualizacion.elegir("raro", "[${deLaApp("2.0.0")}]"))
  }

  @Test
  fun paginaHastaDarConUnaReleaseDeLaApp() {
    val dePc = List(100) { release("v1.0.$it", "https://github.com/Toomasmg/sloth/releases/download/v1.0.$it/Sloth.exe") }.joinToString(",", "[", "]")
    fun buscar(vararg paginas: String): Pair<Actualizacion.Nueva?, Int> {
      var pedidas = 0
      val nueva = Actualizacion.buscar("0.2.0") { url ->
        assertTrue(url.query, url.query.endsWith("&page=${pedidas + 1}"))
        Falsa(url, 200, emptyMap(), paginas.getOrElse(pedidas++) { dePc }.toByteArray())
      }
      return nueva to pedidas
    }
    assertEquals(Actualizacion.Nueva("0.3.0", descarga("0.3.0")) to 2, buscar(dePc, "[${deLaApp("0.3.0")}]"))
    assertEquals(null to 1, buscar("[${deLaApp("0.2.0")}]"))
    assertEquals(null to 2, buscar(dePc, "[]"))
    assertEquals(null to 10, buscar())
  }

  @Test
  fun soloSeBajaDeLasReleasesDeLaAppPorHttps() {
    assertTrue(Actualizacion.esDescarga(descarga("0.3.0")))
    val malas = listOf(
      descarga("0.3.0").replace("https:", "http:"),
      "https://github.com/otro/sloth/releases/download/celu-v1.0.0/x.apk",
      "https://github.com/Toomasmg/sloth/releases/download/v1.0.0/x.apk",
      "https://github.com/Toomasmg/sloth/releases/download/celu-v1.0.0/../../x.apk",
      "https://github.com/Toomasmg/sloth/releases/download/celu-v1.0.0/%2e%2e.apk",
      "https://github.com/Toomasmg/sloth/releases/download/celu-v1.0.0/x.zip",
      "https://github.com.ejemplo.com/Toomasmg/sloth/releases/download/celu-v1.0.0/x.apk",
      "https://github.com@ejemplo.com/Toomasmg/sloth/releases/download/celu-v1.0.0/x.apk",
      "https://github.com:8443/Toomasmg/sloth/releases/download/celu-v1.0.0/x.apk",
      descarga("0.3.0") + "?a=1",
      "file:///sdcard/x.apk",
      "no es una dirección",
    )
    malas.forEach { assertFalse(it, Actualizacion.esDescarga(it)) }
  }

  @Test
  fun unaRedireccionSoloVaALosAlmacenesDeGitHub() {
    assertTrue(Actualizacion.esSalto("https://release-assets.githubusercontent.com/a/b?sig=1"))
    assertTrue(Actualizacion.esSalto("https://objects.githubusercontent.com/a?x=1"))
    val malas = listOf(
      "http://objects.githubusercontent.com/a",
      "https://raw.githubusercontent.com/otro/repo/x.apk",
      "https://objects.githubusercontent.com.ejemplo.com/a",
      "https://objects.githubusercontent.com@ejemplo.com/a",
      "https://github.com/otro/repo/x.apk",
      "intent://x",
    )
    malas.forEach { assertFalse(it, Actualizacion.esSalto(it)) }
  }

  private class Falsa(url: URL, private val codigo: Int, private val cabeceras: Map<String, String>, private val cuerpo: ByteArray) : HttpURLConnection(url) {
    override fun connect() = Unit
    override fun disconnect() = Unit
    override fun usingProxy() = false
    override fun getResponseCode() = codigo
    override fun getHeaderField(name: String) = cabeceras[name]
    override fun getInputStream() = cuerpo.inputStream()
  }

  private val almacen = "https://release-assets.githubusercontent.com/x?sig=1"

  private fun red(pedidos: MutableList<String>, destino: String = almacen, cuerpo: ByteArray = byteArrayOf(1, 2, 3), largo: String? = null): (URL) -> HttpURLConnection = { url ->
    pedidos.add(url.toString())
    if (url.host == "github.com") Falsa(url, 302, mapOf("location" to destino), byteArrayOf())
    else Falsa(url, 200, largo?.let { mapOf("content-length" to it) } ?: emptyMap(), cuerpo)
  }

  @Test
  fun bajaSiguiendoLaRedireccionPermitida() {
    val pedidos = mutableListOf<String>()
    val archivo = carpeta.newFile()
    Actualizacion.bajar(descarga("0.3.0"), archivo, red(pedidos, largo = "3"))
    assertArrayEquals(byteArrayOf(1, 2, 3), archivo.readBytes())
    assertEquals(listOf(descarga("0.3.0"), almacen), pedidos)
  }

  @Test
  fun noPideNadaFueraDeGitHub() {
    val pedidos = mutableListOf<String>()
    assertThrows(IOException::class.java) { Actualizacion.bajar("https://ejemplo.com/x.apk", carpeta.newFile(), red(pedidos)) }
    assertTrue(pedidos.isEmpty())
    assertThrows(IOException::class.java) { Actualizacion.bajar(descarga("0.3.0"), carpeta.newFile(), red(pedidos, "https://ejemplo.com/x.apk")) }
    assertEquals(listOf(descarga("0.3.0")), pedidos)
  }

  @Test
  fun cortaSiSePasaDelTopeQuedaCortadaORedirigeSinFin() {
    fun falla(abrir: (URL) -> HttpURLConnection, tope: Long = 10) =
      assertThrows(IOException::class.java) { Actualizacion.bajar(descarga("0.3.0"), carpeta.newFile(), abrir, tope) }
    assertNotNull(falla(red(mutableListOf(), cuerpo = ByteArray(11))))
    assertNotNull(falla(red(mutableListOf(), largo = "11")))
    assertNotNull(falla(red(mutableListOf(), largo = "4")))
    val pedidos = mutableListOf<String>()
    falla(red(pedidos, descarga("0.3.0")))
    assertEquals(6, pedidos.size)
  }

  @Test
  fun unaVersionQueFalloNoSeInsisteEnCadaVuelta() {
    val ahora = 10 * Actualizacion.REINTENTAR_MS
    val pasajero = Intento("1.0.0", ahora, false)
    assertTrue(Actualizacion.frenada("1.0.0", pasajero, ahora + 6000))
    assertFalse(Actualizacion.frenada("1.0.0", pasajero, ahora + Actualizacion.REINTENTAR_MS))
    assertTrue(Actualizacion.frenada("1.0.0", pasajero.copy(definitivo = true), ahora + 100 * Actualizacion.REINTENTAR_MS))
    assertFalse(Actualizacion.frenada("1.0.1", pasajero.copy(definitivo = true), ahora))
    assertFalse(Actualizacion.frenada("1.0.0", null, ahora))
  }

  @Test
  fun buscaCadaTanto() {
    val ahora = 10 * Actualizacion.REVISAR_MS
    assertTrue(Actualizacion.tocaRevisar(ahora, 0))
    assertFalse(Actualizacion.tocaRevisar(ahora, ahora - 1000))
    assertTrue(Actualizacion.tocaRevisar(ahora, ahora - Actualizacion.REVISAR_MS))
    assertTrue(Actualizacion.tocaRevisar(ahora, ahora + 1000))
  }

  private fun paso(solo: Boolean = true, conPersona: Boolean = false, frenada: Boolean = false, bajada: Boolean = true, aLaVista: Boolean = false, ocupada: Boolean = false) =
    Actualizacion.paso(solo, conPersona, frenada, bajada, aLaVista, ocupada)

  @Test
  fun solaBajaEInstalaSoloSiNadieLaEstaUsando() {
    assertEquals(Paso.BAJAR, paso(bajada = false, aLaVista = true, ocupada = true))
    assertEquals(Paso.ESPERAR, paso(aLaVista = true))
    assertEquals(Paso.ESPERAR, paso(ocupada = true))
    assertEquals(Paso.INSTALAR, paso())
    assertEquals(Paso.NADA, paso(frenada = true))
    assertEquals(Paso.NADA, paso(frenada = true, bajada = false))
  }

  @Test
  fun apagadaAvisaYConElBotonHaceLoMismoConLaPersonaMirando() {
    assertEquals(Paso.AVISAR, paso(solo = false, bajada = false))
    assertEquals(Paso.AVISAR, paso(solo = false))
    assertEquals(Paso.BAJAR, paso(solo = false, conPersona = true, frenada = true, bajada = false, aLaVista = true))
    assertEquals(Paso.INSTALAR, paso(solo = false, conPersona = true, frenada = true, aLaVista = true))
    assertEquals(Paso.ESPERAR, paso(conPersona = true, aLaVista = true, ocupada = true))
  }

  @Test
  fun unaVersionQueQuedoBajadaSeOfreceAlAbrirAunqueSeActualiceSola() {
    val intento = Intento("1.0.0", 0, false)
    assertFalse(Actualizacion.pide(true, "1.0.0", null, false))
    assertTrue(Actualizacion.pide(true, "1.0.0", null, true))
    assertTrue(Actualizacion.pide(true, "1.0.0", intento, false))
    assertFalse(Actualizacion.pide(true, "1.0.1", intento, false))
    assertTrue(Actualizacion.pide(false, "1.0.0", null, false))
  }

  @Test
  fun recienSalidaSigueContandoComoEnUso() {
    val ahora = 10 * Actualizacion.GRACIA_MS
    assertTrue(Actualizacion.enUso(true, ahora, null))
    assertFalse(Actualizacion.enUso(false, ahora, null))
    assertTrue(Actualizacion.enUso(false, ahora, ahora - 1000))
    assertFalse(Actualizacion.enUso(false, ahora, ahora - Actualizacion.GRACIA_MS))
  }

  @Test
  fun soloSeInstalaUnaVersionMasNuevaDeEstaAppFirmadaIgual() {
    val propia = Apk("com.toomasmg.sloth.celu", 2001, setOf("firma"))
    assertNull(Actualizacion.rechazo(propia, propia.copy(codigo = 2002)))
    assertNotNull(Actualizacion.rechazo(propia, null))
    assertNotNull(Actualizacion.rechazo(propia, propia.copy(codigo = 2002, nombre = "com.otra")))
    assertNotNull(Actualizacion.rechazo(propia, propia))
    assertNotNull(Actualizacion.rechazo(propia, propia.copy(codigo = 2000)))
    assertNotNull(Actualizacion.rechazo(propia, propia.copy(codigo = 2002, firmas = setOf("otra"))))
    assertNotNull(Actualizacion.rechazo(propia, propia.copy(codigo = 2002, firmas = setOf("firma", "otra"))))
    assertNotNull(Actualizacion.rechazo(propia.copy(firmas = emptySet()), propia.copy(codigo = 2002, firmas = emptySet())))
  }
}
