package com.toomasmg.sloth.celu

import org.json.JSONArray
import org.json.JSONObject

/** Qué hay que avisar entre una consulta y la siguiente. Sin Android, para poder probarlo en la PC. */
object Novedades {
  const val MAX_TEXTO = 200
  private const val MAX_LINEAS = 5

  data class Permiso(val id: String, val sesion: String, val titulo: String, val texto: String, val destructivo: String?, val aprobable: Boolean, val rechazable: Boolean)
  data class Sesion(val id: String, val nombre: String, val detalle: String)
  data class Memoria(val permisos: Set<String>, val estados: Map<String, String>?)
  data class Cambios(val nuevos: List<Permiso>, val retirados: Set<String>, val esperan: List<Sesion>, val terminaron: List<Sesion>, val memoria: Memoria)

  data class Resumen(val teNecesitan: Int, val trabajan: Int, val terminaron: Int)

  val VACIA = Memoria(emptySet(), null)

  fun resumen(estado: JSONObject): Resumen {
    val sesiones = objetos(estado.optJSONArray("sesiones"))
    fun en(e: String) = sesiones.filter { it.optString("estado") == e }.map { it.getString("id") }.toSet()
    val teNecesitan = en("waiting") + objetos(estado.optJSONArray("pedidos")).map { it.optString("sesionId") }
    return Resumen(teNecesitan.size, (en("working") - teNecesitan).size, (en("done") - teNecesitan).size)
  }

  fun comparar(antes: Memoria, estado: JSONObject): Cambios {
    val puede = estado.optBoolean("aprobar")
    val permisos = objetos(estado.optJSONArray("pedidos")).map { p ->
      val texto = p.optString("texto")
      val destructivo = if (p.isNull("destructivo")) null else p.optString("destructivo")
      // Desde la notificación solo se aprueba lo que se ve entero y no destruye nada: el resto se mira en la app.
      val entero = !p.optBoolean("cortado") && texto.length <= MAX_TEXTO && texto.count { it == '\n' } < MAX_LINEAS
      Permiso(p.getString("id"), p.optString("sesion"), p.optString("titulo"), texto, destructivo, puede && entero && destructivo == null, puede)
    }
    val conPedido = objetos(estado.optJSONArray("pedidos")).map { it.optString("sesionId") }.toSet()
    val sesiones = objetos(estado.optJSONArray("sesiones"))
    val estados = sesiones.associate { it.getString("id") to it.optString("estado") }
    fun pasaron(a: String, filtro: (String) -> Boolean) = sesiones
      .filter { s -> antes.estados != null && s.optString("estado") == a && antes.estados[s.getString("id")].let { v -> v != a && filtro(v ?: "") } }
      .map { Sesion(it.getString("id"), it.optString("nombre"), if (it.isNull("detalle")) "" else it.optString("detalle")) }
    val ids = permisos.map { it.id }.toSet()
    return Cambios(
      permisos.filter { it.id !in antes.permisos },
      antes.permisos - ids,
      pasaron("waiting") { true }.filter { it.id !in conPedido },
      pasaron("done") { it == "working" },
      Memoria(ids, estados)
    )
  }

  private fun objetos(lista: JSONArray?) = (0 until (lista?.length() ?: 0)).map { lista!!.getJSONObject(it) }
}
