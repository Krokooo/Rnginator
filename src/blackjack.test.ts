import { describe, expect, test } from 'vitest'
import { calculateHandValue, dealInitialHands, deck, determineWinner, drawCard, isBlackjack, playDealerTurn, shuffleDeck } from './blackjack'

describe('calculateHandValue', () => {
  test('zwraca 0 dla pustej ręki', () => {
    expect(calculateHandValue([])).toBe(0)
  })

  test('liczy 7 + K jako 17 punktów', () => {
    const result = calculateHandValue([
      { suit: 'hearts', rank: '7' },
      { suit: 'clubs', rank: 'K' },
    ])

    expect(result).toBe(17)
  })

  test('liczy A + A + 9 jako 21 punktów', () => {
    const result = calculateHandValue([
      { suit: 'hearts', rank: 'A' },
      { suit: 'clubs', rank: 'A' },
      { suit: 'diamonds', rank: '9' },
    ])

    expect(result).toBe(21)
  })

  test('liczy A + K jako 21 punktów', () => {
    const result = calculateHandValue([
      { suit: 'clubs', rank: 'A' },
      { suit: 'hearts', rank: 'K' },
    ])

    expect(result).toBe(21)
  })

  test('liczy A + 9 + 5 jako 15 punktów', () => {
    const result = calculateHandValue([
      { suit: 'hearts', rank: 'A' },
      { suit: 'clubs', rank: '9' },
      { suit: 'diamonds', rank: '5' },
    ])

    expect(result).toBe(15)
  })

  test('liczy A + A + K + K jako 22 punkty', () => {
    const result = calculateHandValue([
      { suit: 'hearts', rank: 'A' },
      { suit: 'clubs', rank: 'A' },
      { suit: 'diamonds', rank: 'K' },
      { suit: 'spades', rank: 'K' },
    ])

    expect(result).toBe(22)
  })

  test('liczy K + Q + 5 jako 25 punktów', () => {
    const result = calculateHandValue([
      { suit: 'hearts', rank: 'K' },
      { suit: 'clubs', rank: 'Q' },
      { suit: 'diamonds', rank: '5' },
    ])

    expect(result).toBe(25)
  })
})

describe('shuffleDeck', () => {
  test('zwraca nową tablicę', () => {
    const cards = [...deck]
    const shuffled = shuffleDeck(cards)

    expect(shuffled).not.toBe(cards)
  })

  test('zachowuje liczbę kart', () => {
    const cards = [...deck]
    const shuffled = shuffleDeck(cards)

    expect(shuffled).toHaveLength(cards.length)
  })

  test('nie zmienia kolejności ani wartości kart w tablicy wejściowej', () => {
    const cards = deck.map((card) => ({ ...card }))
    const originalCards = cards.map((card) => ({ ...card }))

    shuffleDeck(cards)

    expect(cards).toEqual(originalCards)
  })

  test('zachowuje każdą kartę dokładnie raz', () => {
    const cards = [...deck]
    const shuffled = shuffleDeck(cards)

    const originalCodes = cards.map((card) => `${card.suit}-${card.rank}`).sort()
    const shuffledCodes = shuffled.map((card) => `${card.suit}-${card.rank}`).sort()

    expect(shuffledCodes).toEqual(originalCodes)
  })
})

