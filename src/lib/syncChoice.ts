/** Sincronizzazione unica semplificata: una strada consigliata, il resto in avanzate. */

export type SyncRoute = 'icloud' | 'chiave' | 'nessuna'

export interface SyncRouteInput {
  iCloudEnabled?: boolean
  iCloudConfigured?: boolean
  cloudKeyEnabled?: boolean
  /** true su iPhone/iPad (Safari o app installata). */
  isAppleDevice?: boolean
}

export interface SyncRecommendation {
  /** Strada da mostrare per prima, in grande. */
  recommended: SyncRoute
  /** Frase chiara per l'utente. */
  sentence: string
  /** true se una sincronizzazione è già attiva: non va toccata. */
  alreadyActive: boolean
}

/**
 * Sceglie la strada consigliata senza spegnere niente:
 * se una sincronizzazione è già attiva resta quella; altrimenti su
 * iPhone/iPad si consiglia iCloud, altrove la chiave di sincronizzazione.
 */
export function recommendSyncRoute(input: SyncRouteInput): SyncRecommendation {
  if (input.iCloudEnabled && input.iCloudConfigured) {
    return {
      recommended: 'icloud',
      alreadyActive: true,
      sentence: 'I tuoi dati si sincronizzano con iCloud. Non devi fare niente.',
    }
  }
  if (input.cloudKeyEnabled) {
    return {
      recommended: 'chiave',
      alreadyActive: true,
      sentence: 'I tuoi dati si sincronizzano con la tua chiave. Non devi fare niente.',
    }
  }
  if (input.isAppleDevice) {
    return {
      recommended: 'icloud',
      alreadyActive: false,
      sentence:
        'Su iPhone e iPad la strada più semplice è iCloud: i dati seguono il tuo Apple ID, senza chiavi da ricordare.',
    }
  }
  return {
    recommended: 'chiave',
    alreadyActive: false,
    sentence:
      'La strada più semplice qui è la chiave di sincronizzazione: la crei una volta e la usi sugli altri dispositivi.',
  }
}

export function isAppleDevice(userAgent: string): boolean {
  return /iPhone|iPad|iPod/i.test(userAgent) || (/Macintosh/i.test(userAgent) && /Safari/i.test(userAgent))
}

/** Spiegazione semplice di cosa succede quando due dispositivi cambiano gli stessi dati. */
export const SYNC_CONFLICT_EXPLANATION = [
  'Se modifichi la stessa cosa su due dispositivi, vince la modifica più recente.',
  'Le cose eliminate restano nel Cestino per 30 giorni: puoi ripristinarle.',
  'Prima di ripristinare una versione vecchia, l’app salva da sola una copia di quella attuale.',
  'Nessuna sincronizzazione viene spenta da sola: quella che hai già attiva continua a funzionare.',
]
