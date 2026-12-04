package com.toomasmg.sloth.celu

import android.content.Context
import android.util.Log
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.net.URI
import java.net.URISyntaxException

/** La PC que la persona vinculó en la pantalla propia de la app (`pc.json`, de `guardado.rs`): una página no la cambia. */
object Vinculo {
  fun leer(c: Context): String? {
    val archivo = File(c.applicationInfo.dataDir, "pc.json")
    if (!archivo.isFile) return null
    return try {
      base(archivo.readText())
    } catch (e: IOException) {
      Log.w("Vinculo", "no se pudo leer la PC vinculada", e)
      null
    }
  }

  fun base(guardado: String): String? = try {
    val v = JSONObject(guardado)
    val url = URI(v.getString("enlace"))
    if (v.optInt("version", 1) == 1 && Pc.aceptable(url.scheme, url.host)) "${url.scheme}://${url.rawAuthority}" else null
  } catch (e: JSONException) {
    null
  } catch (e: URISyntaxException) {
    null
  }
}

/**
 * La clave de este celu en la PC vinculada, solo en memoria. La primera que se anota queda: otra entra recién si la PC
 * rechazó esa o si se vinculó otra PC.
 */
class Llave {
  private var de: String? = null
  private var sello: Sello? = null

  fun anotar(base: String, clave: String) {
    if (para(base) != null) return
    sello = Sello.de(clave) ?: return
    de = base
  }

  fun para(base: String): Sello? = sello.takeIf { de == base }

  fun olvidar() {
    sello = null
  }
}
