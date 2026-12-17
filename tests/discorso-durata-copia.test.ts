import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  createRecordingClock,
  discourseDurationLabel,
  durationInputValues,
  durationPatchFromRecordings,
  formatDurationSeconds,
  isPresetDurationShape,
  manualDurationPatch,
  migrateDiscourseDuration,
  sumRecordingSeconds,
} from '../src/lib/discourseDuration'
import {
  buildDiscourseTextCopy,
  buildFullTranscriptText,
  copyTextWithFallback,
  shareText,
  transcribedClips,
} from '../src/lib/discourseCopy'
import {
  defaultSections,
  localStructureSections,
  sectionIndexForElapsed,
  sectionsFromUnits,
} from '../src/lib/discourseStructure'
import { buildTrial } from '../src/lib/discourseTrials'
import type { DiscourseNote, DiscourseSection } from '../src/types'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

// Lo store usa localStorage: memoria finta prima di importarlo.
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
const { applyBackup, buildBackup } = await import('../src/lib/backup')

function section(patch: Partial<DiscourseSection> = {}): DiscourseSection {
  return { id: 's1', kind: 'libera', title: '', body: 'Testo del discorso', ...patch }
}

function note(patch: Partial<DiscourseNote> = {}): DiscourseNote {
  return {
    id: 'disc-1',
    title: 'Rafforzare la fede',
    body: 'Testo del discorso',
    sections: [section()],
    createdAt: '2026-12-17T10:00:00',
    updatedAt: '2026-12-17T10:00:00',
    ...patch,
  }
}

test('niente preset: blocco nuovo, struttura automatica e discorso nuovo senza minuti', () => {
  assert.equal(defaultSections('ciao')[0].minutes, undefined)
  const local = localStructureSections(
    'Apriamo con una domanda.\n\nPrimo punto importante.\n\nSecondo punto.\n\nChiudiamo con una scrittura.',
  )
  assert.ok(local.length > 1)
  assert.ok(local.every((item) => item.minutes === undefined), 'struttura locale senza 2/3/4 minuti')
  const fromUnits = sectionsFromUnits(
    ['Intro', 'Punto', 'Fine'],
    { introduzione: [0], punti: [{ title: 'Punto 1', units: [1] }], conclusione: [2] },
  )
  assert.ok(fromUnits.every((item) => item.minutes === undefined), 'struttura AI senza minuti imposti')

  useAppStore.setState({ discourseNotes: [], activeDiscourseId: null, trash: [] })
  const id = useAppStore.getState().addDiscourseNote(undefined, { kind: 'mio' })
  const created = useAppStore.getState().discourseNotes.find((item) => item.id === id)
  assert.equal(created?.durationSeconds, undefined)
  assert.equal(created?.durationSource, undefined)
  assert.equal(created?.estimatedMinutes, undefined)
  assert.equal(created?.sections?.[0].minutes, undefined)
  assert.equal(discourseDurationLabel(created!), 'Durata non impostata')
})

test('migrazione: preset 8 minuti tolto, testo intatto, idempotente', () => {
  const preset = note({
    sections: [section({ minutes: 8, body: 'Appunti preziosi' })],
    body: 'Appunti preziosi',
    estimatedMinutes: 8,
  })
  assert.equal(isPresetDurationShape(preset), true)
  const result = migrateDiscourseDuration(preset, { hasRecordings: false, hasTrials: false })
  assert.equal(result.changed, true)
  assert.equal(result.presetCleared, true)
  assert.equal(result.note.sections?.[0].minutes, undefined)
  assert.equal(result.note.sections?.[0].body, 'Appunti preziosi')
  assert.equal(result.note.body, 'Appunti preziosi')
  assert.equal(result.note.estimatedMinutes, undefined)
  assert.equal(result.note.durationSeconds, undefined)
  assert.equal(discourseDurationLabel(result.note), 'Durata non impostata')
  // Seconda volta: nessuna riscrittura.
  const again = migrateDiscourseDuration(result.note, { hasRecordings: false, hasTrials: false })
  assert.equal(again.changed, false)
  assert.equal(again.note, result.note)
})

