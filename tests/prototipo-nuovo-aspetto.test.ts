import assert from 'node:assert/strict'
import test from 'node:test'
import { PROTOTYPE_SCREENS, prototypeScreen } from '../src/lib/prototypeDesign'

test('prototipo: cinque schermate, come le cinque voci del menu', () => {
  assert.deepEqual(
    PROTOTYPE_SCREENS.map((screen) => screen.label),
    ['Oggi', 'Studia', 'Quaderno', 'Prepara', 'Altro'],
  )
})

test('prototipo: una sola azione principale e testi semplici per schermata', () => {
  for (const screen of PROTOTYPE_SCREENS) {
    assert.ok(screen.primaryAction.length > 0, `${screen.label}: azione principale presente`)
    assert.ok(screen.title.length > 0, `${screen.label}: titolo presente`)
    assert.ok(screen.subtitle.length <= 90, `${screen.label}: sottotitolo corto`)
    assert.ok(screen.rows.length >= 1 && screen.rows.length <= 3, `${screen.label}: poche righe`)
    for (const row of screen.rows) {
      assert.ok(row.text.length <= 90, `${screen.label}/${row.title}: riga semplice`)
    }
  }
})

test('prototipo: schermata sconosciuta torna a Oggi, senza errori', () => {
  assert.equal(prototypeScreen('oggi').label, 'Oggi')
  assert.equal(
    prototypeScreen('inesistente' as never).label,
    'Oggi',
  )
})
