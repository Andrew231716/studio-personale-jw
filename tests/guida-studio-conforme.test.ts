import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { parseStudyStructure } from '../src/lib/studyStructureAi.ts'
import { parseGuideResponse } from '../src/lib/videoStudyGuide.ts'
import { buildBibleReadingGuide } from '../src/lib/bibleReadingGuide.ts'
import { normalizeMinistryCards, parseMinistryCardAi } from '../src/lib/ministryCards.ts'
import { polishAiDecisionText } from '../src/lib/decisionFollowUp.ts'
import { normalizeTopicTerms } from '../src/store/useAppStore.ts'
import type { BibleReadingPlan, StudyTopic } from '../src/types.ts'

/**
 * Guida di studio conforme in tutte le sezioni (screenshot Andrea
 * 21 dicembre 2026): niente frammenti «di studio», niente ** visibili,
 * niente continuazioni come voci separate che iniziano a metà frase.
 */

const SCREENSHOT_RAW = `Ecco la guida di studio:

**TITOLO:** Stephen Lett. Ragazzi, non fatevi ingannare da Satana (Sal. 119:9)

RIASSUNTO: Il discorso avverte i ragazzi: «Non fatevi
ingannare da Satana». Se ci pensiamo bene, Satana sta facendo di tutto
per far sì che i ragazzi si allontanino da Geova.

OBIETTIVI DI STUDIO:
- **Riconoscere le tattiche di Satana:** capire come cerca di
  distorcere la realtà riguardo alle norme di Geova, alle conseguenze del
  peccato, al libero arbitrio e al vero divertimento.
- **Analizzare la protezione divina:** Comprendere che le leggi di Geova
  non sono restrizioni, ma "guardrail" e protezioni necessarie per la vita.
1. **Mantenere pura la propria condotta** secondo Salmo 119:9
   anche quando i coetanei spingono in direzione opposta.

## Domande di riflessione
- In quali situazioni sento più forte la pressione dei coetanei
  e cosa posso fare in quei momenti?
- Cosa mi aiuta a restare vicino a Geova ogni giorno?

**DOMANDE:**
1) Quale avvertimento dà Salmo 119:9 ai giovani?
2) Perché le norme di Geova proteggono invece di limitare?

APPLICAZIONI PRATICHE:
• Scegliere con cura amici e contenuti online questa settimana.
• Pregare Geova prima di uscire con i coetanei.`

test('guida: fixture screenshot senza frammenti, markdown o continuazioni separate', () => {
  const guide = parseGuideResponse(
    SCREENSHOT_RAW,
    'Stephen Lett. Ragazzi, non fatevi ingannare da Satana (Sal. 119:9)',
  )
  assert.equal(
    guide.title,
    'Stephen Lett. Ragazzi, non fatevi ingannare da Satana (Sal. 119:9)',
  )
  assert.match(guide.summary, /^Il discorso avverte i ragazzi/)
  assert.match(guide.summary, /si allontanino da Geova\.$/)
  assert.deepEqual(guide.objectives, [
    'Riconoscere le tattiche di Satana: capire come cerca di distorcere la realtà riguardo alle norme di Geova, alle conseguenze del peccato, al libero arbitrio e al vero divertimento.',
    'Analizzare la protezione divina: Comprendere che le leggi di Geova non sono restrizioni, ma "guardrail" e protezioni necessarie per la vita.',
    'Mantenere pura la propria condotta secondo Salmo 119:9 anche quando i coetanei spingono in direzione opposta.',
  ])
  assert.equal(guide.reflections.length, 2)
  assert.match(guide.reflections[0].prompt, /pressione dei coetanei e cosa posso fare/)
  assert.equal(guide.questions.length, 2)
  assert.equal(guide.practices.length, 2)
  const everything = JSON.stringify(guide)
  assert.ok(!everything.includes('**'), 'niente markdown visibile')
  assert.ok(!guide.objectives.includes('di studio'))
})

