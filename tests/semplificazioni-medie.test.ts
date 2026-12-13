import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  DECISION_FLOW_STEPS,
  MINISTRY_MAIN_TABS,
  NOTEBOOK_TABS,
  PDF_STEPS,
  VIDEO_STEPS,
  canOpenPdfStep,
  canOpenVideoStep,
  clampReadingIndex,
  decisionStepAt,
  decisionStepIndex,
  isMinistryMainTab,
  markReadingDone,
  nextUnreadIndex,
  normalizeDecisionStep,
  normalizeNotebookTab,
  notebookTabForHash,
  stepState,
} from '../src/lib/simpleFlows'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const decisioni = read('../src/views/DecisioniView.tsx')
const quaderno = read('../src/views/StudioView.tsx')
const ministero = read('../src/views/MinisteroView.tsx')
const letture = read('../src/views/LettureBibbiaView.tsx')
const video = read('../src/views/VideoStudioView.tsx')
const pdf = read('../src/views/PdfJwpubView.tsx')
const css = read('../src/index.css')

test('12 · Decisioni a passi: Scelta, Pro e contro, Materiale, Conclusione', () => {
  assert.deepEqual(
    DECISION_FLOW_STEPS.map((step) => step.label),
    ['La scelta', 'Pro e contro', 'Materiale', 'Conclusione'],
  )
  assert.equal(normalizeDecisionStep('materiale'), 'materiale')
  assert.equal(normalizeDecisionStep('tutto-insieme'), 'scelta')
  assert.equal(decisionStepIndex('conclusione'), 3)
  assert.equal(decisionStepAt(-2), 'scelta')
  assert.equal(decisionStepAt(99), 'conclusione')
  // Un passo alla volta, Avanti/Indietro chiari, niente rimosso.
  assert.match(decisioni, /StepFlow/)
  assert.match(decisioni, /StepNav/)
  assert.match(decisioni, /step === 'procontro'/)
  assert.match(decisioni, /step === 'materiale'/)
  assert.match(decisioni, /step === 'conclusione'/)
  for (const kept of ['Priorità', 'Materiali che ti aiutano', 'Vedere chiaro', 'Esporta PDF', 'Elimina decisione']) {
    assert.ok(decisioni.includes(kept), `resta raggiungibile: ${kept}`)
  }
})

test('13 · Quaderno a schede: Obiettivi, Domande, Pratiche, una alla volta', () => {
  assert.deepEqual(
    NOTEBOOK_TABS.map((tab) => tab.label),
    ['Obiettivi', 'Domande', 'Pratiche', 'Appunti', 'Materiali'],
  )
  assert.equal(normalizeNotebookTab('domande'), 'domande')
  assert.equal(normalizeNotebookTab('notes'), 'obiettivi')
  // I vecchi collegamenti aprono ancora la scheda giusta.
  assert.equal(notebookTabForHash('#notebook-resources'), 'materiali')
  assert.equal(notebookTabForHash('#notebook-practice'), 'pratiche')
  assert.equal(notebookTabForHash('#notebook-notes'), 'appunti')
  assert.equal(notebookTabForHash('#notebook-reflection-abc'), 'domande')
  assert.equal(notebookTabForHash('#altro'), null)
  assert.match(quaderno, /SimpleTabs/)
  for (const kept of ['Punti di riflessione', 'Materiale jw.org', 'Trascrizione video', 'Giorni previsti', 'Argomenti completati']) {
    assert.ok(quaderno.includes(kept), `resta raggiungibile: ${kept}`)
  }
})

test('14 · Ministero a schede: Conversazioni e Visite, il resto in Altro', () => {
  assert.deepEqual(
    MINISTRY_MAIN_TABS.map((tab) => tab.label),
    ['Conversazioni', 'Visite'],
  )
  assert.ok(isMinistryMainTab('conversazioni'))
  assert.ok(isMinistryMainTab('visite'))
  assert.ok(!isMinistryMainTab('articoli'))
  assert.ok(!isMinistryMainTab('video'))
  assert.match(ministero, /SimpleTabs/)
  for (const kept of ['Cerca articoli su jw.org', 'Video ministero', 'Fonti per la preparazione', 'Crea da link jw.org', 'Torna a Visite']) {
    assert.ok(ministero.includes(kept), `resta raggiungibile: ${kept}`)
  }
})

