package com.toomasmg.sloth.celu

import org.json.JSONObject
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test
import java.nio.ByteBuffer

class SubidaTest {
  private val sello = Sello.de("BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc")!!
  private val iv = ByteArray(16) { it.toByte() }
  private val foto = byteArrayOf(-1, -40, -1, 0, -1, -39)

  private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

  private fun claro(cabecera: String) = ByteBuffer.allocate(4 + cabecera.length + foto.size).putInt(cabecera.length).put(cabecera.toByteArray()).put(foto).array()

  // El mismo vector que prueba `sello.rs`.
  @Test
  fun sella_los_bytes_igual_que_la_pc() {
    val claro = claro("""{"t":1700000000000,"b":{"id":"w1","tipo":"foto"}}""")
    val sobre = sello.sellarBytes("/api/subir", claro, iv).sobre
    assertEquals(
      "000102030405060708090a0b0c0d0e0f8b248e21a1af690f2623ab677ccc56a2f3efdb0e817541e8e2d988ff19a64078002d5ef0c95c11029689ddf22c77e4fb6cc9a1d22565b556e00ff587c8270a25fd747dd8ad5769ee505e88a73614f0c2f16935193f8be7863e8472",
      hex(sobre)
    )
    val otraRuta = sello.sellarBytes("/api/terminal", claro, iv).sobre
    assertFalse(sobre.contentEquals(otraRuta))
  }

  @Test
  fun el_permiso_dice_cuando_y_cuanto() {
    val json = JSONObject(Pc.permiso(5, 123))
    assertEquals(5, json.getLong("t"))
    assertEquals(123, json.getInt("largo"))
  }

  @Test
  fun lo_que_sube_lleva_el_largo_la_cabecera_y_los_bytes() {
    val b = ByteBuffer.wrap(Pc.claro(5, "w1", "foto", foto))
    val cabecera = ByteArray(b.int).also { b.get(it) }
    val json = JSONObject(String(cabecera))
    assertEquals(5, json.getLong("t"))
    assertEquals("w1", json.getJSONObject("b").getString("id"))
    assertEquals("foto", json.getJSONObject("b").getString("tipo"))
    assertArrayEquals(foto, ByteArray(b.remaining()).also { b.get(it) })
  }
}
