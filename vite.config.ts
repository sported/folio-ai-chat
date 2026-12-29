import { defineConfig, loadEnv, type ViteDevServer, type PreviewServer } from 'vite'
import react from '@vitejs/plugin-react'
import { Readable } from 'node:stream'
// @ts-expect-error Shared JavaScript entry point for local and Vercel runtimes.
import generate from './api/generate.js'
// @ts-expect-error Same web handler as production.
import imageUrl from './api/image-url.js'
// @ts-expect-error Same web handler as production.
import workspace from './api/workspace.js'
// @ts-expect-error Shared JavaScript guard for local and Vercel runtimes.
import { requireLogin } from './server/auth.js'

// @ts-expect-error The server and Vite must recognize the same variable names.
import { providerVariables } from './server/providers.js'

function protect(server: ViteDevServer | PreviewServer) {
  const { mode, envDir } = server.config
  const names = ['FOLIO_PASSWORD', ...Object.values<string[]>(providerVariables).flat()]
  const env = loadEnv(mode, envDir, names)
  for (const name of names) if (env[name]) process.env[name] = env[name]
  if (!process.env.FOLIO_PASSWORD?.trim()) {
    throw new Error('Set FOLIO_PASSWORD in .env.local or the environment to run Folio.')
  }
  server.middlewares.use(async (req, res, next) => {
    const denied: Response | null = requireLogin(req.headers.authorization)
    if (!denied) return next()
    res.writeHead(denied.status, Object.fromEntries(denied.headers))
    res.end(await denied.text())
  })
}

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'local-api',
      configurePreviewServer: protect,
      configureServer(server) {
        protect(server)
        for (const [path, handler] of Object.entries({
          '/api/workspace': workspace,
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
              const r: Response = await handler.fetch(
                new Request('http://localhost' + req.originalUrl, init),
              )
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
