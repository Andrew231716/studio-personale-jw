import type {
  BibleReadingPlan,
  DecisionItem,
  DiscourseNote,
  MinistryAssistNote,
  MinistryConversationCard,
  SavedResource,
  SavedSearch,
  SavedVideoTranscript,
  ScheduledStudy,
  StudyPath,
  StudySessionLog,
  StudyTopic,
} from '../types'
import { findScriptureRefsInText } from './bibleText'
import { discourseKindLabel } from './discourseList'

export type StudySearchKind =
  | 'quaderno'
  | 'sessione'
  | 'materiale'
  | 'ricerca'
  | 'lettura'
  | 'decisione'
  | 'obiettivo'
  | 'discorso'
  | 'ministero'
  | 'percorso'
  | 'video'
  | 'programma'
export type StudySearchResult = {
  id: string
  kind: StudySearchKind
  title: string
  date: string
  texts: string[]
  /** Solo per i discorsi: «I miei discorsi» o «Discorsi ascoltati». */
  discourseSection?: string
  /** Solo Ministero: scheda conversazione o nota visita. */
  ministryKind?: 'scheda' | 'nota'
  /** Solo Obiettivi: decisione a cui appartiene l'obiettivo. */
  decisionId?: string
  /** Anteprima breve per l'elenco risultati. */
  preview?: string
  /** Testo intero che ha combaciato: serve ad atterrare sulla scheda giusta. */
  matchedText?: string
}

export function indexStudies(data: {
  topics: StudyTopic[]
  sessions: StudySessionLog[]
  resources: SavedResource[]
  searches: SavedSearch[]
  readings?: BibleReadingPlan[]
  decisions?: DecisionItem[]
  discourses?: DiscourseNote[]
  ministryCards?: MinistryConversationCard[]
  ministryNotes?: MinistryAssistNote[]
  studyPaths?: StudyPath[]
  videos?: SavedVideoTranscript[]
  schedules?: ScheduledStudy[]
}): StudySearchResult[] {
  return [
    ...(data.decisions || []).map((decision): StudySearchResult => ({
      id: decision.id,
      kind: 'decisione',
      title: decision.title,
      date: decision.updatedAt || decision.createdAt,
      texts: [
        decision.context,
        ...decision.priorities.flatMap((item) => [item.label, item.note]),
        ...decision.pros,
        ...decision.cons,
        decision.conclusion,
        decision.prayerNotes,
        decision.chosenDecision || '',
        decision.honestMotivations || '',
        decision.conclusionsSummary || '',
        decision.nextStepsPlan || '',
        ...decision.relatedResources.flatMap((item) => [item.title, item.notes || '']),
      ],
    })),
    ...(data.decisions || []).flatMap((decision) =>
      (decision.goals || []).map((goal): StudySearchResult => ({
        id: goal.id,
        kind: 'obiettivo',
        title: goal.title,
        date: decision.updatedAt || decision.createdAt,
        decisionId: decision.id,
        texts: [goal.notes || '', decision.title],
      })),
    ),
    ...(data.discourses || []).map((discourse): StudySearchResult => ({
      id: discourse.id,
      kind: 'discorso',
      title: discourse.title,
      date: discourse.updatedAt || discourse.createdAt,
      discourseSection: discourseKindLabel(discourse),
      texts: [
        discourse.speaker || '',
        discourse.body,
        ...(discourse.sections || []).flatMap((section) => [section.title, section.body]),
      ],
    })),
    ...(data.ministryCards || []).map((card): StudySearchResult => ({
      id: card.id,
      kind: 'ministero',
      ministryKind: 'scheda',
      title: card.title,
      date: card.updatedAt || card.createdAt,
      texts: [card.questions, card.verses, card.visitNotes],
    })),
    ...(data.ministryNotes || []).map((note): StudySearchResult => ({
      id: note.id,
      kind: 'ministero',
      ministryKind: 'nota',
      title: note.title,
      date: note.updatedAt || note.createdAt,
      texts: [
        note.topic,
        note.content,
        note.sourceTitle || '',
        ...note.resources.flatMap((item) => [item.title, item.notes || '']),
      ],
    })),
    ...(data.studyPaths || []).map((path): StudySearchResult => ({
      id: path.id,
      kind: 'percorso',
      title: path.title,
      date: path.updatedAt || path.createdAt,
      texts: [
        path.theme,
        path.finalReflection,
        ...path.steps.flatMap((step) => [step.title, step.goal, step.materialTitle]),
      ],
    })),
    ...(data.videos || []).map((video): StudySearchResult => ({
      id: video.id,
      kind: 'video',
      title: video.title,
      date: video.updatedAt || video.createdAt,
      texts: [video.notes || '', video.transcript],
    })),
    ...(data.schedules || []).map((schedule): StudySearchResult => ({
      id: schedule.id,
      kind: 'programma',
      title: schedule.title,
      date: schedule.startsAt,
      texts: [schedule.topicTitle, schedule.notes],
    })),
    ...(data.readings || []).map((plan): StudySearchResult => ({
      id: plan.id,
      kind: 'lettura',
      title: plan.title,
      date: plan.updatedAt || plan.createdAt,
      texts: [
        plan.query,
        plan.blurb || '',
        ...(plan.scriptures || []).flatMap((ref) => [ref.label, ref.bible || '']),
        ...Object.entries(plan.studyProgress?.answers || {}).flat(),
        plan.studyProgress?.action || '',
        ...(plan.reflections || []).map((note) => note.text),
        plan.plan,
      ],
    })),
    ...data.topics.map((topic): StudySearchResult => ({
      id: topic.id,
      kind: 'quaderno',
      title: topic.title,
      date: topic.updatedAt || topic.createdAt,
      texts: [
        topic.interest,
        ...topic.objectives,
        ...topic.reflections.flatMap((item) => [item.prompt, item.response]),
        ...topic.questions.flatMap((item) => [item.question, item.answer]),
        ...topic.practices.flatMap((item) => [item.action, item.outcome]),
        ...topic.resources.flatMap((item) => [item.title, item.notes || '']),
        topic.transcript || '',
      ],
    })),
    ...data.sessions.map((session): StudySearchResult => ({
      id: session.id,
      kind: 'sessione',
      title: session.topicTitle || 'Sessione libera',
      date: session.completedAt,
      texts: [
        session.goal, session.keyVerse, session.highlight, session.practice, session.gratitude,
        session.prayer || '', session.reflection || '', session.question || '', session.answer || '',
        session.resourceTitle || '',
      ],
    })),
    ...data.resources.map((resource): StudySearchResult => ({
      id: resource.id,
      kind: 'materiale',
      title: resource.title,
      date: resource.savedAt,
      texts: [resource.notes || '', resource.sourceQuery || '', resource.bible || ''],
    })),
    ...data.searches.map((search): StudySearchResult => ({
      id: search.id,
      kind: 'ricerca',
      title: search.query,
      date: search.createdAt,
      texts: [search.note || ''],
    })),
  ].sort((a, b) => b.date.localeCompare(a.date))
}

