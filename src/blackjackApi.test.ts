import { afterEach, expect, test, vi } from 'vitest'
import { loadBlackjack, sendBlackjackAction, parseBlackjack } from './blackjackApi'
import type { BlackjackView } from './blackjackApi'
const state: BlackjackView = { sessionId: 'db09cac6-dbec-4535-8483-58b6abfe8e83', revision: 5, balance: 1000, baseBet: 10, allowedActions: ['start'], game: null }
afterEach(() => vi.unstubAllGlobals())
test('wysyła tylko akcję i identyfikatory stanu, nigdy saldo ani karty', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify(state)))
  vi.stubGlobal('fetch', fetch)
  await sendBlackjackAction(state, 'start', new AbortController().signal)
  expect(fetch.mock.calls[0][0]).toBe('/api/v1/blackjack/actions')
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ action: 'start', revision: 5, sessionId: state.sessionId })
  expect(fetch.mock.calls[0][1].credentials).toBe('same-origin')
})
test('odczyt odnawia wygasłą sesję, a akcja z 401 nie jest powtarzana', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 }))
    .mockResolvedValueOnce(new Response('{"status":"ok","api_version":"v1"}'))
    .mockResolvedValueOnce(new Response(JSON.stringify({ id: state.sessionId, created_at: '2026-11-24T12:00:00Z', expires_at: '2026-11-24T13:00:00Z' })))
    .mockResolvedValueOnce(new Response(JSON.stringify(state)))
  vi.stubGlobal('fetch', fetch)
  expect(await loadBlackjack(new AbortController().signal)).toEqual(state)
  expect(fetch).toHaveBeenCalledTimes(4)
  fetch.mockReset().mockResolvedValue(new Response('{}', { status: 401 }))
  await expect(sendBlackjackAction(state, 'start', new AbortController().signal)).rejects.toMatchObject({ status: 401 })
  expect(fetch).toHaveBeenCalledOnce()
})
test('odrzuca uszkodzoną odpowiedź zanim trafi do widoku', () => {
  expect(() => parseBlackjack({ ...state, balance: -100 })).toThrow()
  expect(() => parseBlackjack({ ...state, game: {} })).toThrow()
})
