import { isGuideHeadingFragment, stripGuideMarkdown } from './guideText'
import type { BibleReadingPlan, BibleScriptureRef, StudyTopic } from '../types'

type GuideSection = 'intro' | 'reading' | 'reflection' | 'practice' | 'other'

const sectionLabels: Array<[RegExp, GuideSection]> = [
  [/^(perché (leggerlo|leggere|studiare)|introduzione( breve)?|obiettiv[oi]( di studio)?|riassunto( breve)?|sintesi)(?:\s|$)/i, 'intro'],
  [/^(passi di lettura|letture consigliate|scritture da leggere|lettura guidata|brani da leggere)(?:\s|$)/i, 'reading'],
  [/^(domande( di studio| di riflessione)?|spunti di riflessione|riflessioni)(?:\s|$)/i, 'reflection'],
  [/^(azione pratica|applicazioni?( pratiche)?|pratiche|una cosa da fare|metti in pratica)(?:\s|$)/i, 'practice'],
  [/^(risorse|fonti|materiali|nota)(?:\s|$)/i, 'other'],
]

function cleanText(text: string): string {
  return stripGuideMarkdown(text)
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi, '$1')
    .replace(/https?:\/\/[^\s)]+/gi, '')
    .replace(/\(vedi i collegamenti[^)]*\)/gi, '')
    .replace(/^#{1,6}\s+/, '')
    .trim()
}

