import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { loadPoker, parsePoker, sendPokerAction, estimateEquityOnServer } from './pokerApi'
import { connectBackend } from './backendApi'
vi.mock('./backendApi', () => ({ connectBackend: vi.fn().mockResolvedValue({}) }))
const fetchMock = vi.fn()
const empty = { sessionId: '12345678-1234-1234-1234-123456789012', revision: 0, game: null, allowedActions: ['start'], showdown: null, potOdds: null }
const signal = () => new AbortController().signal
beforeEach(() => { vi.stubGlobal('fetch',fetchMock); fetchMock.mockReset(); vi.mocked(connectBackend).mockClear() })
afterEach(() => vi.unstubAllGlobals())
function reply(value: unknown, status = 200) { fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(value),{ status })) }
test('tworzy sesję tylko po 401 przy odczycie', async () => {
  reply({},401); reply(empty)
  expect(await loadPoker(signal())).toEqual(empty)
  expect(connectBackend).toHaveBeenCalledOnce()
})
test('POST wysyła tylko akcję, wersję i ID; nie ponawia konfliktu', async () => {
  reply({},409)
  await expect(sendPokerAction(parsePoker(empty),'start',signal())).rejects.toThrow('Stan gry')
  expect(fetchMock).toHaveBeenCalledOnce()
  expect(connectBackend).not.toHaveBeenCalled()
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ action:'start',revision:0,sessionId:empty.sessionId })
})
test.each([{...empty,revision:-1},{...empty,allowedActions:['cheat']},{...empty,game:{}}, {...empty,showdown:{}}])('odrzuca błędny stan', value => {
  expect(() => parsePoker(value)).toThrow()
})
test('waliduje liczniki i equity w odpowiedzi symulacji', async () => {
  const input = { playerHand: [], communityCards: [], trials: 2 }
  const result = { trials: 2, wins: 1, ties: 1, losses: 0, winProbability: .5, tieProbability: .5, lossProbability: 0, equity: .75 }
  reply(result)
  expect(await estimateEquityOnServer(input)).toEqual(result)
  reply({...result,equity:1})
  await expect(estimateEquityOnServer(input)).rejects.toThrow('Niespójny')
})