test('migrazione: scelte vere restano obiettivo, preset con registrazioni/prove resta', () => {
  const cases: Array<[string, DiscourseNote, { hasRecordings: boolean; hasTrials: boolean }]> = [
    ['valore diverso', note({ sections: [section({ minutes: 10 })], estimatedMinutes: 10 }), { hasRecordings: false, hasTrials: false }],
    ['più blocchi', note({ sections: [section({ minutes: 2 }), section({ id: 's2', kind: 'conclusione', minutes: 6 })] }), { hasRecordings: false, hasTrials: false }],
    ['preset ma con registrazioni', note({ sections: [section({ minutes: 8 })], estimatedMinutes: 8 }), { hasRecordings: true, hasTrials: false }],
    ['preset ma con prove', note({ sections: [section({ minutes: 8 })], estimatedMinutes: 8 }), { hasRecordings: false, hasTrials: true }],
    ['blocco non libero', note({ sections: [section({ kind: 'introduzione', minutes: 8 })] }), { hasRecordings: false, hasTrials: false }],
  ]
  for (const [name, input, opts] of cases) {
    const result = migrateDiscourseDuration(input, opts)
    assert.equal(result.presetCleared, false, name)
    assert.deepEqual(
      result.note.sections?.map((item) => item.minutes),
      input.sections?.map((item) => item.minutes),
      `${name}: obiettivo resta`,
    )
    assert.equal(result.note.durationMigrated, true, `${name}: marcato migrato`)
    const again = migrateDiscourseDuration(result.note, opts)
    assert.equal(again.changed, false, `${name}: idempotente`)
  }
  // Durata manuale o già migrato: mai toccati, anche con obiettivo 8 scelto dopo.
  const manual = note({
    sections: [section({ minutes: 8 })],
    durationSeconds: 600,
    durationSource: 'manuale',
  })
  assert.equal(migrateDiscourseDuration(manual, { hasRecordings: false, hasTrials: false }).changed, false)
  const chosenAfter = note({ sections: [section({ minutes: 8 })], durationMigrated: true })
  const kept = migrateDiscourseDuration(chosenAfter, { hasRecordings: false, hasTrials: false })
  assert.equal(kept.changed, false)
  assert.equal(kept.note.sections?.[0].minutes, 8)
})

test('durata dalla registrazione: somma di tutte le clip, manuale mai sovrascritta', () => {
  const clips = [
    { durationMs: 30_000 },
    { durationMs: 45_500 },
    { durationMs: undefined },
    { durationMs: 0 },
  ]
  assert.equal(sumRecordingSeconds(clips), 76)
  assert.deepEqual(durationPatchFromRecordings(note(), clips), {
    durationSeconds: 76,
    durationSource: 'registrazione',
    durationMigrated: true,
  })
  // Manuale: le registrazioni non la toccano.
  assert.equal(
    durationPatchFromRecordings(
      note({ durationSeconds: 600, durationSource: 'manuale' }),
      clips,
    ),
    null,
  )
  // Già allineata: nessuna riscrittura.
  assert.equal(
    durationPatchFromRecordings(
      note({ durationSeconds: 76, durationSource: 'registrazione' }),
      clips,
    ),
    null,
  )
  // Eliminare una clip ricalcola; zero clip torna «non impostata».
  assert.deepEqual(
    durationPatchFromRecordings(
      note({ durationSeconds: 76, durationSource: 'registrazione' }),
      [{ durationMs: 30_000 }],
    ),
    { durationSeconds: 30, durationSource: 'registrazione', durationMigrated: true },
  )
  assert.deepEqual(
    durationPatchFromRecordings(
      note({ durationSeconds: 30, durationSource: 'registrazione' }),
      [],
    ),
    { durationSeconds: undefined, durationSource: undefined, durationMigrated: true },
  )
  // Senza fonte e senza clip: niente da cancellare.
  assert.equal(durationPatchFromRecordings(note(), []), null)
})