describe('drawCard', () => {

  test('po dobraniu ostatniej karty zwraca pustą pozostałą talię', () => {
    const cards = deck.slice(0, 1)
    const result = drawCard(cards)

    expect(result.card).toBe(cards[0])
    expect(result.remainingDeck).toEqual([])
    expect(cards).toHaveLength(1)
  })

  test('zwraca pierwszą kartę talii', () => {
    const cards = [...deck]
    const result = drawCard(cards)

    expect(result.card).toBe(cards[0])
  })

  test('pozostawia 51 kart po dobraniu z pełnej talii', () => {
    const result = drawCard([...deck])

    expect(result.remainingDeck).toHaveLength(51)
  })

  test('usuwa dobraną kartę z pozostałej talii', () => {
    const result = drawCard([...deck])

    expect(result.remainingDeck).not.toContain(result.card)
  })

  test('przy kolejnym dobraniu zwraca kolejną kartę', () => {
    const cards = [...deck]
    const firstDraw = drawCard(cards)
    const secondDraw = drawCard(firstDraw.remainingDeck)

    expect(secondDraw.card).toBe(cards[1])
  })

  test('nie zmienia tablicy wejściowej ani jej kart', () => {
    const cards = deck.map((card) => ({ ...card }))
    const originalCards = cards.map((card) => ({ ...card }))

    drawCard(cards)

    expect(cards).toHaveLength(52)
    expect(cards).toEqual(originalCards)
  })

  test('zgłasza błąd dla pustej talii', () => {
    expect(() => drawCard([])).toThrow('Nie można dobrać karty z pustej talii')
  })
})

describe('dealInitialHands', () => {

  test('rozdaje poprawnie dokładnie cztery karty i pozostawia pustą talię', () => {
    const cards = deck.slice(0, 4)
    const result = dealInitialHands(cards)

    expect(result.playerHand).toEqual([cards[0], cards[2]])
    expect(result.dealerHand).toEqual([cards[1], cards[3]])
    expect(result.remainingDeck).toEqual([])
    expect(cards).toHaveLength(4)
  })

  test('rozdaje po dwie karty graczowi i krupierowi', () => {
    const result = dealInitialHands([...deck])

    expect(result.playerHand).toHaveLength(2)
    expect(result.dealerHand).toHaveLength(2)
  })

  test('rozdaje karty naprzemiennie, zaczynając od gracza', () => {
    const cards = [...deck]
    const result = dealInitialHands(cards)

    expect(result.playerHand).toEqual([cards[0], cards[2]])
    expect(result.dealerHand).toEqual([cards[1], cards[3]])
  })

  test('pozostawia 48 kart w dotychczasowej kolejności', () => {
    const cards = [...deck]
    const result = dealInitialHands(cards)

    expect(result.remainingDeck).toHaveLength(48)
    expect(result.remainingDeck).toEqual(cards.slice(4))
  })

  test('nie zmienia tablicy wejściowej ani jej kart', () => {
    const cards = deck.map((card) => ({ ...card }))
    const originalCards = cards.map((card) => ({ ...card }))

    dealInitialHands(cards)

    expect(cards).toEqual(originalCards)
  })

  test('zgłasza błąd, gdy w talii są tylko trzy karty', () => {
    expect(() => dealInitialHands(deck.slice(0, 3))).toThrow(
      'Do rozdania początkowego potrzeba co najmniej 4 kart',
    )
  })
})

describe('playDealerTurn', () => {
  test('dobiera 2 do 16 punktów i zatrzymuje się na 18', () => {
    const result = playDealerTurn({
      playerHand: [
        { suit: 'hearts', rank: 'K' },
        { suit: 'clubs', rank: '8' },
      ],
      dealerHand: [
        { suit: 'clubs', rank: '10' },
        { suit: 'diamonds', rank: '6' },
      ],
      remainingDeck: [
        { suit: 'spades', rank: '2' },
        { suit: 'hearts', rank: '5' },
      ],
    })

    expect(calculateHandValue(result.dealerHand)).toBe(18)
    expect(result.dealerHand).toHaveLength(3)
    expect(result.dealerHand[2]).toEqual({ suit: 'spades', rank: '2' })
    expect(result.remainingDeck).toEqual([{ suit: 'hearts', rank: '5' }])
  })

  test('zatrzymuje się na miękkim 17 bez dobierania', () => {
    const result = playDealerTurn({
      playerHand: [
        { suit: 'hearts', rank: 'K' },
        { suit: 'clubs', rank: '8' },
      ],
      dealerHand: [
        { suit: 'clubs', rank: 'A' },
        { suit: 'diamonds', rank: '6' },
      ],
      remainingDeck: [
        { suit: 'spades', rank: '2' },
        { suit: 'hearts', rank: '5' },
      ],
    })

    expect(calculateHandValue(result.dealerHand)).toBe(17)
    expect(result.dealerHand).toEqual([
      { suit: 'clubs', rank: 'A' },
      { suit: 'diamonds', rank: '6' },
    ])
    expect(result.remainingDeck).toEqual([
      { suit: 'spades', rank: '2' },
      { suit: 'hearts', rank: '5' },
    ])
  })
})

