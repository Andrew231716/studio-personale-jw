import { uid } from './id'
import type { DecisionGoal } from '../types'

/**
 * Obiettivi SOLO dai passi espliciti (Pacchetto 8).
 * Pro, contro, conseguenze, rischi e verifica sono analisi, non cose
 * da fare: si leggono solo le voci sotto un titolo esplicito di
 * passi/obiettivi/azioni. Senza sezione passi riconoscibile non si
 * inventa niente.
 */
const STEPS_HEADING =
  /^(obiettiv[oi]\s*\/\s*passi|passi\s+concreti|passi\s+possibili|passi\s+da\s+fare|prossimi\s+passi|passi|obiettiv[oi]|azioni\s+concrete|azioni|cosa\s+fare|cose\s+da\s+fare)\b/i
const OTHER_HEADING =
  /^(possibili\s+conseguenze|conseguenze|effetti|pro\b|contro\b|vantaggi|svantaggi|rischi|costi|come\s+verificare|verifica|domande|nota|preghiera|sintesi|dopo\s+la\s+decisione|analisi|conclusione|priorit[aà])\b/i

function cleanLine(raw: string): string {
  return raw.replace(/^#{1,6}\s+/, '').replace(/\*\*/g, '').trim()
}

function headingText(line: string): string | null {
  if (/^(?:[-•*]\s+)/.test(line.trim())) return null
  const text = cleanLine(line).replace(/^\d+[.)]\s+/, '')
  if (!text || text.length > 80) return null
  const bare = text.replace(/:\s*$/, '')
  if (STEPS_HEADING.test(bare) || OTHER_HEADING.test(bare)) return bare
  if (/:\s*$/.test(text) && !/[.!?]$/.test(bare)) return bare
  return null
}

export function extractGoalsFromPlan(plan: string): string[] {
  if (!plan.trim()) return []
  const out: string[] = []
  let inSteps = false
  let sawStepsHeading = false
  for (const raw of plan.split('\n')) {
    const line = raw.trim()
    if (!line) continue
    const heading = headingText(line)
    if (heading !== null) {
      if (STEPS_HEADING.test(heading) && !OTHER_HEADING.test(heading)) {
        inSteps = true
        sawStepsHeading = true
        const inline = cleanLine(line).replace(/^\d+[.)]\s+/, '')
        const afterColon = inline.includes(':') ? inline.slice(inline.indexOf(':') + 1).trim() : ''
        if (
          afterColon.length >= 8 &&
          afterColon.length <= 220 &&
          !out.some((t) => t.toLowerCase() === afterColon.toLowerCase())
        ) {
          out.push(afterColon)
        }
      } else {
        inSteps = false
      }
      continue
    }
    if (!inSteps) continue
    const m = line.match(/^(?:\d+[.)]\s+|[-•*]\s+)(.+)$/)
    if (!m) continue
    const title = m[1].replace(/\*\*/g, '').trim()
    if (title.length < 8 || title.length > 220) continue
    if (/^(pro|contro|conseguenz|rischio|effetto)\b/i.test(title)) continue
    if (out.some((t) => t.toLowerCase() === title.toLowerCase())) continue
    out.push(title)
    if (out.length >= 10) break
  }
  return sawStepsHeading ? out : []
}

export function goalsFromTitles(titles: string[]): DecisionGoal[] {
  const now = new Date().toISOString()
  return titles.map((title) => ({
    id: uid('goal'),
    title,
    done: false,
    notes: '',
    createdAt: now,
  }))
}

/** Unisce nuovi obiettivi senza duplicare titoli già presenti. */
export function mergeGoals(
  existing: DecisionGoal[] | undefined,
  incoming: DecisionGoal[],
): DecisionGoal[] {
  const list = [...(existing || [])]
  for (const g of incoming) {
    if (list.some((x) => x.title.trim().toLowerCase() === g.title.trim().toLowerCase())) continue
    list.push(g)
  }
  return list
}