test('durata a mano: minuti/secondi, svuotabile, etichette oneste', () => {
  assert.deepEqual(manualDurationPatch('12', '30'), {
    durationSeconds: 750,
    durationSource: 'manuale',
    durationMigrated: true,
  })
  assert.deepEqual(manualDurationPatch('', ''), {
    durationSeconds: undefined,
    durationSource: undefined,
    durationMigrated: true,
  })
  assert.equal(manualDurationPatch('0', '90').durationSeconds, 90)
  assert.deepEqual(durationInputValues({ durationSeconds: 750 }), { minutes: '12', seconds: '30' })
  assert.deepEqual(durationInputValues({}), { minutes: '', seconds: '' })
  assert.equal(formatDurationSeconds(750), '12:30')
  assert.equal(formatDurationSeconds(undefined), '—')
  assert.equal(
    discourseDurationLabel({ durationSeconds: 750, durationSource: 'registrazione' }),
    'Durata 12:30 · dalla registrazione',
  )
  assert.equal(
    discourseDurationLabel({ durationSeconds: 750, durationSource: 'manuale' }),
    'Durata 12:30 · impostata a mano',
  )
  // La vecchia stima non diventa mai una durata mostrata.
  assert.equal(discourseDurationLabel(note({ estimatedMinutes: 8 })), 'Durata non impostata')
})

test('orologio registrazione: le pause non contano', () => {
  let now = 0
  const clock = createRecordingClock(() => now)
  clock.start()
  now = 10_000
  assert.equal(clock.elapsedMs(), 10_000)
  assert.equal(clock.pause(), true)
  assert.equal(clock.pause(), false, 'doppia pausa ignorata')
  now = 40_000
  assert.equal(clock.elapsedMs(), 10_000, 'in pausa il tempo è fermo')
  assert.equal(clock.isPaused(), true)
  assert.equal(clock.resume(), true)
  assert.equal(clock.resume(), false, 'doppio riprendi ignorato')
  now = 45_000
  assert.equal(clock.elapsedMs(), 15_000)
  clock.pause()
  now = 100_000
  assert.equal(clock.elapsedMs(), 15_000, 'fermarsi da in pausa esclude la pausa')
})

test('annulla registrazione: nessuna clip salvata, pausa/riprendi veri', async () => {
  const saved: string[] = []
  let cancelled = 0
  let ended = 0
  class FakeRecorder {
    static isTypeSupported = () => true
    state = 'inactive'
    mimeType = 'audio/mp4'
    ondataavailable: ((event: { data: Blob }) => void) | null = null
    onstop: (() => void) | null = null
    onerror: (() => void) | null = null
    start() { this.state = 'recording' }
    pause() { this.state = 'paused' }
    resume() { this.state = 'recording' }
    stop() {
      this.state = 'inactive'
      this.onstop?.()
    }
  }
  const globals = globalThis as Record<string, unknown>
  const previous = {
    window: globals.window,
    MediaRecorder: globals.MediaRecorder,
    navigator: globals.navigator,
  }
  globals.window = {}
  globals.MediaRecorder = FakeRecorder
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      onLine: true,
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop: () => {} }],
        }),
      },
    },
  })
  try {
    const { createDiscourseCapture } = await import('../src/lib/discourseCapture')
    const capture = createDiscourseCapture('it-IT', { dictate: false })
    await capture.start(
      { discourseId: 'disc-1', sectionId: 's1' },
      {
        onPartial: () => {},
        onFinal: () => {},
        onError: (message) => { throw new Error(message) },
        onRecordingSaved: (meta) => saved.push(meta.id),
        onCancelled: () => { cancelled++ },
        onEnd: () => { ended++ },
      },
    )
    assert.equal(capture.pause(), true)
    assert.equal(capture.isPaused(), true)
    assert.equal(capture.resume(), true)
    assert.equal(capture.isPaused(), false)
    capture.cancel()
    assert.equal(cancelled, 1)
    assert.deepEqual(saved, [], 'annulla non salva clip')
    assert.equal(ended, 0, 'annulla non chiude come uno stop normale')
  } finally {
    globals.window = previous.window
    globals.MediaRecorder = previous.MediaRecorder
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: previous.navigator,
    })
  }
})

