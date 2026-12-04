package com.toomasmg.sloth.celu

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.IvParameterSpec
import javax.crypto.spec.SecretKeySpec

/** El mismo sello que `sello.rs` y `sello.js`: AES-256-CTR más HMAC-SHA256, `iv || cifrado || tag` en base64url. */
class Sello private constructor(private val enc: ByteArray, private val mac: ByteArray) {
  class Pedido(val sobre: String, val iv: ByteArray)
  class Binario(val sobre: ByteArray, val iv: ByteArray)

  fun sellar(ruta: String, json: String, iv: ByteArray = ivAleatorio()) =
    Pedido(Base64.getUrlEncoder().withoutPadding().encodeToString(sellarBytes(ruta, json.toByteArray(Charsets.UTF_8), iv).sobre), iv)

  /** El mismo sobre sin base64, para lo que sube: audios y fotos. */
  fun sellarBytes(ruta: String, claro: ByteArray, iv: ByteArray = ivAleatorio()): Binario {
    val cifrado = ctr(iv, claro)
    val tag = hmac(mac, "q$ruta\u0000".toByteArray(Charsets.UTF_8), iv, cifrado)
    return Binario(iv + cifrado + tag, iv)
  }

  /** La respuesta ata el iv del pedido: una respuesta vieja repetida no se abre. */
  fun abrir(ivPedido: ByteArray, sobre: String): String? {
    val bytes = try { Base64.getUrlDecoder().decode(sobre) } catch (e: IllegalArgumentException) { return null }
    if (bytes.size < IV + TAG) return null
    val iv = bytes.copyOfRange(0, IV)
    val cifrado = bytes.copyOfRange(IV, bytes.size - TAG)
    val esperado = hmac(mac, byteArrayOf('r'.code.toByte()), ivPedido, iv, cifrado)
    if (!MessageDigest.isEqual(esperado, bytes.copyOfRange(bytes.size - TAG, bytes.size))) return null
    return String(ctr(iv, cifrado), Charsets.UTF_8)
  }

  private fun ctr(iv: ByteArray, datos: ByteArray): ByteArray {
    val cifra = Cipher.getInstance("AES/CTR/NoPadding")
    cifra.init(Cipher.ENCRYPT_MODE, SecretKeySpec(enc, "AES"), IvParameterSpec(iv))
    return cifra.doFinal(datos)
  }

  companion object {
    private const val IV = 16
    private const val TAG = 32
    private val FORMA = Regex("[A-Za-z0-9_-]{43}")

    fun de(clave: String): Sello? {
      if (!FORMA.matches(clave)) return null
      val bytes = Base64.getUrlDecoder().decode(clave)
      return Sello(hmac(bytes, "sloth-wifi enc".toByteArray()), hmac(bytes, "sloth-wifi mac".toByteArray()))
    }

    private fun ivAleatorio() = ByteArray(IV).also { SecureRandom().nextBytes(it) }

    private fun hmac(clave: ByteArray, vararg partes: ByteArray): ByteArray {
      val m = Mac.getInstance("HmacSHA256")
      m.init(SecretKeySpec(clave, "HmacSHA256"))
      partes.forEach { m.update(it) }
      return m.doFinal()
    }
  }
}
