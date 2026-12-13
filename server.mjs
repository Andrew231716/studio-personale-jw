import express from 'express'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JW_PROXY_ROUTES } from './shared/jw-proxy.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const dist = join(__dirname, 'dist')
const app = express()
const port = Number(process.env.PORT || 4173)

// Proxy jw.org: una sola logica condivisa (shared/jw-proxy.js),
// la stessa delle funzioni Vercel e del middleware Vite.
for (const [path, handler] of Object.entries(JW_PROXY_ROUTES)) {
  app.all(path, async (req, res) => {
    try {
      await handler(req, res)
    } catch (e) {
      res.status(502).json({ error: String(e) })
    }
  })
}

app.post('/api/ai', express.json({ limit: '1mb' }), async (req, res) => {
  try {
    const { default: handler } = await import('./api/ai.js')
    await handler(req, res)
  } catch (e) {
    res.status(502).send(String(e))
  }
})

app.post('/api/ai-transcribe', express.json({ limit: '8mb' }), async (req, res) => {
  try {
    const { default: handler } = await import('./api/ai-transcribe.js')
    await handler(req, res)
  } catch (e) {
    res.status(502).send(String(e))
  }
})

app.post('/api/export-revise', express.json({ limit: '1mb' }), async (req, res) => {
  try {
    const { default: handler } = await import('./api/export-revise.js')
    await handler(req, res)
  } catch (e) {
    res.status(502).json({ error: String(e) })
  }
})

app.post('/api/tts', express.json({ limit: '32kb' }), async (req, res) => {
  try {
    const { default: handler } = await import('./api/tts.js')
    await handler(req, res)
  } catch (e) {
    res.status(502).json({ error: String(e) })
  }
})

app.get('/api/tts', async (req, res) => {
  try {
    const { default: handler } = await import('./api/tts.js')
    await handler(req, res)
  } catch (e) {
    res.status(502).json({ error: String(e) })
  }
})

app.get('/api/sync', async (req, res) => {
  try {
    const { default: handler } = await import('./api/sync.js')
    await handler(req, res)
  } catch (e) {
    res.status(502).json({ error: String(e) })
  }
})

app.put('/api/sync', express.json({ limit: '4mb' }), async (req, res) => {
  try {
    const { default: handler } = await import('./api/sync.js')
    await handler(req, res)
  } catch (e) {
    res.status(502).json({ error: String(e) })
  }
})

if (existsSync(dist)) {
  app.use(express.static(dist))
  app.get(/.*/, (_req, res) => {
    res.type('html').send(readFileSync(join(dist, 'index.html'), 'utf8'))
  })
}

app.listen(port, '0.0.0.0', () => {
  console.log(`Studio Personale JW su http://localhost:${port}`)
})