function readItems(lines: string[]): string[] {
  const items: string[] = []
  for (const line of lines) {
    const bullet = line.match(/^(?:[-•*–—+]|\d+[.)])\s+(.*)$/)
    const value = cleanText(bullet?.[1] ?? line)
    if (!value || isGuideHeadingFragment(value)) continue
    const prev = items[items.length - 1]
    const continuation =
      prev && !bullet && (!/[.!?…»"')]\s*$/.test(prev) || /^[a-zà-ÿ]/.test(value))
    if (continuation) items[items.length - 1] = `${prev} ${value}`
    else items.push(value)
  }
  return [...new Set(items)]
}

function normalizeReference(text: string): string {
  return text.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
}

function findScripture(text: string, scriptures: BibleScriptureRef[]): BibleScriptureRef | undefined {
  const normalized = normalizeReference(text)
  return scriptures.find(({ label }) => {
    const start = normalizeReference(label).match(/^.+?\d+:\d+/)?.[0] || normalizeReference(label)
    const index = normalized.indexOf(start)
    return Boolean(start && index >= 0 && !/\d/.test(normalized[index + start.length] || ''))
  })
}

export function buildBibleReadingGuide(plan: BibleReadingPlan) {
  const sections: Record<GuideSection, string[]> = { intro: [], reading: [], reflection: [], practice: [], other: [] }
  const lines = plan.plan.split(/\r?\n/)
  const enrichmentMarker = lines.findLastIndex((line) => cleanText(line) === 'Approfondimento AI')
  const studyText = lines.slice(enrichmentMarker + 1)
  const titleIndex = studyText.findIndex((line) => /^Titolo(?: del percorso)?\s*:/i.test(cleanText(line)))
  const titleOnNextLine = titleIndex >= 0 && /^Titolo(?: del percorso)?\s*:?$/i.test(cleanText(studyText[titleIndex]))
  const content = titleIndex < 0 ? studyText : studyText.slice(titleIndex + (titleOnNextLine ? 2 : 1))
  let current: GuideSection = titleIndex < 0 && !plan.aiEnriched && enrichmentMarker < 0 ? 'other' : 'intro'

  for (const line of content) {
    const text = line.trim()
    if (!text) continue
    const possibleHeading = text.replace(/^#{1,6}\s+/, '').replace(/\*\*|__/g, '')
    const [heading, ...rest] = possibleHeading.split(':')
    const section = sectionLabels.find(([label]) => label.test(heading.trim()))
    if (section && (rest.length || text.startsWith('#') || text.startsWith('**') || !/[.!?]$/.test(text))) {
      current = section[1]
      if (rest.length) sections[current].push(rest.join(':').trim())
    } else {
      sections[current].push(text)
    }
  }

  const scriptures = plan.scriptures || []
  const readingItems = readItems(sections.reading)
  const readings = readingItems.length
    ? readingItems.map((text) => ({ text, scripture: findScripture(text, scriptures) }))
    : scriptures.map((scripture) => ({ text: scripture.label, scripture }))
  // Mantieni visibili i progressi anche se arriva l'AI dopo che lo studio è iniziato,
  // oppure se viene modificato il testo completo.
  const seenReadings = new Set(readings.map(({ text }) => text))
  for (const text of plan.studyProgress?.completedReadings || []) {
    if (seenReadings.has(text)) continue
    readings.push({ text, scripture: findScripture(text, scriptures) })
    seenReadings.add(text)
  }

  const questions = readItems(sections.reflection)
  if (!questions.length) {
    questions.push(
      'Che cosa ti ha colpito nel brano, e perché?',
      'Quale idea puoi mettere in pratica questa settimana?',
    )
  }
  const savedQuestions = Object.entries(plan.studyProgress?.answers || {})
    .filter(([, answer]) => answer.trim())
    .map(([question]) => question)
  return {
    intro: sections.intro.map(cleanText).filter(Boolean).join(' '),
    readings,
    questions: [...new Set([...questions, ...savedQuestions])],
    practice: sections.practice.map(cleanText).filter(Boolean).join(' '),
  }
}

export function getBibleReadingStatus(plan: BibleReadingPlan) {
  const guide = buildBibleReadingGuide(plan)
  const progress = plan.studyProgress
  const readingIndex = guide.readings.findIndex(({ text }) => !progress?.completedReadings?.includes(text))
  if (readingIndex >= 0) return { next: `reading-item-${readingIndex}`, label: `Leggi il brano ${readingIndex + 1}` } as const
  const questionIndex = guide.questions.findIndex((question) => {
    const answer = progress?.answers?.[question]
    return typeof answer !== 'string' || !answer.trim()
  })
  if (questionIndex >= 0) return { next: `reading-question-${questionIndex}`, label: `Rispondi alla domanda ${questionIndex + 1}` } as const
  if (!progress?.action?.trim()) return { next: 'reading-stage-practice', label: 'Scegli un’azione pratica' } as const
  if (!progress.actionDone) return { next: 'reading-stage-practice', label: 'Metti in pratica la tua azione' } as const
  return { next: null, label: 'Percorso completato' } as const
}

export function sortBibleReadingPlans(plans: BibleReadingPlan[]): BibleReadingPlan[] {
  return plans.map((plan) => ({ plan, done: !getBibleReadingStatus(plan).next }))
    .sort((a, b) => Number(a.done) - Number(b.done)
      || (b.plan.updatedAt || b.plan.createdAt).localeCompare(a.plan.updatedAt || a.plan.createdAt))
    .map(({ plan }) => plan)
}

export function findReadingNotebook(plan: BibleReadingPlan, topics: StudyTopic[]): StudyTopic | undefined {
  if (plan.notebookTopicId) return topics.find((topic) => topic.id === plan.notebookTopicId)

  // Le copie create prima del collegamento includevano il testo originale negli appunti.
  const excerpt = plan.plan.slice(0, 400).trim()
  if (excerpt.length < 80) return
  return topics.find((topic) => topic.title === plan.title && topic.interest.includes(excerpt))
}

function normalizeCopyText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('it')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface ReadingNotebookMerge {
  patch: Partial<StudyTopic>
  /** Quante novità sono entrate nella copia del Quaderno. */
  added: number
}

/**
 * «Aggiorna copia» (Pacchetto 7): porta nella copia del Quaderno ciò
 * che il percorso ha di nuovo (risposte alle domande, diario libero,
 * azione pratica, Scritture e materiali), senza duplicare ciò che
 * c'è già e senza toccare le modifiche fatte nel Quaderno.
 * Ripeterlo è idempotente: la seconda volta aggiunge zero novità.
 */
export function mergeReadingIntoNotebook(
  plan: BibleReadingPlan,
  topic: StudyTopic,
  makeId: (prefix: string) => string,
): ReadingNotebookMerge {
  let added = 0

  const reflections = [...(topic.reflections || [])]
  const seenReflections = new Set(
    reflections.map((r) => `${normalizeCopyText(r.prompt)}|${normalizeCopyText(r.response)}`),
  )
  const pushReflection = (prompt: string, response: string) => {
    const key = `${normalizeCopyText(prompt)}|${normalizeCopyText(response)}`
    if (!normalizeCopyText(response) || seenReflections.has(key)) return
    seenReflections.add(key)
    reflections.push({ id: makeId('ref'), prompt, response })
    added += 1
  }
  for (const [prompt, response] of Object.entries(plan.studyProgress?.answers || {})) {
    pushReflection(prompt, response)
  }
  for (const reflection of plan.reflections || []) {
    pushReflection('Dal percorso di lettura Bibbia', reflection.text)
  }

  const practices = [...(topic.practices || [])]
  const action = plan.studyProgress?.action?.trim() || ''
  if (
    action &&
    !practices.some((p) => normalizeCopyText(p.action) === normalizeCopyText(action))
  ) {
    practices.push({
      id: makeId('practice'),
      action,
      tried: Boolean(plan.studyProgress?.actionDone),
      outcome: '',
    })
    added += 1
  }

  const resources = [...(topic.resources || [])]
  const seenResources = new Set(
    resources.map((r) => normalizeCopyText(r.url) || normalizeCopyText(r.title)),
  )
  for (const resource of plan.resources || []) {
    const key = normalizeCopyText(resource.url) || normalizeCopyText(resource.title)
    if (!key || seenResources.has(key)) continue
    seenResources.add(key)
    resources.push(resource)
    added += 1
  }
  for (const scripture of plan.scriptures || []) {
    const already = resources.some(
      (r) => r.kind === 'bible' && normalizeCopyText(r.title) === normalizeCopyText(scripture.label),
    )
    if (already) continue
    resources.push({
      id: makeId('verse'),
      title: scripture.label,
      url: scripture.url || '',
      kind: 'bible',
      bible: scripture.bible,
      notes: 'Scrittura del percorso di lettura',
    })
    added += 1
  }

  return { added, patch: { reflections, practices, resources } }
}
