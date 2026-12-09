import { clearCaseExperiments } from './caseLibraryApi'
vi.mock('./caseLibraryApi', () => ({ clearCaseExperiments: vi.fn().mockResolvedValue(undefined) }))
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { isValidElement } from 'react'
import type { ReactNode, ReactElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import CaseSimulationPanel from './CaseSimulationPanel'
import type { SimulationState } from './CaseSimulationPanel'
import type { SimulationReply } from './caseSimulation.worker'
import { createCaseSession, serializeCaseSession } from './caseStorage'
import { simulationHistoryKey, loadSimulationHistory } from './simulationHistory'
import type { SimulationHistory } from './simulationHistory'

const harness = vi.hoisted(() => ({ history: { runs: [], error: false } as SimulationHistory, state: { status: 'idle' } as SimulationState, ref: { current: null as Worker | null }, cleanup: undefined as undefined | (() => void) }))
vi.mock('react', async original => ({
  ...await original<typeof import('react')>(),
  useState: (initial: unknown) => typeof initial === 'function'
    ? [harness.history, (next: SimulationHistory) => { harness.history = next }]
    : [harness.state, (next: SimulationState) => { harness.state = next }],
  useRef: () => harness.ref,
  useEffect: (effect: () => (() => void)) => { harness.cleanup = effect() },
}))
class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((event: MessageEvent<SimulationReply>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: (() => void) | null = null
  terminate = vi.fn()
  postMessage = vi.fn()
  constructor() { FakeWorker.instances.push(this) }
}
type Props = { children?: ReactNode; onClick?: () => void; disabled?: boolean }
function find(node: ReactNode, label: string): ReactElement<Props> | undefined {
  if (Array.isArray(node)) return node.map(child => find(child,label)).find(Boolean)
  if (isValidElement<Props>(node)) {
    if (node.type === 'button' && node.props.children === label) return node
    return find(node.props.children,label)
  }
}
const button = (label: string) => find(CaseSimulationPanel(), label)!
const runLabel = 'Symuluj ' + (1000).toLocaleString('pl-PL') + ' skrzynek'
const result = { trials: 1000, durationMs: 25, counts: { common: 600, rare: 250, 'very-rare': 100, epic: 40, legendary: 10 } }
function reply(worker: FakeWorker) { worker.onmessage?.({ data: { ok: true, result } } as MessageEvent<SimulationReply>) }
beforeEach(() => { harness.history = { runs: [], error: false }; harness.state = { status: 'idle' }; harness.ref.current = null; FakeWorker.instances = []; vi.stubGlobal('Worker',FakeWorker); vi.stubGlobal('window', { localStorage: { setItem: vi.fn(), removeItem: vi.fn(), getItem: () => null } }) })
afterEach(() => { harness.cleanup?.(); vi.unstubAllGlobals() })
test('uruchamia tylko jeden worker i nie przekazuje danych sesji', async () => {
  const session = serializeCaseSession(createCaseSession())
  const setItem = vi.fn()
  vi.stubGlobal('window', { localStorage: { setItem, getItem: () => session } })
  button(runLabel).props.onClick!()
  button(runLabel).props.onClick!()
  expect(FakeWorker.instances).toHaveLength(1)
  expect(FakeWorker.instances[0].postMessage).toHaveBeenCalledWith({ trials: 1000 })
  expect(button(runLabel).props.disabled).toBe(true)
  reply(FakeWorker.instances[0])
  expect(setItem).toHaveBeenCalledOnce()
  expect(setItem.mock.calls[0][0]).toBe(simulationHistoryKey)
  expect(FakeWorker.instances[0].terminate).toHaveBeenCalledOnce()
  const html = renderToStaticMarkup(CaseSimulationPanel())
  expect(html).toContain('skrzynki-symulacja-1000.csv')
  const csv = decodeURIComponent(html.match(/href="data:text\/csv;charset=utf-8,([^"]+)"/)![1])
  expect(csv).toContain('1000;25;40000;common;600;600;60;60;0')
  expect(harness.history.runs).toHaveLength(1)
  reply(FakeWorker.instances[0])
  expect(harness.history.runs).toHaveLength(1)
})
test('anuluje pracę i ignoruje spóźniony wynik, także po rozpoczęciu nowej', async () => {
  button(runLabel).props.onClick!()
  const old = FakeWorker.instances[0]
  button('Anuluj symulację').props.onClick!()
  expect(old.terminate).toHaveBeenCalledOnce()
  reply(old)
  expect(harness.state.status).toBe('cancelled')
  expect(harness.history.runs).toHaveLength(0)
  button(runLabel).props.onClick!()
  reply(old)
  expect(harness.state.status).toBe('loading')
  reply(FakeWorker.instances[1])
  expect(harness.state.status).toBe('success')
})
test('opuszczenie widoku kończy obliczenia i ignoruje odpowiedź', async () => {
  button(runLabel).props.onClick!()
  const worker = FakeWorker.instances[0]
  harness.cleanup?.()
  const before = harness.state
  reply(worker)
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(harness.state).toBe(before)
  expect(harness.history.runs).toHaveLength(0)
})
test.each(['reply','runtime','message'])('obsługuje błąd %s i pozwala ponowić', kind => {
  button(runLabel).props.onClick!()
  const worker = FakeWorker.instances[0]
  if (kind === 'reply') worker.onmessage?.({ data: { ok: false, error: 'Błąd' } } as MessageEvent<SimulationReply>)
  if (kind === 'runtime') worker.onerror?.({ preventDefault: vi.fn() } as unknown as ErrorEvent)
  if (kind === 'message') worker.onmessageerror?.()
  expect(harness.state.status).toBe('error')
  button(runLabel).props.onClick!()
  expect(FakeWorker.instances).toHaveLength(2)
})
test('obsługuje brak obsługi Workera', async () => {
  vi.stubGlobal('Worker', class { constructor() { throw new Error('Unavailable') } })
  button(runLabel).props.onClick!()
  expect(harness.state.status).toBe('error')
  expect(harness.ref.current).toBeNull()
})

test('odtwarza historię po powrocie, pozwala wybrać wynik i wyczyścić tylko historię', async () => {
  const memory = new Map<string, string>()
  memory.set('simulator.cases.v1', 'kolekcja')
  vi.stubGlobal('window', { localStorage: {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => memory.set(key, value),
    removeItem: (key: string) => memory.delete(key),
  } })
  button(runLabel).props.onClick!()
  reply(FakeWorker.instances[0])
  harness.state = { status: 'idle' }
  harness.history = loadSimulationHistory()
  expect(harness.history.runs).toHaveLength(1)
  button('Pokaż wynik').props.onClick!()
  expect(harness.state.status).toBe('success')
  expect(renderToStaticMarkup(CaseSimulationPanel())).toContain('Czas obliczeń: 25 ms')
  await button('Wyczyść historię symulacji').props.onClick!()
  expect(harness.history.runs).toHaveLength(0)
  expect(memory.has(simulationHistoryKey)).toBe(false)
  expect(memory.get('simulator.cases.v1')).toBe('kolekcja')
})

test('błąd zapisu zachowuje wynik do eksportu, błąd usuwania zachowuje historię', async () => {
  vi.stubGlobal('window', { localStorage: {
    setItem: () => { throw new Error('quota') },
    removeItem: () => { throw new Error('blocked') },
  } })
  button(runLabel).props.onClick!()
  reply(FakeWorker.instances[0])
  expect(harness.history.error).toBe(true)
  expect(harness.history.runs).toHaveLength(1)
  expect(renderToStaticMarkup(CaseSimulationPanel())).toContain('Eksportuj historię CSV')
  await button('Wyczyść historię symulacji').props.onClick!()
  expect(clearCaseExperiments).toHaveBeenCalled()
  expect(harness.history.runs).toHaveLength(0)
})
test('worker przekazuje wynik i błąd API', async () => {
  const api = await import('./casesApi')
  const calculate = vi.spyOn(api, 'simulateCasesOnServer')
  calculate.mockResolvedValueOnce({ trials: 1000, durationMs: 1, model: 'weighted-cards-python-v1', counts: { common: 1000, rare: 0, 'very-rare': 0, epic: 0, legendary: 0 } })
  calculate.mockRejectedValueOnce(new Error('Błędne wejście'))
  const scope = { onmessage: null as null | ((event: MessageEvent<{ trials: number }>) => void), postMessage: vi.fn() }
  vi.stubGlobal('self', scope)
  await import('./caseSimulation.worker')
  await scope.onmessage!({ data: { trials: 1000 } } as MessageEvent<{ trials: number }>)
  const reply = scope.postMessage.mock.calls[0][0] as SimulationReply
  expect(reply.ok).toBe(true)
  if (reply.ok) expect(Object.values(reply.result.counts).reduce((a,b) => a+b,0)).toBe(1000)
  await scope.onmessage!({ data: { trials: -1 } } as MessageEvent<{ trials: number }>)
  expect(scope.postMessage.mock.calls[1][0]).toEqual({ ok: false, error: 'Błędne wejście' })
  expect(calculate).toHaveBeenCalledWith(1000, expect.any(AbortSignal))
  calculate.mockRestore()
})

test('seria wykonuje 10 osobnych eksperymentów w jednym workerze bez utraty historii', async () => {
  const label = 'Uruchom 10 × ' + (1000).toLocaleString('pl-PL') + ' prób'
  button(label).props.onClick!()
  const worker = FakeWorker.instances[0]
  expect(button(label).props.disabled).toBe(true)
  for (let i = 0; i < 10; i++) {
    expect(worker.postMessage).toHaveBeenCalledTimes(i + 1)
    reply(worker)
    expect(harness.history.runs).toHaveLength(i + 1)
    if (i < 9) expect(harness.state).toMatchObject({ status: 'loading', repetitions: 10, completed: i + 1 })
  }
  expect(FakeWorker.instances).toHaveLength(1)
  expect(worker.postMessage).toHaveBeenCalledTimes(10)
  expect(worker.terminate).toHaveBeenCalledOnce()
  expect(harness.state).toMatchObject({ status: 'success', completed: 10 })
  expect(new Set(harness.history.runs.map(run => run.id)).size).toBe(10)
  expect(harness.history.runs.every(run => run.trials === 1000)).toBe(true)
  reply(worker)
  expect(harness.history.runs).toHaveLength(10)
})

test.each(['cancel', 'unmount', 'error'])('przerwanie serii %s zachowuje ukończone wyniki i ignoruje spóźnione', action => {
  button('Uruchom 10 × ' + (1000).toLocaleString('pl-PL') + ' prób').props.onClick!()
  const worker = FakeWorker.instances[0]
  reply(worker)
  reply(worker)
  if (action === 'cancel') button('Anuluj symulację').props.onClick!()
  if (action === 'unmount') harness.cleanup?.()
  if (action === 'error') worker.onerror?.({ preventDefault: vi.fn() } as unknown as ErrorEvent)
  reply(worker)
  expect(harness.history.runs).toHaveLength(2)
  expect(worker.postMessage).toHaveBeenCalledTimes(3)
  expect(worker.terminate).toHaveBeenCalledOnce()
})
