package com.toomasmg.sloth.celu

import android.annotation.SuppressLint
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationManagerCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import org.json.JSONObject

/** Le pregunta a la PC cada pocos segundos mientras la app está cerrada. Android obliga a mostrar un aviso fijo. */
class VigiaService : Service() {
  @Volatile private var hilo: Thread? = null
  private var despierto: PowerManager.WakeLock? = null

  override fun onBind(intent: Intent?): IBinder? = null

  @SuppressLint("WakelockTimeout")
  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    Avisos.canales(this)
    val tipo = if (Build.VERSION.SDK_INT >= 34) ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE else 0
    ServiceCompat.startForeground(this, Avisos.FIJA, Avisos.fija(this, "Conectando con tu PC…"), tipo)
    if (intent?.action == PARAR) Pc.borrar(this)
    val pc = Pc.leer(this)
    if (pc == null) {
      parar()
      return START_NOT_STICKY
    }
    if (despierto == null) {
      despierto = getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "sloth:vigia").apply { acquire() }
    }
    hilo?.interrupt()
    hilo = Thread { mirar(pc) }.also { it.start() }
    return START_STICKY
  }

  private fun mirar(pc: Pc) {
    var memoria = Novedades.VACIA
    var texto = ""
    fun contar(nuevo: String) {
      if (nuevo == texto) return
      texto = nuevo
      @SuppressLint("MissingPermission")
      NotificationManagerCompat.from(this).notify(Avisos.FIJA, Avisos.fija(this, nuevo))
    }
    while (hilo === Thread.currentThread()) {
      var espera = CADA_MS
      try {
        val r = pc.pedir("/api/estado", JSONObject())
        if (r.codigo == 401) {
          Avisos.suelto(this, "Este celu ya no tiene acceso a tu PC")
          Pc.borrar(this)
          parar()
          return
        }
        val estado = r.cuerpo
        if (estado == null) {
          contar(if (r.codigo == 409) "La hora del celu y la de la PC no coinciden" else "Tu PC no contesta bien")
          espera = SIN_PC_MS
        } else {
          val cambios = Novedades.comparar(memoria, estado)
          memoria = cambios.memoria
          cambios.retirados.forEach { Avisos.retirar(this, it) }
          cambios.nuevos.forEach { Avisos.permiso(this, it) }
          cambios.esperan.forEach { Avisos.sesion(this, it, "te necesita") }
          cambios.terminaron.forEach { Avisos.sesion(this, it, "terminó") }
          contar("Escuchando a tu PC")
        }
      } catch (e: Exception) {
        Log.w("Sloth", "no llegué a la PC: ${e.javaClass.simpleName}")
        contar("Sin conexión con tu PC")
        espera = SIN_PC_MS
      }
      try { Thread.sleep(espera) } catch (e: InterruptedException) { return }
    }
  }

  private fun parar() {
    hilo = null
    ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
    stopSelf()
  }

  override fun onDestroy() {
    hilo?.interrupt()
    hilo = null
    despierto?.takeIf { it.isHeld }?.release()
    despierto = null
    super.onDestroy()
  }

  companion object {
    const val PARAR = "com.toomasmg.sloth.celu.PARAR"
    private const val CADA_MS = 6000L
    private const val SIN_PC_MS = 30000L

    fun arrancar(c: Context) = ContextCompat.startForegroundService(c, Intent(c, VigiaService::class.java))

    fun apagar(c: Context) {
      Pc.borrar(c)
      c.stopService(Intent(c, VigiaService::class.java))
    }
  }
}
