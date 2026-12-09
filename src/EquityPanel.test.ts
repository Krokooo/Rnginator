import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import { isValidElement } from 'react'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import EquityPanel from './EquityPanel'
import type { EquityEstimate } from './pokerEquity'
import type { EquityWorkerReply } from './pokerEquity.worker'

const harness = vi.hoisted(() => ({
  state: { status: 'idle' } as { status: string; result?: EquityEstimate; message?: string },
  ref: { current: null as Worker | null },
  cleanup: undefined as undefined | (() => void),
}))

vi.mock('react', async (importOriginal) => {
  const original = await importOriginal<typeof import('react')>()
  return {
    ...original,
    useState: () => [harness.state, (state: typeof harness.state) => { harness.state = state }],
    useRef: () => harness.ref,
    useEffect: (effect: () => (() => void)) => { harness.cleanup = effect() },
  }
})

class FakeWorker {
  static instances: FakeWorker[] = []
  onmessage: ((event: MessageEvent<EquityWorkerReply>) => void) | null = null
  onerror: ((event: ErrorEvent) => void) | null = null
  onmessageerror: (() => void) | null = null
  postMessage = vi.fn()
  terminate = vi.fn()
  constructor() { FakeWorker.instances.push(this) }
}

const props = {
  playerHand: [{ rank: 'A', suit: 'hearts' }, { rank: 'K', suit: 'hearts' }],
  communityCards: [{ rank: '10', suit: 'hearts' }, { rank: 'J', suit: 'hearts' }, { rank: 'Q', suit: 'hearts' }],
  potOdds: { callCost: 20, currentPot: 40, potAfterCall: 60, minimumEquity: 1 / 3 },
} satisfies Parameters<typeof EquityPanel>[0]

const result: EquityEstimate = {
  trials: 2000, wins: 2000, ties: 0, losses: 0,
  winProbability: 1, tieProbability: 0, lossProbability: 0, equity: 1,
}

type ButtonProps = { children?: ReactNode; onClick?: () => void; disabled?: boolean }
function findButton(node: ReactNode): ReactElement<ButtonProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButton(child)
      if (found) return found
    }
  } else if (isValidElement<ButtonProps>(node)) {
    if (node.type === 'button') return node
    return findButton(node.props.children)
  }
}
function button() {
  const node = findButton(EquityPanel(props))
  if (!node) throw new Error('Brak przycisku')
  return node
}
function reply(worker: FakeWorker, data: EquityWorkerReply) {
  worker.onmessage?.({ data } as MessageEvent<EquityWorkerReply>)
}

beforeEach(() => {
  harness.state = { status: 'idle' }
  harness.ref.current = null
  harness.cleanup = undefined
  FakeWorker.instances = []
  vi.stubGlobal('Worker', FakeWorker)
})
afterEach(() => {
  harness.cleanup?.()
  vi.unstubAllGlobals()
})

