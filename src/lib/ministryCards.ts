import { uid } from './id'
import type { MinistryConversationCard } from '../types'

/**
 * Schede conversazione per il ministero (proposta 18).
 *
 * Ogni scheda ha tre parti semplici:
 * - domande frequenti che una persona potrebbe fare;
 * - versetti collegati, solo come riferimenti (es. «Matteo 6:9, 10»),
 *   con un link per cercarli e leggerli su jw.org;
 * - appunti per la visita, scritti da Andrea.
 *
 * Nessun testo è copiato da jw.org: gli esempi qui sotto sono spunti
 * originali, da modificare liberamente. Tutto resta sul dispositivo
 * (con sync e backup come il resto dei dati).
 */

export interface MinistryCardTemplate {
  id: string
  title: string
  questions: string
  verses: string
  visitNotes: string
}

/** Esempi pronti da copiare e modificare. Testi originali, brevi. */
export const MINISTRY_CARD_TEMPLATES: MinistryCardTemplate[] = [
  {
    id: 'sofferenza',
    title: 'Perché c’è tanta sofferenza?',
    questions:
      'Se Dio è buono, perché permette la sofferenza?\nDio si interessa di me?\nLe cose andranno mai meglio?',
    verses: 'Salmo 34:18\nApocalisse 21:4\nIsaia 41:10',
    visitNotes:
      'Prima ascoltare con calma.\nNon minimizzare il dolore della persona.\nSe è il momento giusto, leggere insieme un versetto.',
  },
  {
    id: 'morte',
    title: 'Cosa succede quando si muore?',
    questions:
      'I morti possono vederci?\nRivedrò mai le persone che ho perso?\nPerché la morte fa così paura?',
    verses: 'Ecclesiaste 9:5\nGiovanni 5:28, 29\nAtti 24:15',
    visitNotes:
      'Tono dolce, senza fretta.\nLasciare spazio alle emozioni.\nOffrire di tornare per parlarne ancora.',
  },
  {
    id: 'regno',
    title: 'Che cos’è il Regno di Dio?',
    questions:
      'Il Regno di Dio è in cielo o sulla terra?\nCosa cambierà per noi?\nQuando arriverà?',
    verses: 'Matteo 6:9, 10\nDaniele 2:44\nSalmo 37:29',
    visitNotes:
      'Partire dalla preghiera del Padre nostro, che molti conoscono.\nCollegare il Regno a una speranza concreta per la famiglia.',
  },
  {
    id: 'nome-di-dio',
    title: 'Dio ha un nome?',
    questions:
      'Perché nella Bibbia Dio ha un nome?\nÈ importante usarlo?\nGesù usava il nome di Dio?',
    verses: 'Salmo 83:18\nEsodo 3:15\nGiovanni 17:26',
    visitNotes:
      'Mostrare il nome direttamente nella Bibbia della persona, se ne ha una.\nSpiegare con semplicità, senza insistere.',
  },
  {
    id: 'preghiera',
    title: 'Dio ascolta le preghiere?',
    questions:
      'Come devo pregare?\nPerché a volte sembra che Dio non risponda?\nPosso pregare per le cose di ogni giorno?',
    verses: 'Matteo 6:9-13\n1 Giovanni 5:14\nSalmo 65:2',
    visitNotes:
      'Invitare la persona a raccontare come prega di solito.\nSottolineare che Dio è vicino, non lontano.',
  },
  {
    id: 'futuro',
    title: 'Che futuro ci aspetta?',
    questions:
      'La terra sarà mai un posto sicuro?\nCi sarà ancora la guerra?\nVale la pena sperare?',
    verses: 'Isaia 65:21-23\nSalmo 46:9\nApocalisse 21:3, 4',
    visitNotes:
      'Collegare la speranza a cose concrete: casa, salute, pace.\nChiedere cosa desidera di più la persona.',
  },
]

function cleanText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.slice(0, maxLength) : ''
}

function validIso(value: unknown, fallback: string): string {
  const time = typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isFinite(time) ? new Date(time).toISOString() : fallback
}

/**
 * Legge le schede salvate in modo difensivo: dati vecchi, mancanti o
 * strani non devono mai far cadere l'app.
 */
export function normalizeMinistryCards(raw: unknown): MinistryConversationCard[] {
  if (!Array.isArray(raw)) return []
  const byId = new Map<string, MinistryConversationCard>()
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const id = typeof e.id === 'string' ? e.id.trim() : ''
    if (!id) continue
    const now = new Date().toISOString()
    const createdAt = validIso(e.createdAt, now)
    const card: MinistryConversationCard = {
      id,
      title: cleanText(e.title, 200).trim() || 'Scheda senza titolo',
      questions: cleanText(e.questions, 4000),
      verses: cleanText(e.verses, 2000),
      visitNotes: cleanText(e.visitNotes, 6000),
      createdAt,
      updatedAt: validIso(e.updatedAt, createdAt),
    }
    const prev = byId.get(id)
    if (!prev || card.updatedAt >= prev.updatedAt) byId.set(id, card)
  }
  return [...byId.values()]
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 100)
}

/** Una scheda vuota, pronta da scrivere. */
export function emptyMinistryCard(now = new Date()): MinistryConversationCard {
  const iso = now.toISOString()
  return {
    id: uid('mincard'),
    title: 'Nuova scheda',
    questions: '',
    verses: '',
    visitNotes: '',
    createdAt: iso,
    updatedAt: iso,
  }
}

/** Copia modificabile di un esempio. L'esempio resta com'è. */
export function ministryCardFromTemplate(
  template: MinistryCardTemplate,
  now = new Date(),
): MinistryConversationCard {
  const iso = now.toISOString()
  return {
    id: uid('mincard'),
    title: template.title,
    questions: template.questions,
    verses: template.verses,
    visitNotes: template.visitNotes,
    createdAt: iso,
    updatedAt: iso,
  }
}

/** Righe non vuote di un campo «una cosa per riga». */
export function cardLines(value: string): string[] {
  return String(value || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
}

/**
 * Link per cercare un riferimento o un tema su jw.org.
 * Solo ricerca/apertura: nessun contenuto viene copiato nell'app.
 */
export function jwSearchUrl(query: string, language: 'I' | 'E' = 'I'): string {
  const q = String(query || '').trim()
  return `https://www.jw.org/finder?prefer=lang&wtlocale=${language}&q=${encodeURIComponent(q)}`
}
