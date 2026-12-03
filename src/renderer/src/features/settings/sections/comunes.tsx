/** Lleva la ventana de otra función: cierra la Configuración y, después, abre la otra (para que tome el foco). */
export function goAfterClose(onClose: () => void, fn: () => void): () => void {
  return () => {
    onClose()
    requestAnimationFrame(fn)
  }
}
