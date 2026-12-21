import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { backupReminderDue } from '../src/lib/backupReminder'
import { APP_VERSION } from '../src/lib/appVersion'

const root = join(import.meta.dirname, '..')

test('promemoria backup: mai esportato o più vecchio di 30 giorni', () => {
  const now = new Date('2026-12-13T12:00:00Z')
  assert.equal(backupReminderDue('', now, true), true)
  assert.equal(backupReminderDue(null, now, true), true)
  assert.equal(backupReminderDue('2026-11-01T12:00:00Z', now, true), true)
  assert.equal(backupReminderDue('2026-12-01T12:00:00Z', now, true), false)
  assert.equal(backupReminderDue('', now, false), false, 'senza dati niente promemoria')
})

test('versione visibile allineata a package.json', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  assert.equal(APP_VERSION, pkg.version)
  assert.notEqual(APP_VERSION, '0.0.0')
})

test('header di sicurezza presenti e compatibili con le origini usate', () => {
  const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'))
  const headers = Object.fromEntries(
    vercel.headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]),
  )
  const csp = headers['Content-Security-Policy']
  assert.ok(csp.includes("default-src 'self'"))
  assert.ok(csp.includes('https://cdn.apple-cloudkit.com'), 'script CloudKit iCloud')
  assert.ok(csp.includes('https://b.jw-cdn.org'), 'api jw.org')
  assert.ok(csp.includes('https://cfp2.jw-cdn.org'), 'video jw.org (media-src)')
  assert.ok(csp.includes('https://cms-imgp.jw-cdn.org'), 'immagini video jw.org')
  assert.ok(csp.includes('blob:'), 'audio ed export locali')
  assert.ok(csp.includes("worker-src 'self' blob:"), 'worker PDF')
  assert.equal(headers['X-Content-Type-Options'], 'nosniff')
  assert.ok(headers['Referrer-Policy'])
  assert.ok(headers['Permissions-Policy'].includes('microphone=(self)'), 'microfono Discorso')
})

test('niente conferme native window.confirm nel codice', () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name)
      return statSync(path).isDirectory() ? walk(path) : [path]
    })
  for (const file of walk(join(root, 'src'))) {
    if (!/\.(ts|tsx)$/.test(file)) continue
    assert.ok(!readFileSync(file, 'utf8').includes('window.confirm'), file)
  }
})

test('movimento ridotto e tocchi almeno 44px negli stili', () => {
  const css = readFileSync(join(root, 'src/index.css'), 'utf8')
  assert.ok(css.includes('@media (prefers-reduced-motion: reduce)'))
  assert.ok(css.includes('.btn { min-height: 44px; }'))
  assert.ok(css.includes('.confirm-actions .btn { min-height: 48px; }'))
})
