import { afterEach, expect, test, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import CaseReports from './CaseReports'
import { createSimulationRun } from './simulationHistory'

afterEach(() => vi.unstubAllGlobals())

test('wyjaśnia brak danych i nie rysuje fikcyjnych wyników', () => {
  vi.stubGlobal('window', { localStorage: { getItem: () => null } })
  const html = renderToStaticMarkup(<CaseReports />)
  expect(html).toContain('Brak danych do raportu')
  expect(html).not.toContain('<figure')
})

test('błąd odczytu jest widoczny i odróżniony od pustej historii', () => {
  vi.stubGlobal('window', { localStorage: { getItem: () => '{' } })
  const html = renderToStaticMarkup(<CaseReports />)
  expect(html).toContain('role="alert"')
  expect(html).not.toContain('Brak danych do raportu')
})

test('renderuje wykresy, równoważne tabele, eksport i wyjaśnienie pojedynczego pomiaru', () => {
  const run = createSimulationRun({ trials: 1000, durationMs: 5, counts: { common: 600, rare: 250, 'very-rare': 100, epic: 40, legendary: 10 } })
  vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify({ version: 1, runs: [run] }) } })
  const html = renderToStaticMarkup(<CaseReports />)
  expect(html.match(/<figure/g)).toHaveLength(2)
  expect(html.match(/<table/g)).toHaveLength(2)
  expect(html).toContain('MAE: 0 p.p.')
  expect(html).toContain('tylko jeden eksperyment')
  expect(html).toContain('skrzynki-raport.csv')
  expect(html).not.toMatch(/NaN|Infinity/)
})
