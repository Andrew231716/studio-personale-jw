import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  CALM_THEMES,
  EVENING_PALETTE,
  resolveCalmThemeId,
  type CalmPalette,
} from '../src/lib/calmThemes.ts'

function luminance(hex: string): number {
  const rgb = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const linear = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function assertPaletteReadable(name: string, palette: CalmPalette) {
  for (const bg of [palette.surface, palette.background]) {
    assert.ok(contrast(palette.text, bg) >= 4.5, `${name}: testo su ${bg}`)
    assert.ok(contrast(palette.muted, bg) >= 4.5, `${name}: testo secondario su ${bg}`)
  }
  assert.ok(contrast(palette.secondary, palette.surface) >= 4.5, `${name}: collegamenti`)
  assert.ok(contrast(palette.onPrimary, palette.primary) >= 4.5, `${name}: pulsante principale`)
  assert.ok(contrast(palette.onAccent, palette.accent) >= 4.5, `${name}: pulsante accento`)
}

test('grafica calma: 3 temi curati, un solo accento, contrasto almeno 4.5', () => {
  assert.deepEqual(
    CALM_THEMES.map((theme) => theme.label),
    ['Chiaro', 'Caldo', 'Scuro'],
  )
  for (const theme of CALM_THEMES) {
    assert.equal(theme.palette.accent, theme.palette.primary, `${theme.label}: un solo accento`)
    assert.ok(theme.description.length > 10, `${theme.label}: descrizione anteprima`)
    assertPaletteReadable(theme.label, theme.palette)
  }
  assertPaletteReadable('Serale', EVENING_PALETTE)
})

test('grafica calma: migrazione gentile dai vecchi colori liberi', () => {
  // Vecchio tema predefinito verde chiaro -> Chiaro
  assert.equal(resolveCalmThemeId({ background: '#E8F0EC' }), 'chiaro')
  // Sfondo scuro personalizzato -> Scuro
  assert.equal(resolveCalmThemeId({ background: '#101820' }), 'scuro')
  // Toni crema/miele -> Caldo
  assert.equal(resolveCalmThemeId({ background: '#F3E6C8' }), 'caldo')
  // Scelta già fatta: vince sempre
  assert.equal(resolveCalmThemeId({ preset: 'caldo', background: '#101820' }), 'caldo')
  // Dati strani o assenti: Chiaro, senza errori
  assert.equal(resolveCalmThemeId(undefined), 'chiaro')
  assert.equal(resolveCalmThemeId({ background: 'rosso' }), 'chiaro')
  assert.equal(resolveCalmThemeId({ preset: 'vecchio' as never }), 'chiaro')
})

test('grafica calma: Impostazioni con schede tema, niente colori liberi', () => {
  const settings = readFileSync('src/views/ImpostazioniView.tsx', 'utf8')
  assert.match(settings, /CALM_THEMES/)
  assert.match(settings, /Tre temi curati, sempre leggibili/)
  assert.doesNotMatch(settings, /type="color"/)
  const css = readFileSync('src/index.css', 'utf8')
  assert.match(css, /Sistema visivo unico e calmo/)
  assert.match(css, /\.theme-card\.active/)
  // Niente fondi schiariti con bianco fisso: nel tema Scuro
  // renderebbero il testo chiaro illeggibile.
  assert.doesNotMatch(css, /color-mix\(in srgb, var\(--[a-z-]+\) \d+%, white\)/)
  // Niente percentuali doppie: «92%%» rende invalida tutta la
  // dichiarazione e le schede restano senza sfondo del tema.
  assert.doesNotMatch(css, /%%/)
})
