import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { parseProgramMinutes } from '../src/lib/programMinutes.ts'
import {
  decisionStepFor,
  landingForResult,
  notebookLandingFor,
  readingTabFor,
} from '../src/lib/searchLanding.ts'
import { findStudies, indexStudies } from '../src/lib/studySearch.ts'

/**
 * Pacchetto 5 «Quaderno e Diario usabili» (verifica completa
 * 21 dicembre 2026, difetto 13 + confonde Quaderno/Diario/ricerca):
 * - «Aggiungi obiettivo/domanda/pratica» non apriva l'editor (fuoco su
 *   Elimina/Provata/checkbox);
 * - ExpandableField: X salvava, Esc/tocco fuori scartavano in silenzio;
 *   in Decisioni etichetta «Salvato automaticamente» ma salvataggio
 *   solo con «Salva»;
 * - Diario: appunti di sessione non modificabili (updateSessionLog
 *   inutilizzato);
 * - ricerca globale: atterraggio sulla scheda ricordata, contenuto
 *   cercato invisibile in un'altra scheda/passo;
 * - programma: minuti 999 accettati nonostante max=180, vuoto → 25
 *   in silenzio.
 */

const root = join(import.meta.dirname, '..')
const read = (path: string) => readFileSync(join(root, path), 'utf8')

test('minuti programma: limiti 5–180 rispettati, mai cambio silenzioso', () => {
  assert.deepEqual(parseProgramMinutes('25'), { ok: true, minutes: 25 })
  assert.deepEqual(parseProgramMinutes('5'), { ok: true, minutes: 5 })
  assert.deepEqual(parseProgramMinutes('180'), { ok: true, minutes: 180 })
  for (const bad of ['999', '181', '4', '0', '-10', '12.5', 'abc']) {
    const result = parseProgramMinutes(bad)
    assert.equal(result.ok, false, bad)
    if (!result.ok) assert.match(result.message, /da 5 a 180/)
  }
  const empty = parseProgramMinutes('')
  assert.equal(empty.ok, false)
  if (!empty.ok) assert.match(empty.message, /Scrivi i minuti/)
  // Nessun «|| 25» silenzioso resta nei due campi minuti.
  for (const file of ['src/components/ScheduleNextStudy.tsx', 'src/views/StudioView.tsx']) {
    assert.doesNotMatch(read(file), /Number\(e\.target\.value\) \|\| 25/, file)
    assert.match(read(file), /parseProgramMinutes/, file)
  }
})

test('ExpandableField: chiusura unica dichiarata, mai perdita silenziosa', () => {
  const field = read('src/components/ExpandableField.tsx')
  // X non salva più in silenzio: chiede come Esc/tocco fuori/Annulla.
  assert.doesNotMatch(field, /aria-label="Chiudi"\s*\n\s*onClick=\{commitAndClose\}/)
  assert.match(field, /aria-label="Chiudi"[\s\S]*?onClick=\{requestClose\}/)
  assert.match(field, /if \(e\.key === 'Escape'\) requestClose\(\)/)
  assert.match(field, /e\.target === e\.currentTarget\) requestClose\(\)/)
  // Se modificato: conferma esplicita con Salva/Scarta/Continua.
  assert.match(field, /Hai modifiche non salvate/)
  assert.match(field, /Salva le modifiche/)
  assert.match(field, /Scarta le modifiche/)
  assert.match(field, /Continua a scrivere/)
  assert.match(field, /Tocca «Salva» per tenere il testo/)
  // Apertura immediata per le voci appena aggiunte, fuoco nel testo.
  assert.match(field, /autoOpen/)
  assert.match(field, /useState\(autoOpen\)/)
  assert.match(field, /autoFocus/)
})

test('Quaderno: Aggiungi obiettivo/domanda/pratica apre l’editor giusto', () => {
  const studio = read('src/views/StudioView.tsx')
  assert.match(studio, /setNewFieldKey\(`obiettivo-\$\{index\}`\)/)
  assert.match(studio, /autoOpen=\{newFieldKey === `obiettivo-\$\{idx\}`\}/)
  assert.match(studio, /setNewFieldKey\(`domanda-\$\{id\}`\)/)
  assert.match(studio, /autoOpen=\{newFieldKey === `domanda-\$\{q\.id\}`\}/)
  assert.match(studio, /setNewFieldKey\(`pratica-\$\{id\}`\)/)
  assert.match(studio, /autoOpen=\{newFieldKey === `pratica-\$\{p\.id\}`\}/)
  // Il vecchio fuoco sul primo pulsante (Elimina/Provata) non c’è più.
  assert.doesNotMatch(studio, /focusNewField/)
})

