import assert from 'node:assert/strict'
import test from 'node:test'
import { createStudyPath, normalizeStudyPaths, pathProgress } from '../src/lib/studyPaths'
import {
  buildTrial, compareTrials, evidentPauses, gentleTrialFeedback,
  normalizeDiscourseTrials, wordsPerMinute,
} from '../src/lib/discourseTrials'
import { mergeSnapshots } from '../src/lib/icloud/merge'
import { normalizeTrash, trashStudyPath } from '../src/lib/trash'
import type { DiscourseSection, StudyTopic } from '../src/types'

const topic: StudyTopic = {
  id: 't1', title: 'La preghiera', interest: 'Pregare con cuore', status: 'in_corso',
  createdAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
  objectives: [], reflections: [], questions: [], practices: [],
  resources: [{ id: 'r1', title: 'Articolo preghiera', url: 'https://www.jw.org/it/', kind: 'article' }],
}

test('percorso da argomento: tappe ordinate con materiale collegato', () => {
  const path = createStudyPath({ title: '', topic, weeks: 4, now: new Date('2026-12-13T10:00:00Z') })
  assert.equal(path.title, 'La preghiera')
  assert.equal(path.topicId, 't1')
  assert.equal(path.steps.length, 4)
  assert.equal(path.steps[0].materialUrl, 'https://www.jw.org/it/')
  assert.match(path.steps[1].materialUrl, /jw\.org\/finder/)
  const progress = pathProgress({ ...path, steps: path.steps.map((s, i) => ({ ...s, done: i < 2 })) })
  assert.deepEqual([progress.done, progress.total, progress.percent], [2, 4, 50])
  assert.equal(progress.next?.id, path.steps[2].id)
})

test('percorso nuovo e lettura difensiva dati strani/vecchi', () => {
  const path = createStudyPath({ title: 'Il Regno', weeks: 99 })
  assert.equal(path.weeks, 12)
  assert.equal(normalizeStudyPaths(undefined).length, 0)
  assert.equal(normalizeStudyPaths([{ id: 'x', steps: 'no' }, null, { steps: [] }]).length, 1)
  assert.equal(normalizeStudyPaths([{ ...path, steps: [{ title: 'A', done: true }] }])[0].steps[0].done, true)
})

test('percorso nel cestino 30 giorni', () => {
  const path = createStudyPath({ title: 'Tema' })
  const entry = trashStudyPath(path, new Date())
  assert.equal(entry.kind, 'percorso')
  assert.equal(normalizeTrash([entry]).length, 1)
  const old = trashStudyPath(path, new Date(Date.now() - 31 * 86400000))
  assert.equal(normalizeTrash([old]).length, 0)
})

const sections: DiscourseSection[] = [
  { id: 's1', kind: 'introduzione', title: 'Introduzione', body: 'uno due tre quattro cinque', minutes: 1 },
  { id: 's2', kind: 'conclusione', title: 'Conclusione', body: 'sei sette otto', minutes: 1 },
]

test('prova discorso: timer sezioni, ritmo, pause, valutazione gentile', () => {
  const trial = buildTrial({
    discourseId: 'd1', discourseTitle: 'Discorso', sections,
    sectionSeconds: { s1: 70, s2: 50 },
    transcript: Array.from({ length: 240 }, () => 'parola').join(' '),
    segments: [{ start: 0, end: 10 }, { start: 15, end: 20 }, { start: 21, end: 30 }],
    now: new Date('2026-12-13T10:00:00Z'),
  })
  assert.equal(trial.totalSeconds, 120)
  assert.equal(trial.targetSeconds, 120)
  assert.equal(trial.wordsPerMinute, 120)
  assert.deepEqual(trial.pauses, [{ atSecond: 10, seconds: 5 }])
  assert.match(trial.feedback.join(' '), /vicino all’obiettivo/)
  assert.match(trial.feedback.join(' '), /pause lunghe/)
  assert.equal(wordsPerMinute(100, 5), 0)
  assert.deepEqual(evidentPauses(null), [])
})

test('confronto prove e lettura difensiva', () => {
  const a = buildTrial({ discourseId: 'd1', discourseTitle: 'D', sections, sectionSeconds: { s1: 60, s2: 60 } })
  const b = buildTrial({ discourseId: 'd1', discourseTitle: 'D', sections, sectionSeconds: { s1: 50, s2: 50 } })
  assert.match(compareTrials(b, a), /20 secondi in meno/)
  assert.match(compareTrials(a, null), /prima prova/)
  assert.equal(normalizeDiscourseTrials(undefined).length, 0)
  assert.equal(normalizeDiscourseTrials([{ id: 'x' }, b]).length, 1)
  assert.ok(gentleTrialFeedback({ totalSeconds: 600, targetSeconds: 480, wordsPerMinute: 200, pauses: [] }).length >= 2)
})

test('sync: percorsi e prove si uniscono, eliminazioni rispettate', () => {
  const path = createStudyPath({ title: 'Tema' })
  const trial = buildTrial({ discourseId: 'd1', discourseTitle: 'D', sections, sectionSeconds: { s1: 60, s2: 60 } })
  const base = {
    version: 1 as const, updatedAt: '2026-12-13T10:00:00.000Z',
    settings: {} as never, topics: [], decisions: [], activeTopicId: null, activeDecisionId: null,
    aiMessages: [], sessionDraft: null, sessionLogs: [], schedules: [],
  }
  const merged = mergeSnapshots(
    { ...base, studyPaths: [path], discourseTrials: [trial] },
    { ...base },
  )
  assert.equal(merged.studyPaths?.length, 1)
  assert.equal(merged.discourseTrials?.length, 1)
  const deleted = mergeSnapshots(
    { ...base, syncMetadata: { deleted: { [`studyPaths:${path.id}`]: '2999-01-01T00:00:00.000Z' } } },
    { ...base, studyPaths: [path] },
  )
  assert.equal(deleted.studyPaths?.length, 0)
})
