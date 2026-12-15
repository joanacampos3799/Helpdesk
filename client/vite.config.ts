/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    // Forward API calls to the Express server during development,
    // so the client can call /api/... without CORS setup.
    // API_URL lets the e2e tests point the client at the test API.
    proxy: {
      '/api': process.env.API_URL ?? 'http://localhost:3000',
    },
  },
  // Component tests (bun run test): Vitest with a browser-like DOM.
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['./src/test/setup.ts'],
  },
})
