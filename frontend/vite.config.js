import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Lets the frontend call relative /api/* paths in dev without hardcoding
    // http://localhost:8000 everywhere or fighting CORS. The backend itself
    // also allows CORS from this dev server directly (see backend/.env.example).
    proxy: {
      '/api': {
        // Overridable so the isolated E2E backend (port 8100) can be targeted.
        target: process.env.VITE_API_PROXY_TARGET || 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
