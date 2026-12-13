export type EveningMode = 'automatico' | 'mai' | 'sempre'

/** La sera inizia alle 20:00 e finisce alle 06:00. */
export function isEveningTime(date: Date): boolean {
  const hour = date.getHours()
  return hour >= 20 || hour < 6
}

export function resolveEvening(mode: EveningMode | undefined, date: Date): boolean {
  if (mode === 'sempre') return true
  if (mode === 'mai') return false
  return isEveningTime(date)
}

export function eveningLabel(mode: EveningMode | undefined, active: boolean): string {
  if (mode === 'sempre') return 'Lettura serale sempre attiva.'
  if (mode === 'mai') return 'Lettura serale spenta.'
  return active
    ? 'Lettura serale attiva ora. Si spegne alle 06:00.'
    : 'Lettura serale automatica: si accende alle 20:00.'
}
