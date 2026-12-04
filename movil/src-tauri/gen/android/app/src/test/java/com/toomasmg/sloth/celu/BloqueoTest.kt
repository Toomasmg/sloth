package com.toomasmg.sloth.celu

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BloqueoTest {
  @Test
  fun apagado_nunca_pide() {
    assertFalse(ReglaBloqueo.pide(false, null, 5_000))
    assertFalse(ReglaBloqueo.pide(false, 0, 1_000_000))
  }

  @Test
  fun al_arrancar_en_frio_pide() {
    assertTrue(ReglaBloqueo.pide(true, null, 5_000))
  }

  @Test
  fun volver_dentro_del_minuto_no_pide_y_despues_si() {
    assertFalse(ReglaBloqueo.pide(true, 10_000, 10_000 + 59_000))
    assertTrue(ReglaBloqueo.pide(true, 10_000, 10_000 + 61_000))
  }
}
