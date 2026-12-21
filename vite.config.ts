import react from '@vitejs/plugin-react'
import type { Connect, Plugin } from 'vite'
import { defineConfig } from 'vite'
import { JW_PROXY_ROUTES, handleJwProxy } from './shared/jw-proxy.js'

function swManifestPlugin(): Plugin {
  return {
    name: 'sw-manifest',
    apply: 'build',
    generateBundle(_options, bundle) {
      const assets = new Set<string>()
      function addStaticImports(name: string) {
        if (assets.has(name)) return
        assets.add(name)
        const chunk = bundle[name]
        if (chunk?.type !== 'chunk') return
        chunk.imports.filter((path) => path in bundle).forEach(addStaticImports)
        // Anche i pezzi caricati su richiesta (strumento PDF e suo worker,
        // sezioni pigre): precaricati, così funzionano senza rete dopo la
        // prima apertura con connessione (Pacchetto 7).
        chunk.dynamicImports
          .filter((path) => path in bundle)
          .forEach(addStaticImports)
        chunk.viteMetadata?.importedCss.forEach(addStaticImports)
        chunk.viteMetadata?.importedAssets.forEach(addStaticImports)
      }
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk' && item.isEntry) addStaticImports(item.fileName)
      }
      const list = [
        '/',
        '/index.html',
        '/favicon.svg',
        '/logo.svg',
        '/jw-studio-logo.jpg',
        '/jw-studio-icon-512.png',
        '/icon-192.png',
        '/apple-touch-icon.png',
        '/manifest.webmanifest',
        '/sw.js',
        '/fonts/manrope-latin.woff2',
        '/fonts/fraunces-latin.woff2',
        ...Array.from(assets, (name) => `/${name}`),
      ]
      this.emitFile({
        type: 'asset',
        fileName: 'sw-manifest.json',
        source: JSON.stringify(Array.from(new Set(list))),
      })
    },
  }
}

