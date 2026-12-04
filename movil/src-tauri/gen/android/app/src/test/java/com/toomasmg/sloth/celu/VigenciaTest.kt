package com.toomasmg.sloth.celu

import java.util.Calendar
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class VigenciaTest {
  private val ahora = Calendar.getInstance().apply { clear(); set(2026, Calendar.DECEMBER, 3, 14, 40) }.timeInMillis
  private val minuto = 60_000L

  @Test
  fun una_consulta_reciente_vale() {
    assertEquals(Vigencia.Pie(true, "Actualizado 14:38"), Vigencia.pie(ahora, ahora - 2 * minuto, "", true))
  }

  @Test
  fun una_consulta_vieja_no_vale_y_dice_desde_cuando() {
    assertEquals(Vigencia.Pie(false, "Sin datos desde 14:32: abrí Sloth"), Vigencia.pie(ahora, ahora - 8 * minuto, "", true))
    assertEquals(Vigencia.Pie(false, "Sin datos desde 02/12 14:40: abrí Sloth"), Vigencia.pie(ahora, ahora - 24 * 60 * minuto, "", true))
  }

  @Test
  fun el_aviso_del_servicio_gana_y_sin_pc_no_vale_nada() {
    assertEquals(Vigencia.Pie(false, Vigencia.APAGADOS), Vigencia.pie(ahora, ahora, Vigencia.APAGADOS, false))
    assertEquals(Vigencia.Pie(false, Vigencia.SIN_VINCULO), Vigencia.pie(ahora, ahora, "", false))
    assertEquals(Vigencia.Pie(false, Vigencia.SIN_VINCULO), Vigencia.pie(ahora, 0, "", true))
  }

  @Test
  fun se_repinta_pasado_un_minuto_o_si_el_reloj_volvio_atras() {
    assertTrue(Vigencia.reciente(ahora, ahora - minuto / 2))
    assertFalse(Vigencia.reciente(ahora, ahora - minuto))
    assertFalse(Vigencia.reciente(ahora, ahora + minuto))
  }
}
