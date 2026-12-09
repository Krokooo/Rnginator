import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { openCasesOnServer, simulateCasesOnServer, serverCaseModel } from './casesApi'
import { connectBackend } from './backendApi'
import { createSimulationRun, parseSimulationHistory } from './simulationHistory'
import { simulationProfile } from './simulationReports'
vi.mock('./backendApi', () => ({ connectBackend: vi.fn().mockResolvedValue({}) }))
const fetchMock = vi.fn()
beforeEach(() => { vi.stubGlobal('fetch', fetchMock); fetchMock.mockReset(); vi.mocked(connectBackend).mockClear() })
afterEach(() => vi.unstubAllGlobals())
const signal = () => new AbortController().signal
const result = { id: 'server-run-1', finishedAt: '2026-11-30T00:00:00.000Z', model: serverCaseModel, trials: 10, durationMs: 2,
  counts: { common: 6, rare: 3, 'very-rare': 1, epic: 0, legendary: 0 },
  probabilities: { common: .6, rare: .25, 'very-rare': .1, epic: .04, legendary: .01 } }
function reply(data: unknown, status = 200) { fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(data), { status })) }
test('mapuje identyfikatory kart i wysyła liczbę do API', async () => {
  reply({ model: serverCaseModel, cards: ['joker-red', '2-clubs'] })
  expect((await openCasesOnServer(2, signal())).map(c => c.id)).toEqual(['joker-red', '2-clubs'])
  expect(connectBackend).toHaveBeenCalledOnce()
  expect(fetchMock).toHaveBeenCalledWith('/api/v1/cases/open', expect.objectContaining({ body: '{"count":2}', credentials: 'same-origin' }))
})
test.each([['unknown'], [], ['2-clubs','joker-red']])('odrzuca nieznane karty lub błędną liczbę: %s', async (...cards) => {
  reply({ model: serverCaseModel, cards })
  await expect(openCasesOnServer(1, signal())).rejects.toThrow()
})
test('nie ponawia nieudanej operacji POST', async () => {
  reply({}, 401)
  await expect(openCasesOnServer(1, signal())).rejects.toThrow('Sesja wygasła')
  expect(fetchMock).toHaveBeenCalledOnce()
})
test('zachowuje pomiar serwera w historii i oddziela go od przeglądarki', async () => {
  reply(result)
  const run = createSimulationRun(await simulateCasesOnServer(10, signal()))
  expect(run.model).toBe(serverCaseModel)
  expect(parseSimulationHistory(JSON.stringify({ version: 1, runs: [run] }))).toEqual([run])
  expect(simulationProfile(run)).not.toBe(simulationProfile({ ...run, model: 'weighted-cards-v1' }))
})
test.each([
  { ...result, trials: 11 }, { ...result, durationMs: -1 },
  { ...result, counts: { ...result.counts, common: 100 } },
  { ...result, probabilities: { ...result.probabilities, common: .5 } },
])('odrzuca niespójną odpowiedź symulacji', async invalid => {
  reply(invalid)
  await expect(simulateCasesOnServer(10, signal())).rejects.toThrow()
})
