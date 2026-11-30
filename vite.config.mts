import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// La interfaz (src/renderer). `vite build` la deja en out/renderer, que Tauri empaqueta (frontendDist); `tauri dev`
// la toma del servidor de Vite (devUrl).
export default defineConfig({
  root: 'src/renderer',
  base: './',
  plugins: [react()],
  server: { port: 5173, strictPort: true },
  build: { outDir: '../../out/renderer', emptyOutDir: true }
})
