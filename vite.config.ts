import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  worker: {
    // The Kokoro voice runs in a module Web Worker.
    format: 'es',
  },
})
