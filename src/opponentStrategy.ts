import type { Card } from './blackjack'
import { evaluateFiveCardHand, findBestFiveCardHand } from './poker'

export type OpponentAction = 'check' | 'bet' | 'call' | 'fold'

// Celowo nie przekazujemy kart gracza, talii ani kart spalonych.
export interface OpponentDecisionInput {
  opponentHand: Card[]
  communityCards: Card[]
  opponentChips: number
  playerChips: number
  amountToCall: number
  betAmount: number
}

function postflopStrength(cards: Card[]): number {
  if (cards.length === 5) return evaluateFiveCardHand(cards).strength
  if (cards.length === 7) return findBestFiveCardHand(cards).strength

  // Na turnie mamy sześć kart: pomijamy kolejno każdą z nich.
  let bestStrength = 0
  for (let excluded = 0; excluded < cards.length; excluded++) {
    const candidate = cards.filter((_, index) => index !== excluded)
    bestStrength = Math.max(bestStrength, evaluateFiveCardHand(candidate).strength)
  }
  return bestStrength
}

// Prosta, deterministyczna heurystyka, a nie strategia optymalna.
// Funkcja wybiera akcję; nie przenosi żetonów i nie zmienia stanu gry.
export function chooseOpponentAction(input: OpponentDecisionInput): OpponentAction {
  const { opponentHand, communityCards, opponentChips, playerChips, amountToCall, betAmount } = input

  if (opponentHand.length !== 2 || ![0, 3, 4, 5].includes(communityCards.length)) {
    throw new Error('Strategia wymaga 2 kart przeciwnika i 0, 3, 4 lub 5 kart wspólnych')
  }
  const visibleCards = [...opponentHand, ...communityCards]
  if (new Set(visibleCards.map(card => card.rank + '-' + card.suit)).size !== visibleCards.length) {
    throw new Error('Karty widoczne dla przeciwnika nie mogą się powtarzać')
  }
  if (
    ![opponentChips, playerChips, amountToCall, betAmount].every(Number.isSafeInteger) ||
    opponentChips < 0 || playerChips < 0 || amountToCall < 0 || betAmount <= 0
  ) {
    throw new Error('Żetony i kwoty muszą być nieujemnymi liczbami całkowitymi; zakład musi być dodatni')
  }

  let wantsToBet: boolean
  let wantsToCall: boolean
  if (communityCards.length === 0) {
    const hasPair = opponentHand[0].rank === opponentHand[1].rank
    wantsToBet = hasPair
    wantsToCall = true // Każda ręka dochodzi do flopa, jeśli stać ją na Call.
  } else {
    const strength = postflopStrength(visibleCards)
    wantsToBet = strength >= 2 // Dwie pary lub lepiej.
    wantsToCall = strength >= 1 // Para lub lepiej, także z kart wspólnych.
  }

  if (amountToCall > 0) {
    return wantsToCall && opponentChips >= amountToCall ? 'call' : 'fold'
  }

  // Zachowujemy ograniczenie obecnej demonstracji: bez częściowego Call.
  return wantsToBet && opponentChips >= betAmount && playerChips >= betAmount
    ? 'bet'
    : 'check'
}