async function localApiMiddleware(
  req: Connect.IncomingMessage,
  res: {
    statusCode: number
    setHeader: (name: string, value: string) => void
    end: (body?: string) => void
  },
  next: Connect.NextFunction,
) {
  try {
    const url = new URL(req.url || '/', 'http://localhost')
    // Proxy jw.org: una sola logica condivisa (shared/jw-proxy.js),
    // la stessa delle funzioni Vercel e di server.mjs. Qui serve solo
    // un piccolo adattatore tra Connect e la forma req/res dei gestori.
    if (url.pathname in JW_PROXY_ROUTES) {
      const fakeReq = {
        method: req.method || 'GET',
        query: Object.fromEntries(url.searchParams.entries()),
        headers: req.headers || {},
      }
      await new Promise<void>((resolve, reject) => {
        const headers: Record<string, string> = {}
        let statusCode = 200
        let finished = false
        const finish = (body: string, contentType: string) => {
          if (finished) return
          finished = true
          res.statusCode = statusCode
          for (const [name, value] of Object.entries(headers)) res.setHeader(name, value)
          if (!headers['Content-Type']) res.setHeader('Content-Type', contentType)
          res.end(body)
          resolve()
        }
        const fakeRes = {
          status(code: number) {
            statusCode = code
            return this
          },
          setHeader(name: string, value: string) {
            headers[name] = value
            return this
          },
          json(payload: unknown) {
            finish(JSON.stringify(payload), 'application/json')
          },
          send(payload: unknown) {
            finish(
              typeof payload === 'string' ? payload : JSON.stringify(payload),
              'text/plain; charset=utf-8',
            )
          },
        }
        handleJwProxy(url.pathname, fakeReq, fakeRes).catch(reject)
      })
      return
    }
    if (url.pathname === '/api/ai' && req.method === 'POST') {
      // @ts-expect-error API route is plain JS without declarations
      const mod = (await import('./api/ai.js')) as {
        default: (req: unknown, res: unknown) => Promise<void>
      }
      const raw = await readBody(req)
      let body: unknown = {}
      try {
        body = JSON.parse(raw || '{}')
      } catch {
        body = {}
      }
      await new Promise<void>((resolve, reject) => {
        const fakeReq = {
          method: 'POST',
          headers: req.headers || {},
          body,
        }
        const fakeRes = {
          statusCode: 200,
          status(code: number) {
            this.statusCode = code
            return this
          },
          setHeader(name: string, value: string) {
            res.setHeader(name, value)
            return this
          },
          json(payload: unknown) {
            res.statusCode = this.statusCode
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(payload))
            resolve()
          },
          send(payload: string) {
            res.statusCode = this.statusCode
            res.setHeader('Content-Type', 'text/plain; charset=utf-8')
            res.end(payload)
            resolve()
          },
          end(payload?: string) {
            res.statusCode = this.statusCode
            res.end(payload)
            resolve()
          },
        }
        void mod.default(fakeReq, fakeRes).catch(reject)
      })
      return
    }
    if (url.pathname === '/api/ai-transcribe' && req.method === 'POST') {
      // @ts-expect-error API route is plain JS without declarations
      const mod = (await import('./api/ai-transcribe.js')) as {
        default: (req: unknown, res: unknown) => Promise<void>
      }
      const raw = await readBody(req)
      let body: unknown = {}
      try {
        body = JSON.parse(raw || '{}')
      } catch {
        body = {}
      }
      await new Promise<void>((resolve, reject) => {
        const fakeReq = {
          method: 'POST',
          headers: req.headers || {},
          body,
        }
        const fakeRes = {
          statusCode: 200,
          status(code: number) {
            this.statusCode = code
            return this
          },
          setHeader(name: string, value: string) {
            res.setHeader(name, value)
            return this
          },
          json(payload: unknown) {
            res.statusCode = this.statusCode
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(payload))
            resolve()
          },
          send(payload: string) {
            res.statusCode = this.statusCode
            res.setHeader('Content-Type', 'text/plain; charset=utf-8')
            res.end(payload)
            resolve()
          },
          end(payload?: string) {
            res.statusCode = this.statusCode
            res.end(payload)
            resolve()
          },
        }
        void mod.default(fakeReq, fakeRes).catch(reject)
      })
      return
    }
    if (url.pathname === '/api/export-revise' && req.method === 'POST') {
      // @ts-expect-error API route is plain JS without declarations
      const mod = (await import('./api/export-revise.js')) as {
        default: (req: unknown, res: unknown) => Promise<void>
      }
      const raw = await readBody(req)
      let body: unknown = {}
      try {
        body = JSON.parse(raw || '{}')
      } catch {
        body = {}
      }
      await new Promise<void>((resolve, reject) => {
        const fakeRes = {
          statusCode: 200,
          status(code: number) {
            this.statusCode = code
            return this
          },
          setHeader() {
            return this
          },
          json(payload: unknown) {
            res.statusCode = this.statusCode
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(payload))
            resolve()
          },
          send(payload: unknown) {
            res.statusCode = this.statusCode
            res.setHeader('Content-Type', 'application/json')
            res.end(typeof payload === 'string' ? payload : JSON.stringify(payload))
            resolve()
          },
          end() {
            res.statusCode = this.statusCode
            res.end()
            resolve()
          },
        }
        void mod
          .default({ method: 'POST', headers: req.headers || {}, body }, fakeRes)
          .catch(reject)
      })
      return
    }
    if (url.pathname === '/api/tts' && (req.method === 'POST' || req.method === 'GET')) {
      // @ts-expect-error API route is plain JS without declarations
      const mod = (await import('./api/tts.js')) as {
        default: (req: unknown, res: unknown) => Promise<void>
      }
      let body: unknown = undefined
      if (req.method === 'POST') {
        const raw = await readBody(req)
        try {
          body = JSON.parse(raw || '{}')
        } catch {
          body = {}
        }
      }
      const fakeReq = {
        method: req.method,
        query: Object.fromEntries(url.searchParams.entries()),
        body,
      }
      await new Promise<void>((resolve, reject) => {
        const fakeRes = {
          statusCode: 200,
          headers: {} as Record<string, string>,
          status(code: number) {
            this.statusCode = code
            return this
          },
          setHeader(name: string, value: string) {
            this.headers[name.toLowerCase()] = value
            return this
          },
          json(payload: unknown) {
            res.statusCode = this.statusCode
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify(payload))
            resolve()
          },
          send(payload: unknown) {
            res.statusCode = this.statusCode
            for (const [k, v] of Object.entries(this.headers)) res.setHeader(k, v)
            if (Buffer.isBuffer(payload)) {
              res.end(payload as unknown as string)
            } else {
              res.end(String(payload ?? ''))
            }
            resolve()
          },
          end() {
            res.statusCode = this.statusCode
            res.end()
            resolve()
          },
        }
        void mod.default(fakeReq, fakeRes).catch(reject)
      })
      return
    }
    if (url.pathname === '/api/sync') {
      res.statusCode = 501
      res.setHeader('Content-Type', 'application/json')
      res.end(
        JSON.stringify({
          error:
            'In locale /api/sync richiede `vercel dev` oppure le variabili SUPABASE_URL e SUPABASE_SERVICE_ROLE.',
        }),
      )
      return
    }
  } catch (error) {
    res.statusCode = 502
    res.end(String(error))
    return
  }
  next()
}

function localApiPlugin(): Plugin {
  return {
    name: 'local-api',
    configureServer(server) {
      server.middlewares.use(localApiMiddleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(localApiMiddleware)
    },
  }
}

function readBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

export default defineConfig({
  plugins: [react(), localApiPlugin(), swManifestPlugin()],
  server: {
    host: true,
    port: 5173,
  },
})
