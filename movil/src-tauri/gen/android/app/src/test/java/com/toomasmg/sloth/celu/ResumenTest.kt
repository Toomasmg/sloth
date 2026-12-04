package com.toomasmg.sloth.celu

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Test

class ResumenTest {
  private fun resumen(sesiones: String, pedidos: String = "[]") =
    Novedades.resumen(JSONObject("""{"sesiones":$sesiones,"pedidos":$pedidos}"""))

  @Test
  fun sin_listas_es_todo_cero() {
    assertEquals(Novedades.Resumen(0, 0, 0), Novedades.resumen(JSONObject()))
  }

  @Test
  fun una_sesion_que_espera_y_ademas_tiene_pedido_cuenta_una_vez() {
    assertEquals(Novedades.Resumen(1, 0, 0), resumen("""[{"id":"s1","estado":"waiting"}]""", """[{"sesionId":"s1"}]"""))
  }

  @Test
  fun un_pedido_de_una_sesion_que_trabaja_pasa_a_te_necesitan() {
    assertEquals(Novedades.Resumen(1, 0, 0), resumen("""[{"id":"s1","estado":"working"}]""", """[{"sesionId":"s1"}]"""))
  }

  @Test
  fun las_que_trabajan_se_cuentan_salvo_las_que_tienen_pedido() {
    assertEquals(Novedades.Resumen(1, 1, 0), resumen("""[{"id":"s1","estado":"working"},{"id":"s2","estado":"working"}]""", """[{"sesionId":"s2"}]"""))
  }

  @Test
  fun de_las_quietas_solo_las_que_terminaron_cuentan() {
    assertEquals(Novedades.Resumen(0, 0, 1), resumen("""[{"id":"s1","estado":"done"},{"id":"s2","estado":"idle"}]"""))
  }
}
