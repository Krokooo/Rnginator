import { caseTiers } from './cases'
import type { SimulationRun } from './simulationHistory'
import { wilsonInterval95 } from './proportionInterval'

export function simulationProfile(run: SimulationRun): string {
  return JSON.stringify([run.model, ...caseTiers.map(({ rarity }) => run.probabilities[rarity])])
}

export function getSimulationErrors(run: SimulationRun) {
  return caseTiers.map(({ rarity, label }) => {
    const observed = run.counts[rarity] / run.trials
    const probability = run.probabilities[rarity]
    return { rarity, label, count: run.counts[rarity], probability, observed,
      interval: wilsonInterval95(run.counts[rarity], run.trials),
      differencePoints: (observed - probability) * 100,
      absoluteErrorPoints: Math.abs(observed - probability) * 100 }
  })
}

export function getSimulationErrorSummary(run: SimulationRun) {
  const errors = getSimulationErrors(run)
  return {
    meanAbsoluteErrorPoints: errors.reduce((sum, row) => sum + row.absoluteErrorPoints, 0) / errors.length,
    maxAbsoluteErrorPoints: Math.max(...errors.map(row => row.absoluteErrorPoints)),
  }
}

export function median(values: number[]): number {
  if (values.length === 0) throw new Error('Brak pomiarów')
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

// Nie łączymy różnych rozkładów ani liczebności prób. Każdy eksperyment ma równą wagę.
export function summarizeSimulationRuns(runs: SimulationRun[]) {
  const groups = new Map<string, SimulationRun[]>()
  for (const run of runs) {
    const key = JSON.stringify([simulationProfile(run), run.trials])
    const group = groups.get(key) ?? []
    group.push(run)
    groups.set(key, group)
  }
  return [...groups.values()].map(group => {
    const errors = group.map(getSimulationErrorSummary)
    return { profile: simulationProfile(group[0]), trials: group[0].trials, experiments: group.length,
      meanAbsoluteErrorPoints: errors.reduce((sum, error) => sum + error.meanAbsoluteErrorPoints, 0) / group.length,
      maxAbsoluteErrorPoints: Math.max(...errors.map(error => error.maxAbsoluteErrorPoints)),
      medianDurationMs: median(group.map(run => run.durationMs)) }
  }).sort((a, b) => a.profile.localeCompare(b.profile) || a.trials - b.trials)
}

export function createCaseReportCsv(runs: SimulationRun[]): string {
  const number = (value: number) => value.toLocaleString('pl-PL', { useGrouping: false, maximumFractionDigits: 6 })
  const rows = [['Konfiguracja (model i prawdopodobieństwa)', 'Próby na eksperyment', 'Eksperymenty', 'Średni MAE (p.p.)', 'Maksymalny błąd kategorii (p.p.)', 'Mediana czasu (ms)'],
    ...summarizeSimulationRuns(runs).map(row => [row.profile, String(row.trials), String(row.experiments), number(row.meanAbsoluteErrorPoints), number(row.maxAbsoluteErrorPoints), number(row.medianDurationMs)])]
  const escape = (value: string) => /[;"\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value
  return '\uFEFF' + rows.map(row => row.map(escape).join(';')).join('\r\n') + '\r\n'
}
