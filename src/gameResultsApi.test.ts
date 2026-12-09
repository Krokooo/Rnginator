import { afterEach, expect, test, vi } from 'vitest'
import { loadGameResults } from './gameResultsApi'
const row = { id: 1, module: 'poker', revision: 2, finished_at: '2026-11-29T12:00:00Z', outcome: 'loss', net_profit: -10, balance: 990 }
afterEach(() => vi.unstubAllGlobals())
test('odczytuje wyniki bez tworzenia nowej sesji', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify([row])))
  vi.stubGlobal('fetch',fetch)
  expect(await loadGameResults(new AbortController().signal)).toEqual([row])
  expect(fetch).toHaveBeenCalledOnce()
  expect(fetch).toHaveBeenCalledWith('/api/v1/results',expect.objectContaining({credentials:'same-origin'}))
})
test('wygaśnięcie sesji pokazuje błąd zamiast pustej historii', async () => {
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response('',{status:401})))
  await expect(loadGameResults(new AbortController().signal)).rejects.toThrow('Brak aktywnej sesji')
})
test.each([{...row,balance:-1},{...row,net_profit:'10'},{...row,module:'other'},{...row,finished_at:'invalid'}])('odrzuca uszkodzony wynik', async invalid => {
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue(new Response(JSON.stringify([invalid]))))
  await expect(loadGameResults(new AbortController().signal)).rejects.toThrow('Nieprawidłowa')
})
