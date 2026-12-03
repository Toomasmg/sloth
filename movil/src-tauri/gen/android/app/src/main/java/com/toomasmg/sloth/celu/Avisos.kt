package com.toomasmg.sloth.celu

import android.annotation.SuppressLint
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat

/** Las notificaciones de Sloth. Sin permiso para notificar, `notify` no hace nada. */
@SuppressLint("MissingPermission")
object Avisos {
  const val FIJA = 1
  private const val PERMISO = 2
  private const val SESION = 3
  private const val CANAL_FIJO = "vigia"
  private const val CANAL = "avisos"

  fun canales(c: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val m = c.getSystemService(NotificationManager::class.java)
    m.createNotificationChannel(NotificationChannel(CANAL_FIJO, "Escuchando a tu PC", NotificationManager.IMPORTANCE_LOW))
    m.createNotificationChannel(NotificationChannel(CANAL, "Cuando un agente te necesita", NotificationManager.IMPORTANCE_HIGH))
  }

  private fun abrirApp(c: Context) = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)

  private fun base(c: Context, canal: String) = NotificationCompat.Builder(c, canal)
    .setSmallIcon(R.drawable.aviso)
    .setColor(0xFF8AB4FF.toInt())
    .setContentIntent(abrirApp(c))

  fun fija(c: Context, texto: String) = base(c, CANAL_FIJO)
    .setContentTitle("Sloth te avisa")
    .setContentText(texto)
    .setOngoing(true)
    .setOnlyAlertOnce(true)
    .addAction(0, "Dejar de avisar", PendingIntent.getService(c, 1, Intent(c, VigiaService::class.java).setAction(VigiaService.PARAR), PendingIntent.FLAG_IMMUTABLE))
    .build()

  private fun accion(c: Context, p: Novedades.Permiso, decision: String, rotulo: String): NotificationCompat.Action {
    // El dato distingue un PendingIntent de otro: sin él, un botón respondería el pedido de otra notificación.
    val intento = Intent(c, RespuestaReceiver::class.java).setData(Uri.parse("sloth://permiso/${Uri.encode(p.id)}/$decision"))
    val pendiente = PendingIntent.getBroadcast(c, 0, intento, PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Action.Builder(0, rotulo, pendiente).setAuthenticationRequired(decision == "allow").build()
  }

  fun permiso(c: Context, p: Novedades.Permiso) {
    val texto = if (p.destructivo != null) "Destructivo: ${p.destructivo}\n${p.texto}" else p.texto
    val n = base(c, CANAL)
      .setContentTitle("${p.sesion}: ${p.titulo.ifEmpty { "pide permiso" }}")
      .setContentText(texto)
      .setStyle(NotificationCompat.BigTextStyle().bigText(texto))
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
    if (p.rechazable) n.addAction(accion(c, p, "deny", "Rechazar"))
    // Antes de Android 12 el botón anda con el teléfono bloqueado: ahí aprobar es solo desde la app.
    if (p.aprobable && Build.VERSION.SDK_INT >= 31) n.addAction(accion(c, p, "allow", "Aprobar"))
    NotificationManagerCompat.from(c).notify(p.id, PERMISO, n.build())
  }

  fun retirar(c: Context, id: String) = NotificationManagerCompat.from(c).cancel(id, PERMISO)

  fun resultado(c: Context, id: String, texto: String) =
    NotificationManagerCompat.from(c).notify(id, PERMISO, base(c, CANAL).setContentTitle(texto).setOnlyAlertOnce(true).setAutoCancel(true).setTimeoutAfter(8000).build())

  fun sesion(c: Context, s: Novedades.Sesion, titulo: String) = NotificationManagerCompat.from(c).notify(
    s.id, SESION,
    base(c, CANAL).setContentTitle("${s.nombre} $titulo").setContentText(s.detalle).setAutoCancel(true)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build()
  )

  fun suelto(c: Context, titulo: String) =
    NotificationManagerCompat.from(c).notify("suelto", SESION, base(c, CANAL).setContentTitle(titulo).setAutoCancel(true).build())
}