test('Diario: appunti di sessione modificabili con updateSessionLog', () => {
  const diario = read('src/views/DiarioView.tsx')
  assert.match(diario, /updateSessionLog/)
  assert.match(diario, /Modifica appunti/)
  assert.match(diario, /updateSessionLog\(s\.id, \{ \[field\]: next \}\)/)
  for (const label of ['Obiettivo della sessione', 'Preghiera', 'Scrittura', 'Punto principale', 'Riflessione', 'Domanda', 'Risposta', 'Da praticare', 'Gratitudine']) {
    assert.match(diario, new RegExp(label), label)
  }
  // Privato resta privato: dichiarato nel pannello di modifica.
  assert.match(diario, /restano private come prima/)
  // Cestino/annulla esistenti intatti.
  assert.match(diario, /removeSessionLog\(s\.id\)/)
  assert.match(diario, /showUndoToast\('Sessione eliminata dal Diario\.'/)
})

test('Decisioni: etichetta di salvataggio onesta', () => {
  const decisioni = read('src/views/DecisioniView.tsx')
  assert.doesNotMatch(decisioni, /<SavedNote \/>/)
  assert.match(decisioni, /I campi di testo si salvano con «Salva»/)
})

const topic = {
  id: 't1', title: 'Preghiera', interest: 'Note appunti segreti',
  objectives: ['Obiettivo uno', 'Obiettivo due cercato'],
  reflections: [{ id: 'r1', prompt: 'Riflessione cercata', response: '' }],
  questions: [{ id: 'q1', question: 'Domanda cercata', answer: '' }],
  practices: [{ id: 'p1', action: 'Pratica cercata', tried: false, outcome: '' }],
  resources: [{ id: 'res1', title: 'Materiale cercato', url: 'https://www.jw.org' }],
  status: 'in_corso', createdAt: '', updatedAt: '',
} as never

test('ricerca globale Quaderno: scheda giusta e voce da evidenziare', () => {
  assert.deepEqual(notebookLandingFor(topic, 'Obiettivo due cercato'), {
    tab: 'obiettivi', tabLabel: 'Obiettivi', targetId: 'notebook-objective-1',
  })
  assert.equal(notebookLandingFor(topic, 'Riflessione cercata').tab, 'domande')
  assert.equal(notebookLandingFor(topic, 'Domanda cercata').targetId, 'notebook-question-q1')
  assert.equal(notebookLandingFor(topic, 'Pratica cercata').tab, 'pratiche')
  assert.equal(notebookLandingFor(topic, 'Materiale cercato').tab, 'materiali')
  assert.equal(notebookLandingFor(topic, 'Note appunti segreti').tab, 'appunti')
})

test('ricerca globale Decisioni/Letture: passo e scheda giusti', () => {
  const decision = {
    id: 'd1', title: 'Scelta', context: 'Contesto cercato', prayerNotes: '',
    priorities: [{ id: 'pr1', label: 'Priorità cercata', weight: 5, note: '' }],
    pros: ['Pro cercato'], cons: [],
    relatedResources: [{ id: 'm1', title: 'Materiale decisione', url: '' }],
    conclusion: 'Conclusione cercata', status: 'aperta', createdAt: '', updatedAt: '',
  } as never
  assert.equal(decisionStepFor(decision, 'Contesto cercato').step, 'scelta')
  assert.equal(decisionStepFor(decision, 'Pro cercato').step, 'procontro')
  assert.equal(decisionStepFor(decision, 'Materiale decisione').step, 'materiale')
  assert.equal(decisionStepFor(decision, 'Conclusione cercata').step, 'conclusione')

  const plan = {
    id: 'lp1', title: 'Piano', query: 'Genesi', plan: 'Piano cercato',
    studyProgress: { answers: { a: 'Risposta cercata' }, action: 'Azione cercata' },
    reflections: [{ id: 'x', text: 'Riflessione lettura', createdAt: '' }],
    resources: [], createdAt: '',
  } as never
  assert.equal(readingTabFor(plan, 'Risposta cercata'), 'piano')
  assert.equal(readingTabFor(plan, 'Genesi'), 'lettura')
})

test('ricerca globale: il risultato porta il testo combaciato intero', () => {
  const index = indexStudies({
    topics: [topic], sessions: [], resources: [], searches: [],
  })
  const results = findStudies(index, { query: 'pratica cercata', kind: '', from: '', to: '' })
  assert.equal(results.length, 1)
  assert.equal(results[0].matchedText, 'Pratica cercata')
  const landing = landingForResult(results[0], 'req-1')
  assert.equal(landing.matchedText, 'Pratica cercata')
  assert.equal(landing.view, 'studio')
})

test('ricerca globale: ogni tipo apre dove il risultato si vede', () => {
  const app = read('src/App.tsx')
  assert.match(app, /notebookLandingFor\(topic, result\.matchedText\)/)
  assert.match(app, /openNotebookTopic\(result\.id, spot\.tab\)/)
  assert.match(app, /decisionStepFor\(decision, result\.matchedText\)/)
  assert.match(app, /readingTabFor\(plan, result\.matchedText\)/)
  // Paginazioni/filtri che nascondevano il risultato: aperti all’atterraggio.
  assert.match(read('src/views/ObiettiviDecisioniView.tsx'), /setVisibleDecisions\(Number\.MAX_SAFE_INTEGER\)/)
  assert.match(read('src/views/VideoStudioView.tsx'), /setVisibleSaved\(Number\.MAX_SAFE_INTEGER\)/)
  assert.match(read('src/components/MinistryCardsPanel.tsx'), /setCardQuery\(''\)/)
  assert.match(read('src/views/DecisioniView.tsx'), /searchLanding\.decisionStep/)
  assert.match(read('src/views/LettureBibbiaView.tsx'), /searchLanding\.readingTab/)
  assert.match(read('src/views/StudioView.tsx'), /searchLanding\.notebookTab/)
})
