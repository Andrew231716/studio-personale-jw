import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { parseVoiceCommand, spokenStepText, voiceFieldForStep } from '../src/lib/voiceSession'
import { isAppleDevice, recommendSyncRoute } from '../src/lib/syncChoice'
import { MAX_SAVED_VERSIONS, normalizeVersions } from '../src/lib/versionHistory'

test('comandi vocali semplici riconosciuti, appunti lunghi non scambiano passo', () => {
  assert.equal(parseVoiceCommand('Avanti'), 'avanti')
  assert.equal(parseVoiceCommand('vai indietro.'), 'indietro')
  assert.equal(parseVoiceCommand('Ripeti'), 'ripeti')
  assert.equal(parseVoiceCommand('ferma'), 'ferma')
  assert.equal(parseVoiceCommand('Geova mi aiuta ad andare avanti con fiducia ogni giorno'), null)
  assert.equal(parseVoiceCommand(''), null)
  assert.equal(voiceFieldForStep(0), 'prayer')
  assert.equal(voiceFieldForStep(4), 'reflection')
  assert.equal(voiceFieldForStep(99), 'gratitude')
  assert.match(spokenStepText('Medita', 'Scrivi con le tue parole', 'Mi colpisce la pace'), /Hai già scritto/)
})

test('sync consigliata: attiva resta, iPhone iCloud, altrove chiave', () => {
  assert.equal(
    recommendSyncRoute({ iCloudEnabled: true, iCloudConfigured: true, isAppleDevice: true }).recommended,
    'icloud',
  )
  const active = recommendSyncRoute({ cloudKeyEnabled: true, isAppleDevice: true })
  assert.equal(active.recommended, 'chiave')
  assert.equal(active.alreadyActive, true)
  assert.equal(recommendSyncRoute({ isAppleDevice: true }).recommended, 'icloud')
  assert.equal(recommendSyncRoute({ isAppleDevice: false }).recommended, 'chiave')
  assert.equal(isAppleDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), true)
  assert.equal(isAppleDevice('Mozilla/5.0 (Windows NT 10.0)'), false)
})

test('cronologia versioni: lettura difensiva e massimo 5 copie', () => {
  assert.deepEqual(normalizeVersions(null), [])
  assert.deepEqual(normalizeVersions([{ label: 'senza payload' }, 'x']), [])
  const many = Array.from({ length: 9 }, (_, i) => ({
    id: `v${i}`,
    savedAt: '2026-12-13T10:00:00Z',
    label: `Copia ${i}`,
    payload: '{}',
  }))
  assert.equal(normalizeVersions(many).length, MAX_SAVED_VERSIONS)
})

function tsxFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? tsxFiles(path) : path.endsWith('.tsx') ? [path] : []
  })
}

test('accessibilità: nessun pulsante solo-icona senza etichetta', () => {
  const offenders: string[] = []
  for (const file of tsxFiles('src')) {
    const source = readFileSync(file, 'utf8')
    for (const match of source.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)) {
      const [, attrs, body] = match
      const visible = body.replace(/<[^>]+>/g, '')
      const hasText = /[A-Za-zÀ-ÿ]{3,}/.test(visible)
      if (!hasText && !/aria-label|title=/.test(attrs)) {
        offenders.push(file)
      }
    }
  }
  assert.deepEqual(offenders, [])
})

test('accessibilità: focus visibile, salta al contenuto, contrasto testo secondario', () => {
  const css = readFileSync('src/index.css', 'utf8')
  assert.match(css, /:focus-visible\s*\{[^}]*outline:/)
  assert.match(css, /\.skip-link/)
  assert.match(readFileSync('src/App.tsx', 'utf8'), /Salta al contenuto/)

  const luminance = (hex: string) => {
    const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]
  }
  const muted = css.match(/--muted:\s*(#[0-9a-f]{6})/i)?.[1] || ''
  const surface = css.match(/--surface:\s*(#[0-9a-f]{6})/i)?.[1] || ''
  const ratio = (luminance(surface) + 0.05) / (luminance(muted) + 0.05)
  assert.ok(ratio >= 4.5, `contrasto muted/surface ${ratio.toFixed(2)} sotto 4.5`)
})
