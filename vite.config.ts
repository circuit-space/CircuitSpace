/// <reference types="vitest" />
import { mkdirSync, writeFileSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** While developing, lets /#shots write the part and template pictures into public/shots. */
const shots = (): Plugin => ({
  name: 'circuitspace-shots',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__shot', (req, res) => {
      const name = new URL(req.url ?? '', 'http://localhost').searchParams.get('name') ?? ''
      const body: Buffer[] = []
      req.on('data', c => body.push(c))
      req.on('end', () => {
        const data = Buffer.concat(body).toString().match(/^data:image\/webp;base64,(.+)$/)
        if (req.method !== 'POST' || !/^[a-z0-9_-]+$/.test(name) || !data) { res.statusCode = 400; res.end(); return }
        mkdirSync('public/shots', { recursive: true })
        writeFileSync(`public/shots/${name}.webp`, Buffer.from(data[1], 'base64'))
        res.end('ok')
      })
    })
  },
})

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), shots()],
  base: '/',
  // three.js is large, and only loads with the 3D views
  build: { chunkSizeWarningLimit: 1100 },
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
  },
})
