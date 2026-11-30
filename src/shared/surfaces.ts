// Superficie base de cada tema. tokens.css (--surface) y el fondo de la ventana que pone Rust antes de que cargue la
// interfaz (`fondo_de_ventana` en native/core/src/settings_model) tienen que coincidir: surfaces.test.ts compara con
// tokens.css y el test de Rust lee este archivo.
export const SURFACE = {
  dark: '#101218',
  night: '#0b0c10',
  light: '#ededea'
}
