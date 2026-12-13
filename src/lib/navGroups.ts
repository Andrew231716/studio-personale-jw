import type { AppView } from '../types'

// Navigazione semplice: 5 voci uguali su iPhone, iPad e computer.
// Ogni sezione dell'app sta in un solo gruppo; niente viene rimosso,
// le sezioni si aprono dal gruppo a cui appartengono.
export type NavGroupId = 'oggi' | 'studia' | 'quaderno' | 'prepara' | 'altro'

export type NavGroup = {
  id: NavGroupId
  label: string
  views: AppView[]
}

export const NAV_GROUPS: NavGroup[] = [
  { id: 'oggi', label: 'Oggi', views: ['home'] },
  { id: 'studia', label: 'Studia', views: ['sessione', 'lettureBibbia', 'argomenti'] },
  { id: 'quaderno', label: 'Quaderno', views: ['studio'] },
  { id: 'prepara', label: 'Prepara', views: ['ministero', 'discorso', 'decisioni', 'obiettiviDecisioni'] },
  {
    id: 'altro',
    label: 'Altro',
    views: ['diario', 'salvati', 'videoStudio', 'pdfJwpub', 'assistente', 'impostazioni'],
  },
]

export function navGroupForView(view: AppView): NavGroupId {
  return NAV_GROUPS.find((group) => group.views.includes(view))?.id ?? 'altro'
}

// Gruppi visibili in base alle sezioni attive (Impostazioni → funzioni on/off).
// L'ordine delle sezioni dentro ogni gruppo segue l'ordine scelto da Andrea.
export function visibleNavGroups(activeViews: AppView[]): NavGroup[] {
  return NAV_GROUPS.map((group) => ({
    ...group,
    views: activeViews.filter((view) => group.views.includes(view)),
  })).filter((group) => group.views.length > 0)
}