function normalize(text: string | undefined) {
  return (text || '').normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('it')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}

function localDay(iso: string) {
  const date = new Date(iso)
  if (!Number.isFinite(date.getTime())) return ''
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

export function findStudies(
  index: StudySearchResult[],
  filters: { query: string; kind: StudySearchKind | ''; from: string; to: string },
) {
  const words = normalize(filters.query).split(' ').filter(Boolean)
  const refs = findScriptureRefsInText(filters.query)
  const scripture = refs.length === 1 && normalize(refs[0].matched) === normalize(filters.query) ? refs[0] : null
  return index.flatMap((item) => {
    if (filters.kind && item.kind !== filters.kind) return []
    const day = localDay(item.date)
    if ((filters.from && day < filters.from) || (filters.to && (!day || day > filters.to))) return []

    const content = [item.title, ...item.texts].join('\n')
    const normalized = normalize(content)
    const matches = scripture
      ? item.texts.includes(scripture.bible) || findScriptureRefsInText(content).some((ref) =>
          ref.bookNum === scripture.bookNum && ref.chapter === scripture.chapter &&
          ref.verse <= scripture.verse && (ref.verseEnd ?? ref.verse) >= scripture.verse,
        )
      : words.every((word) => normalized.includes(word))
    if (!matches) return []

    // Il testo combaciato guida l'atterraggio (scheda/passo giusti):
    // preferisci quello con TUTTE le parole cercate, non il primo con una.
    const match = words.length
      ? item.texts.find((line) => words.every((word) => normalize(line).includes(word))) ||
        item.texts
          .map((line) => ({
            line,
            hits: words.filter((word) => normalize(line).includes(word)).length,
          }))
          .filter((entry) => entry.hits > 0)
          .sort((a, b) => b.hits - a.hits)[0]?.line
      : undefined
    const preview = (match || item.texts.find((line) => line?.trim()) || '').trim()
    return [{
      ...item,
      preview: preview.length > 180 ? `${preview.slice(0, 177)}…` : preview,
      matchedText: match || item.title,
    }]
  })
}
