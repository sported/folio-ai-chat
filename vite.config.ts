import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { Readable } from 'node:stream'
// @ts-expect-error Shared JavaScript entry point for local and Vercel runtimes.
import handler from './api/generate.js'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-api',
      configureServer(server) {
        server.middlewares.use('/api/generate', async (req, res, next) => {
          try {
            const stop = new AbortController()
            res.on('close', () => stop.abort())
            const init: RequestInit & { duplex: string } = {
              method: req.method,
              headers: req.headers as HeadersInit,
              duplex: 'half',
              signal: stop.signal,
            }
            if (req.method === 'POST') init.body = Readable.toWeb(req) as ReadableStream
            const r: Response = await handler.fetch(new Request('http://localhost/api/generate', init))
            res.writeHead(r.status, Object.fromEntries(r.headers))
            if (r.body)
              Readable.fromWeb(r.body as import('node:stream/web').ReadableStream)
                .on('error', () => res.destroy())
                .pipe(res)
            else res.end()
          } catch (error) {
            next(error)
          }
        })
      },
    },
  ],
})
