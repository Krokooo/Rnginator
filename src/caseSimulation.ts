import { createRarityCounts, openCase } from './cases'
import type { RarityCounts } from './cases'

export const simulationSizes = [1000, 10000, 100000] as const
export interface CaseSimulationResult { trials: number; counts: RarityCounts }
export interface TimedSimulationResult extends CaseSimulationResult { durationMs: number; id?: string; finishedAt?: string; model?: 'weighted-cards-v1' | 'weighted-cards-python-v1' }

// Mierzymy tylko obliczenia; start Workera i renderowanie nie wchodzą do wyniku.
export function simulateCasesTimed(trials: number, random = Math.random, now = () => performance.now()): TimedSimulationResult {
  const start = now()
  const result = simulateCases(trials, random)
  return { ...result, durationMs: Math.max(0, now() - start) }
}

// Stała pamięć: zliczamy rzadkości zamiast przechowywać do 100 000 kart.
export function simulateCases(trials: number, random: () => number = Math.random): CaseSimulationResult {
  if (!Number.isInteger(trials) || trials < 1 || trials > 100000) {
    throw new Error('Liczba prób musi być całkowita i wynosić od 1 do 100 000.')
  }
  const counts = createRarityCounts()
  for (let i = 0; i < trials; i++) counts[openCase(random).rarity]++
  return { trials, counts }
}
