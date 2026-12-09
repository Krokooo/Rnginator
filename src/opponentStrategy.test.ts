import { describe, expect, test } from 'vitest'
import type { Card } from './blackjack'
import { chooseOpponentAction } from './opponentStrategy'
import type { OpponentDecisionInput } from './opponentStrategy'

function cards(text: string): Card[] {
  if (text === '') return []
  const suits: Record<string, Card['suit']> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }
  return text.split(' ').map(code => ({
    rank: code.slice(0, -1) as Card['rank'],
    suit: suits[code.slice(-1)],
  }))
}

function situation(hand: string, board = '', amountToCall = 0): OpponentDecisionInput {
  return {
    opponentHand: cards(hand),
    communityCards: cards(board),
    opponentChips: 990,
    playerChips: 990,
    amountToCall,
    betAmount: 20,
  }
}

describe('strategia przeciwnika', () => {
  test.each([
    { hand: '7s 7h', free: 'bet', facing: 'call' },
    { hand: 'As 3h', free: 'check', facing: 'call' },
    { hand: 'Ks 8h', free: 'check', facing: 'call' },
    { hand: 'Qs Jh', free: 'check', facing: 'call' },
    { hand: '7s 2h', free: 'check', facing: 'call' },
  ])('preflop: $hand', ({ hand, free, facing }) => {
    expect(chooseOpponentAction(situation(hand))).toBe(free)
    expect(chooseOpponentAction(situation(hand, '', 20))).toBe(facing)
  })

  test.each([
    { name: 'wysoka karta na flopie', hand: 'As Jh', board: '2c 6d 9s', free: 'check', facing: 'fold' },
    { name: 'para na flopie', hand: 'As Jh', board: 'Ac 6d 9s', free: 'check', facing: 'call' },
    { name: 'dwie pary na flopie', hand: 'As Jh', board: 'Ac Jd 9s', free: 'bet', facing: 'call' },
    { name: 'trójka na flopie', hand: '9s 9h', board: '9c 6d As', free: 'bet', facing: 'call' },
    { name: 'strit ukończony szóstą kartą na turnie', hand: '2s 3h', board: '4c 5d Ks 6h', free: 'bet', facing: 'call' },
    { name: 'para na turnie', hand: 'As Jh', board: 'Ac 6d 9s 2h', free: 'check', facing: 'call' },
    { name: 'kolor ukończony na riverze', hand: '2h 4h', board: '6h 8h Ks Qd Ah', free: 'bet', facing: 'call' },
    { name: 'para wyłącznie na stole', hand: '2s 4h', board: 'Ac Ad 8s 10h Qc', free: 'check', facing: 'call' },
    { name: 'poker królewski wyłącznie na stole', hand: '2s 4c', board: '10h Jh Qh Kh Ah', free: 'bet', facing: 'call' },
  ])('$name', ({ hand, board, free, facing }) => {
    expect(chooseOpponentAction(situation(hand, board))).toBe(free)
    expect(chooseOpponentAction(situation(hand, board, 20))).toBe(facing)
  })

  test.each(['opponentChips', 'playerChips'] as const)('nie otwiera zakładu przy zbyt małym saldzie: %s', (side) => {
    expect(chooseOpponentAction({ ...situation('As Ah'), [side]: 19 })).toBe('check')
    expect(chooseOpponentAction({ ...situation('As Ah'), [side]: 20 })).toBe('bet')
  })

  test('Call używa kwoty do wyrównania, także gdy gracz wpłacił już wszystkie żetony', () => {
    const input = { ...situation('As Ah', '', 40), playerChips: 0, opponentChips: 40 }
    expect(chooseOpponentAction(input)).toBe('call')
    expect(chooseOpponentAction({ ...input, opponentChips: 39 })).toBe('fold')
  })

  test('przy zerowym saldzie czeka bez zakładu i pasuje wobec zakładu', () => {
    expect(chooseOpponentAction({ ...situation('As Ah'), opponentChips: 0 })).toBe('check')
    expect(chooseOpponentAction({ ...situation('As Ah', '', 20), opponentChips: 0 })).toBe('fold')
  })

  test('nie mutuje danych, a identyczna sytuacja daje identyczną decyzję', () => {
    const input = situation('2s 3h', '4c 5d Ks 6h')
    const original = structuredClone(input)
    input.opponentHand.forEach(Object.freeze)
    input.communityCards.forEach(Object.freeze)
    Object.freeze(input.opponentHand)
    Object.freeze(input.communityCards)
    Object.freeze(input)
    expect(chooseOpponentAction(input)).toBe('bet')
    expect(chooseOpponentAction(input)).toBe(chooseOpponentAction(original))
    expect(input).toEqual(original)
    expect(chooseOpponentAction({
      ...original,
      opponentHand: [...original.opponentHand].reverse(),
      communityCards: [...original.communityCards].reverse(),
    })).toBe('bet')
  })

  test.each(['2c', '2c 3d', '2c 3d 4h 5s 6c 7d'])('odrzuca niepoprawną liczbę kart wspólnych: %s', board => {
    expect(() => chooseOpponentAction(situation('As Kh', board))).toThrow('0, 3, 4 lub 5')
  })

  test('odrzuca niepoprawną rękę i powtórzone karty', () => {
    expect(() => chooseOpponentAction(situation('As'))).toThrow('2 kart')
    expect(() => chooseOpponentAction(situation('As As'))).toThrow('powtarzać')
    expect(() => chooseOpponentAction(situation('As Kh', 'As 2c 3d'))).toThrow('powtarzać')
  })

  test.each([
    { amountToCall: -1 }, { amountToCall: 0.5 }, { opponentChips: -1 },
    { playerChips: Number.NaN }, { betAmount: 0 }, { betAmount: Infinity },
  ])('odrzuca niepoprawne kwoty: %j', change => {
    expect(() => chooseOpponentAction({ ...situation('As Ah'), ...change })).toThrow('liczbami całkowitymi')
  })
})
