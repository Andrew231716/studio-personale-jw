import { uid } from './id'
import type { DiscourseSection, DiscourseTrial, DiscourseTrialSection } from '../types'

/** Prova discorso con timer e valutazione gentile (proposta 23). */

function clean(v: unknown, max: number): string {
  return typeof v === 'string' ? v.slice(0, max) : ''
}
function num(v: unknown, max = 100000): number {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0
}
function iso(v: unknown, fallback: string): string {
  const t = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(t) ? new Date(t).toISOString() : fallback
}

export function countWords(text: string): number {
  return String(text || '').trim().split(/\s+/).filter(Boolean).length
}

export function wordsPerMinute(words: number, seconds: number): number {
  if (!words || seconds < 10) return 0
  return Math.round(words / (seconds / 60))
}

/** Pause evidenti dai segmenti di trascrizione: silenzi sopra 2,5 secondi. */
export function evidentPauses(
  segments?: Array<{ start?: number; end?: number }> | null,
): Array<{ atSecond: number; seconds: number }> {
  if (!Array.isArray(segments) || segments.length < 2) return []
  const out: Array<{ atSecond: number; seconds: number }> = []
  const sorted = [...segments]
    .filter((s) => Number.isFinite(Number(s?.start)) && Number.isFinite(Number(s?.end)))
    .sort((a, b) => Number(a.start) - Number(b.start))
  for (let i = 1; i < sorted.length; i++) {
    const gap = Number(sorted[i].start) - Number(sorted[i - 1].end)
    if (gap > 2.5) out.push({ atSecond: Math.round(Number(sorted[i - 1].end)), seconds: Math.round(gap * 10) / 10 })
  }
  return out.slice(0, 20)
}

export function gentleTrialFeedback(trial: Pick<DiscourseTrial, 'totalSeconds' | 'targetSeconds' | 'wordsPerMinute' | 'pauses'>): string[] {
  const notes: string[] = []
  if (trial.targetSeconds > 0) {
    const diff = trial.totalSeconds - trial.targetSeconds
    if (Math.abs(diff) <= 30) notes.push('Tempo molto vicino all’obiettivo: ottimo ritmo complessivo.')
    else if (diff > 30) notes.push(`Circa ${Math.round(diff / 60) || 1} minuti oltre l’obiettivo: prova a stringere un blocco.`)
    else notes.push(`Circa ${Math.round(-diff / 60) || 1} minuti sotto l’obiettivo: c’è spazio per un esempio o una pausa in più.`)
  }
  if (trial.wordsPerMinute > 0) {
    if (trial.wordsPerMinute < 110) notes.push('Ritmo tranquillo: chi ascolta può seguirti con calma.')
    else if (trial.wordsPerMinute <= 160) notes.push('Ritmo naturale, facile da seguire.')
    else notes.push('Ritmo veloce: prova a rallentare nei punti importanti.')
  }
  if (trial.pauses.length) notes.push(`${trial.pauses.length} pause lunghe evidenti: una pausa breve e voluta aiuta, quelle molto lunghe si possono accorciare.`)
  if (!notes.length) notes.push('Prova registrata: la prossima volta potrai confrontarla con questa.')
  return notes
}

export function buildTrial(opts: {
  discourseId: string
  discourseTitle: string
  sections: DiscourseSection[]
  sectionSeconds: Record<string, number>
  transcript?: string
  segments?: Array<{ start?: number; end?: number }> | null
  now?: Date
}): DiscourseTrial {
  const now = opts.now || new Date()
  const sections: DiscourseTrialSection[] = opts.sections.map((s) => ({
    sectionId: s.id,
    title: s.title.trim() || 'Blocco',
    targetSeconds: Math.round((Number(s.minutes) || 0) * 60),
    seconds: Math.round(num(opts.sectionSeconds[s.id])),
    words: countWords(s.body),
  }))
  const totalSeconds = sections.reduce((n, s) => n + s.seconds, 0)
  const targetSeconds = sections.reduce((n, s) => n + s.targetSeconds, 0)
  const words = opts.transcript?.trim() ? countWords(opts.transcript) : sections.reduce((n, s) => n + s.words, 0)
  const pauses = evidentPauses(opts.segments)
  const base = {
    id: uid('prova'),
    discourseId: opts.discourseId,
    discourseTitle: opts.discourseTitle || 'Discorso',
    sections,
    totalSeconds,
    targetSeconds,
    words,
    wordsPerMinute: wordsPerMinute(words, totalSeconds),
    pauses,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  }
  return { ...base, feedback: gentleTrialFeedback(base) }
}

export function normalizeDiscourseTrials(raw: unknown): DiscourseTrial[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, DiscourseTrial>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const id = typeof e.id === 'string' ? e.id.trim() : ''
    const discourseId = typeof e.discourseId === 'string' ? e.discourseId : ''
    if (!id || !discourseId) continue
    const now = new Date().toISOString()
    const createdAt = iso(e.createdAt, now)
    const sections: DiscourseTrialSection[] = (Array.isArray(e.sections) ? e.sections : [])
      .slice(0, 30)
      .filter((s) => s && typeof s === 'object')
      .map((s) => {
        const r = s as Record<string, unknown>
        return {
          sectionId: clean(r.sectionId, 100),
          title: clean(r.title, 200) || 'Blocco',
          targetSeconds: Math.round(num(r.targetSeconds)),
          seconds: Math.round(num(r.seconds)),
          words: Math.round(num(r.words)),
        }
      })
    const pauses = (Array.isArray(e.pauses) ? e.pauses : [])
      .slice(0, 20)
      .filter((p) => p && typeof p === 'object')
      .map((p) => {
        const r = p as Record<string, unknown>
        return { atSecond: Math.round(num(r.atSecond)), seconds: num(r.seconds, 600) }
      })
    const trial: DiscourseTrial = {
      id,
      discourseId,
      discourseTitle: clean(e.discourseTitle, 200) || 'Discorso',
      sections,
      totalSeconds: Math.round(num(e.totalSeconds)),
      targetSeconds: Math.round(num(e.targetSeconds)),
      words: Math.round(num(e.words)),
      wordsPerMinute: Math.round(num(e.wordsPerMinute, 1000)),
      pauses,
      feedback: (Array.isArray(e.feedback) ? e.feedback : []).map((f) => clean(f, 500)).filter(Boolean).slice(0, 6),
      createdAt,
      updatedAt: iso(e.updatedAt, createdAt),
    }
    if (!trial.feedback.length) trial.feedback = gentleTrialFeedback(trial)
    const prev = byId.get(id)
    if (!prev || trial.updatedAt >= prev.updatedAt) byId.set(id, trial)
  }
  return [...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 100)
}

export function compareTrials(current: DiscourseTrial, previous?: DiscourseTrial | null): string {
  if (!previous) return 'È la prima prova salvata di questo discorso.'
  const diff = current.totalSeconds - previous.totalSeconds
  const wpm = current.wordsPerMinute - previous.wordsPerMinute
  const parts: string[] = []
  if (diff === 0) parts.push('Stessa durata della prova precedente.')
  else parts.push(`${Math.abs(diff)} secondi ${diff < 0 ? 'in meno' : 'in più'} rispetto alla prova precedente.`)
  if (current.wordsPerMinute && previous.wordsPerMinute && wpm !== 0) {
    parts.push(`Ritmo ${wpm < 0 ? 'più tranquillo' : 'più veloce'} di ${Math.abs(wpm)} parole al minuto.`)
  }
  return parts.join(' ')
}

export function formatTrialTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
