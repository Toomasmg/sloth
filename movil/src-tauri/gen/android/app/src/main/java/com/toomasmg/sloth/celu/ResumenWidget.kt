package com.toomasmg.sloth.celu

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/** Cuántos agentes hay en cada estado, en la pantalla de inicio. Sin nombres ni comandos: ahí los ve cualquiera. */
class ResumenWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) = pintar(context)

  companion object {
    private val NUMEROS = listOf("teNecesitan", "trabajan", "terminaron")

    private fun datos(c: Context) = c.getSharedPreferences("widget", Context.MODE_PRIVATE)

    private fun numeros(c: Context) = NUMEROS.map { datos(c).getInt(it, -1) }

    /** `resumen` null: no hay datos válidos y se muestra `aviso`. */
    fun guardar(c: Context, resumen: Novedades.Resumen?, aviso: String) {
      val d = datos(c)
      val nuevos = resumen?.let { listOf(it.teNecesitan, it.trabajan, it.terminaron) } ?: listOf(-1, -1, -1)
      val ahora = System.currentTimeMillis()
      // El servicio consulta cada pocos segundos: si no cambió nada, solo se repinta para que la hora no envejezca.
      val igual = nuevos == numeros(c) && aviso == d.getString("aviso", null)
      if (igual && (resumen == null || Vigencia.reciente(ahora, d.getLong("visto", 0)))) return
      val cambio = d.edit().putString("aviso", aviso)
      if (resumen != null) cambio.putLong("visto", ahora)
      NUMEROS.zip(nuevos).forEach { (clave, n) -> cambio.putInt(clave, n) }
      cambio.apply()
      pintar(c)
    }

    fun pintar(c: Context) {
      val gestor = AppWidgetManager.getInstance(c)
      val ids = gestor.getAppWidgetIds(ComponentName(c, ResumenWidget::class.java))
      if (ids.isEmpty()) return
      val d = datos(c)
      val pie = Vigencia.pie(System.currentTimeMillis(), d.getLong("visto", 0), d.getString("aviso", "").orEmpty(), Pc.leer(c) != null)
      val vista = RemoteViews(c.packageName, R.layout.widget_resumen)
      listOf(R.id.widget_te_necesitan, R.id.widget_trabajan, R.id.widget_terminaron).zip(numeros(c)).forEach { (id, n) ->
        vista.setTextViewText(id, if (pie.valen) n.toString() else "–")
      }
      vista.setTextViewText(R.id.widget_pie, pie.texto)
      val abrir = PendingIntent.getActivity(c, 0, Intent(c, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      vista.setOnClickPendingIntent(R.id.widget_raiz, abrir)
      gestor.updateAppWidget(ids, vista)
    }
  }
}
