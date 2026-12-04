package com.toomasmg.sloth.celu

import java.nio.ByteBuffer
import java.nio.ByteOrder

/** El único WAV que acepta la PC (`adjuntos::audio_valido`): PCM de 16 bits, mono, 16 kHz y hasta 120 s. */
object Wav {
  const val HZ = 16000
  const val MAX_PCM = HZ * 2 * 120
  private const val CABECERA = 44

  fun armar(pcm: ByteArray): ByteArray {
    val b = ByteBuffer.allocate(CABECERA + pcm.size).order(ByteOrder.LITTLE_ENDIAN)
    b.put("RIFF".toByteArray()).putInt(CABECERA - 8 + pcm.size).put("WAVEfmt ".toByteArray())
    b.putInt(16).putShort(1).putShort(1).putInt(HZ).putInt(HZ * 2).putShort(2).putShort(16)
    b.put("data".toByteArray()).putInt(pcm.size).put(pcm)
    return b.array()
  }
}
