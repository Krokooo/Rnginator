import { expect, test } from 'vitest'
import type { Card } from './blackjack'
import { canDoubleBlackjack, canStartBlackjackRound, createBlackjackSession, doubleBlackjack, hitBlackjack, standBlackjack, startBlackjackRound } from './blackjackSession'
import type { BlackjackSession } from './blackjackSession'

const card = (rank: Card['rank'], suit: Card['suit'] = 'clubs'): Card => ({ rank, suit })
// Kolejność początkowa: gracz, krupier, gracz, krupier, dalsze karty.
const deal = (p1: Card['rank'], p2: Card['rank'], d1: Card['rank'], d2: Card['rank'], ...rest: Card['rank'][]) =>
  [card(p1), card(d1, 'diamonds'), card(p2, 'hearts'), card(d2, 'spades'), ...rest.map(rank => card(rank))]

test('pobiera stawkę i blokuje nowe rozdanie podczas gry', () => {
  const session = createBlackjackSession()
  const next = startBlackjackRound(session, deal('5', '6', '10', '7', 'K'))
  expect(next.balance).toBe(990)
  expect(next.game?.hands[0].bet).toBe(10)
  expect(canStartBlackjackRound(next)).toBe(false)
  expect(startBlackjackRound(next, [])).toBe(next)
  expect(session).toEqual({ balance: 1000, game: null })
})

test.each([
  ['K', 1020], ['8', 1000], ['5', 980],
] as const)('Double Down z kartą %s rozlicza wygraną, remis lub przegraną', (rank, balance) => {
  const initial = startBlackjackRound(createBlackjackSession(), deal('4', '6', '10', '8', rank, '2'))
  const before = structuredClone(initial)
  const next = doubleBlackjack(initial)
  expect(next.balance).toBe(balance)
  expect(next.game).toMatchObject({ hands: [{ bet: 20, doubled: true }], roundFinished: true, netProfit: balance - 1000 })
  expect(next.game?.hands[0].cards).toHaveLength(3)
  expect(next.game?.remainingDeck).toHaveLength(1)
  expect(initial).toEqual(before)
  expect(doubleBlackjack(initial)).toEqual(next)
  expect(doubleBlackjack(next)).toBe(next)
  expect(standBlackjack(next)).toBe(next)
  expect(hitBlackjack(next)).toBe(next)
})

test('podwojenie pobiera tylko jedną kartę gracza, potem krupier dobiera do 17', () => {
  const initial = startBlackjackRound(createBlackjackSession(), deal('5', '6', '9', '6', 'K', '2', '3'))
  const next = doubleBlackjack(initial)
  expect(next.balance).toBe(1020)
  expect(next.game?.dealerHand).toHaveLength(3)
  expect(next.game?.remainingDeck).toEqual([card('3')])
  expect(next.game?.hands[0].cards).toHaveLength(3)
})

test('przekroczenie 21 po podwojeniu kończy grę bez dobierania przez krupiera', () => {
  const initial = startBlackjackRound(createBlackjackSession(), deal('10', '9', '9', '6', 'K', '2'))
  const next = doubleBlackjack(initial)
  expect(next.balance).toBe(980)
  expect(next.game?.dealerHand).toHaveLength(2)
  expect(next.game?.remainingDeck).toEqual([card('2')])
})

test('podwojenie miękkiej ręki poprawnie przelicza asa', () => {
  const next = doubleBlackjack(startBlackjackRound(createBlackjackSession(), deal('A', '6', '10', '7', '9')))
  expect(next.balance).toBe(980) // A + 6 + 9 = 16
  expect(next.game?.roundFinished).toBe(true)
})

test('brak środków, brak kart i wcześniejsze dobieranie blokują podwojenie', () => {
  const short = startBlackjackRound({ balance: 15, game: null }, deal('5', '6', '10', '7', '2'))
  const empty = startBlackjackRound(createBlackjackSession(), deal('5', '6', '10', '7'))
  const hit = hitBlackjack(startBlackjackRound(createBlackjackSession(), deal('5', '6', '10', '7', '2', '3')))
  for (const session of [short, empty, hit, createBlackjackSession()]) {
    expect(canDoubleBlackjack(session)).toBe(false)
    expect(doubleBlackjack(session)).toBe(session)
  }
})

test('dokładne saldo pozwala podwoić, brak stawki uniemożliwia start', () => {
  const next = doubleBlackjack(startBlackjackRound({ balance: 20, game: null }, deal('5', '6', '10', '7', 'K')))
  expect(next.balance).toBe(40)
  const broke: BlackjackSession = { balance: 9, game: null }
  expect(canStartBlackjackRound(broke)).toBe(false)
  expect(startBlackjackRound(broke, [])).toBe(broke)
})

test.each([
  ['A', 'K', '10', '8', 1015],
  ['10', '8', 'A', 'K', 990],
  ['A', 'K', 'A', 'K', 1000],
] as const)('naturalne blackjacki rozlicza od razu: %s %s / %s %s', (p1, p2, d1, d2, balance) => {
  const next = startBlackjackRound(createBlackjackSession(), deal(p1, p2, d1, d2))
  expect(next.balance).toBe(balance)
  expect(next.game?.roundFinished).toBe(true)
  expect(canDoubleBlackjack(next)).toBe(false)
  expect(standBlackjack(next)).toBe(next)
})

test('zwykłe pas i przekroczenie punktów rozliczają pojedynczą stawkę', () => {
  const win = standBlackjack(startBlackjackRound(createBlackjackSession(), deal('10', '9', '10', '8')))
  const loss = hitBlackjack(startBlackjackRound(createBlackjackSession(), deal('10', '9', '10', '8', 'K')))
  expect(win.balance).toBe(1010)
  expect(loss.balance).toBe(990)
  expect(hitBlackjack(loss)).toBe(loss)
  expect(canStartBlackjackRound(loss)).toBe(true)
})
