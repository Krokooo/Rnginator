import { beforeEach, expect, test, vi } from 'vitest'
import { isValidElement } from 'react'
import type { ReactNode } from 'react'
import CaseReports from './CaseReports'
import GameResults from './GameResults'
import { createSimulationRun } from './simulationHistory'

const harness = vi.hoisted(() => ({ slots: [] as unknown[], index: 0, cleanups: [] as (() => void)[], library: vi.fn(), results: vi.fn() }))
vi.mock('./caseLibraryApi', () => ({ loadCaseLibrary: harness.library }))
vi.mock('./gameResultsApi', () => ({ loadGameResults: harness.results }))
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useState: (initial: unknown) => {
    const index = harness.index++
    if (!(index in harness.slots)) harness.slots[index] = typeof initial === 'function' ? initial() : initial
    return [harness.slots[index], (next: unknown) => { harness.slots[index] = typeof next === 'function' ? next(harness.slots[index]) : next }]
  },
  useRef: (initial: unknown) => {
    const index = harness.index++
    if (!(index in harness.slots)) harness.slots[index] = { current: initial }
    return harness.slots[index]
  },
  useEffect: (effect: () => (() => void)) => {
    const index = harness.index++
    if (!(index in harness.slots)) { harness.slots[index] = true; harness.cleanups.push(effect()) }
  },
}))
function refreshButton(node: ReactNode): { onClick: () => void; disabled: boolean } | undefined {
  if (Array.isArray(node)) {
    for (const child of node) { const result = refreshButton(child); if (result) return result }
  }
  if (!isValidElement<{ children?: ReactNode; onClick: () => void; disabled: boolean }>(node)) return
  if (node.type === 'button') return node.props
  return refreshButton(node.props.children)
}
function render(component: () => ReactNode) { harness.index = 0; return refreshButton(component())! }
beforeEach(() => { harness.slots = []; harness.index = 0; harness.cleanups = []; vi.clearAllMocks() })
const run = createSimulationRun({ trials: 1000, durationMs: 5, counts: { common: 600, rare: 250, 'very-rare': 100, epic: 40, legendary: 10 } })

test('raport zachowuje dane po błędzie, blokuje podwójne odświeżenie i odzyskuje połączenie', async () => {
  let reject!: (error: Error) => void
  harness.library.mockReturnValueOnce(new Promise((_, no) => { reject = no }))
  const component = () => CaseReports({ initialHistory: { runs: [run], error: false } })
  const button = render(component)
  button.onClick(); button.onClick()
  expect(harness.library).toHaveBeenCalledTimes(1)
  expect(render(component).disabled).toBe(true)
  reject(new Error('offline'))
  await vi.waitFor(() => expect(render(component).disabled).toBe(false))
  expect(harness.slots[0]).toEqual({ runs: [run], error: true })
  harness.library.mockResolvedValueOnce({ runs: [] })
  render(component).onClick()
  await vi.waitFor(() => expect(harness.slots[0]).toEqual({ runs: [], error: false }))
})

test('raport ignoruje odpowiedź po opuszczeniu widoku', async () => {
  let resolve!: (value: unknown) => void
  harness.library.mockReturnValueOnce(new Promise(yes => { resolve = yes }))
  render(() => CaseReports({ initialHistory: { runs: [run], error: false } })).onClick()
  harness.cleanups.forEach(cleanup => cleanup())
  resolve({ runs: [] })
  await Promise.resolve(); await Promise.resolve()
  expect(harness.slots[0]).toEqual({ runs: [run], error: false })
})

test('historia rozdań pozostawia poprzednie wyniki po błędzie sieci', async () => {
  const rows = [{ id: 1, module: 'blackjack', outcome: 'win', net_profit: 10, balance: 1010, revision: 2, finished_at: '2026-12-06T12:00:00Z' }]
  harness.results.mockResolvedValueOnce(rows)
  render(GameResults).onClick()
  await vi.waitFor(() => expect(render(GameResults).disabled).toBe(false))
  harness.results.mockRejectedValueOnce(new Error('offline'))
  render(GameResults).onClick()
  await vi.waitFor(() => expect(render(GameResults).disabled).toBe(false))
  expect(harness.slots[0]).toMatchObject({ rows, error: 'offline', busy: false, loaded: true })
})
