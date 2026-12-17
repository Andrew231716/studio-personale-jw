/**
 * Prototipo del nuovo aspetto (proposta 22): schermate da guardare
 * e giudicare prima di ridisegnare davvero l'app.
 *
 * È solo un'anteprima: non cambia dati, impostazioni o sezioni.
 * Ogni schermata ha una sola azione principale, come nel report
 * di semplificazione: una cosa principale per schermata.
 */

export type PrototypeScreenId = 'oggi' | 'studia' | 'quaderno' | 'prepara' | 'altro'

export interface PrototypeScreen {
  id: PrototypeScreenId
  /** Nome nella barra in basso. */
  label: string
  /** Titolo grande della schermata. */
  title: string
  /** Una riga semplice che spiega la schermata. */
  subtitle: string
  /** Scheda principale: etichetta piccola, titolo e una riga. */
  heroKicker: string
  heroTitle: string
  heroText: string
  /** L'unico pulsante principale della schermata. */
  primaryAction: string
  /** Righe semplici sotto la scheda principale. */
  rows: Array<{ title: string; text: string }>
}

export const PROTOTYPE_SCREENS: PrototypeScreen[] = [
  {
    id: 'oggi',
    label: 'Oggi',
    title: 'Oggi',
    subtitle: 'Una sola cosa da fare, senza cercare.',
    heroKicker: 'Il tuo prossimo passo',
    heroTitle: 'Continua il tuo studio',
    heroText: 'Riprendi da dove eri, con calma. Bastano pochi minuti.',
    primaryAction: 'Inizia',
    rows: [
      { title: 'Ripasso gentile', text: 'Solo se c’è qualcosa da ripassare.' },
      { title: 'Cerca in tutta l’app', text: 'Studi, discorsi, decisioni e altro.' },
    ],
  },
  {
    id: 'studia',
    label: 'Studia',
    title: 'Studia',
    subtitle: 'Sessione, letture e argomenti, in un posto solo.',
    heroKicker: 'Sessione guidata',
    heroTitle: 'Un passo alla volta',
    heroText: 'Una domanda per schermata, con il pulsante Avanti sempre in basso.',
    primaryAction: 'Nuova sessione',
    rows: [
      { title: 'Letture Bibbia', text: 'Testo grande e «Capitolo finito» in basso.' },
      { title: 'Argomenti', text: 'Elenco pulito, con ricerca in alto.' },
    ],
  },
  {
    id: 'quaderno',
    label: 'Quaderno',
    title: 'Quaderno',
    subtitle: 'Obiettivi, domande e pratiche, una scheda alla volta.',
    heroKicker: 'I tuoi studi',
    heroTitle: 'Tutto in ordine',
    heroText: 'Ogni scheda mostra solo il suo elenco e il pulsante per aggiungere.',
    primaryAction: 'Aggiungi uno studio',
    rows: [
      { title: 'Obiettivi', text: 'Cosa vuoi capire meglio.' },
      { title: 'Domande e pratiche', text: 'Da provare nella vita di ogni giorno.' },
    ],
  },
  {
    id: 'prepara',
    label: 'Prepara',
    title: 'Prepara',
    subtitle: 'Ministero, discorso e decisioni, senza affollamento.',
    heroKicker: 'Discorso',
    heroTitle: 'Scrivi · Prova · Registra',
    heroText: 'Tre modi chiari: uno alla volta, gli altri spariscono.',
    primaryAction: 'Apri il discorso',
    rows: [
      { title: 'Ministero', text: 'Conversazioni e visite, due schede semplici.' },
      { title: 'Decisioni', text: 'Un percorso a passi, con calma.' },
    ],
  },
  {
    id: 'altro',
    label: 'Altro',
    title: 'Altro',
    subtitle: 'Diario, video, PDF e impostazioni, in un elenco corto.',
    heroKicker: 'I tuoi dati',
    heroTitle: 'Al sicuro, sul tuo telefono',
    heroText: 'Copia di sicurezza e sincronizzazione spiegate in parole semplici.',
    primaryAction: 'Vedi le impostazioni',
    rows: [
      { title: 'Diario', text: 'Solo l’elenco dei tuoi studi, per data.' },
      { title: 'Video e PDF', text: 'Tre passi numerati, uno alla volta.' },
    ],
  },
]

export function prototypeScreen(id: PrototypeScreenId): PrototypeScreen {
  return PROTOTYPE_SCREENS.find((screen) => screen.id === id) ?? PROTOTYPE_SCREENS[0]
}
