package com.toomasmg.sloth.celu

import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** Si los números del widget todavía valen y qué dice abajo. Sin Android, para poder probarlo en la PC. */
object Vigencia {
  const val APAGADOS = "Avisos apagados: prendelos en Sloth"
  const val SIN_VINCULO = "Prendé los avisos (Wi-Fi o Tailscale)"
  private const val REPINTAR_MS = 60_000L
  // Un servicio sano repinta cada minuto: pasado esto, nadie está consultando.
  private const val VIEJO_MS = 5 * REPINTAR_MS

  data class Pie(val valen: Boolean, val texto: String)

  fun reciente(ahora: Long, visto: Long) = ahora - visto in 0 until REPINTAR_MS

  /** `visto` es la última consulta buena, 0 si nunca hubo. */
  fun pie(ahora: Long, visto: Long, aviso: String, hayPc: Boolean): Pie {
    // Sin PC los números guardados ya no valen, pero el motivo que dejó el servicio sí.
    if (aviso.isNotEmpty()) return Pie(false, aviso)
    if (!hayPc || visto == 0L) return Pie(false, SIN_VINCULO)
    fun escrito(formato: String, cuando: Long) = SimpleDateFormat(formato, Locale.getDefault()).format(Date(cuando))
    if (ahora - visto <= VIEJO_MS) return Pie(true, "Actualizado ${escrito("HH:mm", visto)}")
    val deHoy = escrito("yyyyMMdd", visto) == escrito("yyyyMMdd", ahora)
    return Pie(false, "Sin datos desde ${escrito(if (deHoy) "HH:mm" else "dd/MM HH:mm", visto)}: abrí Sloth")
  }
}
