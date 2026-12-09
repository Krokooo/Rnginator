import { afterEach, expect, test, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import BlackjackGame from './BlackjackGame'
import type { BlackjackSnapshot } from './blackjackController'
import type { BlackjackView } from './blackjackApi'
const harness = vi.hoisted(() => ({ snapshot: { data: null, busy: true, error: null } as BlackjackSnapshot }))
vi.mock('./blackjackController', () => ({ createBlackjackController: () => ({
  getSnapshot: () => harness.snapshot, subscribe: () => () => {}, load: vi.fn(), disconnect: vi.fn(), act: vi.fn(),
}) }))
const state: BlackjackView = { sessionId: 'test', revision: 1, balance: 990, baseBet: 10, allowedActions: ['hit','stand','double'],
  game: { hands: [{ cards: [{ rank: '5', suit: 'clubs' }, { rank: '6', suit: 'hearts' }], score: 11, bet: 10, doubled: false, fromSplit: false, finished: false, result: null, netProfit: null }],
    activeHandIndex: 0, roundFinished: false, netProfit: null, dealerHand: [{ rank: '9', suit: 'diamonds' }, null], dealerScore: null, remainingCount: 48, totalBet: 10 } }
afterEach(() => { harness.snapshot = { data: null, busy: true, error: null } })
test('przed odczytem serwera blokuje rozdanie', () => {
  expect(renderToStaticMarkup(<BlackjackGame />)).toContain('disabled="">Nowe rozdanie')
})
test('wyświetla punktację i dostępne akcje z API oraz rewers dla null', () => {
  harness.snapshot = { data: state, busy: false, error: null }
  const html = renderToStaticMarkup(<BlackjackGame />)
  expect(html.replace(/<[^>]*>/g, '')).toContain('Punkty: 11')
  expect(html).toContain('Pozostało kart w talii: 48')
  expect(html).not.toContain('Punkty krupiera:')
  expect(html).toContain('disabled="">Rozdziel parę (Split)')
  expect(html).not.toContain('disabled="">Dobierz')
})
test('błąd synchronizacji blokuje akcje nawet gdy lokalnie są dostępne', () => {
  harness.snapshot = { data: state, busy: false, error: 'Odśwież' }
  const html = renderToStaticMarkup(<BlackjackGame />)
  expect(html).toContain('role="alert"')
  expect(html).toContain('disabled="">Dobierz')
})
