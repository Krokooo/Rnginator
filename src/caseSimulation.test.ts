import { expect, test, vi } from 'vitest'
import { simulateCases, simulationSizes } from './caseSimulation'
import { caseCards } from './cases'

test.each(simulationSizes)('wykonuje %s prób bez zapisywania listy kart', trials => {
  let calls = 0
  const before = structuredClone(caseCards)
  const result = simulateCases(trials, () => { calls++; return 0.99 })
  expect(result).toEqual({ trials, counts: { common: 0, rare: 0, 'very-rare': 0, epic: 0, legendary: trials } })
  expect(calls).toBe(trials * 2)
  expect(caseCards).toEqual(before)
})
test('stosuje pełny rozkład wag i zaczyna nowy eksperyment od zera', () => {
  let calls = 0
  const result = simulateCases(1000, () => {
    const call = calls++
    return call % 2 === 0 ? (Math.floor(call / 2) + 0.5) / 1000 : 0
  })
  expect(result.counts).toEqual({ common: 600, rare: 250, 'very-rare': 100, epic: 40, legendary: 10 })
  expect(simulateCases(1, () => 0).counts.common).toBe(1)
})
test.each([0,-1,1.5,100001,NaN,Infinity])('odrzuca błędną liczbę prób %s', value => {
  const random = vi.fn()
  expect(() => simulateCases(value, random)).toThrow()
  expect(random).not.toHaveBeenCalled()
})
test('przekazuje błąd nieprawidłowego generatora', () => {
  expect(() => simulateCases(1000, () => 1)).toThrow()
})
