import type { BibleReadingPlan, DecisionItem, StudySessionLog, StudyTopic } from '../types'

export interface GentleStats {
  months: Array<{ label: string; count: number }>
  topTopics: Array<{ title: string; count: number }>
  decisionsReviewed: number
  readingsCompleted: number
  totalSessions: number
  encouragement: string
}

const MONTHS = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']

export function computeGentleStats(input: {
  sessions?: StudySessionLog[] | null
  topics?: StudyTopic[] | null
  decisions?: DecisionItem[] | null
  biblePlans?: BibleReadingPlan[] | null
  now?: Date
}): GentleStats {
  const sessions = Array.isArray(input.sessions) ? input.sessions : []
  const decisions = Array.isArray(input.decisions) ? input.decisions : []
  const plans = Array.isArray(input.biblePlans) ? input.biblePlans : []
  const now = input.now && !Number.isNaN(input.now.getTime()) ? input.now : new Date()

  const months: GentleStats['months'] = []
  for (let i = 5; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
    const count = sessions.filter((s) => {
      const t = new Date(s?.completedAt || '')
      return !Number.isNaN(t.getTime()) && t.getFullYear() === d.getFullYear() && t.getMonth() === d.getMonth()
    }).length
    months.push({ label: `${MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`, count })
  }

  const byTopic = new Map<string, number>()
  for (const s of sessions) {
    const title = typeof s?.topicTitle === 'string' ? s.topicTitle.trim() : ''
    if (title) byTopic.set(title, (byTopic.get(title) || 0) + 1)
  }
  const topTopics = [...byTopic.entries()]
    .map(([title, count]) => ({ title, count }))
    .sort((a, b) => b.count - a.count || a.title.localeCompare(b.title, 'it'))
    .slice(0, 3)

  const decisionsReviewed = decisions.filter(
    (d) => d && (d.status === 'decisa' || Boolean(d.chosenDecision?.trim()) || Boolean(d.conclusionsSummary?.trim())),
  ).length
  const readingsCompleted = plans.reduce(
    (sum, p) => sum + (Array.isArray(p?.studyProgress?.completedReadings) ? p.studyProgress.completedReadings.length : 0),
    0,
  )

  const encouragement =
    sessions.length === 0
      ? 'Ogni cammino inizia con un piccolo passo. La prima sessione ti aspetta, senza fretta.'
      : months[5].count > 0
        ? 'Stai andando avanti con costanza gentile. Ogni sessione è un passo con Geova.'
        : 'Anche riprendere dopo una pausa è costanza. Un piccolo studio oggi basta per ricominciare.'

  return { months, topTopics, decisionsReviewed, readingsCompleted, totalSessions: sessions.length, encouragement }
}
