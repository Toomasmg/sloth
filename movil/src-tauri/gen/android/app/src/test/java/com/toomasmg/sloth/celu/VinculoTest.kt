package com.toomasmg.sloth.celu

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test

class VinculoTest {
  private val clave = "BwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwcHBwc"
  private val otra = "AwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwMDAwM"

  private fun guardado(enlace: String, version: Int = 1) = """{"version":$version,"enlace":"$enlace"}"""

  @Test
  fun la_direccion_sale_de_la_pc_vinculada() {
    assertEquals("http://192.168.1.20:47321", Vinculo.base(guardado("http://192.168.1.20:47321/#k=$clave")))
    assertEquals("https://mi-pc.cola.ts.net", Vinculo.base(guardado("https://mi-pc.cola.ts.net/#k=$clave")))
    assertNull(Vinculo.base(guardado("https://toomasmg.github.io/sloth/celu/#p=abc")))
    assertNull(Vinculo.base(guardado("http://192.168.1.20:47321/#k=$clave", 2)))
    assertNull(Vinculo.base("roto"))
  }

  @Test
  fun la_primera_clave_queda_hasta_que_la_pc_la_rechaza_o_cambia_la_pc() {
    val llave = Llave()
    llave.anotar("http://10.0.0.1:1", clave)
    val primera = llave.para("http://10.0.0.1:1")
    llave.anotar("http://10.0.0.1:1", otra)
    assertSame(primera, llave.para("http://10.0.0.1:1"))
    assertNull(llave.para("http://10.0.0.2:1"))
    llave.olvidar()
    assertNull(llave.para("http://10.0.0.1:1"))
    llave.anotar("http://10.0.0.2:1", otra)
    assertNull(llave.para("http://10.0.0.1:1"))
  }
}