test('microfono negato: istruzioni semplici per iPhone', async () => {
  const { microphoneErrorMessage } = await import('../src/lib/discourseCapture')
  const denied = microphoneErrorMessage('NotAllowedError')
  assert.match(denied, /iPhone/)
  assert.match(denied, /Impostazioni/)
  assert.match(denied, /Riprova/)
  assert.match(microphoneErrorMessage('NotFoundError'), /Non trovo un microfono/)
})

test('copia tutta la trascrizione: ordine di data, intestazione, separatori', () => {
  const clips = [
    { createdAt: '2026-12-17T11:00:00', transcript: 'Seconda parte.' },
    { createdAt: '2026-12-17T10:00:00', transcript: 'Prima parte.' },
    { createdAt: '2026-12-17T09:00:00', transcript: '   ' },
    { createdAt: '2026-12-17T12:00:00' },
  ]
  assert.deepEqual(
    transcribedClips(clips).map((clip) => clip.transcript),
    ['Prima parte.', 'Seconda parte.'],
  )
  const text = buildFullTranscriptText(
    note({ kind: 'ascoltato', speaker: 'Fratello Esempio', talkDate: '2026-12-13' }),
    clips,
  )
  assert.ok(text.startsWith('Rafforzare la fede\nRelatore: Fratello Esempio\nData: domenica 13 dicembre 2026'))
  assert.ok(text.indexOf('Prima parte.') < text.indexOf('Seconda parte.'))
  assert.match(text, /— Registrazione del 17 dicembre 2026/)
  assert.equal(buildFullTranscriptText(note(), []), '')
  assert.equal(buildFullTranscriptText(note(), [{ createdAt: '2026-12-17T10:00:00' }]), '')
})

test('copia testo discorso e fallback clipboard negata/assente', async () => {
  const text = buildDiscourseTextCopy(note(), [
    section({ kind: 'introduzione', title: 'Introduzione', body: 'Apertura.' }),
    section({ id: 's2', body: 'Punto principale.' }),
    section({ id: 's3', body: '  ' }),
  ])
  assert.match(text, /^Rafforzare la fede/)
  assert.match(text, /Introduzione\n\nApertura\./)
  assert.match(text, /Punto principale\./)
  assert.equal(buildDiscourseTextCopy(note(), [section({ body: '' })]), '')

  let written = ''
  assert.deepEqual(
    await copyTextWithFallback('ciao', { writeText: async (value) => { written = value } }),
    { status: 'copied' },
  )
  assert.equal(written, 'ciao')
  assert.deepEqual(
    await copyTextWithFallback('ciao', {
      writeText: async () => { throw new Error('negata') },
      canShare: true,
    }),
    { status: 'fallback', text: 'ciao', canShare: true },
  )
  assert.deepEqual(
    await copyTextWithFallback('ciao', { writeText: null, canShare: false }),
    { status: 'fallback', text: 'ciao', canShare: false },
  )
  assert.equal(await shareText('ciao', async () => {}), true)
  assert.equal(await shareText('ciao', async () => { throw new Error('annulla') }), false)
  assert.equal(await shareText('ciao', null), false)
})

test('prova a tempo senza obiettivo: durata e ritmo, niente oltre obiettivo', () => {
  const sections = [
    section({ id: 's1', body: Array.from({ length: 60 }, () => 'parola').join(' ') }),
    section({ id: 's2', body: Array.from({ length: 60 }, () => 'parola').join(' ') }),
  ]
  const trial = buildTrial({
    discourseId: 'disc-1',
    discourseTitle: 'Prova',
    sections,
    sectionSeconds: { s1: 30, s2: 30 },
  })
  assert.equal(trial.totalSeconds, 60)
  assert.equal(trial.targetSeconds, 0)
  assert.equal(trial.wordsPerMinute, 120)
  assert.doesNotMatch(trial.feedback.join(' '), /obiettivo/)
  assert.match(trial.feedback.join(' '), /Ritmo naturale/)
  // Senza obiettivi nessun blocco evidenziato a caso nella prova a tempo.
  assert.equal(sectionIndexForElapsed(sections, 10), -1)
  // Con obiettivo facoltativo si comporta come prima.
  const withTarget = buildTrial({
    discourseId: 'disc-1',
    discourseTitle: 'Prova',
    sections: sections.map((item) => ({ ...item, minutes: 1 })),
    sectionSeconds: { s1: 90, s2: 90 },
  })
  assert.equal(withTarget.targetSeconds, 120)
  assert.match(withTarget.feedback.join(' '), /oltre l’obiettivo/)
})

