import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createPokerController } from './pokerController'
import { PokerApiError, loadPoker, sendPokerAction } from './pokerApi'
import type { PokerView } from './pokerApi'
vi.mock('./pokerApi', async original => ({ ...await original<typeof import('./pokerApi')>(), loadPoker: vi.fn(), sendPokerAction: vi.fn() }))
const state: PokerView = { sessionId: 'session', revision: 0, showdown: null, potOdds: null, allowedActions: ['start','reset'], game: null }
beforeEach(() => { vi.mocked(loadPoker).mockResolvedValue(state) })
afterEach(() => { vi.resetAllMocks(); vi.useRealTimers() })

test('blokuje podwójne kliknięcie, przesyła wersję i przyjmuje stan serwera', async () => {
  const controller = createPokerController()
  await controller.load()
  let resolve!: (value: PokerView) => void
  vi.mocked(sendPokerAction).mockReturnValue(new Promise(done => { resolve = done }))
  const first = controller.act('start')
  await controller.act('start')
  expect(sendPokerAction).toHaveBeenCalledOnce()
  expect(controller.getSnapshot().busy).toBe(true)
  resolve({ ...state, revision: 1, allowedActions: ['check'] })
  await first
  expect(controller.getSnapshot().data?.revision).toBe(1)
  expect(controller.getSnapshot().busy).toBe(false)
  await controller.act('raise')
  expect(sendPokerAction).toHaveBeenCalledOnce()
})

test('konflikt nie ponawia akcji i wymaga odczytu stanu', async () => {
  const controller = createPokerController()
  await controller.load()
  vi.mocked(sendPokerAction).mockRejectedValue(new PokerApiError(409, 'Konflikt'))
  await controller.act('start')
  await controller.act('start')
  expect(sendPokerAction).toHaveBeenCalledOnce()
  expect(controller.getSnapshot().error).toBe('Konflikt')
  vi.mocked(loadPoker).mockResolvedValue({ ...state, revision: 5 })
  await controller.load()
  expect(controller.getSnapshot().data?.revision).toBe(5)
  expect(controller.getSnapshot().error).toBeNull()
})

test('wygaśnięcie sesji usuwa nieaktualne dane, bez powtarzania ruchu', async () => {
  const controller = createPokerController()
  await controller.load()
  vi.mocked(sendPokerAction).mockRejectedValue(new PokerApiError(401, 'Wygasła'))
  await controller.act('start')
  expect(controller.getSnapshot().data).toBeNull()
  expect(sendPokerAction).toHaveBeenCalledOnce()
})

test('odłączenie widoku ignoruje spóźnione odpowiedzi i umożliwia ponowny odczyt', async () => {
  let resolve!: (value: PokerView) => void
  vi.mocked(loadPoker).mockReturnValueOnce(new Promise(done => { resolve = done }))
  const controller = createPokerController()
  const old = controller.load()
  controller.disconnect()
  await controller.load()
  resolve({ ...state, revision: 123 })
  await old
  expect(controller.getSnapshot().data?.revision).toBe(0)
})

test('timeout nie powtarza żądania, wymaga odświeżenia', async () => {
  vi.useFakeTimers()
  const controller = createPokerController()
  await controller.load()
  vi.mocked(sendPokerAction).mockImplementation((_state, _action, signal) => new Promise((_resolve, reject) => {
    signal.addEventListener('abort', () => reject(new Error('aborted')))
  }))
  const pending = controller.act('start')
  await vi.advanceTimersByTimeAsync(12000)
  await pending
  expect(controller.getSnapshot().error).toContain('Akcja mogła zostać wykonana')
  expect(sendPokerAction).toHaveBeenCalledOnce()
})
