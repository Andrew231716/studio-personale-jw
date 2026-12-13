import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  WELCOME_OPTIONAL_SECTIONS,
  WELCOME_STEPS,
  hasUserData,
  shouldShowWelcomeGuide,
  type WelcomeDataCounts,
} from '../src/lib/onboarding'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const app = read('../src/App.tsx')
const impostazioni = read('../src/views/ImpostazioniView.tsx')
const store = read('../src/store/useAppStore.ts')
const guide = read('../src/components/WelcomeGuide.tsx')

const empty: WelcomeDataCounts = {
  topics: 0,
  decisions: 0,
  sessionLogs: 0,
  schedules: 0,
  savedResources: 0,
  bibleReadingPlans: 0,
  ministryNotes: 0,
  ministryCards: 0,
  studyPaths: 0,
  discourseNotes: 0,
  savedVideoTranscripts: 0,
  aiMessages: 0,
  hasSessionDraft: false,
}

test('21 · Guida gentile: tre schermate Studia, Prepara, Ritrova', () => {
  assert.deepEqual(
    WELCOME_STEPS.map((step) => step.title),
    ['Studia', 'Prepara', 'Ritrova'],
  )
  for (const step of WELCOME_STEPS) assert.ok(step.text.length > 40)
  // Scelta delle sole sezioni facoltative; le principali restano sempre.
  const keys = WELCOME_OPTIONAL_SECTIONS.map((section) => section.key)
  assert.ok(keys.includes('videoStudio'))
  assert.ok(!keys.includes('home'))
  assert.ok(!keys.includes('impostazioni'))
  assert.match(guide, /Salta la guida/)
  assert.match(guide, /Quali sezioni vuoi tenere\?/)
})

test('21 · Solo primo avvio: mai bloccante per chi ha già dati', () => {
  assert.equal(hasUserData(empty), false)
  assert.equal(hasUserData({ ...empty, topics: 1 }), true)
  assert.equal(hasUserData({ ...empty, hasSessionDraft: true }), true)
  // Prima apertura, app vuota: si mostra.
  assert.equal(
    shouldShowWelcomeGuide({ done: false, hasData: false, forced: false, hydrated: true }),
    true,
  )
  // Già vista o saltata: mai più da sola.
  assert.equal(
    shouldShowWelcomeGuide({ done: true, hasData: false, forced: false, hydrated: true }),
    false,
  )
  // Dati esistenti (anche backup vecchi senza il campo): mai bloccante.
  assert.equal(
    shouldShowWelcomeGuide({ done: undefined, hasData: true, forced: false, hydrated: true }),
    false,
  )
  // Prima del caricamento dei dati: niente comparsa per sbaglio.
  assert.equal(
    shouldShowWelcomeGuide({ done: false, hasData: false, forced: false, hydrated: false }),
    false,
  )
  // Richiamata da Impostazioni: si mostra anche con dati.
  assert.equal(
    shouldShowWelcomeGuide({ done: true, hasData: true, forced: true, hydrated: true }),
    true,
  )
  assert.match(app, /shouldShowWelcomeGuide/)
  assert.match(app, /welcomeGuideDone: true/)
})

test('21 · Richiamabile da Impostazioni e scelta salvata in backup/sync', () => {
  assert.match(impostazioni, /Rivedi la guida/)
  assert.match(impostazioni, /setWelcomeGuideForced\(true\)/)
  assert.match(store, /welcomeGuideDone: false,/)
  assert.match(
    store,
    /welcomeGuideDone: incoming\.welcomeGuideDone \?\? base\.welcomeGuideDone \?\? false,/,
  )
  // Saltare non tocca le sezioni; Inizia applica solo le scelte fatte.
  assert.match(guide, /close\(false\)/)
  assert.match(guide, /close\(true\)/)
})
