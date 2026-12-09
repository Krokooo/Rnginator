import { expect, test } from 'vitest'
import { wilsonInterval95 } from './proportionInterval'
import { getSimulationErrors } from './simulationReports'
import { createSimulationHistoryCsv, createSimulationRun } from './simulationHistory'

test('znany przedział dla 5 trafień na 10 prób', () => {
  const interval = wilsonInterval95(5, 10)
  expect(interval.lower).toBeCloseTo(0.2365930905, 8)
  expect(interval.upper).toBeCloseTo(0.7634069095, 8)
})

test('brak trafień i komplet trafień nie dają zerowej szerokości', () => {
  const none = wilsonInterval95(0, 10)
  const all = wilsonInterval95(10, 10)
  expect(none.lower).toBe(0)
  expect(none.upper).toBeCloseTo(0.2775327999, 8)
  expect(all.upper).toBe(1)
  expect(all.lower).toBeCloseTo(1 - none.upper, 12)
})

test('większa próba przy tej samej proporcji zawęża przedział', () => {
  const small = wilsonInterval95(10, 1000)
  const big = wilsonInterval95(1000, 100000)
  expect(big.upper - big.lower).toBeLessThan(small.upper - small.lower)
  expect(big.lower).toBeLessThan(0.01)
  expect(big.upper).toBeGreaterThan(0.01)
})

test.each([[0, 0], [-1, 10], [11, 10], [0.5, 10], [1, 1.5], [NaN, 10], [1, Infinity]])('odrzuca błędne dane %s / %s', (k, n) => {
  expect(() => wilsonInterval95(k, n)).toThrow()
})

test('przedziały są ograniczone do 0–1 także dla pojedynczej próby', () => {
  for (const n of [1, 10, 1000, 100000]) {
    for (const k of [0, 1, Math.floor(n / 2), n]) {
      const interval = wilsonInterval95(k, n)
      expect(interval.lower).toBeGreaterThanOrEqual(0)
      expect(interval.upper).toBeLessThanOrEqual(1)
      expect(interval.lower).toBeLessThan(interval.upper)
    }
  }
})

test('raport i CSV używają przedziału z liczby trafień, nie ze znanej teorii', () => {
  const run = createSimulationRun({ trials: 1000, durationMs: 5, counts: { common: 1000, rare: 0, 'very-rare': 0, epic: 0, legendary: 0 } })
  const legendary = getSimulationErrors(run).find(row => row.rarity === 'legendary')!
  expect(legendary.probability).toBe(0.01)
  expect(legendary.interval.lower).toBe(0)
  expect(legendary.interval.upper).toBeCloseTo(0.0038267585, 8)
  const csv = createSimulationHistoryCsv([run])
  expect(csv).toContain('Wilson 95% dolna granica (%)')
  expect(csv).toContain(';legendary;0;10;1;0;-1;0;0,382676')
})