test('backup: durata e fonte viaggiano, backup vecchio resta leggibile', () => {
  useAppStore.setState({
    discourseNotes: [
      note({ durationSeconds: 750, durationSource: 'manuale', durationMigrated: true }),
    ],
    activeDiscourseId: null,
    trash: [],
  })
  const backup = buildBackup()
  assert.equal(backup.data.discourseNotes?.[0].durationSeconds, 750)
  assert.equal(backup.data.discourseNotes?.[0].durationSource, 'manuale')

  const old = buildBackup()
  old.data.discourseNotes = [
    note({ id: 'vecchio', sections: [section({ minutes: 8 })], estimatedMinutes: 8 }),
  ]
  useAppStore.setState({ discourseNotes: [], activeDiscourseId: null, trash: [] })
  applyBackup(old)
  const imported = useAppStore.getState().discourseNotes[0]
  assert.equal(discourseDurationLabel(imported), 'Durata non impostata')
  // Modificare i blocchi toglie la vecchia stima e non tocca la durata vera.
  useAppStore.getState().updateDiscourseNote(imported.id, {
    durationSeconds: 300,
    durationSource: 'registrazione',
  })
  useAppStore.getState().updateDiscourseNote(imported.id, {
    sections: [section({ body: 'Nuovo testo' })],
  })
  const updated = useAppStore.getState().discourseNotes[0]
  assert.equal(updated.estimatedMinutes, undefined)
  assert.equal(updated.durationSeconds, 300)
  assert.equal(updated.durationSource, 'registrazione')
})

test('export testo: durata onesta, nessun minuto inventato', () => {
  // exportDiscourse usa file-saver (solo browser): si verifica il sorgente,
  // l'etichetta pura è già provata sopra.
  const source = read('../src/lib/exportDiscourse.ts')
  assert.ok(source.includes('discourseDurationLabel(note)'))
  assert.ok(!source.includes('Durata stimata'))
  assert.ok(!source.includes('totalMinutes'))
  assert.match(source, /obiettivo \$\{s\.minutes\} min/)
})

test('vista Discorso: durata, copia, pausa/annulla e Riprova raggiungibili in Semplice', () => {
  const view = read('../src/views/DiscorsoView.tsx')
  const css = read('../src/index.css')
  const button = read('../src/components/CopyTextButton.tsx')
  for (const label of [
    'Durata del discorso',
    'Minuti della durata',
    'Secondi della durata',
    'Si salva da sola mentre',
    'Obiettivo (min, facoltativo)',
    'Copia tutta la trascrizione',
    'Copia trascrizione',
    'Copia testo del discorso',
    'Copia gli appunti',
    'Prima tocca Trascrivi',
    'Annulla registrazione',
    'Registrazione in pausa',
    'Riprova',
    'Registrato ${formatDurationSeconds(recordedTotalSeconds)} · Durata impostata',
    'niente più 8 minuti preimpostati',
  ]) {
    assert.ok(view.includes(label), `manca «${label}»`)
  }
  assert.match(view, /inputMode="numeric"/)
  assert.ok(!view.includes('Number(e.target.value) || 1'), 'obiettivo svuotabile')
  assert.ok(!view.includes('<details className="stack" open>'), 'trascrizioni chiuse di default')
  // In Semplice le nuove funzioni non spariscono.
  for (const hidden of [
    'mode-semplice .discourse-copy-row',
    'mode-semplice .discourse-duration-field',
    'mode-semplice .discourse-mic-error',
    'mode-semplice .copy-text',
  ]) {
    assert.ok(!css.includes(hidden), `${hidden} non deve nascondere funzioni`)
  }
  // Conferma copia e fallback selezione/share, mai errore tecnico.
  assert.ok(button.includes('Copiato ✓'))
  assert.ok(button.includes('aria-live="polite"'))
  assert.ok(button.includes('Tieni premuto e tocca Copia'))
  assert.ok(button.includes('Condividi'))
})
