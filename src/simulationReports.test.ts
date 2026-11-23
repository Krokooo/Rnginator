import { expect, test } from 'vitest'
import type { SimulationRun } from './simulationHistory'
import { createCaseReportCsv, getSimulationErrors, getSimulationErrorSummary, median, summarizeSimulationRuns } from './simulationReports'

function run(overrides: Partial<SimulationRun> = {}): SimulationRun {
  return { id: 'test', finishedAt: '2026-11-21T12:00:00.000Z', model: 'weighted-cards-v1', trials: 1000, durationMs: 5,
    counts: { common: 600, rare: 250, 'very-rare': 100, epic: 40, legendary: 10 },
    probabilities: { common: 0.6, rare: 0.25, 'very-rare': 0.1, epic: 0.04, legendary: 0.01 }, ...overrides }
}

test('idealny rozkład daje zerowe błędy, także dla kategorii o zerowym prawdopodobieństwie', () => {
  expect(getSimulationErrorSummary(run())).toEqual({ meanAbsoluteErrorPoints: 0, maxAbsoluteErrorPoints: 0 })
  const certain = run({ counts: { common: 1000, rare: 0, 'very-rare': 0, epic: 0, legendary: 0 }, probabilities: { common: 1, rare: 0, 'very-rare': 0, epic: 0, legendary: 0 } })
  expect(getSimulationErrorSummary(certain).meanAbsoluteErrorPoints).toBe(0)
})

test('liczy błąd w punktach procentowych i nie pozwala znosić się przeciwnym znakom', () => {
  const sample = run({ counts: { common: 610, rare: 240, 'very-rare': 100, epic: 40, legendary: 10 } })
  const errors = getSimulationErrors(sample)
  expect(errors[0].differencePoints).toBeCloseTo(1)
  expect(errors[1].differencePoints).toBeCloseTo(-1)
  expect(getSimulationErrorSummary(sample).meanAbsoluteErrorPoints).toBeCloseTo(0.4)
  expect(getSimulationErrorSummary(sample).maxAbsoluteErrorPoints).toBeCloseTo(1)
})

test('korzysta z historycznej teorii zamiast aktualnych wag', () => {
  const sample = run({ probabilities: { common: 0.5, rare: 0.35, 'very-rare': 0.1, epic: 0.04, legendary: 0.01 } })
  expect(getSimulationErrors(sample)[0].probability).toBe(0.5)
  expect(getSimulationErrorSummary(sample).meanAbsoluteErrorPoints).toBeCloseTo(4)
})

test('grupuje rozmiary i konfiguracje osobno, sortuje rozmiary, nie zmienia historii', () => {
  const a = run()
  const bigger = run({ trials: 10000, counts: { common: 6000, rare: 2500, 'very-rare': 1000, epic: 400, legendary: 100 } })
  const other = run({ probabilities: { ...a.probabilities, common: 0.5, rare: 0.35 } })
  const history = [bigger, a, other, run({ durationMs: 15 })]
  const before = structuredClone(history)
  const groups = summarizeSimulationRuns(history)
  expect(groups).toHaveLength(3)
  expect(groups.find(group => group.experiments === 2)).toMatchObject({ trials: 1000, medianDurationMs: 10, meanAbsoluteErrorPoints: 0 })
  expect(groups.filter(group => group.profile === groups.find(g => g.experiments === 2)!.profile).map(group => group.trials)).toEqual([1000, 10000])
  expect(history).toEqual(before)
  expect(summarizeSimulationRuns([])).toEqual([])
})

test('uśrednia błędy eksperymentów, nie łączy liczników', () => {
  const positive = run({ counts: { common: 610, rare: 240, 'very-rare': 100, epic: 40, legendary: 10 } })
  const negative = run({ counts: { common: 590, rare: 260, 'very-rare': 100, epic: 40, legendary: 10 } })
  expect(summarizeSimulationRuns([positive, negative])[0].meanAbsoluteErrorPoints).toBeCloseTo(0.4)
})

test('mediana uwzględnia pomiary zerowe, parzystą i nieparzystą liczbę pomiarów', () => {
  expect(median([10, 0, 5])).toBe(5)
  expect(median([20, 0])).toBe(10)
  expect(median([0])).toBe(0)
  expect(() => median([])).toThrow()
})

test('CSV zachowuje polski format liczb i cytuje konfigurację zawierającą cudzysłowy', () => {
  const csv = createCaseReportCsv([run({ durationMs: 2.5 })])
  expect(csv.startsWith('\uFEFF')).toBe(true)
  expect(csv).toContain('"[""weighted-cards-v1"",0.6,0.25,0.1,0.04,0.01]";1000;1;0;0;2,5')
  expect(csv.split('\r\n')).toHaveLength(3)
})
