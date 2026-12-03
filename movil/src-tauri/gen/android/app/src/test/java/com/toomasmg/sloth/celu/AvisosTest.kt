package com.toomasmg.sloth.celu

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

class AvisosTest {
  // Los mismos vectores que prueban `sello.rs`: si el formato cambia, esto se cae acá también.
  private val vectores = generateSequence(File(".").absoluteFile) { it.parentFile }
    .map { File(it, "native/core/src/features/celular/fixtures/ts.json") }
    .first { it.exists() }
    .let { JSONObject(it.readText()).getJSONObject("sello") }

  private fun hex(t: String) = t.chunked(2).map { it.toInt(16).toByte() }.toByteArray()

  @Test
  fun sella_y_abre_igual_que_la_pc() {
    val sello = Sello.de(vectores.getString("clave"))!!
    val iv = hex(vectores.getString("iv"))
    assertEquals(vectores.getString("pedido"), sello.sellar(vectores.getString("ruta"), vectores.getString("json"), iv).sobre)
    assertEquals("{\"ok\":true,\"n\":\"ü\"}", sello.abrir(iv, vectores.getString("respuesta")))
    assertNull(sello.abrir(hex(vectores.getString("iv_respuesta")), vectores.getString("respuesta")))
    assertNull(Sello.de("corta"))
  }

  private fun estado(pedidos: String, sesiones: String = "[]", aprobar: Boolean = true) =
    JSONObject("""{"aprobar":$aprobar,"pedidos":$pedidos,"sesiones":$sesiones}""")

  private fun pedido(id: String, texto: String = "npm test", destructivo: String = "null", extra: String = "") =
    """{"id":"$id","sesionId":"s1","sesion":"Sloth","titulo":"Bash","texto":"$texto","destructivo":$destructivo$extra}"""

  @Test
  fun un_pedido_se_avisa_una_vez_y_se_retira_cuando_se_resuelve() {
    val uno = Novedades.comparar(Novedades.VACIA, estado("[${pedido("a")}]"))
    assertEquals(listOf("a"), uno.nuevos.map { it.id })
    assertTrue(uno.nuevos[0].aprobable)
    assertTrue(Novedades.comparar(uno.memoria, estado("[${pedido("a")}]")).nuevos.isEmpty())
    assertEquals(setOf("a"), Novedades.comparar(uno.memoria, estado("[]")).retirados)
  }

  @Test
  fun lo_destructivo_o_lo_que_no_se_ve_entero_no_se_aprueba_desde_la_notificacion() {
    val raros = listOf(
      pedido("d", destructivo = "\"borra archivos\""),
      pedido("c", extra = ",\"cortado\":true"),
      pedido("l", texto = "x".repeat(Novedades.MAX_TEXTO + 1)),
      pedido("n", texto = "a\\nb\\nc\\nd\\ne\\nf")
    )
    val c = Novedades.comparar(Novedades.VACIA, estado("[${raros.joinToString(",")}]"))
    assertEquals(4, c.nuevos.size)
    assertTrue(c.nuevos.none { it.aprobable })
    assertTrue(c.nuevos.all { it.rechazable })
    val soloVer = Novedades.comparar(Novedades.VACIA, estado("[${pedido("a")}]", aprobar = false)).nuevos[0]
    assertFalse(soloVer.aprobable || soloVer.rechazable)
  }

  @Test
  fun las_sesiones_avisan_solo_cuando_cambian() {
    fun s(e: String) = """[{"id":"s2","nombre":"Docs","estado":"$e","detalle":null}]"""
    val antes = Novedades.comparar(Novedades.VACIA, estado("[]", s("working")))
    assertTrue(antes.esperan.isEmpty() && antes.terminaron.isEmpty())
    assertEquals(listOf("Docs"), Novedades.comparar(antes.memoria, estado("[]", s("done"))).terminaron.map { it.nombre })
    val espera = Novedades.comparar(antes.memoria, estado("[]", s("waiting")))
    assertEquals(1, espera.esperan.size)
    assertTrue(Novedades.comparar(espera.memoria, estado("[]", s("waiting"))).esperan.isEmpty())
  }

  @Test
  fun solo_se_vigila_una_pc_de_casa_o_de_tailscale() {
    assertTrue(Pc.aceptable("http", "192.168.1.10"))
    assertTrue(Pc.aceptable("http", "100.101.2.3"))
    assertTrue(Pc.aceptable("https", "pc.tail1234.ts.net"))
    assertFalse(Pc.aceptable("http", "8.8.8.8"))
    assertFalse(Pc.aceptable("https", "ejemplo.com"))
    assertFalse(Pc.aceptable("http", "192.168.1.10.ejemplo.com"))
  }
}