test('15 · Letture pulite: capitolo finito senza doppioni, progresso chiaro', () => {
  const texts = ['Rut 1', 'Rut 2', 'Rut 3']
  assert.equal(nextUnreadIndex(texts, []), 0)
  assert.equal(nextUnreadIndex(texts, ['Rut 1']), 1)
  assert.equal(nextUnreadIndex(texts, texts), -1)
  assert.deepEqual(markReadingDone(['Rut 1'], 'Rut 2'), ['Rut 1', 'Rut 2'])
  assert.deepEqual(markReadingDone(['Rut 1'], 'Rut 1'), ['Rut 1'])
  assert.equal(clampReadingIndex(9, 3), 2)
  assert.equal(clampReadingIndex(-1, 3), 0)
  assert.equal(clampReadingIndex(2, 0), 0)
  assert.match(letture, /Capitolo finito/)
  assert.match(letture, /reading-clean-text/)
  assert.match(letture, /Piano di lettura completo/)
  assert.match(css, /\.reading-clean-text \{[^}]*font-size: clamp\(1\.35rem/)
  assert.match(css, /\.reading-bottom-bar \.reading-done \{[^}]*min-height: 56px/)
  for (const kept of ['Prepara per la lettura offline', 'Fonti jw.org', 'Le mie riflessioni', 'Percorsi salvati']) {
    assert.ok(letture.includes(kept), `resta raggiungibile: ${kept}`)
  }
})

test('16 · Video e PDF a 3 passi numerati, un pulsante principale per passo', () => {
  assert.deepEqual(
    VIDEO_STEPS.map((step) => step.label),
    ['Incolla il link', 'Leggi e guarda', 'Salva gli appunti'],
  )
  assert.deepEqual(
    PDF_STEPS.map((step) => step.label),
    ['Scegli il file', 'Aspetta e leggi', 'Salva'],
  )
  assert.equal(stepState(2, 1), 'done')
  assert.equal(stepState(2, 2), 'current')
  assert.equal(stepState(2, 3), 'todo')
  assert.ok(canOpenVideoStep(1, false, false))
  assert.ok(!canOpenVideoStep(2, false, false))
  assert.ok(canOpenVideoStep(2, true, false))
  assert.ok(!canOpenVideoStep(3, true, false))
  assert.ok(canOpenVideoStep(3, true, true))
  assert.ok(canOpenPdfStep(1, false, false))
  assert.ok(!canOpenPdfStep(2, false, false))
  assert.ok(canOpenPdfStep(2, true, false))
  assert.ok(!canOpenPdfStep(3, true, false))
  assert.ok(canOpenPdfStep(3, true, true))
  assert.match(video, /StepFlow/)
  assert.match(video, /Altro: intervallo, vista, modifica e salvataggi/)
  assert.match(video, /Salva gli appunti nel Quaderno/)
  assert.match(pdf, /StepFlow/)
  assert.match(pdf, /Crea e salva EPUB/)
  assert.match(pdf, /File → Download/)
  for (const kept of ['Cerca un video su jw.org', 'Elimina trascrizione', 'Salva e apri Sessione']) {
    assert.ok(video.includes(kept), `resta raggiungibile: ${kept}`)
  }
  for (const kept of ['Crea argomento nel Quaderno', 'Crea EPUB subito']) {
    assert.ok(pdf.includes(kept), `resta raggiungibile: ${kept}`)
  }
})

test('passi e schede: tocchi comodi e Avanti/Indietro sopra il menu iPhone', () => {
  assert.match(css, /\.simple-tab-btn \{[^}]*min-height: 52px/)
  assert.match(css, /\.simple-step-btn \{[^}]*min-height: 56px/)
  assert.match(css, /\.step-nav-bar \{[^}]*position: sticky/)
  assert.match(css, /\.step-nav-bar \{[^}]*bottom: calc\(84px \+ env\(safe-area-inset-bottom/)
  assert.match(css, /\.step-nav-next \{[^}]*min-height: 56px/)
})
