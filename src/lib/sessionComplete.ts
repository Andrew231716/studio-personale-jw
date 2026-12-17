import type { StudyResource, StudySessionDraft, StudyTopic } from '../types'

/**
 * Completamento sessione senza doppioni (Pacchetto 7).
 *
 * La bozza nasce già piena di cose prese dal Quaderno (obiettivo,
 * domanda, pratica da provare): completando la sessione quelle stesse
 * cose non devono rientrare nel Quaderno una seconda volta. Il
 * confronto è sul testo normalizzato (spazi, maiuscole, accenti), così
 * lo stesso completamento ripetuto è idempotente: la seconda volta
 * non aggiunge niente.
 */

export function normalizeNoteText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('it')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Scrittura chiave offerta dal materiale dell'argomento, se c'è:
 * una risorsa Bibbia nel Quaderno (es. «Filippesi 4:6, 7»).
 * Serve alla sessione rapida, che la propone già compilata.
 */
export function keyVerseFromResources(
  resources: StudyResource[] | null | undefined,
): string {
  if (!Array.isArray(resources)) return ''
  const verse = resources.find(
    (r) => r && r.kind === 'bible' && typeof r.title === 'string' && r.title.trim(),
  )
  return verse ? verse.title.trim() : ''
}

export interface SessionMergeResult {
  patch: Partial<StudyTopic>
  /** Quante novità sono davvero entrate nel Quaderno. */
  added: number
}

/**
 * Porta nel Quaderno ciò che la sessione ha prodotto, solo se è nuovo:
 * riflessione, domanda con risposta, pratica, obiettivo, materiale e
 * Scrittura chiave. Non tocca né cancella mai ciò che c'era già.
 */
export function mergeSessionIntoTopic(
  topic: StudyTopic,
  draft: StudySessionDraft,
  makeId: (prefix: string) => string,
  language = 'I',
): SessionMergeResult {
  let added = 0

  const reflections = [...(topic.reflections || [])]
  const reflectionText = normalizeNoteText(draft.reflection)
  if (
    reflectionText &&
    !reflections.some((r) => normalizeNoteText(r.response) === reflectionText)
  ) {
    reflections.unshift({
      id: makeId('ref'),
      prompt: 'Dalla sessione di oggi',
      response: draft.reflection,
    })
    added += 1
  }

  const questions = [...(topic.questions || [])]
  const questionText = normalizeNoteText(draft.question)
  const answerText = normalizeNoteText(draft.answer)
  if (
    answerText &&
    !questions.some(
      (q) =>
        normalizeNoteText(q.question) === questionText &&
        normalizeNoteText(q.answer) === answerText,
    )
  ) {
    // Stessa domanda senza risposta nel Quaderno: si completa quella,
    // non se ne crea una gemella.
    const openIndex = questions.findIndex(
      (q) => normalizeNoteText(q.question) === questionText && !normalizeNoteText(q.answer),
    )
    if (openIndex >= 0) {
      questions[openIndex] = { ...questions[openIndex], answer: draft.answer }
    } else {
      questions.unshift({ id: makeId('q'), question: draft.question, answer: draft.answer })
    }
    added += 1
  }

  const practices = [...(topic.practices || [])]
  const practiceText = normalizeNoteText(draft.practice)
  if (
    practiceText &&
    !practices.some((p) => normalizeNoteText(p.action) === practiceText)
  ) {
    practices.unshift({
      id: makeId('prac'),
      action: draft.practice,
      tried: false,
      outcome: '',
    })
    added += 1
  }

  let resources = [...(topic.resources || [])]
  if (draft.resourceUrl?.trim() || draft.resourceTitle?.trim()) {
    const already = resources.some(
      (r) =>
        (draft.resourceUrl && r.url === draft.resourceUrl) ||
        (draft.resourceTitle &&
          normalizeNoteText(r.title) === normalizeNoteText(draft.resourceTitle) &&
          !draft.resourceUrl),
    )
    if (!already) {
      resources = [
        {
          id: makeId('res'),
          title: draft.resourceTitle || 'Materiale della sessione',
          url: draft.resourceUrl || '',
          kind: 'article',
          lank: draft.resourceLank,
          docid: draft.resourceDocid,
          notes: 'Aggiunto dalla sessione guidata',
        },
        ...resources,
      ]
      added += 1
    }
  }
  const verseTitle = draft.keyVerse?.trim() || ''
  if (verseTitle) {
    const verseAlready = resources.some(
      (r) => r.kind === 'bible' && normalizeNoteText(r.title) === normalizeNoteText(verseTitle),
    )
    if (!verseAlready) {
      resources = [
        {
          id: makeId('verse'),
          title: verseTitle,
          url: `https://www.jw.org/finder?prefer=lang&wtlocale=${language}&q=${encodeURIComponent(verseTitle)}`,
          kind: 'bible',
          notes: 'Scrittura chiave della sessione',
        },
        ...resources,
      ]
      added += 1
    }
  }

  const objectives = [...(topic.objectives || [])]
  const objectivesDone = objectives.map((_, i) => topic.objectivesDone?.[i] === true)
  const goalText = normalizeNoteText(draft.goal)
  if (goalText && !objectives.some((o) => normalizeNoteText(o) === goalText)) {
    objectives.unshift(draft.goal)
    objectivesDone.unshift(false)
    added += 1
  }

  // Resta «in corso» se era nuovo; non archivia automaticamente
  // (l'utente sceglie dopo: archiviare o programmare altri giorni).
  const status =
    topic.status === 'da_iniziare' || topic.status === 'completato'
      ? 'in_corso'
      : topic.status

  return {
    added,
    patch: {
      status,
      reflections,
      questions,
      practices,
      resources,
      objectives,
      objectivesDone,
    },
  }
}
