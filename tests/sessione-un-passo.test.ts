import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

const view = readFileSync(new URL('../src/views/SessioneView.tsx', import.meta.url), 'utf8')
const voice = readFileSync(new URL('../src/components/VoiceSessionPanel.tsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8')

test('sessione: puntini di progresso e un passo per schermata', () => {
  assert.match(view, /session-dots/)
  assert.match(view, /Passo \{draft\.step \+ 1\} di \{stepIndexes\.length\}/)
  assert.match(view, /session-step-title/)
})

test('sessione: Avanti grande fisso in basso sopra il menu, Indietro discreto', () => {
  assert.match(view, /session-bottom-bar/)
  assert.match(view, /Completa sessione' : 'Avanti'/)
  assert.match(css, /\.session-bottom-bar \{[^}]*position: fixed/)
  assert.match(css, /bottom: calc\(84px \+ env\(safe-area-inset-bottom/)
  assert.match(css, /\.session-next \{[^}]*min-height: 56px/)
})

test('sessione: vocale piccolo, materiale e aiuto chiusi in Altro', () => {
  assert.match(view, /compact\n        \/>/)
  assert.match(voice, /voice-compact/)
  assert.match(view, /Vedi materiale · cerca su jw\.org/)
  assert.match(view, /Aiuto Scritture/)
  assert.match(view, /Pausa: salva e torna a Oggi/)
  assert.match(view, /Ricomincia da capo/)
  assert.match(view, /gli appunti si salvano da soli/)
})
