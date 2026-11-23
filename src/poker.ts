import type { Card } from './blackjack'

export type PokerHandCategory =
  | 'royal-flush'
  | 'straight-flush'
  | 'four-of-a-kind'
  | 'full-house'
  | 'flush'
  | 'straight'
  | 'three-of-a-kind'
  | 'two-pair'
  | 'one-pair'
  | 'high-card'

const rankValues: Record<Card['rank'], number> = {
  '2': 2, '3': 3, '4': 4, '5': 5, '6': 6, '7': 7,
  '8': 8, '9': 9, '10': 10, J: 11, Q: 12, K: 13, A: 14,
}

// Klasyfikuje dokładnie pięć różnych kart; nie porównuje siły rąk.
export function classifyFiveCardHand(hand: Card[]): PokerHandCategory {
  if (hand.length !== 5) {
    throw new Error('Do oceny układu potrzeba dokładnie 5 kart')
  }

  const cardCodes = hand.map((card) => `${card.suit}-${card.rank}`)
  if (new Set(cardCodes).size !== 5) {
    throw new Error('Układ nie może zawierać powtórzonej karty')
  }

  const values = hand.map((card) => rankValues[card.rank]).sort((a, b) => a - b)
  const isFlush = hand.every((card) => card.suit === hand[0].suit)
  const isWheel = values.join(',') === '2,3,4,5,14'
  const isConsecutive = values.every(
    (value, index) => index === 0 || value === values[index - 1] + 1,
  )
  const isStraight = isWheel || isConsecutive

  const rankCounts = new Map<number, number>()
  for (const value of values) {
    rankCounts.set(value, (rankCounts.get(value) ?? 0) + 1)
  }
  const groupSizes = [...rankCounts.values()].sort((a, b) => b - a)

  // Kolejność od najsilniejszej kategorii zapobiega zwróceniu np.
  // samego koloru dla pięciu kolejnych kart tego samego koloru.
  if (isFlush && isStraight && values[0] === 10) return 'royal-flush'
  if (isFlush && isStraight) return 'straight-flush'
  if (groupSizes[0] === 4) return 'four-of-a-kind'
  if (groupSizes[0] === 3 && groupSizes[1] === 2) return 'full-house'
  if (isFlush) return 'flush'
  if (isStraight) return 'straight'
  if (groupSizes[0] === 3) return 'three-of-a-kind'
  if (groupSizes[0] === 2 && groupSizes[1] === 2) return 'two-pair'
  if (groupSizes[0] === 2) return 'one-pair'
  return 'high-card'
}

export interface PokerHandEvaluation {
  category: PokerHandCategory
  strength: number
  tieBreakers: number[]
}

const categoryStrengths: Record<PokerHandCategory, number> = {
  'high-card': 0,
  'one-pair': 1,
  'two-pair': 2,
  'three-of-a-kind': 3,
  straight: 4,
  flush: 5,
  'full-house': 6,
  'four-of-a-kind': 7,
  'straight-flush': 8,
  'royal-flush': 9,
}

// Wartości tieBreakers są ustawione od najważniejszej do najmniej ważnej.
export function evaluateFiveCardHand(hand: Card[]): PokerHandEvaluation {
  const category = classifyFiveCardHand(hand)
  const values = hand.map((card) => rankValues[card.rank]).sort((a, b) => b - a)
  let tieBreakers: number[]

  if (
    category === 'straight' ||
    category === 'straight-flush' ||
    category === 'royal-flush'
  ) {
    const isWheel = values.join(',') === '14,5,4,3,2'
    tieBreakers = [isWheel ? 5 : values[0]]
  } else {
    const rankCounts = new Map<number, number>()
    for (const value of values) {
      rankCounts.set(value, (rankCounts.get(value) ?? 0) + 1)
    }

    // Najpierw większa grupa (np. trójka przed parą), potem wyższa ranga.
    const groups = [...rankCounts.entries()].sort(
      (a, b) => b[1] - a[1] || b[0] - a[0],
    )
    tieBreakers = groups.map(([value]) => value)
  }

  return {
    category,
    strength: categoryStrengths[category],
    tieBreakers,
  }
}

// 1: pierwsza ręka wygrywa, -1: druga wygrywa, 0: remis.
export function compareFiveCardHands(first: Card[], second: Card[]): -1 | 0 | 1 {
  const firstScore = evaluateFiveCardHand(first)
  const secondScore = evaluateFiveCardHand(second)

  if (firstScore.strength > secondScore.strength) return 1
  if (firstScore.strength < secondScore.strength) return -1

  for (let index = 0; index < firstScore.tieBreakers.length; index++) {
    if (firstScore.tieBreakers[index] > secondScore.tieBreakers[index]) return 1
    if (firstScore.tieBreakers[index] < secondScore.tieBreakers[index]) return -1
  }

  return 0
}


export interface BestPokerHand extends PokerHandEvaluation {
  cards: Card[]
}

// Z siedmiu kart odrzucamy każdą możliwą parę: zostaje 21 układów pięciu kart.
export function findBestFiveCardHand(cards: Card[]): BestPokerHand {
  if (cards.length !== 7) {
    throw new Error('Do wyboru najlepszego układu potrzeba dokładnie 7 kart')
  }

  const cardCodes = cards.map((card) => `${card.suit}-${card.rank}`)
  if (new Set(cardCodes).size !== 7) {
    throw new Error('Układ nie może zawierać powtórzonej karty')
  }

  let bestCards = cards.slice(0, 5)

  for (let firstExcluded = 0; firstExcluded < cards.length - 1; firstExcluded++) {
    for (let secondExcluded = firstExcluded + 1; secondExcluded < cards.length; secondExcluded++) {
      const candidate = cards.filter(
        (_, index) => index !== firstExcluded && index !== secondExcluded,
      )
      if (compareFiveCardHands(candidate, bestCards) > 0) {
        bestCards = candidate
      }
    }
  }

  return {
    ...evaluateFiveCardHand(bestCards),
    cards: bestCards,
  }
}
