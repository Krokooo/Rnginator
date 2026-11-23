import { afterEach, expect, test, vi } from 'vitest'
import { simulateCasesTimed } from './caseSimulation'
import { appendSimulationRun, createSimulationRun, createSimulationHistoryCsv, loadSimulationHistory, parseSimulationHistory, saveSimulationHistory, simulationHistoryKey, trialsPerSecond } from './simulationHistory'

const result = { trials: 1000, durationMs: 25, counts: { common: 600, rare: 250, 'very-rare': 100, epic: 40, legendary: 10 } }
afterEach(() => vi.unstubAllGlobals())

test('mierzy samą symulację monotonicznym zegarem', () => {
  const now = vi.fn().mockReturnValueOnce(10).mockReturnValueOnce(35)
  const measured = simulateCasesTimed(1000, () => 0, now)
  expect(measured.durationMs).toBe(25)
  expect(measured.counts.common).toBe(1000)
  expect(trialsPerSecond(measured)).toBe(40000)
  expect(trialsPerSecond({ ...measured, durationMs: 0 })).toBeNull()
})

test('zapis i ponowne wczytanie zachowują parametry i wyniki', () => {
  const memory = new Map<string, string>()
  memory.set('simulator.cases.v1', 'kolekcja')
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
  } })
  expect(loadSimulationHistory()).toEqual({ runs: [], error: false })
  const run = createSimulationRun(result)
  expect(run.probabilities).toEqual({ common: 0.6, rare: 0.25, 'very-rare': 0.1, epic: 0.04, legendary: 0.01 })
  expect(saveSimulationHistory([run])).toBe(true)
  expect(loadSimulationHistory()).toEqual({ runs: [run], error: false })
  expect(memory.has(simulationHistoryKey)).toBe(true)
  expect(saveSimulationHistory([])).toBe(true)
  expect(memory.has(simulationHistoryKey)).toBe(false)
  expect(memory.get('simulator.cases.v1')).toBe('kolekcja')
})

test('ogranicza historię do 100 najnowszych bez zmiany wejścia i duplikacji', () => {
  const runs = Array.from({ length: 100 }, () => createSimulationRun(result))
  const next = createSimulationRun(result)
  const added = appendSimulationRun(runs, next)
  expect(added).toHaveLength(100)
  expect(added[0]).toEqual(next)
  expect(added.at(-1)).toEqual(runs[98])
  expect(runs).toHaveLength(100)
  expect(appendSimulationRun(added, next)).toEqual(added)
})

test.each(['{', '{"version":2,"runs":[]}', '{"version":1,"runs":null}'])('odrzuca uszkodzony format %s', text => {
  expect(() => parseSimulationHistory(text)).toThrow()
})

test.each(['counts', 'duration', 'date', 'trials', 'probabilities', 'model', 'duplicate'])('odrzuca niespójne dane: %s', kind => {
  const run = createSimulationRun(result)
  if (kind === 'counts') run.counts.common = 599
  if (kind === 'duration') run.durationMs = -1
  if (kind === 'date') run.finishedAt = 'nie-data'
  if (kind === 'trials') run.trials = 100001
  if (kind === 'probabilities') run.probabilities.common = 0.7
  const data = { version: 1, runs: kind === 'duplicate' ? [run, run] : [{ ...run, model: kind === 'model' ? 'unknown' : run.model }] }
  expect(() => parseSimulationHistory(JSON.stringify(data))).toThrow()
})

test('brak dostępu do pamięci jest raportowany', () => {
  vi.stubGlobal('window', { get localStorage() { throw new Error('blocked') } })
  expect(loadSimulationHistory()).toEqual({ runs: [], error: true })
  expect(saveSimulationHistory([createSimulationRun(result)])).toBe(false)
  expect(saveSimulationHistory([])).toBe(false)
})

test('CSV zawiera czas, datę i teorię zapisaną w eksperymencie', () => {
  const run = createSimulationRun(result)
  run.probabilities.common = 0.5
  run.probabilities.rare = 0.35
  const csv = createSimulationHistoryCsv([run, { ...run, id: 'second', durationMs: 0 }])
  expect(csv.startsWith('\uFEFF')).toBe(true)
  expect(csv.split('\r\n')).toHaveLength(12)
  expect(csv).toContain(run.finishedAt)
  expect(csv).toContain('1000;25;40000;common;600;500;50;60;10')
  expect(csv).toContain('1000;0;;common;600;500;50;60;10')
})
