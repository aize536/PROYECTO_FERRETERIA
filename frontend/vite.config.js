import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // Requests to /api go to the Go backend, so no CORS is needed.
    proxy: {
      '/api': 'http://127.0.0.1:8080',
    },
  },
})
