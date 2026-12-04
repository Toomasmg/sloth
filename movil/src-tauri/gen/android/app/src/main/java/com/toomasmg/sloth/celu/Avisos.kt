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
import androidx.core.app.Person
import androidx.core.graphics.drawable.IconCompat
import android.graphics.BitmapFactory
import android.provider.Settings

/** Las notificaciones de Sloth. Sin permiso para notificar, `notify` no hace nada. */
@SuppressLint("MissingPermission")
object Avisos {
  const val FIJA = 1
  private const val PERMISO = 2
  private const val SESION = 3
  private const val VERSION = 4
  private const val CANAL_VERSION = "version"
  private const val CANAL_FIJO = "vigia"
  // Android no deja cambiar un canal ya creado: si cambia cómo avisa, va con otro nombre y se borra el anterior.
  private const val CANAL = "avisos-cartel"
  private const val CANAL_VIEJO = "avisos"
  private val VIBRA = longArrayOf(0, 180, 120, 180)

  fun canales(c: Context) {
    if (Build.VERSION.SDK_INT < 26) return
    val m = c.getSystemService(NotificationManager::class.java)
    m.createNotificationChannel(NotificationChannel(CANAL_FIJO, "Escuchando a tu PC", NotificationManager.IMPORTANCE_LOW))
    m.createNotificationChannel(NotificationChannel(CANAL_VERSION, "Versiones nuevas de Sloth", NotificationManager.IMPORTANCE_DEFAULT))
    m.deleteNotificationChannel(CANAL_VIEJO)
    m.createNotificationChannel(NotificationChannel(CANAL, "Cuando un agente te necesita", NotificationManager.IMPORTANCE_HIGH).apply {
      enableVibration(true)
      vibrationPattern = VIBRA
      enableLights(true)
    })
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

  /** Un aviso que salta arriba, como un mensaje: quién (la sesión), qué dice y el logo. */
  private fun mensaje(c: Context, quien: String, texto: String): NotificationCompat.Builder {
    val persona = Person.Builder().setName(quien).setIcon(IconCompat.createWithResource(c, R.mipmap.ic_launcher)).setImportant(true).build()
    return base(c, CANAL)
      .setContentTitle(quien)
      .setContentText(texto)
      .setLargeIcon(BitmapFactory.decodeResource(c.resources, R.mipmap.ic_launcher))
      .setStyle(NotificationCompat.MessagingStyle(Person.Builder().setName("Vos").build()).addMessage(texto, System.currentTimeMillis(), persona))
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setCategory(NotificationCompat.CATEGORY_MESSAGE)
      .setDefaults(NotificationCompat.DEFAULT_SOUND)
      .setVibrate(VIBRA)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
      .setAutoCancel(true)
  }

  private fun accion(c: Context, p: Novedades.Permiso, decision: String, rotulo: String): NotificationCompat.Action {
    // El dato distingue un PendingIntent de otro: sin él, un botón respondería el pedido de otra notificación.
    val dato = Uri.parse("sloth://permiso/${Uri.encode(p.id)}/$decision")
    val pendiente = if (decision == "allow" && Bloqueo.activo(c)) {
      PendingIntent.getActivity(c, 0, Intent(c, AprobarActivity::class.java).setData(dato), PendingIntent.FLAG_IMMUTABLE)
    } else {
      PendingIntent.getBroadcast(c, 0, Intent(c, RespuestaReceiver::class.java).setData(dato), PendingIntent.FLAG_IMMUTABLE)
    }
    return NotificationCompat.Action.Builder(0, rotulo, pendiente).setAuthenticationRequired(decision == "allow").build()
  }

  fun permiso(c: Context, p: Novedades.Permiso) {
    val pide = p.titulo.ifEmpty { "Pide permiso" }
    val marca = if (p.destructivo != null) "⚠ Destructivo: ${p.destructivo}" else ""
    val texto = listOf(marca, pide, p.texto).filter { it.isNotEmpty() }.joinToString("\n")
    val n = mensaje(c, p.sesion, texto)
    if (p.rechazable) n.addAction(accion(c, p, "deny", "Rechazar"))
    // Antes de Android 12 el botón anda con el teléfono bloqueado: ahí aprobar es solo desde la app.
    if (p.aprobable && Build.VERSION.SDK_INT >= 31) n.addAction(accion(c, p, "allow", "Aprobar"))
    NotificationManagerCompat.from(c).notify(p.id, PERMISO, n.build())
  }

  fun retirar(c: Context, id: String) = NotificationManagerCompat.from(c).cancel(id, PERMISO)

  fun resultado(c: Context, id: String, texto: String) =
    NotificationManagerCompat.from(c).notify(id, PERMISO, base(c, CANAL).setContentTitle(texto).setOnlyAlertOnce(true).setAutoCancel(true).setTimeoutAfter(8000).build())

  fun sesion(c: Context, s: Novedades.Sesion, titulo: String) =
    NotificationManagerCompat.from(c).notify(s.id, SESION, mensaje(c, s.nombre, listOf(titulo.replaceFirstChar { it.uppercase() }, s.detalle).filter { it.isNotEmpty() }.joinToString("\n")).build())

  fun suelto(c: Context, titulo: String) = NotificationManagerCompat.from(c).notify("suelto", SESION, mensaje(c, "Sloth", titulo).build())

  private fun version(c: Context, titulo: String, texto: String, tocar: PendingIntent) {
    canales(c)
    val n = base(c, CANAL_VERSION).setContentTitle(titulo).setContentText(texto).setContentIntent(tocar).addAction(0, "Actualizar", tocar).setAutoCancel(true)
    NotificationManagerCompat.from(c).notify(VERSION, n.build())
  }

  fun hayVersion(c: Context, nueva: String) {
    val abrir = Intent(c, MainActivity::class.java).setAction(Actualizador.ACTUALIZAR)
    version(c, "Hay una versión nueva", "Sloth $nueva para el celu.", PendingIntent.getActivity(c, 0, abrir, PendingIntent.FLAG_IMMUTABLE))
  }

  /** `confirmar` es el cartel de instalación que armó Android. */
  fun confirmarVersion(c: Context, nueva: String, confirmar: Intent) {
    val abrir = PendingIntent.getActivity(c, 0, confirmar, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    version(c, "Falta un toque para actualizar", "Aceptá la instalación de Sloth $nueva.", abrir)
  }

  fun retirarVersion(c: Context) = NotificationManagerCompat.from(c).cancel(VERSION)

  /** El ajuste de «mostrar como emergente» es del teléfono: acá solo se abre su pantalla. */
  fun ajustes(c: Context) {
    canales(c)
    val intento = Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS)
      .putExtra(Settings.EXTRA_APP_PACKAGE, c.packageName)
      .putExtra(Settings.EXTRA_CHANNEL_ID, CANAL)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    c.startActivity(intento)
  }
}
