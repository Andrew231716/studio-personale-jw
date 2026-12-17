import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  discourseKindLabel,
  discourseKindOf,
  discourseSectionsIntroSeen,
  formatDiscourseDay,
  groupDiscoursesByDate,
  markDiscourseSectionsIntroSeen,
  parseTalkDate,
} from '../src/lib/discourseList'
import {
  discourseModesFor,
  loadDiscourseModeFor,
  normalizeDiscourseMode,
  saveDiscourseModeFor,
} from '../src/lib/discourseMode'
import { findStudies, indexStudies } from '../src/lib/studySearch'
import { trashDiscourse } from '../src/lib/trash'
import type { DiscourseNote } from '../src/types'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Lo store usa localStorage: in Node gli diamo una memoria finta prima di
// importarlo (import dinamico, così lo stub è già al suo posto).
const memory = new Map<string, string>()
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => { memory.set(key, value) },
    removeItem: (key: string) => { memory.delete(key) },
  },
})
const { useAppStore } = await import('../src/store/useAppStore')
const { applyBackup, buildBackup, mergeBackup } = await import('../src/lib/backup')

function note(patch: Partial<DiscourseNote>): DiscourseNote {
  return {
    id: patch.id || 'disc-1',
    title: patch.title || 'Discorso',
    body: patch.body || '',
    createdAt: patch.createdAt || '2026-12-17T10:00:00',
    updatedAt: patch.updatedAt || patch.createdAt || '2026-12-17T10:00:00',
    ...patch,
  }
}

function resetDiscourses(notes: DiscourseNote[] = []) {
  useAppStore.setState({ discourseNotes: notes, activeDiscourseId: null, trash: [] })
}

test('due sezioni: i discorsi vecchi senza kind sono «I miei discorsi»', () => {
  assert.equal(discourseKindOf(note({})), 'mio')
  assert.equal(discourseKindOf(note({ kind: 'mio' })), 'mio')
  assert.equal(discourseKindOf(note({ kind: 'ascoltato' })), 'ascoltato')
  // Valori strani da un backup non rompono niente: si legge «mio».
  assert.equal(discourseKindOf({ kind: 'boh' } as DiscourseNote), 'mio')
  assert.equal(discourseKindLabel(note({})), 'I miei discorsi')
  assert.equal(discourseKindLabel(note({ kind: 'ascoltato' })), 'Discorsi ascoltati')
})

test('lista per data: oggi, ieri, settimana, mese, mesi vecchi, senza data, futuro', () => {
  // Giovedì 17 dicembre 2026, mezzogiorno locale.
  const now = new Date(2026, 11, 17, 12, 0, 0)
  const groups = groupDiscoursesByDate(
    [
      note({ id: 'senza', createdAt: '', updatedAt: '', talkDate: '2026-02-31' }),
      note({ id: 'vecchio', createdAt: '2025-10-05T10:00:00' }),
      note({ id: 'novembre', createdAt: '2026-11-20T10:00:00' }),
      note({ id: 'mese', createdAt: '2026-12-02T10:00:00' }),
      note({ id: 'settimana', createdAt: '2026-12-14T10:00:00' }), // lunedì
      note({ id: 'ieri', createdAt: '2026-12-16T10:00:00' }),
      note({ id: 'oggi-vecchio', createdAt: '2026-12-17T08:00:00', updatedAt: '2026-12-17T09:00:00' }),
      note({ id: 'oggi-nuovo', createdAt: '2026-12-17T07:00:00', updatedAt: '2026-12-17T11:00:00' }),
      note({ id: 'futuro', createdAt: '2026-12-10T10:00:00', talkDate: '2026-12-20' }),
      // La data del discorso vince sulla data di creazione.
      note({ id: 'data-discorso', createdAt: '2026-01-05T10:00:00', talkDate: '2026-12-16' }),
      // Data del discorso non valida: si usa la creazione.
      note({ id: 'data-strana', createdAt: '2026-12-17T06:00:00', talkDate: 'ieri' }),
    ],
    now,
  )
  assert.deepEqual(
    groups.map((group) => group.label),
    [
      'In programma',
      'Oggi',
      'Ieri',
      'Questa settimana',
      'Questo mese',
      'novembre 2026',
      'ottobre 2025',
      'Senza data',
    ],
  )
  const byLabel = new Map(groups.map((group) => [group.label, group.notes.map((n) => n.id)]))
  // Stesso giorno: prima l'ultima modifica più recente.
  assert.deepEqual(byLabel.get('Oggi'), ['oggi-nuovo', 'oggi-vecchio', 'data-strana'])
  assert.deepEqual(byLabel.get('Ieri'), ['ieri', 'data-discorso'])
  assert.deepEqual(byLabel.get('In programma'), ['futuro'])
  assert.deepEqual(byLabel.get('Senza data'), ['senza'])
})

