import { uid } from './id'
import { jwSearchUrl } from './ministryCards'
import type { StudyPath, StudyPathStep, StudyTopic } from '../types'

/** Piano di studio a percorso (proposta 22): tappe ordinate su un tema. */

function clean(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : ''
}
function iso(v: unknown, fallback: string): string {
  const t = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(t) ? new Date(t).toISOString() : fallback
}

export function normalizeStudyPaths(raw: unknown): StudyPath[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, StudyPath>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const id = typeof e.id === 'string' ? e.id.trim() : ''
    if (!id) continue
    const now = new Date().toISOString()
    const createdAt = iso(e.createdAt, now)
    const stepsRaw = Array.isArray(e.steps) ? e.steps : []
    const steps: StudyPathStep[] = []
    for (const s of stepsRaw.slice(0, 52)) {
      if (!s || typeof s !== 'object') continue
      const r = s as Record<string, unknown>
      const sid = typeof r.id === 'string' && r.id.trim() ? r.id.trim() : uid('tappa')
      steps.push({
        id: sid,
        title: clean(r.title, 200).trim() || 'Tappa senza titolo',
        goal: clean(r.goal, 1000),
        materialTitle: clean(r.materialTitle, 300),
        materialUrl: clean(r.materialUrl, 1000),
        done: r.done === true,
        doneAt: r.done === true ? iso(r.doneAt, createdAt) : undefined,
      })
    }
    const path: StudyPath = {
      id,
      title: clean(e.title, 200).trim() || 'Percorso senza titolo',
      theme: clean(e.theme, 500),
      topicId: typeof e.topicId === 'string' && e.topicId ? e.topicId : null,
      weeks: Math.min(52, Math.max(1, Math.round(Number(e.weeks) || steps.length || 4))),
      steps,
      finalReflection: clean(e.finalReflection, 6000),
      completedAt: e.completedAt ? iso(e.completedAt, createdAt) : undefined,
      createdAt,
      updatedAt: iso(e.updatedAt, createdAt),
    }
    const prev = byId.get(id)
    if (!prev || path.updatedAt >= prev.updatedAt) byId.set(id, path)
  }
  return [...byId.values()].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 50)
}

const STEP_IDEAS = [
  ['Capire il tema', 'Leggi un articolo introduttivo e scrivi cosa hai capito.'],
  ['Versetti chiave', 'Cerca i versetti principali e medita su uno alla volta.'],
  ['Esempi nella Bibbia', 'Guarda come altri hanno vissuto questo tema.'],
  ['Nella vita di ogni giorno', 'Scegli una cosa concreta da provare questa settimana.'],
  ['Parlarne con altri', 'Prepara due frasi semplici per condividere ciò che hai imparato.'],
  ['Guardare indietro', 'Rileggi gli appunti: cosa è cambiato nel tuo modo di pensare?'],
]

export function createStudyPath(opts: {
  title: string
  theme?: string
  topic?: StudyTopic | null
  weeks?: number
  now?: Date
}): StudyPath {
  const now = opts.now || new Date()
  const isoNow = now.toISOString()
  const weeks = Math.min(12, Math.max(1, Math.round(opts.weeks || 4)))
  const title = opts.title.trim() || opts.topic?.title || 'Nuovo percorso'
  const steps: StudyPathStep[] = Array.from({ length: weeks }, (_, i) => {
    const idea = STEP_IDEAS[i % STEP_IDEAS.length]
    const resource = opts.topic?.resources?.[i]
    return {
      id: uid('tappa'),
      title: `Settimana ${i + 1}: ${idea[0]}`,
      goal: idea[1],
      materialTitle: resource?.title || `Cerca su jw.org: ${title}`,
      materialUrl: resource?.url || jwSearchUrl(title),
      done: false,
    }
  })
  return {
    id: uid('percorso'),
    title,
    theme: (opts.theme || opts.topic?.interest || '').trim(),
    topicId: opts.topic?.id || null,
    weeks,
    steps,
    finalReflection: '',
    createdAt: isoNow,
    updatedAt: isoNow,
  }
}

export function pathProgress(path: StudyPath): { done: number; total: number; percent: number; next: StudyPathStep | null } {
  const total = path.steps.length
  const done = path.steps.filter((s) => s.done).length
  return {
    done,
    total,
    percent: total ? Math.round((done / total) * 100) : 0,
    next: path.steps.find((s) => !s.done) || null,
  }
}

export const FINAL_CHECK_QUESTIONS = [
  'Cosa hai imparato di nuovo su Geova?',
  'Quale versetto vuoi ricordare?',
  'Cosa farai in modo diverso da ora in poi?',
]