describe('panel equity i cykl życia Workera', () => {
  test('wysyła tylko znane karty i blokuje wielokrotne uruchomienie', () => {
    button().props.onClick?.()
    expect(harness.state.status).toBe('loading')
    expect(button().props.disabled).toBe(true)
    button().props.onClick?.()
    expect(FakeWorker.instances).toHaveLength(1)
    expect(FakeWorker.instances[0].postMessage).toHaveBeenCalledWith({
      playerHand: props.playerHand, communityCards: props.communityCards, trials: 2000,
    })
  })

  test('wyświetla wynik, rozdziela equity i prawdopodobieństwa oraz porównuje próg', () => {
    button().props.onClick?.()
    const worker = FakeWorker.instances[0]
    reply(worker, { ok: true, result })
    expect(worker.terminate).toHaveBeenCalledOnce()
    expect(harness.ref.current).toBeNull()
    const html = renderToStaticMarkup(EquityPanel(props))
    expect(html).toContain('100%')
    expect(html).toContain('33,3%')
    expect(html).toContain('66,7 p.p.')
    expect(html).toContain('EV Call w modelu: <strong>+40</strong>')
    expect(html).toContain('2000')
    expect(button().props.disabled).toBe(false)
  })

  test('po usunięciu panelu zatrzymuje Worker i ignoruje jego odpowiedź', () => {
    button().props.onClick?.()
    const worker = FakeWorker.instances[0]
    const before = harness.state
    harness.cleanup?.()
    expect(worker.terminate).toHaveBeenCalledOnce()
    expect(harness.ref.current).toBeNull()
    reply(worker, { ok: true, result })
    expect(harness.state).toBe(before)
  })

  test('ignoruje powtórzoną odpowiedź starego Workera przy ponownym obliczaniu', () => {
    button().props.onClick?.()
    const old = FakeWorker.instances[0]
    reply(old, { ok: true, result })
    button().props.onClick?.()
    const current = FakeWorker.instances[1]
    reply(old, { ok: false, error: 'Stary błąd' })
    expect(harness.state.status).toBe('loading')
    reply(current, { ok: true, result: { ...result, equity: 0.5 } })
    expect(harness.state.result?.equity).toBe(0.5)
  })

  test.each(['calculation', 'runtime', 'message'])('obsługuje błąd %s i umożliwia ponowienie', kind => {
    button().props.onClick?.()
    const worker = FakeWorker.instances[0]
    if (kind === 'calculation') reply(worker, { ok: false, error: 'Błąd obliczeń' })
    if (kind === 'runtime') worker.onerror?.({ preventDefault: vi.fn() } as unknown as ErrorEvent)
    if (kind === 'message') worker.onmessageerror?.()
    expect(harness.state.status).toBe('error')
    expect(worker.terminate).toHaveBeenCalledOnce()
    expect(button().props.disabled).toBe(false)
    button().props.onClick?.()
    expect(FakeWorker.instances).toHaveLength(2)
  })

  test('obsługuje brak możliwości utworzenia Workera', () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('Worker niedostępny') } })
    button().props.onClick?.()
    expect(harness.state.status).toBe('error')
    expect(harness.ref.current).toBeNull()
    expect(button().props.disabled).toBe(false)
  })

  test('Worker przekazuje wynik oraz błąd API', async () => {
    const api = await import('./pokerApi')
    const estimate = vi.spyOn(api, 'estimateEquityOnServer').mockResolvedValueOnce({ ...result, trials: 2, wins: 2 }).mockRejectedValueOnce(new Error('Błędne dane'))
    const scope = {
      onmessage: null as null | ((event: MessageEvent) => void),
      postMessage: vi.fn(),
    }
    vi.stubGlobal('self', scope)
    await import('./pokerEquity.worker')
    await scope.onmessage?.({
      data: { playerHand: props.playerHand, communityCards: [...props.communityCards, { rank: '2', suit: 'clubs' }, { rank: '3', suit: 'diamonds' }], trials: 2 },
    } as MessageEvent)
    expect(scope.postMessage).toHaveBeenLastCalledWith({
      ok: true,
      result: { ...result, trials: 2, wins: 2 },
    })
    await scope.onmessage?.({ data: { playerHand: [], communityCards: [], trials: 2 } } as MessageEvent)
    expect(scope.postMessage).toHaveBeenLastCalledWith({ ok: false, error: expect.any(String) })
    expect(estimate).toHaveBeenCalledTimes(2)
    estimate.mockRestore()
  })
})

test('EV aktualizuje się przy zmianie kosztu Call i znika bez decyzji Call', () => {
  harness.state = { status: 'success', result: { ...result, equity: 0.25 } }
  expect(renderToStaticMarkup(EquityPanel(props))).toContain('EV Call w modelu: <strong>-5</strong>')
  const changed = { ...props, potOdds: { callCost: 20, currentPot: 100, potAfterCall: 120, minimumEquity: 1 / 6 } }
  expect(renderToStaticMarkup(EquityPanel(changed))).toContain('EV Call w modelu: <strong>+10</strong>')
  expect(renderToStaticMarkup(EquityPanel({ ...props, potOdds: undefined }))).not.toContain('EV Call w modelu')
  expect(FakeWorker.instances).toHaveLength(0)
})

test('pokazuje niepewność i nierozstrzygnięty próg Call', () => {
  harness.state = { status: 'success', result: { ...result, equity: 1 / 3 } }
  const html = renderToStaticMarkup(EquityPanel(props))
  expect(html).toContain('Przedział ufności equity 95%')
  expect(html).toContain('symulacja nie rozstrzyga znaku EV')
})
