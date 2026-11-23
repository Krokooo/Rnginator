import { describe, expect, test } from 'vitest'
import { classifyFiveCardHand, evaluateFiveCardHand, compareFiveCardHands, findBestFiveCardHand } from './poker'
import type { Card } from './blackjack'

describe('classifyFiveCardHand', () => {
  test('rozpoznaje pokera królewskiego', () => {
    const result = classifyFiveCardHand([
      { rank: '10', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'hearts' },
    ])

    expect(result).toBe('royal-flush')
  })

  test('rozpoznaje pokera', () => {
    const result = classifyFiveCardHand([
      { rank: '5', suit: 'spades' },
      { rank: '6', suit: 'spades' },
      { rank: '7', suit: 'spades' },
      { rank: '8', suit: 'spades' },
      { rank: '9', suit: 'spades' },
    ])

    expect(result).toBe('straight-flush')
  })

  test('rozpoznaje karetę', () => {
    const result = classifyFiveCardHand([
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: '2', suit: 'hearts' },
    ])

    expect(result).toBe('four-of-a-kind')
  })

  test('rozpoznaje fulla', () => {
    const result = classifyFiveCardHand([
      { rank: 'Q', suit: 'spades' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'Q', suit: 'diamonds' },
      { rank: '7', suit: 'clubs' },
      { rank: '7', suit: 'hearts' },
    ])

    expect(result).toBe('full-house')
  })

  test('rozpoznaje kolor bez sekwencji', () => {
    const result = classifyFiveCardHand([
      { rank: '2', suit: 'diamonds' },
      { rank: '5', suit: 'diamonds' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'J', suit: 'diamonds' },
      { rank: 'A', suit: 'diamonds' },
    ])

    expect(result).toBe('flush')
  })

  test('rozpoznaje strita', () => {
    const result = classifyFiveCardHand([
      { rank: '5', suit: 'spades' },
      { rank: '6', suit: 'hearts' },
      { rank: '7', suit: 'diamonds' },
      { rank: '8', suit: 'clubs' },
      { rank: '9', suit: 'spades' },
    ])

    expect(result).toBe('straight')
  })

  test('rozpoznaje trójkę', () => {
    const result = classifyFiveCardHand([
      { rank: '8', suit: 'spades' },
      { rank: '8', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: '2', suit: 'hearts' },
    ])

    expect(result).toBe('three-of-a-kind')
  })

  test('rozpoznaje dwie pary', () => {
    const result = classifyFiveCardHand([
      { rank: 'J', suit: 'spades' },
      { rank: 'J', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ])

    expect(result).toBe('two-pair')
  })

  test('rozpoznaje parę', () => {
    const result = classifyFiveCardHand([
      { rank: '9', suit: 'spades' },
      { rank: '9', suit: 'hearts' },
      { rank: '2', suit: 'diamonds' },
      { rank: '6', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ])

    expect(result).toBe('one-pair')
  })

  test('rozpoznaje wysoką kartę', () => {
    const result = classifyFiveCardHand([
      { rank: '2', suit: 'spades' },
      { rank: '5', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'J', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ])

    expect(result).toBe('high-card')
  })

  test('rozpoznaje strita z asem jako najniższą kartą', () => {
    const result = classifyFiveCardHand([
      { rank: 'A', suit: 'spades' },
      { rank: '2', suit: 'hearts' },
      { rank: '3', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
      { rank: '5', suit: 'spades' },
    ])

    expect(result).toBe('straight')
  })

  test('rozpoznaje najniższego pokera bez uznania go za królewskiego', () => {
    const result = classifyFiveCardHand([
      { rank: 'A', suit: 'spades' },
      { rank: '2', suit: 'spades' },
      { rank: '3', suit: 'spades' },
      { rank: '4', suit: 'spades' },
      { rank: '5', suit: 'spades' },
    ])

    expect(result).toBe('straight-flush')
  })

  test('rozpoznaje strita do asa w różnych kolorach', () => {
    const result = classifyFiveCardHand([
      { rank: '10', suit: 'spades' },
      { rank: 'J', suit: 'hearts' },
      { rank: 'Q', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'A', suit: 'spades' },
    ])

    expect(result).toBe('straight')
  })

  test('nie uznaje Q K A 2 3 za strita', () => {
    const result = classifyFiveCardHand([
      { rank: 'Q', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: '2', suit: 'clubs' },
      { rank: '3', suit: 'spades' },
    ])

    expect(result).toBe('high-card')
  })

  test('nie uznaje powtarzającej się rangi za kolejną kartę strita', () => {
    const result = classifyFiveCardHand([
      { rank: '2', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '5', suit: 'clubs' },
      { rank: '5', suit: 'spades' },
    ])

    expect(result).toBe('one-pair')
  })

  test('rozpoznaje układ niezależnie od kolejności kart', () => {
    const result = classifyFiveCardHand([
      { rank: 'Q', suit: 'hearts' },
      { rank: 'A', suit: 'hearts' },
      { rank: '10', suit: 'hearts' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
    ])

    expect(result).toBe('royal-flush')
  })

  test('odrzuca pustą rękę', () => {
    expect(() => classifyFiveCardHand([])).toThrow(
      'Do oceny układu potrzeba dokładnie 5 kart',
    )
  })

  test('odrzuca cztery karty', () => {
    expect(() => classifyFiveCardHand([
      { rank: '2', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '5', suit: 'clubs' },
    ])).toThrow(
      'Do oceny układu potrzeba dokładnie 5 kart',
    )
  })

  test('odrzuca sześć kart', () => {
    expect(() => classifyFiveCardHand([
      { rank: '2', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '5', suit: 'clubs' },
      { rank: '6', suit: 'spades' },
      { rank: '7', suit: 'hearts' },
    ])).toThrow(
      'Do oceny układu potrzeba dokładnie 5 kart',
    )
  })

  test('odrzuca siedem kart', () => {
    expect(() => classifyFiveCardHand([
      { rank: '2', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '5', suit: 'clubs' },
      { rank: '6', suit: 'spades' },
      { rank: '7', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
    ])).toThrow(
      'Do oceny układu potrzeba dokładnie 5 kart',
    )
  })

  test('odrzuca tę samą kartę występującą dwukrotnie', () => {
    expect(() => classifyFiveCardHand([
      { rank: 'A', suit: 'hearts' },
      { rank: 'A', suit: 'hearts' },
      { rank: 'Q', suit: 'diamonds' },
      { rank: 'J', suit: 'clubs' },
      { rank: '10', suit: 'spades' },
    ])).toThrow(
      'Układ nie może zawierać powtórzonej karty',
    )
  })

  test('nie zmienia kolejności ani wartości wejściowych kart', () => {
    const cards: Card[] = [
      { rank: 'Q', suit: 'hearts' },
      { rank: 'A', suit: 'hearts' },
      { rank: '10', suit: 'hearts' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
    ]
    const originalCards = cards.map((card) => ({ ...card }))

    classifyFiveCardHand(cards)

    expect(cards).toEqual(originalCards)
  })
})

describe('evaluateFiveCardHand', () => {
  test('poker królewski', () => {
    expect(evaluateFiveCardHand([
      { rank: '10', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'hearts' },
    ])).toEqual({
      category: 'royal-flush',
      strength: 9,
      tieBreakers: [14],
    })
  })

  test('poker z piątką jako najwyższą kartą', () => {
    expect(evaluateFiveCardHand([
      { rank: 'A', suit: 'spades' },
      { rank: '2', suit: 'spades' },
      { rank: '3', suit: 'spades' },
      { rank: '4', suit: 'spades' },
      { rank: '5', suit: 'spades' },
    ])).toEqual({
      category: 'straight-flush',
      strength: 8,
      tieBreakers: [5],
    })
  })

  test('kareta i kicker', () => {
    expect(evaluateFiveCardHand([
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ])).toEqual({
      category: 'four-of-a-kind',
      strength: 7,
      tieBreakers: [13, 14],
    })
  })

  test('full: trójka przed parą', () => {
    expect(evaluateFiveCardHand([
      { rank: '3', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '3', suit: 'diamonds' },
      { rank: 'A', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ])).toEqual({
      category: 'full-house',
      strength: 6,
      tieBreakers: [3, 14],
    })
  })

  test('kolor: wszystkie wartości malejąco', () => {
    expect(evaluateFiveCardHand([
      { rank: '2', suit: 'diamonds' },
      { rank: '5', suit: 'diamonds' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'J', suit: 'diamonds' },
      { rank: 'A', suit: 'diamonds' },
    ])).toEqual({
      category: 'flush',
      strength: 5,
      tieBreakers: [14, 11, 8, 5, 2],
    })
  })

  test('strit z niskim asem', () => {
    expect(evaluateFiveCardHand([
      { rank: 'A', suit: 'spades' },
      { rank: '2', suit: 'hearts' },
      { rank: '3', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
      { rank: '5', suit: 'spades' },
    ])).toEqual({
      category: 'straight',
      strength: 4,
      tieBreakers: [5],
    })
  })

  test('trójka i kickery', () => {
    expect(evaluateFiveCardHand([
      { rank: '8', suit: 'spades' },
      { rank: '8', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: '2', suit: 'hearts' },
    ])).toEqual({
      category: 'three-of-a-kind',
      strength: 3,
      tieBreakers: [8, 13, 2],
    })
  })

  test('dwie pary i kicker', () => {
    expect(evaluateFiveCardHand([
      { rank: 'J', suit: 'spades' },
      { rank: 'J', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ])).toEqual({
      category: 'two-pair',
      strength: 2,
      tieBreakers: [11, 4, 14],
    })
  })

  test('para i kickery', () => {
    expect(evaluateFiveCardHand([
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: '9', suit: 'clubs' },
      { rank: '4', suit: 'hearts' },
    ])).toEqual({
      category: 'one-pair',
      strength: 1,
      tieBreakers: [13, 14, 9, 4],
    })
  })

  test('wysoka karta: wszystkie wartości malejąco', () => {
    expect(evaluateFiveCardHand([
      { rank: '2', suit: 'spades' },
      { rank: '5', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'J', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ])).toEqual({
      category: 'high-card',
      strength: 0,
      tieBreakers: [14, 11, 8, 5, 2],
    })
  })
})

describe('compareFiveCardHands', () => {
  test('kategoria ma pierwszeństwo przed wartościami', () => {
    const first: Card[] = [
      { rank: '2', suit: 'spades' },
      { rank: '2', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '6', suit: 'clubs' },
      { rank: '8', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'A', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'Q', suit: 'diamonds' },
      { rank: 'J', suit: 'clubs' },
      { rank: '9', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('wyższa para wygrywa mimo niższych kickerów', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: '2', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
      { rank: '6', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'Q', suit: 'spades' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'J', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('pierwszy kicker rozstrzyga przy równej parze', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: '9', suit: 'clubs' },
      { rank: '4', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'J', suit: 'spades' },
      { rank: '8', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('drugi kicker rozstrzyga przy równej parze', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: '9', suit: 'clubs' },
      { rank: '4', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
      { rank: '8', suit: 'spades' },
      { rank: '7', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('ostatni kicker rozstrzyga przy równej parze', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: '9', suit: 'clubs' },
      { rank: '4', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
      { rank: '9', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('dwie pary: najpierw wyższa para', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: '2', suit: 'diamonds' },
      { rank: '2', suit: 'clubs' },
      { rank: '3', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'Q', suit: 'spades' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'J', suit: 'diamonds' },
      { rank: 'J', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('dwie pary: potem niższa para', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
      { rank: '2', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: '3', suit: 'hearts' },
      { rank: '3', suit: 'spades' },
      { rank: 'A', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('dwie pary: na końcu kicker', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: '4', suit: 'hearts' },
      { rank: '4', suit: 'spades' },
      { rank: 'Q', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('trójka: ranga trójki ma pierwszeństwo', () => {
    const first: Card[] = [
      { rank: '8', suit: 'spades' },
      { rank: '8', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
      { rank: '2', suit: 'clubs' },
      { rank: '3', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: '7', suit: 'spades' },
      { rank: '7', suit: 'hearts' },
      { rank: '7', suit: 'diamonds' },
      { rank: 'A', suit: 'clubs' },
      { rank: 'K', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('trójka: przy równej randze decydują kickery', () => {
    const first: Card[] = [
      { rank: '8', suit: 'spades' },
      { rank: '8', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'A', suit: 'clubs' },
      { rank: '3', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: '8', suit: 'spades' },
      { rank: '8', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'Q', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('full: trójka ma pierwszeństwo przed parą', () => {
    const first: Card[] = [
      { rank: '3', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '3', suit: 'diamonds' },
      { rank: '2', suit: 'clubs' },
      { rank: '2', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: '2', suit: 'spades' },
      { rank: '2', suit: 'hearts' },
      { rank: '2', suit: 'diamonds' },
      { rank: 'A', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('full: przy tej samej trójce decyduje para', () => {
    const first: Card[] = [
      { rank: '3', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '3', suit: 'diamonds' },
      { rank: 'A', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: '3', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '3', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'K', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('kareta: przy równej randze decyduje kicker', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'Q', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('kolor: rozstrzyga nawet piąta karta', () => {
    const first: Card[] = [
      { rank: 'A', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
      { rank: '8', suit: 'hearts' },
      { rank: '5', suit: 'hearts' },
      { rank: '3', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'A', suit: 'spades' },
      { rank: 'J', suit: 'spades' },
      { rank: '8', suit: 'spades' },
      { rank: '5', suit: 'spades' },
      { rank: '2', suit: 'spades' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('wysoka karta: rozstrzyga nawet piąta karta', () => {
    const first: Card[] = [
      { rank: 'A', suit: 'hearts' },
      { rank: 'J', suit: 'spades' },
      { rank: '8', suit: 'diamonds' },
      { rank: '5', suit: 'clubs' },
      { rank: '3', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'A', suit: 'spades' },
      { rank: 'J', suit: 'hearts' },
      { rank: '8', suit: 'clubs' },
      { rank: '5', suit: 'diamonds' },
      { rank: '2', suit: 'spades' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(1)
    expect(compareFiveCardHands(second, first)).toBe(-1)
  })

  test('strit do piątki przegrywa ze stritem do szóstki', () => {
    const first: Card[] = [
      { rank: 'A', suit: 'spades' },
      { rank: '2', suit: 'hearts' },
      { rank: '3', suit: 'diamonds' },
      { rank: '4', suit: 'clubs' },
      { rank: '5', suit: 'spades' },
    ]
    const second: Card[] = [
      { rank: '2', suit: 'spades' },
      { rank: '3', suit: 'hearts' },
      { rank: '4', suit: 'diamonds' },
      { rank: '5', suit: 'clubs' },
      { rank: '6', suit: 'spades' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(-1)
    expect(compareFiveCardHands(second, first)).toBe(1)
  })

  test('najniższy poker przegrywa z pokerem do szóstki', () => {
    const first: Card[] = [
      { rank: 'A', suit: 'spades' },
      { rank: '2', suit: 'spades' },
      { rank: '3', suit: 'spades' },
      { rank: '4', suit: 'spades' },
      { rank: '5', suit: 'spades' },
    ]
    const second: Card[] = [
      { rank: '2', suit: 'hearts' },
      { rank: '3', suit: 'hearts' },
      { rank: '4', suit: 'hearts' },
      { rank: '5', suit: 'hearts' },
      { rank: '6', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(-1)
    expect(compareFiveCardHands(second, first)).toBe(1)
  })

  test('równy strit daje remis niezależnie od kolorów', () => {
    const first: Card[] = [
      { rank: '5', suit: 'spades' },
      { rank: '6', suit: 'hearts' },
      { rank: '7', suit: 'diamonds' },
      { rank: '8', suit: 'clubs' },
      { rank: '9', suit: 'spades' },
    ]
    const second: Card[] = [
      { rank: '5', suit: 'hearts' },
      { rank: '6', suit: 'diamonds' },
      { rank: '7', suit: 'clubs' },
      { rank: '8', suit: 'spades' },
      { rank: '9', suit: 'hearts' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(0)
    expect(compareFiveCardHands(second, first)).toBe(0)
  })

  test('równe wartości koloru dają remis', () => {
    const first: Card[] = [
      { rank: 'A', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
      { rank: '8', suit: 'hearts' },
      { rank: '5', suit: 'hearts' },
      { rank: '3', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'A', suit: 'spades' },
      { rank: 'J', suit: 'spades' },
      { rank: '8', suit: 'spades' },
      { rank: '5', suit: 'spades' },
      { rank: '3', suit: 'spades' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(0)
    expect(compareFiveCardHands(second, first)).toBe(0)
  })

  test('równa para i wszystkie kickery dają remis', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'spades' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'diamonds' },
      { rank: '9', suit: 'clubs' },
      { rank: '4', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'K', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
      { rank: '9', suit: 'spades' },
      { rank: '4', suit: 'diamonds' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(0)
    expect(compareFiveCardHands(second, first)).toBe(0)
  })

  test('dwa pokery królewskie dają remis', () => {
    const first: Card[] = [
      { rank: '10', suit: 'hearts' },
      { rank: 'J', suit: 'hearts' },
      { rank: 'Q', suit: 'hearts' },
      { rank: 'K', suit: 'hearts' },
      { rank: 'A', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: '10', suit: 'spades' },
      { rank: 'J', suit: 'spades' },
      { rank: 'Q', suit: 'spades' },
      { rank: 'K', suit: 'spades' },
      { rank: 'A', suit: 'spades' },
    ]

    expect(compareFiveCardHands(first, second)).toBe(0)
    expect(compareFiveCardHands(second, first)).toBe(0)
  })
  test('odrzuca błędną liczbę kart także w drugim argumencie', () => {
    const valid: Card[] = [
      { rank: '2', suit: 'spades' },
      { rank: '5', suit: 'hearts' },
      { rank: '8', suit: 'diamonds' },
      { rank: 'J', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ]

    expect(() => compareFiveCardHands([], valid)).toThrow('dokładnie 5 kart')
    expect(() => compareFiveCardHands(valid, [])).toThrow('dokładnie 5 kart')
  })

  test('nie zmienia porównywanych rąk', () => {
    const first: Card[] = [
      { rank: 'K', suit: 'hearts' },
      { rank: '4', suit: 'spades' },
      { rank: 'A', suit: 'diamonds' },
      { rank: 'K', suit: 'clubs' },
      { rank: '9', suit: 'hearts' },
    ]
    const second: Card[] = [
      { rank: 'Q', suit: 'hearts' },
      { rank: '2', suit: 'spades' },
      { rank: '9', suit: 'diamonds' },
      { rank: 'Q', suit: 'clubs' },
      { rank: 'A', suit: 'hearts' },
    ]
    const originalFirst = first.map((card) => ({ ...card }))
    const originalSecond = second.map((card) => ({ ...card }))

    compareFiveCardHands(first, second)

    expect(first).toEqual(originalFirst)
    expect(second).toEqual(originalSecond)
  })
})


describe('findBestFiveCardHand', () => {
  // Krótki zapis służy tylko do czytelnego przygotowania kart w testach.
  function hand(codes: string): Card[] {
    const suits: Record<string, Card['suit']> = {
      s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs',
    }
    return codes.split(' ').map((code) => ({
      rank: code.slice(0, -1) as Card['rank'],
      suit: suits[code.slice(-1)],
    }))
  }

  test.each([
    { name: 'poker królewski tylko ze wspólnych kart', input: '2c 3d 10h Jh Qh Kh Ah', category: 'royal-flush', tieBreakers: [14] },
    { name: 'poker z jedną kartą prywatną', input: '9h 2c 5h 6h 7h 8h Kd', category: 'straight-flush', tieBreakers: [9] },
    { name: 'kareta z najwyższym kickerem', input: 'Ks Kh Kd Kc 2h 9c Ah', category: 'four-of-a-kind', tieBreakers: [13, 14] },
    { name: 'full z dwóch trójek', input: 'Ks Kh Kd Qs Qh Qd 2c', category: 'full-house', tieBreakers: [13, 12] },
    { name: 'full z trójki i dwóch par', input: '7s 7h 7d Ks Kh 2d 2c', category: 'full-house', tieBreakers: [7, 13] },
    { name: 'najwyższe pięć kart koloru', input: '2h 4h 6h 8h 10h Qh Ah', category: 'flush', tieBreakers: [14, 12, 10, 8, 6] },
    { name: 'najwyższy strit z siedmiu kolejnych rang', input: '2s 3h 4d 5c 6s 7h 8d', category: 'straight', tieBreakers: [8] },
    { name: 'niski strit z asem', input: 'As 2h 3d 4c 5s Kh Qd', category: 'straight', tieBreakers: [5] },
    { name: 'strit mimo powtórzonej rangi', input: '9s 9h 10d Jc Qs Kh 2d', category: 'straight', tieBreakers: [13] },
    { name: 'trójka z dwoma najlepszymi kickerami', input: '8s 8h 8d Ac Kh 4s 2c', category: 'three-of-a-kind', tieBreakers: [8, 14, 13] },
    { name: 'dwie najwyższe pary spośród trzech', input: 'Ks Kh Qs Qh 2s 2h Ac', category: 'two-pair', tieBreakers: [13, 12, 14] },
    { name: 'para z trzema najlepszymi kickerami', input: 'Ks Kh Ac Qd 9s 4h 2c', category: 'one-pair', tieBreakers: [13, 14, 12, 9] },
    { name: 'pięć najwyższych kart', input: 'As Kh Jd 9c 7s 4h 2d', category: 'high-card', tieBreakers: [14, 13, 11, 9, 7] },
  ])('$name', ({ input, category, tieBreakers }) => {
    const cards = hand(input)
    const result = findBestFiveCardHand(cards)

    expect(result.category).toBe(category)
    expect(result.tieBreakers).toEqual(tieBreakers)
    expect(result.cards).toHaveLength(5)
    expect(new Set(result.cards.map((card) => `${card.rank}-${card.suit}`)).size).toBe(5)
    for (const card of result.cards) expect(cards).toContainEqual(card)
    expect(evaluateFiveCardHand(result.cards)).toEqual({
      category: result.category,
      strength: result.strength,
      tieBreakers: result.tieBreakers,
    })
  })

  test('wybiera dokładnie pięć kart wspólnych, gdy tworzą najlepszy układ', () => {
    const cards = hand('2c 3d 10h Jh Qh Kh Ah')
    expect(findBestFiveCardHand(cards).cards).toEqual(cards.slice(2))
  })

  test('kolejność wejścia nie zmienia siły wyniku', () => {
    const cards = hand('Ks Kh Qs Qh 2s 2h Ac')
    const first = findBestFiveCardHand(cards)
    const second = findBestFiveCardHand([...cards].reverse())
    expect(compareFiveCardHands(first.cards, second.cards)).toBe(0)
  })

  test('nie zmienia wejściowej tablicy ani kart', () => {
    const cards = hand('Ks Kh Qs Qh 2s 2h Ac')
    const original = cards.map((card) => ({ ...card }))
    cards.forEach(Object.freeze)
    Object.freeze(cards)
    findBestFiveCardHand(cards)
    expect(cards).toEqual(original)
  })

  test.each([0, 5, 6, 8])('odrzuca liczbę kart: %i', (count) => {
    const cards = hand('As Kh Qd Jc 9s 7h 4d 2c').slice(0, count)
    expect(() => findBestFiveCardHand(cards)).toThrow('dokładnie 7 kart')
  })

  test('odrzuca powtórzoną kartę wśród siedmiu kart', () => {
    expect(() => findBestFiveCardHand(hand('As Kh Qd Jc 9s 7h As')))
      .toThrow('powtórzonej karty')
  })
})