test('guida: sinonimi intestazione, summary multilinea e voci senza marcatori', () => {
  const parsed = parseStudyStructure(
    [
      'Sintesi',
      'Prima frase del riassunto che continua',
      'sulla riga dopo.',
      '',
      'Secondo paragrafo del riassunto.',
      '',
      'Cosa imparerai:',
      'Capire il punto principale del materiale con calma.',
      'Collegarlo a una Scrittura precisa e meditarla.',
      '',
      'Rifletti',
      '- Cosa mi colpisce di questo punto?',
      '',
      'Metti in pratica:',
      '- Una azione concreta questa settimana.',
    ].join('\n'),
    'Argomento',
  )
  assert.equal(
    parsed.summary,
    'Prima frase del riassunto che continua sulla riga dopo.\n\nSecondo paragrafo del riassunto.',
  )
  assert.equal(parsed.objectives.length, 2)
  assert.equal(parsed.reflections.length, 1)
  assert.equal(parsed.practices.length, 1)
})

test('guida: intestazione sconosciuta non inquina la sezione precedente', () => {
  const parsed = parseStudyStructure(
    [
      'OBIETTIVI:',
      '- Capire il punto centrale del discorso di Stephen Lett.',
      '',
      'CONCLUSIONE:',
      '- Questa voce non è un obiettivo.',
    ].join('\n'),
    'Argomento',
  )
  assert.deepEqual(parsed.objectives, [
    'Capire il punto centrale del discorso di Stephen Lett.',
  ])
})

function savedTopic(): StudyTopic {
  return {
    id: 'topic-1',
    title: 'Stephen Lett (Sal. 119:9)',
    interest: '**Riassunto** della guida salvata.',
    status: 'in_corso',
    createdAt: '2026-12-21T12:00:00.000Z',
    updatedAt: '2026-12-21T12:00:00.000Z',
    objectives: [
      'di studio',
      'Capire come Satana cerca di',
      'distorcere la realtà riguardo alle norme di Geova.',
      '**Analizzare la protezione divina:** le leggi di Geova proteggono.',
    ],
    objectivesDone: [true, true, true, false],
    reflections: [
      { id: 'r1', prompt: 'di studio', response: '' },
      { id: 'r2', prompt: '**Cosa mi colpisce?**', response: 'La mia risposta resta.' },
    ],
    questions: [
      { id: 'q1', question: 'Domande', answer: '' },
      { id: 'q2', question: 'Cosa dice Salmo 119:9?', answer: 'Risposta mia.' },
    ],
    practices: [
      { id: 'p1', action: 'Pratiche', tried: false, outcome: '' },
      { id: 'p2', action: '**Pregare** ogni mattina', tried: true, outcome: 'Fatto.' },
    ],
    resources: [],
  }
}

test('guide già salvate: pulizia sicura senza cancellare risposte e appunti', () => {
  const cleaned = normalizeTopicTerms(savedTopic())
  assert.deepEqual(cleaned.objectives, [
    'Capire come Satana cerca di distorcere la realtà riguardo alle norme di Geova.',
    'Analizzare la protezione divina: le leggi di Geova proteggono.',
  ])
  // Fatto solo se tutte le voci riunite erano fatte; il frammento esce con la sua casella.
  assert.deepEqual(cleaned.objectivesDone, [true, false])
  assert.equal(cleaned.interest, 'Riassunto della guida salvata.')
  assert.deepEqual(
    cleaned.reflections.map((r) => [r.prompt, r.response]),
    [['Cosa mi colpisce?', 'La mia risposta resta.']],
  )
  assert.deepEqual(
    cleaned.questions.map((q) => [q.question, q.answer]),
    [['Cosa dice Salmo 119:9?', 'Risposta mia.']],
  )
  assert.deepEqual(
    cleaned.practices.map((p) => [p.action, p.outcome]),
    [['Pregare ogni mattina', 'Fatto.']],
  )
})

