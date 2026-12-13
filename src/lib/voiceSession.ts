/** Sessione guidata vocale: comandi semplici e testo da leggere ad alta voce. */

export type VoiceCommand = 'avanti' | 'indietro' | 'ripeti' | 'ferma'

const COMMANDS: Array<{ command: VoiceCommand; phrases: string[] }> = [
  { command: 'avanti', phrases: ['avanti', 'vai avanti', 'passo successivo', 'prossimo passo', 'continua'] },
  { command: 'indietro', phrases: ['indietro', 'vai indietro', 'passo precedente', 'torna indietro'] },
  { command: 'ripeti', phrases: ['ripeti', 'ripeti il passo', 'leggilo ancora', 'rileggi'] },
  { command: 'ferma', phrases: ['ferma', 'fermati', 'stop', 'basta così', 'chiudi la voce'] },
]

function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[.!?,;:«»"']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Riconosce un comando solo se la frase dettata È il comando (o lo contiene
 * come frase intera breve): così un appunto che contiene «avanti» in mezzo
 * a una frase lunga non fa cambiare passo per sbaglio.
 */
export function parseVoiceCommand(text: string): VoiceCommand | null {
  const clean = normalize(text)
  if (!clean || clean.split(' ').length > 4) return null
  for (const { command, phrases } of COMMANDS) {
    if (phrases.some((p) => normalize(p) === clean)) return command
  }
  return null
}

/** Campo della bozza sessione in cui scrivere la dettatura, per passo. */
export const VOICE_STEP_FIELDS = [
  'prayer',
  'goal',
  'resourceTitle',
  'highlight',
  'reflection',
  'answer',
  'practice',
  'gratitude',
] as const

export type VoiceStepField = (typeof VOICE_STEP_FIELDS)[number]

export function voiceFieldForStep(stepIndex: number): VoiceStepField {
  return VOICE_STEP_FIELDS[Math.min(Math.max(stepIndex, 0), VOICE_STEP_FIELDS.length - 1)]
}

/** Testo letto ad alta voce per il passo corrente. */
export function spokenStepText(title: string, hint: string, value: string): string {
  const parts = [title.trim(), hint.trim()].filter(Boolean)
  const note = value.trim()
  if (note) parts.push(`Hai già scritto: ${note}`)
  parts.push('Di’ «avanti» per il prossimo passo, «indietro» per tornare, «ripeti» per riascoltare.')
  return parts.join('. ')
}

export const VOICE_COMMANDS_HELP =
  'Comandi a voce: «avanti», «indietro», «ripeti», «ferma». Tutto il resto che dici viene scritto come appunto in questo passo.'
