import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import {
  CALM_THEMES,
  EVENING_PALETTE,
  type CalmPalette,
} from '../src/lib/calmThemes.ts'

/**
 * Pacchetto 4 «Scuro leggibile ovunque» (difetto 12 + rifiniture
 * contrasto della verifica completa del 21 dicembre 2026):
 * - select fuori da .field: sfondo chiaro, testo quasi bianco (1,02:1);
 * - badge stato/ripasso 1,16:1, badge Diario/Da leggere/Letture 1,11:1;
 * - campioni sotto soglia in Scuro: Oggi 24, Argomenti 59,
 *   Quaderno 14, Sessione 6;
 * - lettura serale «Indietro» 1,98:1, campo ricerca Diario bianco in
 *   Scuro, «Torna a Oggi» 3,72:1, link Scrittura/discreto 3,22:1.
 *
 * Causa: `primary` è uno sfondo per pulsanti pieni, ma veniva usato
 * anche come testo su scheda (in Scuro 3,22:1, in serale 2,18:1), e
 * alcune superfici fisse (badge, campi nativi, menu) portavano testo
 * del tema opposto. Ora ogni tema dichiara i colori di TESTO
 * (primaryText/dangerText/warningText) e le coppie superficie/testo
 * sono verificate qui con i rapporti di contrasto veri.
 */

const root = join(import.meta.dirname, '..')
const css = readFileSync(join(root, 'src/index.css'), 'utf8')
const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '')

function rgb(hex: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [
    number,
    number,
    number,
  ]
}

function mix(a: string, b: string, pctA: number): [number, number, number] {
  const [ca, cb] = [rgb(a), rgb(b)]
  return ca.map((v, i) => v * pctA + cb[i] * (1 - pctA)) as [
    number,
    number,
    number,
  ]
}