test('data leggibile in italiano e data del discorso controllata', () => {
  const now = new Date(2026, 11, 17, 12, 0, 0)
  assert.equal(formatDiscourseDay(note({ talkDate: '2026-12-17' }), now), 'giovedì 17 dicembre')
  assert.match(formatDiscourseDay(note({ talkDate: '2025-10-05' }), now), /2025/)
  assert.equal(formatDiscourseDay(note({ createdAt: '', talkDate: undefined }), now), 'Senza data')
  assert.ok(parseTalkDate('2026-12-17'))
  assert.equal(parseTalkDate('2026-02-31'), null)
  assert.equal(parseTalkDate('17/12/2026'), null)
  assert.equal(parseTalkDate(undefined), null)
})

test('modi per sezione: ascoltati Appunti/Registra, modo ricordato a parte', () => {
  assert.deepEqual(
    discourseModesFor('mio').map((mode) => mode.label),
    ['Scrivi', 'Prova', 'Registra'],
  )
  assert.deepEqual(
    discourseModesFor('ascoltato').map((mode) => mode.label),
    ['Appunti', 'Registra'],
  )
  assert.equal(normalizeDiscourseMode('prova', 'ascoltato'), 'scrivi')
  memory.clear()
  saveDiscourseModeFor('mio', 'prova')
  saveDiscourseModeFor('ascoltato', 'registra')
  assert.equal(loadDiscourseModeFor('mio'), 'prova')
  assert.equal(loadDiscourseModeFor('ascoltato'), 'registra')
  saveDiscourseModeFor('ascoltato', 'prova')
  assert.equal(loadDiscourseModeFor('ascoltato'), 'scrivi')
  assert.equal(loadDiscourseModeFor('mio'), 'prova')
})

test('avviso due sezioni: una tantum, solo su questo dispositivo', () => {
  memory.clear()
  assert.equal(discourseSectionsIntroSeen(), false)
  markDiscourseSectionsIntroSeen()
  assert.equal(discourseSectionsIntroSeen(), true)
})

test('niente tetto di 40: creando 45 discorsi non ne sparisce nessuno', () => {
  resetDiscourses()
  const add = useAppStore.getState().addDiscourseNote
  const firstId = add('Primo discorso', { kind: 'mio' })
  for (let i = 2; i <= 45; i++) {
    add(`Discorso ${i}`, { kind: i % 2 ? 'mio' : 'ascoltato' })
  }
  const notes = useAppStore.getState().discourseNotes
  assert.equal(notes.length, 45)
  assert.ok(notes.some((n) => n.id === firstId), 'il più vecchio resta')
  assert.equal(notes.filter((n) => discourseKindOf(n) === 'ascoltato').length, 22)
})

test('creazione: sezione, relatore e data del discorso vengono salvati', () => {
  resetDiscourses()
  const id = useAppStore.getState().addDiscourseNote(undefined, {
    kind: 'ascoltato',
    speaker: 'Fratello Esempio',
    talkDate: '2026-12-13',
  })
  const created = useAppStore.getState().discourseNotes.find((n) => n.id === id)
  assert.equal(created?.kind, 'ascoltato')
  assert.equal(created?.speaker, 'Fratello Esempio')
  assert.equal(created?.talkDate, '2026-12-13')
  assert.equal(created?.title, 'Nuovo discorso ascoltato')
  const mineId = useAppStore.getState().addDiscourseNote('Da Ministero', { kind: 'mio' })
  assert.equal(
    useAppStore.getState().discourseNotes.find((n) => n.id === mineId)?.kind,
    'mio',
  )
})

test('cestino: ripristinare oltre i 40 discorsi non ne cancella altri', () => {
  const many = Array.from({ length: 45 }, (_, i) =>
    note({ id: `disc-${i}`, title: `Discorso ${i}`, kind: 'ascoltato', speaker: 'Relatore' }),
  )
  resetDiscourses(many)
  const entry = trashDiscourse(
    note({ id: 'disc-ripristino', title: 'Da ripristinare', kind: 'ascoltato', speaker: 'Relatore' }),
  )
  useAppStore.setState({ trash: [entry] })
  useAppStore.getState().restoreTrashItem(entry.id)
  const notes = useAppStore.getState().discourseNotes
  assert.equal(notes.length, 46)
  const restored = notes.find((n) => n.id === 'disc-ripristino')
  assert.equal(restored?.kind, 'ascoltato')
  assert.equal(restored?.speaker, 'Relatore')
})

