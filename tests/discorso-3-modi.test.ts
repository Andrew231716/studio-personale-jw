import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DISCOURSE_MODES,
  loadDiscourseMode,
  normalizeDiscourseMode,
  saveDiscourseMode,
} from '../src/lib/discourseMode'

test('discorso in 3 modi: Scrivi, Prova, Registra in ordine', () => {
  assert.deepEqual(
    DISCOURSE_MODES.map((mode) => mode.label),
    ['Scrivi', 'Prova', 'Registra'],
  )
  for (const mode of DISCOURSE_MODES) {
    assert.ok(mode.hint.length > 0, `spiegazione breve per ${mode.label}`)
  }
})

test('modo discorso: valori validi restano, il resto riparte da Scrivi', () => {
  assert.equal(normalizeDiscourseMode('scrivi'), 'scrivi')
  assert.equal(normalizeDiscourseMode('prova'), 'prova')
  assert.equal(normalizeDiscourseMode('registra'), 'registra')
  assert.equal(normalizeDiscourseMode(null), 'scrivi')
  assert.equal(normalizeDiscourseMode(undefined), 'scrivi')
  assert.equal(normalizeDiscourseMode('tutto-insieme'), 'scrivi')
  assert.equal(normalizeDiscourseMode(42), 'scrivi')
})

test('modo discorso: viene ricordato su questo dispositivo', () => {
  const store = new Map<string, string>()
  const original = globalThis.localStorage
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => { store.set(key, value) },
    },
  })
  try {
    assert.equal(loadDiscourseMode(), 'scrivi')
    saveDiscourseMode('prova')
    assert.equal(loadDiscourseMode(), 'prova')
    saveDiscourseMode('registra')
    assert.equal(loadDiscourseMode(), 'registra')
  } finally {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: original,
    })
  }
})