test('letture Bibbia: continuazioni riunite e markdown tolto', () => {
  const plan = {
    id: 'plan-1',
    title: 'Percorso',
    plan: [
      'Titolo del percorso: Purezza',
      'Riassunto breve: **Perché** restare puri',
      'aiuta a restare vicini a Geova.',
      'Domande di studio:',
      '- In quali situazioni sento la pressione',
      '  dei coetanei, e cosa posso fare?',
      '1. **Cosa insegna** Salmo 119:9?',
      'Applicazioni pratiche:',
      '- Scegliere con cura i contenuti online.',
    ].join('\n'),
    scriptures: [],
    resources: [],
    aiEnriched: true,
    createdAt: '2026-12-21T12:00:00.000Z',
    updatedAt: '2026-12-21T12:00:00.000Z',
  } as unknown as BibleReadingPlan
  const guide = buildBibleReadingGuide(plan)
  assert.match(guide.intro, /Perché restare puri aiuta/)
  assert.ok(!guide.intro.includes('**'))
  assert.deepEqual(guide.questions, [
    'In quali situazioni sento la pressione dei coetanei, e cosa posso fare?',
    'Cosa insegna Salmo 119:9?',
  ])
  assert.match(guide.practice, /Scegliere con cura/)
})

test('ministero: scheda AI con markdown, inline e continuazioni', () => {
  const fields = parseMinistryCardAi(
    [
      '**PUNTI:** Geova capisce il nostro dolore',
      '- **La speranza** della risurrezione consola',
      '  chi ha perso una persona cara.',
      'DOMANDE DA FARE:',
      '1. Cosa pensa della sofferenza',
      '   nel mondo di oggi?',
      'SCRITTURE UTILI:',
      '- **Salmo 34:18**',
    ].join('\n'),
  )
  assert.match(fields.points, /Geova capisce il nostro dolore/)
  assert.match(fields.points, /La speranza della risurrezione consola chi ha perso/)
  assert.ok(!fields.points.includes('**'))
  assert.equal(fields.questions, 'Cosa pensa della sofferenza nel mondo di oggi?')
  assert.equal(fields.verses, 'Salmo 34:18')

  const [card] = normalizeMinistryCards([
    {
      id: 'card-1',
      title: 'Scheda',
      points: 'di studio\n**Punto vero** da ricordare',
      questions: '**Domanda vera?**',
      verses: 'Salmo 34:18',
      visitNotes: 'Appunti miei con **grassetto** voluto: restano.',
      createdAt: '2026-12-21T12:00:00.000Z',
      updatedAt: '2026-12-21T12:00:00.000Z',
    },
  ])
  assert.equal(card.points, 'Punto vero da ricordare')
  assert.equal(card.questions, 'Domanda vera?')
  assert.match(card.visitNotes, /\*\*grassetto\*\*/)
})

test('decisioni: niente titoli markdown o ** nel testo pulito', () => {
  const cleaned = polishAiDecisionText(
    '## Ho deciso\nHo scelto **con calma** e __con preghiera__, pensando a `Geova`.\n\nIn sintesi: resto sereno e vado avanti un passo alla volta.',
  )
  assert.ok(!cleaned.includes('#'))
  assert.ok(!cleaned.includes('**'))
  assert.ok(!cleaned.includes('__'))
  assert.ok(!cleaned.includes('`'))
  assert.match(cleaned, /Ho deciso/)
})

test('campi guida conformi: ExpandableField in Video, Letture e Ministero', () => {
  const video = readFileSync('src/views/VideoStudioView.tsx', 'utf8')
  const guideSection = video.slice(video.indexOf("phase === 'guide'"))
  assert.match(guideSection, /ExpandableField/)
  assert.match(guideSection, /label="Riassunto"[\s\S]*?narrate/)
  assert.ok(!guideSection.includes('<textarea'), 'niente textarea grezze nella guida Video')

  const bible = readFileSync('src/components/BibleReadingGuide.tsx', 'utf8')
  assert.match(bible, /ExpandableField/)
  assert.ok(!bible.includes('<textarea'))

  const ministry = readFileSync('src/components/MinistryCardsPanel.tsx', 'utf8')
  assert.match(ministry, /ExpandableField/)
  assert.ok(!ministry.includes('<textarea'))

  // Anteprima intera di default: tetto solo su richiesta (trascrizioni lunghe).
  const css = readFileSync('src/index.css', 'utf8')
  assert.match(css, /\.expandable-preview\.is-capped \{\s*max-height:/)
  const previewRule = css.slice(css.indexOf('.expandable-preview {'))
  assert.ok(!previewRule.slice(0, previewRule.indexOf('}')).includes('max-height'))
})