describe('determineWinner', () => {
  test('19 gracza wygrywa z 18 krupiera', () => {
    const result = determineWinner([
      { suit: 'hearts', rank: 'K' },
      { suit: 'clubs', rank: '9' },
    ], [
      { suit: 'diamonds', rank: '10' },
      { suit: 'spades', rank: '8' },
    ])

    expect(result).toBe('win')
  })

  test('18 gracza przegrywa z 19 krupiera', () => {
    const result = determineWinner([
      { suit: 'hearts', rank: 'K' },
      { suit: 'clubs', rank: '8' },
    ], [
      { suit: 'diamonds', rank: '10' },
      { suit: 'spades', rank: '9' },
    ])

    expect(result).toBe('loss')
  })

  test('równa punktacja daje remis', () => {
    const result = determineWinner([
      { suit: 'hearts', rank: 'K' },
      { suit: 'clubs', rank: '8' },
    ], [
      { suit: 'diamonds', rank: '10' },
      { suit: 'spades', rank: '8' },
    ])

    expect(result).toBe('draw')
  })

  test('przekroczenie 21 przez gracza oznacza przegraną', () => {
    const result = determineWinner([
      { suit: 'hearts', rank: 'K' },
      { suit: 'clubs', rank: '9' },
      { suit: 'diamonds', rank: '3' },
    ], [
      { suit: 'diamonds', rank: '10' },
      { suit: 'spades', rank: '8' },
    ])

    expect(result).toBe('loss')
  })

  test('przekroczenie 21 przez krupiera oznacza wygraną gracza', () => {
    const result = determineWinner([
      { suit: 'hearts', rank: 'K' },
      { suit: 'clubs', rank: '8' },
    ], [
      { suit: 'diamonds', rank: '10' },
      { suit: 'spades', rank: '9' },
      { suit: 'diamonds', rank: '3' },
    ])

    expect(result).toBe('win')
  })

  test('blackjack wygrywa ze zwykłym 21', () => {
    const result = determineWinner([
      { suit: 'hearts', rank: 'A' },
      { suit: 'clubs', rank: 'K' },
    ], [
      { suit: 'diamonds', rank: '7' },
      { suit: 'spades', rank: '7' },
      { suit: 'clubs', rank: '7' },
    ])

    expect(result).toBe('win')
  })

  test('zwykłe 21 przegrywa z blackjackiem', () => {
    const result = determineWinner([
      { suit: 'diamonds', rank: '7' },
      { suit: 'spades', rank: '7' },
      { suit: 'clubs', rank: '7' },
    ], [
      { suit: 'hearts', rank: 'A' },
      { suit: 'clubs', rank: 'K' },
    ])

    expect(result).toBe('loss')
  })

  test('dwa blackjacki dają remis', () => {
    const result = determineWinner([
      { suit: 'hearts', rank: 'A' },
      { suit: 'clubs', rank: 'K' },
    ], [
      { suit: 'diamonds', rank: 'A' },
      { suit: 'hearts', rank: 'Q' },
    ])

    expect(result).toBe('draw')
  })
})

describe('isBlackjack', () => {
  test('rozpoznaje A + K jako blackjacka', () => {
    const result = isBlackjack([
      { suit: 'hearts', rank: 'A' },
      { suit: 'clubs', rank: 'K' },
    ])

    expect(result).toBe(true)
  })

  test('nie uznaje 21 z trzech kart za blackjacka', () => {
    const result = isBlackjack([
      { suit: 'diamonds', rank: '7' },
      { suit: 'spades', rank: '7' },
      { suit: 'clubs', rank: '7' },
    ])

    expect(result).toBe(false)
  })
})

