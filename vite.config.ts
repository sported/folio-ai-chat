import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { Readable } from 'node:stream'
// @ts-expect-error Shared JavaScript entry point for local and Vercel runtimes.
import generate from './api/generate.js'
// @ts-expect-error Same web handler as production.
import imageUrl from './api/image-url.js'

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-api',
      configureServer(server) {
        for (const [path, handler] of Object.entries({
          '/api/generate': generate,
          '/api/image-url': imageUrl,
        })) {
          server.middlewares.use(path, async (req, res, next) => {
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
              const r: Response = await handler.fetch(new Request('http://localhost' + path, init))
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
        }
      },
    },
  ],
})
