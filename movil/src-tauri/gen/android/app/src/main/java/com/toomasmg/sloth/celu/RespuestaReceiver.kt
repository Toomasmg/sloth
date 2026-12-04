package com.toomasmg.sloth.celu

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import org.json.JSONObject

/** Los botones «Aprobar» y «Rechazar» de la notificación. */
class RespuestaReceiver : BroadcastReceiver() {
  companion object {
    const val DESBLOQUEADO = "desbloqueado"
  }

  override fun onReceive(context: Context, intent: Intent) {
    val partes = intent.data?.pathSegments ?: return
    if (partes.size != 2) return
    val (id, decision) = partes
    // Una notificación de antes de prender el bloqueo todavía trae el botón que aprueba directo.
    if (decision == "allow" && Bloqueo.activo(context) && !intent.getBooleanExtra(DESBLOQUEADO, false)) {
      return Avisos.resultado(context, id, "Abrí Sloth para aprobar")
    }
    val pc = Pc.leer(context) ?: return
    val pendiente = goAsync()
    Thread {
      val listo = try {
        pc.pedir("/api/permiso", JSONObject().put("id", id).put("decision", decision)).codigo == 200
      } catch (e: Exception) {
        Log.w("Sloth", "no pude responder: ${e.javaClass.simpleName}")
        false
      }
      Avisos.resultado(context, id, if (!listo) "No pude responder: abrí Sloth" else if (decision == "allow") "Aprobado" else "Rechazado")
      pendiente.finish()
    }.start()
  }
}
