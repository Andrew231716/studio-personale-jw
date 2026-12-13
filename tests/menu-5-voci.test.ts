import assert from 'node:assert/strict'
import test from 'node:test'
import { NAV_GROUPS, navGroupForView, visibleNavGroups } from '../src/lib/navGroups'
import type { AppView } from '../src/types'

const ALL_VIEWS: AppView[] = [
  'home',
  'argomenti',
  'sessione',
  'studio',
  'diario',
  'pdfJwpub',
  'videoStudio',
  'salvati',
  'lettureBibbia',
  'ministero',
  'discorso',
  'decisioni',
  'obiettiviDecisioni',
  'assistente',
  'impostazioni',
]

test('menu a 5 voci: Oggi, Studia, Quaderno, Prepara, Altro', () => {
  assert.deepEqual(
    NAV_GROUPS.map((group) => group.label),
    ['Oggi', 'Studia', 'Quaderno', 'Prepara', 'Altro'],
  )
})

test('tutte le 15 sezioni raggiungibili, ognuna in un solo gruppo', () => {
  const grouped = NAV_GROUPS.flatMap((group) => group.views)
  assert.equal(grouped.length, 15)
  assert.deepEqual([...grouped].sort(), [...ALL_VIEWS].sort())
  for (const view of ALL_VIEWS) {
    const group = NAV_GROUPS.find((item) => item.id === navGroupForView(view))
    assert.ok(group?.views.includes(view), `${view} nel suo gruppo`)
  }
})

test('gruppi visibili rispettano sezioni spente e ordine scelto', () => {
  const active: AppView[] = ['home', 'argomenti', 'sessione', 'impostazioni']
  const groups = visibleNavGroups(active)
  assert.deepEqual(
    groups.map((group) => group.id),
    ['oggi', 'studia', 'altro'],
  )
  // L'ordine dentro il gruppo segue l'ordine delle sezioni attive.
  assert.deepEqual(groups[1].views, ['argomenti', 'sessione'])
  assert.deepEqual(groups[2].views, ['impostazioni'])
})
