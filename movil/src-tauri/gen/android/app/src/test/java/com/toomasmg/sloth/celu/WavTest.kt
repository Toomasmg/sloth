package com.toomasmg.sloth.celu

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Test
import java.nio.ByteBuffer
import java.nio.ByteOrder

class WavTest {
  // Las reglas de `adjuntos::audio_valido`, campo por campo.
  @Test
  fun la_cabecera_es_la_que_acepta_la_pc() {
    val pcm = ByteArray(3200) { it.toByte() }
    val wav = Wav.armar(pcm)
    val b = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN)
    fun texto(en: Int, largo: Int) = String(wav, en, largo)
    assertEquals(44 + pcm.size, wav.size)
    assertEquals("RIFF", texto(0, 4))
    assertEquals(wav.size - 8, b.getInt(4))
    assertEquals("WAVEfmt ", texto(8, 8))
    assertEquals(16, b.getInt(16))
    assertEquals(listOf<Short>(1, 1), listOf(b.getShort(20), b.getShort(22)))
    assertEquals(listOf(16000, 32000), listOf(b.getInt(24), b.getInt(28)))
    assertEquals(listOf<Short>(2, 16), listOf(b.getShort(32), b.getShort(34)))
    assertEquals("data", texto(36, 4))
    assertEquals(pcm.size, b.getInt(40))
    assertArrayEquals(pcm, wav.copyOfRange(44, wav.size))
  }
}
