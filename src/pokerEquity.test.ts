import { describe, expect, test, vi } from 'vitest'
import { deck } from './blackjack'
import type { Card } from './blackjack'
import { estimateEquity, getEquityInterval } from './pokerEquity'

function cards(text: string): Card[] {
  if (text === '') return []
  const suits: Record<string, Card['suit']> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }
  return text.split(' ').map(code => ({
    rank: code.slice(0, -1) as Card['rank'],
    suit: suits[code.slice(-1)],
  }))
}

// Powtarzalny generator na potrzeby testów, nie generator kryptograficzny.
function seededRandom(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    return state / 4294967296
  }
}

describe('Monte Carlo equity', () => {
  test('poker królewski gracza zawsze wygrywa', () => {
    const result = estimateEquity({
      playerHand: cards('Ah Kh'), communityCards: cards('10h Jh Qh 2d 3d'), trials: 20,
    }, seededRandom(12))
    expect(result).toEqual({
      trials: 20, wins: 20, ties: 0, losses: 0,
      winProbability: 1, tieProbability: 0, lossProbability: 0, equity: 1,
    })
  })

  test('poker królewski na stole daje remis i equity 50%, a nie 100%', () => {
    const result = estimateEquity({
      playerHand: cards('2h 3h'), communityCards: cards('10s Js Qs Ks As'), trials: 20,
    }, seededRandom(42))
    expect(result).toMatchObject({ wins: 0, ties: 20, losses: 0, tieProbability: 1, equity: 0.5 })
  })

  test('zlicza przegrane wobec wylosowanego pokera', () => {
    // Generator 0 dobiera pierwsze dostępne karty: 2 trefl i 3 trefl.
    const result = estimateEquity({
      playerHand: cards('Ad Kd'), communityCards: cards('4c 5c 6c 7c 9h'), trials: 3,
    }, () => 0)
    expect(result).toMatchObject({ wins: 0, ties: 0, losses: 3, lossProbability: 1, equity: 0 })
  })

  test.each(['', '2c 7d 9h', '2c 7d 9h Js', '2c 7d 9h Js Qc'])('uzupełnia stół bez powtórzeń: %s', board => {
    const random = vi.fn(seededRandom(123))
    const result = estimateEquity({
      playerHand: cards('As Kh'), communityCards: cards(board), trials: 30,
    }, random)
    expect(random).toHaveBeenCalledTimes(30 * (7 - cards(board).length))
    expect(result.wins + result.ties + result.losses).toBe(30)
    expect(result.winProbability + result.tieProbability + result.lossProbability).toBeCloseTo(1)
    expect(result.equity).toBe((result.wins + result.ties / 2) / 30)
    expect(result.equity).toBeGreaterThanOrEqual(0)
    expect(result.equity).toBeLessThanOrEqual(1)
  })

  test('odtwarza wynik dla tego samego ziarna i nie mutuje kart ani talii', () => {
    const input = { playerHand: cards('As Ah'), communityCards: cards('2c 7d 9h'), trials: 30 }
    const original = structuredClone(input)
    const originalDeck = structuredClone(deck)
    input.playerHand.forEach(Object.freeze)
    input.communityCards.forEach(Object.freeze)
    Object.freeze(input.playerHand)
    Object.freeze(input.communityCards)
    Object.freeze(input)
    expect(estimateEquity(input, seededRandom(8))).toEqual(estimateEquity(input, seededRandom(8)))
    expect(input).toEqual(original)
    expect(deck).toEqual(originalDeck)
  })

  test('obsługuje skrajne poprawne wyniki generatora', () => {
    const input = { playerHand: cards('As Ah'), communityCards: [], trials: 1 }
    expect(estimateEquity(input, () => 0).trials).toBe(1)
    expect(estimateEquity(input, () => 1 - Number.EPSILON).trials).toBe(1)
  })

  test.each([0, -1, 1.5, 10001, Infinity, NaN])('odrzuca błędną liczbę prób: %s', trials => {
    expect(() => estimateEquity({ playerHand: cards('As Ah'), communityCards: [], trials })).toThrow('Liczba prób')
  })

  test.each([-0.1, 1, NaN, Infinity])('odrzuca błędny wynik generatora: %s', value => {
    expect(() => estimateEquity({
      playerHand: cards('As Ah'), communityCards: [], trials: 1,
    }, () => value)).toThrow('Generator losowy')
  })

  test.each(['2c', '2c 3d', '2c 3d 4h 5s 6c 7d'])('odrzuca błędną liczbę kart wspólnych: %s', board => {
    expect(() => estimateEquity({
      playerHand: cards('As Ah'), communityCards: cards(board), trials: 1,
    })).toThrow('0, 3, 4 lub 5')
  })

  test('odrzuca niepełną rękę, duplikaty i nieistniejące karty', () => {
    for (const hand of ['As', 'As As', 'As Kh Qd']) {
      expect(() => estimateEquity({ playerHand: cards(hand), communityCards: [], trials: 1 })).toThrow()
    }
    expect(() => estimateEquity({
      playerHand: cards('As Kh'), communityCards: cards('As 2c 3d'), trials: 1,
    })).toThrow('różnymi kartami')
    expect(() => estimateEquity({
      playerHand: cards('1s Kh'), communityCards: [], trials: 1,
    })).toThrow('standardowej talii')
  })
})

describe('niepewność equity', () => {
  test('dla 2000 prób ma konserwatywny margines około 3.04 p.p.', () => {
    const interval = getEquityInterval({ equity: 0.5, trials: 2000 })
    expect(interval.lower).toBeCloseTo(0.469632, 5)
    expect(interval.upper).toBeCloseTo(0.530368, 5)
    const more = getEquityInterval({ equity: 0.5, trials: 8000 })
    expect(more.upper - 0.5).toBeCloseTo((interval.upper - 0.5) / 2)
  })
  test('przycina granice i nie daje fałszywej pewności przy samych wygranych', () => {
    expect(getEquityInterval({ equity: 1, trials: 2000 }).upper).toBe(1)
    expect(getEquityInterval({ equity: 1, trials: 2000 }).lower).toBeLessThan(1)
    expect(getEquityInterval({ equity: 0, trials: 2000 }).lower).toBe(0)
    expect(getEquityInterval({ equity: 0.5, trials: 1 })).toEqual({ lower: 0, upper: 1 })
  })
  test.each([0, -1, 1.5, NaN, Infinity])('odrzuca liczbę prób %s', trials => {
    expect(() => getEquityInterval({ equity: 0.5, trials })).toThrow()
  })
})
