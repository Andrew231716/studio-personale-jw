/**
 * Sistema visivo unico e calmo (semplificazione priorità 5).
 *
 * Temi curati invece dei colori liberi: Chiaro, Caldo, Scuro e
 * Automatico (segue Chiaro/Scuro del telefono, Pacchetto 8).
 * Ogni tema ha un solo colore accento, schede piene e testo sempre
 * leggibile (contrasto verificato dai test, almeno 4.5:1).
 * La lettura serale resta separata e si sovrappone al tema scelto.
 */

export type CalmThemeId = 'chiaro' | 'caldo' | 'scuro'

export interface CalmPalette {
  primary: string
  secondary: string
  accent: string
  background: string
  surface: string
  text: string
  muted: string
  /** Testo sopra il colore principale (pulsanti pieni). */
  onPrimary: string
  /** Testo sopra il colore accento. */
  onAccent: string
  /**
   * Colore principale usato come TESTO su sfondo/scheda del tema
   * (link, discreto, chip, titoli piccoli). Separato da `primary`,
   * che è uno sfondo per pulsanti pieni: in Scuro/serale `primary`
   * come testo starebbe sotto 4.5:1, questo no (Pacchetto 4).
   */
  primaryText: string
  /** Testo di errore/pericolo leggibile su sfondo e scheda del tema. */
  dangerText: string
  /** Testo di avviso (scadenze) leggibile su sfondo e scheda del tema. */
  warningText: string
}

export interface CalmTheme {
  id: CalmThemeId
  label: string
  /** Una riga semplice che descrive i colori, per l'anteprima. */
  description: string
  palette: CalmPalette
}

export const CALM_THEMES: CalmTheme[] = [
  {
    id: 'chiaro',
    label: 'Chiaro',
    description: 'Sfondo chiaro e caldo, schede bianche, accento verde petrolio.',
    palette: {
      primary: '#14524B',
      secondary: '#17685B',
      accent: '#14524B',
      background: '#F7F4ED',
      surface: '#FFFFFF',
      text: '#1E2A26',
      muted: '#4A5D55',
      onPrimary: '#FFFFFF',
      onAccent: '#FFFFFF',
      primaryText: '#14524B',
      dangerText: '#8B2E2E',
      warningText: '#7A4D0F',
    },
  },
  {
    id: 'caldo',
    label: 'Caldo',
    description: 'Toni crema e miele, schede avorio, accento marrone caldo.',
    palette: {
      primary: '#7C4F16',
      secondary: '#7C4F16',
      accent: '#7C4F16',
      background: '#F4EBDA',
      surface: '#FFF9EE',
      text: '#2E2418',
      muted: '#66563F',
      onPrimary: '#FFFFFF',
      onAccent: '#FFFFFF',
      primaryText: '#7C4F16',
      dangerText: '#8B2E2E',
      warningText: '#7A4D0F',
    },
  },
  {
    id: 'scuro',
    label: 'Scuro',
    description: 'Sfondo scuro riposante, schede grigio-verdi, accento verde morbido.',
    palette: {
      primary: '#2E7D6B',
      secondary: '#8FD0BE',
      accent: '#2E7D6B',
      background: '#101613',
      surface: '#1C2420',
      text: '#EEF3EF',
      muted: '#B7C4BC',
      onPrimary: '#FFFFFF',
      onAccent: '#FFFFFF',
      primaryText: '#8FD0BE',
      dangerText: '#F0A49A',
      warningText: '#E8C47C',
    },
  },
]

/** Colori della lettura serale: scuri e caldi, sopra qualsiasi tema. */
export const EVENING_PALETTE: CalmPalette = {
  primary: '#3E5C50',
  secondary: '#9DBFA9',
  accent: '#D9B36C',
  background: '#171512',
  surface: '#24211C',
  text: '#F3EAD8',
  muted: '#C4B79E',
  onPrimary: '#FFFFFF',
  onAccent: '#1D2A22',
  primaryText: '#D9B36C',
  dangerText: '#F0A49A',
  warningText: '#E8C47C',
}

export function calmTheme(id: CalmThemeId): CalmTheme {
  return CALM_THEMES.find((theme) => theme.id === id) || CALM_THEMES[0]
}

function parseHex(value: unknown): [number, number, number] | null {
  if (typeof value !== 'string') return null
  const match = value.trim().match(/^#([0-9a-f]{6})$/i)
  if (!match) return null
  const hex = match[1]
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ]
}

/**
 * Migrazione gentile dai vecchi colori liberi: chi aveva uno sfondo
 * scuro passa a Scuro, chi aveva toni caldi passa a Caldo, gli altri
 * a Chiaro. I vecchi colori restano salvati, non vengono cancellati.
 */
export type ThemePreset = CalmThemeId | 'automatico'

/** Il telefono è in Scuro? (per il tema Automatico) */
export function systemPrefersDark(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches
    )
  } catch {
    return false
  }
}

export function resolveCalmThemeId(
  theme: {
    preset?: unknown
    background?: unknown
  } | null | undefined,
  systemDark: boolean = systemPrefersDark(),
): CalmThemeId {
  // Automatico: segue Chiaro/Scuro del telefono, a schermo subito.
  if (theme?.preset === 'automatico') return systemDark ? 'scuro' : 'chiaro'
  if (theme?.preset === 'chiaro' || theme?.preset === 'caldo' || theme?.preset === 'scuro') {
    return theme.preset
  }
  const rgb = parseHex(theme?.background)
  if (!rgb) return 'chiaro'
  const [r, g, b] = rgb
  const luminance = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
  if (luminance < 0.35) return 'scuro'
  // Toni caldi: rosso nettamente sopra il blu (crema, sabbia, miele).
  if (r - b >= 28 && r >= g) return 'caldo'
  return 'chiaro'
}