test('backup nuovo: kind, relatore e data viaggiano; backup vecchio: «mio»', () => {
  resetDiscourses([
    note({
      id: 'ascoltato-1',
      title: 'Discorso ascoltato',
      kind: 'ascoltato',
      speaker: 'Fratello Esempio',
      talkDate: '2026-12-13',
    }),
  ])
  const backup = buildBackup()
  assert.equal(backup.data.discourseNotes?.[0].kind, 'ascoltato')
  assert.equal(backup.data.discourseNotes?.[0].speaker, 'Fratello Esempio')
  assert.equal(backup.data.discourseNotes?.[0].talkDate, '2026-12-13')

  // Backup vecchio: nessun campo nuovo, si importa come «I miei discorsi».
  const old = buildBackup()
  old.data.discourseNotes = [note({ id: 'vecchio-1', title: 'Vecchio discorso' })]
  resetDiscourses()
  applyBackup(old)
  const imported = useAppStore.getState().discourseNotes
  assert.equal(imported.length, 1)
  assert.equal(discourseKindOf(imported[0]), 'mio')
})

test('unire un backup con 45 discorsi non ne cancella in silenzio', () => {
  resetDiscourses([note({ id: 'locale-1', title: 'Solo qui' })])
  const backup = buildBackup()
  backup.data.discourseNotes = Array.from({ length: 45 }, (_, i) =>
    note({ id: `backup-${i}`, title: `Dal backup ${i}`, kind: 'ascoltato' }),
  )
  mergeBackup(backup)
  const notes = useAppStore.getState().discourseNotes
  assert.equal(notes.length, 46)
  assert.ok(notes.some((n) => n.id === 'locale-1'))
  assert.ok(notes.some((n) => n.id === 'backup-44'))
})

test('ricerca globale: etichetta della sezione e ricerca per relatore', () => {
  const index = indexStudies({
    topics: [],
    sessions: [],
    resources: [],
    searches: [],
    discourses: [
      note({ id: 'mio-1', title: 'La fede di Abramo', body: 'Appunti miei' }),
      note({
        id: 'asc-1',
        title: 'La fede di Abramo',
        kind: 'ascoltato',
        speaker: 'Fratello Esempio',
        body: 'Appunti ascoltati',
      }),
    ],
  })
  const results = findStudies(index, { query: 'Abramo', kind: 'discorso', from: '', to: '' })
  assert.deepEqual(
    results.map((result) => result.discourseSection).sort(),
    ['Discorsi ascoltati', 'I miei discorsi'],
  )
  const bySpeaker = findStudies(index, { query: 'Esempio', kind: '', from: '', to: '' })
  assert.deepEqual(bySpeaker.map((result) => result.id), ['asc-1'])
})

test('vista Discorso: due sezioni, creazione, sposta, lista prima dell’editor', () => {
  const view = read('../src/views/DiscorsoView.tsx')
  const css = read('../src/index.css')
  for (const label of [
    'Nuovo mio discorso',
    'Nuovo discorso ascoltato',
    'Cerca in entrambe le sezioni',
    'Sposta in',
    'Annulla spostamento',
    'Relatore',
    'Data del discorso ascoltato',
    'Mostra altri discorsi',
    'Ora i discorsi sono in due sezioni',
  ]) {
    assert.ok(view.includes(label), `manca «${label}»`)
  }
  // Nel DOM l'elenco sta prima dell'editor: sul telefono si vede per primo.
  assert.ok(view.indexOf('discourse-list-panel') < view.indexOf('discourse-editor-panel'))
  const phone = css.slice(css.indexOf('@media (max-width: 900px)', css.indexOf('.discourse-layout')))
  assert.ok(phone.indexOf('"elenco"') < phone.indexOf('"editor"'))
  // Spazio in fondo sul telefono per barra menu e barra registrazione.
  assert.match(phone, /\.discourse-page\s*\{[^}]*padding-bottom/)
  // Una sola modalità: nessuna regola nasconde le funzioni essenziali.
  assert.ok(!css.includes('discourse-list-panel {\n  display: none'))
  assert.ok(!css.includes('mode-semplice') && !css.includes('mode-completa'))
  // Ascoltati: la registrazione non detta negli appunti.
  assert.match(view, /dictate = discourseKindOf\(note\) === 'mio'/)
  const capture = read('../src/lib/discourseCapture.ts')
  assert.match(capture, /if \(dictate\) startDictation\(handlers\)/)
  assert.match(capture, /if \(!dictation\.isSupported\)/)
})
