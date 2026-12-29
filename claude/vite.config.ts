import { cpSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Builds the page for Claude: static files with relative addresses, no server.
// PULS_SERVER is the public address of your own connector, shown on the start
// screen. It is not a secret.
const here = dirname(fileURLToPath(import.meta.url)), images = join(here, '../public'), out = join(here, '../out/claude')
export default defineConfig({
  root: here,
  base: './',
  publicDir: false,
  define: { __PULS_SERVER__: JSON.stringify(process.env.PULS_SERVER ?? '') },
  css: { postcss: { plugins: [] } },
  build: { outDir: out, emptyOutDir: true, target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900,
    rollupOptions: { output: { entryFileNames: 'puls.js', chunkFileNames: '[name].js', assetFileNames: '[name][extname]' } } },
  plugins: [react(), { name: 'puls-photos', closeBundle() { for (const f of readdirSync(images)) if (/^(day|evening)-\d\.webp$/.test(f)) cpSync(join(images, f), join(out, f)) } }],
})
