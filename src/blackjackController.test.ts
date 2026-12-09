import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createBlackjackController } from './blackjackController'
import { BlackjackApiError, loadBlackjack, sendBlackjackAction } from './blackjackApi'
import type { BlackjackView } from './blackjackApi'
vi.mock('./blackjackApi', async original => ({ ...await original<typeof import('./blackjackApi')>(), loadBlackjack: vi.fn(), sendBlackjackAction: vi.fn() }))
const state: BlackjackView = { sessionId: 'session', revision: 0, balance: 1000, baseBet: 10, allowedActions: ['start','reset'], game: null }
beforeEach(() => { vi.mocked(loadBlackjack).mockResolvedValue(state) })
afterEach(() => { vi.resetAllMocks(); vi.useRealTimers() })

test('blokuje podwójne kliknięcie, przesyła wersję i przyjmuje saldo serwera', async () => {
  const controller = createBlackjackController()
  await controller.load()
  let resolve!: (value: BlackjackView) => void
  vi.mocked(sendBlackjackAction).mockReturnValue(new Promise(done => { resolve = done }))
  const first = controller.act('start')
  await controller.act('start')
  expect(sendBlackjackAction).toHaveBeenCalledOnce()
  expect(controller.getSnapshot().busy).toBe(true)
  resolve({ ...state, balance: 990, revision: 1, allowedActions: ['stand'] })
  await first
  expect(controller.getSnapshot().data?.balance).toBe(990)
  expect(controller.getSnapshot().busy).toBe(false)
  await controller.act('split')
  expect(sendBlackjackAction).toHaveBeenCalledOnce()
})

test('konflikt nie ponawia akcji i wymaga odczytu stanu', async () => {
  const controller = createBlackjackController()
  await controller.load()
  vi.mocked(sendBlackjackAction).mockRejectedValue(new BlackjackApiError(409, 'Konflikt'))
  await controller.act('start')
  await controller.act('start')
  expect(sendBlackjackAction).toHaveBeenCalledOnce()
  expect(controller.getSnapshot().error).toBe('Konflikt')
  vi.mocked(loadBlackjack).mockResolvedValue({ ...state, revision: 5, balance: 1020 })
  await controller.load()
  expect(controller.getSnapshot().data?.revision).toBe(5)
  expect(controller.getSnapshot().error).toBeNull()
})

test('wygaśnięcie sesji usuwa nieaktualne dane, bez powtarzania ruchu', async () => {
  const controller = createBlackjackController()
  await controller.load()
  vi.mocked(sendBlackjackAction).mockRejectedValue(new BlackjackApiError(401, 'Wygasła'))
  await controller.act('start')
  expect(controller.getSnapshot().data).toBeNull()
  expect(sendBlackjackAction).toHaveBeenCalledOnce()
})

test('odłączenie widoku ignoruje spóźnione odpowiedzi i umożliwia ponowny odczyt', async () => {
  let resolve!: (value: BlackjackView) => void
  vi.mocked(loadBlackjack).mockReturnValueOnce(new Promise(done => { resolve = done }))
  const controller = createBlackjackController()
  const old = controller.load()
  controller.disconnect()
  await controller.load()
  resolve({ ...state, balance: 123 })
  await old
  expect(controller.getSnapshot().data?.balance).toBe(1000)
})

test('timeout nie powtarza żądania, wymaga odświeżenia', async () => {
  vi.useFakeTimers()
  const controller = createBlackjackController()
  await controller.load()
  vi.mocked(sendBlackjackAction).mockImplementation((_state, _action, signal) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')))
  }))
  const pending = controller.act('start')
  await vi.advanceTimersByTimeAsync(12000)
  await pending
  expect(controller.getSnapshot().error).toContain('Akcja mogła zostać wykonana')
  expect(sendBlackjackAction).toHaveBeenCalledOnce()
})
