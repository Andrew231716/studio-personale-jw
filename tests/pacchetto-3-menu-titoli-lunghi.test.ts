import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

/**
 * Pacchetto 3 «Menu e titoli lunghi» (difetti 8-11 della verifica
 * completa del 21 dicembre 2026):
 * 8. Sessione: il pannello Studia/Prepara/Altro era coperto dalla
 *    barra Indietro/Avanti.
 * 9. Decisioni passo 4: la barra passi copriva il menu.
 * 10. Diario: titolo argomento lunghissimo allargava le schede,
 *     «Collega» irraggiungibile.
 * 11. Quaderno/Argomenti: titolo lungo rendeva «Altro» fuori schermo.
 *
 * Causa 8-9: la .sidebar è una cella della griglia .app-shell, quindi
 * il suo z-index fa da tetto a menu/pannello/velo al suo interno.
 * Con z-index 20 restava sotto le barre passi (30/35).
 */

const root = join(import.meta.dirname, '..')
const css = readFileSync(join(root, 'src/index.css'), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
)

/** Ultima dichiarazione di una proprietà per un selettore semplice. */
function lastDecl(selector: string, prop: string): string | null {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const ruleRe = new RegExp(`(^|[}\\n])\\s*${escaped}\\s*\\{([^}]*)\\}`, 'g')
  let value: string | null = null
  for (const match of css.matchAll(ruleRe)) {
    const declRe = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`)
    const decl = match[2].match(declRe)
    if (decl) value = decl[1].trim()
  }
  return value
}

function zIndex(selector: string): number {
  const raw = lastDecl(selector, 'z-index')
  assert.ok(raw, `${selector} deve dichiarare z-index`)
  const n = Number(raw.replace(/[^0-9-]/g, ''))
  assert.ok(Number.isFinite(n), `${selector} z-index numerico: ${raw}`)
  return n
}

test('8-9 · il menu (sidebar) sta sopra tutte le barre passi/fisse', () => {
  const sidebar = zIndex('.sidebar')
  for (const bar of [
    '.session-bottom-bar', // Sessione e Letture (reading-bottom-bar)
    '.step-nav-bar', // Decisioni e altri flussi a passi
    '.selection-bar', // Da leggere
    '.discourse-capture-bar', // Discorso, registrazione
  ]) {
    assert.ok(
      sidebar > zIndex(bar),
      `.sidebar (${sidebar}) deve stare sopra ${bar} (${zIndex(bar)}), ` +
        'altrimenti pannello e velo del menu restano coperti',
    )
  }
  // Ma sotto conferme, avvisi e popup delle Scritture.
  assert.ok(sidebar < zIndex('.confirm-backdrop'))
  assert.ok(sidebar < zIndex('.undo-toast'))
  assert.ok(sidebar < zIndex('.wol-popup'))
})

test('10-11 · liste e schede: colonna minmax(0,1fr), niente allargamento', () => {
  for (const sel of ['.list', '.list-item']) {
    assert.match(
      lastDecl(sel, 'grid-template-columns') ?? '',
      /minmax\(\s*0\s*,\s*1fr\s*\)/,
      `${sel} deve usare minmax(0, 1fr)`,
    )
    assert.equal(lastDecl(sel, 'min-width'), '0', `${sel} min-width: 0`)
    assert.equal(lastDecl(sel, 'max-width'), '100%', `${sel} max-width: 100%`)
  }
})

test('10-11 · select e campi contenuti anche fuori da .field', () => {
  // Regola generale Pacchetto 3 su select/input/textarea.
  assert.match(css, /select,\s*\ninput,\s*\ntextarea\s*\{[^}]*max-width:\s*100%[^}]*min-width:\s*0/s)
  assert.match(css, /select\s*\{[^}]*text-overflow:\s*ellipsis/s)
})

test('11 · intestazioni e righe azioni possono restringersi', () => {
  assert.match(css, /\.row > \*,\s*\n\.section-head > \*[^}]*min-width:\s*0/s)
  assert.match(css, /\.stack > \*,\s*\n\.section > \*,\s*\n\.list-item > \*[^}]*min-width:\s*0/s)
})

test('10-11 · titoli lunghi vanno a capo anche senza spazi', () => {
  assert.match(
    css,
    /:where\(h1, h2, h3, h4, p, strong, li, summary, label, \.badge, \.chip\)\s*\{[^}]*overflow-wrap:\s*anywhere/s,
  )
  assert.match(css, /\.altro-menu\s*\{[^}]*max-width:\s*100%/s)
})

test('stesso pattern: griglie a due colonne con testi lunghi', () => {
  assert.match(
    css,
    /\.nav-more-grid,\s*\n\.home-doors-grid,\s*\n\.confirm-actions\s*\{[^}]*repeat\(2, minmax\(0, 1fr\)\)/s,
  )
  assert.match(css, /\.slider-row\s*\{[^}]*minmax\(0, 1fr\) auto/s)
})
