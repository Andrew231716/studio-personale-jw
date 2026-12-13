import assert from 'node:assert/strict'
import test from 'node:test'
import { eveningLabel, isEveningTime, resolveEvening } from '../src/lib/eveningMode.ts'

test('la sera va dalle 20:00 alle 06:00', () => {
  assert.equal(isEveningTime(new Date(2026, 11, 13, 19, 59)), false)
  assert.equal(isEveningTime(new Date(2026, 11, 13, 20, 0)), true)
  assert.equal(isEveningTime(new Date(2026, 11, 13, 23, 30)), true)
  assert.equal(isEveningTime(new Date(2026, 11, 14, 5, 59)), true)
  assert.equal(isEveningTime(new Date(2026, 11, 14, 6, 0)), false)
  assert.equal(isEveningTime(new Date(2026, 11, 14, 12, 0)), false)
})

test('automatico segue l’ora, mai e sempre decidono da soli', () => {
  const day = new Date(2026, 11, 13, 10, 0)
  const night = new Date(2026, 11, 13, 21, 0)
  assert.equal(resolveEvening('automatico', day), false)
  assert.equal(resolveEvening('automatico', night), true)
  assert.equal(resolveEvening(undefined, night), true)
  assert.equal(resolveEvening('mai', night), false)
  assert.equal(resolveEvening('sempre', day), true)
})

test('la frase in Impostazioni è chiara', () => {
  assert.match(eveningLabel('automatico', false), /20:00/)
  assert.match(eveningLabel('automatico', true), /attiva ora/)
  assert.match(eveningLabel('mai', false), /spenta/)
  assert.match(eveningLabel('sempre', true), /sempre attiva/)
})
