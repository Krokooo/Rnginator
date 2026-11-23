import { getRarityComparison } from './cases'
import type { RarityCounts } from './cases'

// UTF-8 z BOM, średniki i przecinki dziesiętne dla polskich ustawień arkusza.
// Procenty to liczby 0-100, różnica jest wyrażona w punktach procentowych.
export function createCaseStatisticsCsv(counts: RarityCounts): string {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0)
  const number = (value: number | null) => value === null ? '' : value.toLocaleString('pl-PL', {
    useGrouping: false, maximumFractionDigits: 6,
  })
  const rows = [
    ['Liczba otwarć', 'Rzadkość', 'Trafienia', 'Oczekiwana liczba', 'Teoria (%)', 'Wynik sesji (%)', 'Różnica (p.p.)'],
    ...getRarityComparison(counts).map(row => [
      String(total), row.label, String(row.count), number(row.expectedCount),
      number(row.probability * 100), number(row.observed === null ? null : row.observed * 100),
      number(row.differencePoints),
    ]),
  ]
  const escape = (value: string) => /[;"\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value
  return '\uFEFF' + rows.map(row => row.map(escape).join(';')).join('\r\n') + '\r\n'
}
