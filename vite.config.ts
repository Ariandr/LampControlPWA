import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

function normalizeBasePath(value: string): string {
  const trimmed = value.trim()
  if (!trimmed) {
    return '/LampControlPWA/'
  }

  const leading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
  return leading.endsWith('/') ? leading : `${leading}/`
}

// https://vite.dev/config/
export default defineConfig({
  // Default for GitHub Pages repo named "LampControlPWA".
  // Override per build with GH_PAGES_BASE, e.g. GH_PAGES_BASE=/my-repo/ npm run build
  base: normalizeBasePath(process.env.GH_PAGES_BASE ?? '/LampControlPWA/'),
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    css: true,
  },
})
