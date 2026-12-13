import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DISPLAY_MODE_OPTIONS,
  isSimpleMode,
  normalizeDisplayMode,
} from '../src/lib/displayMode'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const app = read('../src/App.tsx')
const impostazioni = read('../src/views/ImpostazioniView.tsx')
const diario = read('../src/views/DiarioView.tsx')
const css = read('../src/index.css')
const store = read('../src/store/useAppStore.ts')

test('19 · Modalità semplice globale: default Semplice, valori strani → Semplice', () => {
  assert.deepEqual(
    DISPLAY_MODE_OPTIONS.map((option) => option.label),
    ['Semplice', 'Completa'],
  )
  assert.equal(normalizeDisplayMode('completa'), 'completa')
  assert.equal(normalizeDisplayMode('semplice'), 'semplice')
  assert.equal(normalizeDisplayMode(undefined), 'semplice')
  assert.equal(normalizeDisplayMode('tutto'), 'semplice')
  assert.ok(isSimpleMode(undefined))
  assert.ok(!isSimpleMode('completa'))
  // Nuova installazione: parte in Semplice.
  assert.match(store, /displayMode: 'semplice',/)
})

test('19 · La scelta sopravvive a backup e sincronizzazione', () => {
  // mergeAppSettings normalizza sempre: Completa resta, assente/strana → Semplice.
  assert.match(
    store,
    /displayMode: normalizeDisplayMode\(incoming\.displayMode \?\? base\.displayMode\)/,
  )
})

test('19 · Interruttore chiaro in Impostazioni, effetto in tutta l’app', () => {
  assert.match(impostazioni, /Come vuoi vedere l’app\?/)
  assert.match(impostazioni, /DISPLAY_MODE_OPTIONS/)
  assert.match(impostazioni, /updateSettings\(\{ displayMode: option\.id \}\)/)
  // In Semplice la voce Avanzate sparisce; l’interruttore resta sempre visibile.
  assert.match(impostazioni, /settings-entry advanced-only/)
  assert.match(app, /mode-semplice/)
  assert.match(app, /dataset\.displayMode/)
  // Pannelli avanzati nascosti ovunque in Semplice, niente rimosso.
  for (const selector of [
    '.advanced-only',
    '.home-more',
    '.step-altro',
    '.session-altro',
    '.discourse-altro',
    '.jw-view-index',
    '.bible-study-details',
  ]) {
    assert.ok(css.includes(`body.mode-semplice ${selector}`), `nascosto in Semplice: ${selector}`)
  }
  // Diario: statistiche, condivisione ed esportazione solo in Completa,
  // ma restano nel codice e tornano con l’interruttore.
  assert.match(diario, /advancedOnly/)
  for (const kept of ['La tua costanza', 'Condividi una scheda', 'Esporta riepilogo']) {
    assert.ok(diario.includes(kept), `resta raggiungibile in Completa: ${kept}`)
  }
})
