import { caseTiers, totalCaseWeight } from './cases'
import type { RarityCounts } from './cases'
import type { TimedSimulationResult } from './caseSimulation'
import { wilsonInterval95 } from './proportionInterval'

export const simulationHistoryKey = 'simulator.case-simulations.v1'
export const simulationHistoryLimit = 100
export interface SimulationRun extends TimedSimulationResult {
  id: string
  finishedAt: string
  model: 'weighted-cards-v1' | 'weighted-cards-python-v1'
  probabilities: RarityCounts
}
export interface SimulationHistory { runs: SimulationRun[]; error: boolean }

export function createSimulationRun(result: TimedSimulationResult): SimulationRun {
  return { ...result, counts: { ...result.counts }, id: result.id ?? crypto.randomUUID(),
    finishedAt: result.finishedAt ?? new Date().toISOString(), model: result.model ?? 'weighted-cards-v1',
    probabilities: Object.fromEntries(caseTiers.map(tier => [tier.rarity, tier.weight / totalCaseWeight])) as RarityCounts }
}

const object = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export function parseSimulationHistory(text: string): SimulationRun[] {
  const data: unknown = JSON.parse(text)
  if (!object(data) || data.version !== 1 || !Array.isArray(data.runs) || data.runs.length > simulationHistoryLimit) throw new Error('Nieprawidłowa historia')
  const ids = new Set<string>()
  return data.runs.map((run: unknown) => {
    if (!object(run) || typeof run.id !== 'string' || !/^[a-zA-Z0-9-]{1,64}$/.test(run.id) || ids.has(run.id)
      || typeof run.finishedAt !== 'string' || !Number.isFinite(Date.parse(run.finishedAt))
      || new Date(run.finishedAt).toISOString() !== run.finishedAt || (run.model !== 'weighted-cards-v1' && run.model !== 'weighted-cards-python-v1')
      || typeof run.trials !== 'number' || !Number.isInteger(run.trials) || run.trials < 1 || run.trials > 100000
      || typeof run.durationMs !== 'number' || !Number.isFinite(run.durationMs) || run.durationMs < 0
      || !object(run.counts) || !object(run.probabilities)) throw new Error('Nieprawidłowy eksperyment')
    ids.add(run.id)
    const counts = {} as RarityCounts
    const probabilities = {} as RarityCounts
    for (const { rarity } of caseTiers) {
      const count = run.counts[rarity]
      const probability = run.probabilities[rarity]
      if (typeof count !== 'number' || !Number.isInteger(count) || count < 0 || count > run.trials
        || typeof probability !== 'number' || !Number.isFinite(probability) || probability < 0 || probability > 1) throw new Error('Nieprawidłowe wyniki')
      counts[rarity] = count
      probabilities[rarity] = probability
    }
    if (Object.values(counts).reduce((a, b) => a + b, 0) !== run.trials
      || Math.abs(Object.values(probabilities).reduce((a, b) => a + b, 0) - 1) > 1e-10) throw new Error('Niespójne wyniki')
    return { id: run.id, finishedAt: run.finishedAt, model: run.model,
      trials: run.trials, durationMs: run.durationMs, counts, probabilities }
  })
}

export function loadSimulationHistory(): SimulationHistory {
  try {
    const text = window.localStorage.getItem(simulationHistoryKey)
    return { runs: text === null ? [] : parseSimulationHistory(text), error: false }
  } catch { return { runs: [], error: true } }
}

export function saveSimulationHistory(runs: SimulationRun[]): boolean {
  try {
    if (runs.length === 0) window.localStorage.removeItem(simulationHistoryKey)
    else window.localStorage.setItem(simulationHistoryKey, JSON.stringify({ version: 1, runs }))
    return true
  } catch { return false }
}

export function appendSimulationRun(runs: SimulationRun[], run: SimulationRun): SimulationRun[] {
  return [run, ...runs.filter(item => item.id !== run.id)].slice(0, simulationHistoryLimit)
}

export function trialsPerSecond(run: TimedSimulationResult): number | null {
  const rate = run.trials / (run.durationMs / 1000)
  return run.durationMs > 0 && Number.isFinite(rate) ? rate : null
}

export function createSimulationHistoryCsv(runs: SimulationRun[]): string {
  const number = (value: number | null) => value === null ? '' : value.toLocaleString('pl-PL', { useGrouping: false, maximumFractionDigits: 6 })
  const rows = [['ID', 'Zakończenie (UTC)', 'Model', 'Liczba prób', 'Czas obliczeń (ms)', 'Szacowana wydajność (otwarcia/s)', 'Rzadkość', 'Trafienia', 'Oczekiwana liczba', 'Teoria (%)', 'Wynik (%)', 'Różnica (p.p.)', 'Wilson 95% dolna granica (%)', 'Wilson 95% górna granica (%)'],
    ...runs.flatMap(run => caseTiers.map(({ rarity }) => [run.id, run.finishedAt, run.model, String(run.trials), number(run.durationMs), number(trialsPerSecond(run)), rarity,
      String(run.counts[rarity]), number(run.trials * run.probabilities[rarity]), number(run.probabilities[rarity] * 100),
      number(run.counts[rarity] / run.trials * 100), number((run.counts[rarity] / run.trials - run.probabilities[rarity]) * 100),
      number(wilsonInterval95(run.counts[rarity], run.trials).lower * 100), number(wilsonInterval95(run.counts[rarity], run.trials).upper * 100)]))]
  const escape = (value: string) => /[;"\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value
  return '\uFEFF' + rows.map(row => row.map(escape).join(';')).join('\r\n') + '\r\n'
}