function luminance(color: string | [number, number, number]): number {
  const values = typeof color === 'string' ? rgb(color) : color
  const linear = values.map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(
  a: string | [number, number, number],
  b: string | [number, number, number],
): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const palettes: Array<[string, CalmPalette]> = [
  ...CALM_THEMES.map((t) => [t.label, t.palette] as [string, CalmPalette]),
  ['Lettura serale', EVENING_PALETTE],
]

test('pacchetto 4: colori di testo leggibili su sfondo e scheda in ogni tema', () => {
  for (const [name, p] of palettes) {
    for (const bg of [p.background, p.surface]) {
      assert.ok(contrast(p.text, bg) >= 4.5, `${name}: testo su ${bg}`)
      assert.ok(contrast(p.muted, bg) >= 4.5, `${name}: secondario/placeholder su ${bg}`)
      assert.ok(
        contrast(p.primaryText, bg) >= 4.5,
        `${name}: link/discreto/Torna a Oggi su ${bg} (${contrast(p.primaryText, bg).toFixed(2)}:1)`,
      )
      assert.ok(contrast(p.dangerText, bg) >= 4.5, `${name}: errore/pericolo su ${bg}`)
      assert.ok(contrast(p.warningText, bg) >= 4.5, `${name}: avviso scadenza su ${bg}`)
    }
    // Pulsanti pieni e chip attivi: testo sopra primary/accent.
    assert.ok(contrast(p.onPrimary, p.primary) >= 4.5, `${name}: pulsante principale`)
    assert.ok(contrast(p.onAccent, p.accent) >= 4.5, `${name}: pulsante accento`)
    // Chip normale: primaryText su secondary 12% + scheda.
    assert.ok(
      contrast(p.primaryText, mix(p.secondary, p.surface, 0.12)) >= 4.5,
      `${name}: chip`,
    )
    // Badge: testo del tema su accent 24% + scheda (prima 1,11–1,16:1).
    assert.ok(
      contrast(p.text, mix(p.accent, p.surface, 0.24)) >= 4.5,
      `${name}: badge`,
    )
    // Disabilitato: muted su scheda, senza trasparenza.
    assert.ok(contrast(p.muted, p.surface) >= 4.5, `${name}: disabilitato`)
    // Menu/intestazione: superficie scura fissa (primary 45% + quasi
    // nero), testo chiaro anche con l'alfa più bassa usata (0,8).
    const sidebar = mix(p.primary, '#071714', 0.45)
    const sidebarText = [243, 247, 245].map(
      (v, i) => v * 0.8 + sidebar[i] * 0.2,
    ) as [number, number, number]
    assert.ok(
      contrast(sidebarText, sidebar) >= 4.5,
      `${name}: menu (${contrast(sidebarText, sidebar).toFixed(2)}:1)`,
    )
    // Hero: gradiente scuro fisso, testo chiaro.
    for (const pct of [0.62, 0.42]) {
      assert.ok(
        contrast('#F7FBF8', mix(p.primary, '#071714', pct)) >= 4.5,
        `${name}: hero ${pct}`,
      )
    }
  }
})

test('pacchetto 4: campi ovunque con superficie e testo del tema', () => {
  // Regola globale (non solo .field): select/ricerche/editor fuori da
  // .field non devono restare con lo sfondo chiaro del telefono.
  assert.match(
    cssNoComments,
    /input:not\(\[type='checkbox'\]\)[^{]*textarea,\s*select\s*\{[^}]*background:\s*var\(--surface\)[^}]*color:\s*var\(--text\)/,
  )
  assert.match(cssNoComments, /::placeholder\s*\{[^}]*color:\s*var\(--muted\)[^}]*opacity:\s*1/)
  // Badge con testo del tema, mai testo fisso scuro.
  assert.match(cssNoComments, /\.badge\s*\{[^}]*color:\s*var\(--text\)/)
  assert.doesNotMatch(cssNoComments, /\.badge\s*\{[^}]*color:\s*#243028/)
})

test('pacchetto 4: link, discreto e chip usano primary-text, non primary', () => {
  for (const selector of ['.chip', '.jw-ref-text', '.btn.discreto']) {
    const escaped = selector.replace('.', '\\.')
    assert.match(
      cssNoComments,
      new RegExp(`${escaped}[^{]*\\{[^}]*color:\\s*var\\(--primary-text\\)`),
      `${selector} deve usare --primary-text`,
    )
  }
  // Le variabili arrivano dai temi curati, anche in lettura serale.
  const app = readFileSync(join(root, 'src/App.tsx'), 'utf8')
  assert.match(app, /--primary-text', colors\.primaryText/)
  assert.match(app, /--danger-text', colors\.dangerText/)
  assert.match(app, /--warning-text', colors\.warningText/)
  assert.match(app, /root\.style\.colorScheme/)
})

test('pacchetto 4: disabilitati e Indietro senza trasparenza sotto soglia', () => {
  assert.match(
    cssNoComments,
    /\.btn:disabled,[^{]*\{[^}]*opacity:\s*1[^}]*background:\s*var\(--surface\)[^}]*color:\s*var\(--muted\)/,
  )
  assert.match(
    cssNoComments,
    /\.session-bottom-bar \.session-back,[^{]*\{[^}]*color:\s*var\(--text\)/,
  )
  // «Ghost» non è più bianco su trasparente.
  assert.match(cssNoComments, /\.btn\.ghost\s*\{[^}]*color:\s*var\(--text\)/)
})

test('pacchetto 4: niente rossi fissi da tema chiaro su scheda scura', () => {
  assert.match(cssNoComments, /\.error-text,[^{]*\{[^}]*color:\s*var\(--danger-text\)/)
  assert.match(cssNoComments, /\.goal-due-today\s*\{[^}]*color:\s*var\(--warning-text\)/)
  const icloud = readFileSync(join(root, 'src/components/ICloudSyncPanel.tsx'), 'utf8')
  assert.doesNotMatch(icloud, /#8b3a3a/)
  const ministero = readFileSync(join(root, 'src/views/MinisteroView.tsx'), 'utf8')
  assert.match(ministero, /var\(--primary-text\)/)
})
