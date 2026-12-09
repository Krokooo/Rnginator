import { expect, test } from 'vitest'
import type { Card } from './blackjack'
import { canDoubleBlackjack, canHitBlackjack, canSplitBlackjack, createBlackjackSession, doubleBlackjack, hitBlackjack, splitBlackjack, standBlackjack, startBlackjackRound } from './blackjackSession'

const card = (rank: Card['rank'], suit: Card['suit'] = 'clubs'): Card => ({ rank, suit })
const deal = (p1: Card['rank'], p2: Card['rank'], d1: Card['rank'], d2: Card['rank'], ...rest: Card['rank'][]) =>
  [card(p1), card(d1, 'diamonds'), card(p2, 'hearts'), card(d2, 'spades'), ...rest.map(rank => card(rank))]

test('Split rozdziela parę, pobiera jedną dodatkową stawkę i nie zmienia wejścia', () => {
  const initial = startBlackjackRound(createBlackjackSession(), deal('8', '8', '10', '8', 'K', '2', '9'))
  const before = structuredClone(initial)
  const next = splitBlackjack(initial)
  expect(next.balance).toBe(980)
  expect(next.game?.hands.map(hand => hand.cards.map(c => c.rank))).toEqual([['8', 'K'], ['8', '2']])
  expect(next.game?.hands.every(hand => hand.bet === 10 && hand.fromSplit)).toBe(true)
  expect(next.game?.remainingDeck).toEqual([card('9')])
  expect(next.game?.activeHandIndex).toBe(0)
  expect(initial).toEqual(before)
  expect(splitBlackjack(initial)).toEqual(next)
  expect(canSplitBlackjack(next)).toBe(false)
  expect(splitBlackjack(next)).toBe(next)
})

test('gra rękami po kolei, krupier raz, osobny remis i wygrana dają poprawne saldo', () => {
  let session = splitBlackjack(startBlackjackRound(createBlackjackSession(), deal('8', '8', '9', '6', '10', '2', 'K', '3', '4')))
  session = standBlackjack(session)
  expect(session.game?.activeHandIndex).toBe(1)
  expect(session.game?.dealerHand).toHaveLength(2)
  expect(session.balance).toBe(980)
  session = hitBlackjack(session) // druga ręka 20
  session = standBlackjack(session) // krupier 18
  expect(session.balance).toBe(1010)
  expect(session.game?.dealerHand).toHaveLength(3)
  expect(session.game?.remainingDeck).toEqual([card('4')])
  expect(session.game?.hands.map(hand => hand.result)).toEqual(['draw', 'win'])
  expect(session.game?.hands.map(hand => hand.netProfit)).toEqual([0, 10])
  expect(session.game?.netProfit).toBe(10)
  expect(standBlackjack(session)).toBe(session)
  expect(doubleBlackjack(session)).toBe(session)
  expect(splitBlackjack(session)).toBe(session)
})

test('Double Down po Splicie dotyczy tylko aktywnej ręki', () => {
  let session = splitBlackjack(startBlackjackRound(createBlackjackSession(), deal('8', '8', '10', '8', '10', '2', 'K')))
  session = standBlackjack(session)
  expect(canDoubleBlackjack(session)).toBe(true)
  session = doubleBlackjack(session)
  expect(session.game?.hands.map(hand => hand.bet)).toEqual([10, 20])
  expect(session.game?.hands.map(hand => hand.cards.length)).toEqual([2, 3])
  expect(session.balance).toBe(1020)
  expect(session.game?.netProfit).toBe(20)
})

test('asom rozdaje tylko po jednej karcie, 21 po podziale płaci 1:1', () => {
  const session = splitBlackjack(startBlackjackRound(createBlackjackSession(), deal('A', 'A', '10', '8', 'K', '9', '4')))
  expect(session.game?.roundFinished).toBe(true)
  expect(session.game?.hands.map(hand => hand.netProfit)).toEqual([10, 10])
  expect(session.balance).toBe(1020)
  expect(session.game?.remainingDeck).toEqual([card('4')])
  expect(canHitBlackjack(session)).toBe(false)
  expect(canDoubleBlackjack(session)).toBe(false)
})

test('rękę z 21 po podziale pomija automatycznie', () => {
  const session = splitBlackjack(startBlackjackRound(createBlackjackSession(), deal('K', 'K', '10', '8', 'A', '2')))
  expect(session.game?.hands[0].finished).toBe(true)
  expect(session.game?.activeHandIndex).toBe(1)
  const next = standBlackjack(session)
  expect(next.balance).toBe(1000) // wygrana +10 i przegrana -10
  expect(next.game?.hands.map(hand => hand.result)).toEqual(['win', 'loss'])
})

test('dwie przegrane przez przekroczenie 21 kończą rundę bez tury krupiera', () => {
  let session = splitBlackjack(startBlackjackRound(createBlackjackSession(), deal('8', '8', '9', '6', 'K', 'Q', '10', 'J', '2')))
  session = hitBlackjack(session)
  expect(session.game?.activeHandIndex).toBe(1)
  expect(session.game?.roundFinished).toBe(false)
  session = hitBlackjack(session)
  expect(session.balance).toBe(980)
  expect(session.game?.dealerHand).toHaveLength(2)
  expect(session.game?.remainingDeck).toEqual([card('2')])
  expect(session.game?.hands.map(hand => hand.result)).toEqual(['loss', 'loss'])
})

test('brak salda, niezgodne rangi, dobrana karta i zbyt krótka talia blokują Split', () => {
  const cases = [
    createBlackjackSession(),
    startBlackjackRound({ balance: 19, game: null }, deal('8', '8', '10', '7', '2', '3')),
    startBlackjackRound(createBlackjackSession(), deal('K', 'Q', '10', '7', '2', '3')),
    startBlackjackRound(createBlackjackSession(), deal('8', '8', '10', '7', '2')),
    hitBlackjack(startBlackjackRound(createBlackjackSession(), deal('8', '8', '10', '7', '2', '3', '4'))),
  ]
  for (const session of cases) {
    expect(canSplitBlackjack(session)).toBe(false)
    expect(splitBlackjack(session)).toBe(session)
  }
})

test('dokładne saldo wystarcza na Split, ale nie na kolejne podwojenie', () => {
  const session = splitBlackjack(startBlackjackRound({ balance: 20, game: null }, deal('8', '8', '10', '7', '2', '3', '4')))
  expect(session.balance).toBe(0)
  expect(canDoubleBlackjack(session)).toBe(false)
  expect(session.game?.hands).toHaveLength(2)
})

test('po 21 dobranym na pierwszej ręce przechodzi do drugiej', () => {
  let session = splitBlackjack(startBlackjackRound(createBlackjackSession(), deal('8', '8', '10', '7', '3', '2', 'K')))
  session = hitBlackjack(session)
  expect(session.game?.activeHandIndex).toBe(1)
  expect(session.game?.hands[0].finished).toBe(true)
  expect(session.game?.dealerHand).toHaveLength(2)
})
