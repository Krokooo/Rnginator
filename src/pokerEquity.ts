import { deck } from './blackjack'
import type { Card } from './blackjack'
import { compareFiveCardHands, findBestFiveCardHand } from './poker'

export interface EquityInput {
  playerHand: Card[]
  communityCards: Card[]
  trials?: number
}

export interface EquityEstimate {
  trials: number
  wins: number
  ties: number
  losses: number
  winProbability: number
  tieProbability: number
  lossProbability: number
  equity: number
}

// Model: jeden przeciwnik z równomiernie losową ręką.
// Nie uwzględniamy jego strategii ani informacji wynikających z zakładów.
// random można podmienić w testach, aby odtwarzać identyczne symulacje.
export function estimateEquity(
  { playerHand, communityCards, trials = 2000 }: EquityInput,
  random: () => number = Math.random,
): EquityEstimate {
  if (playerHand.length !== 2 || ![0, 3, 4, 5].includes(communityCards.length)) {
    throw new Error('Podaj 2 karty gracza oraz 0, 3, 4 lub 5 kart wspólnych')
  }
  if (!Number.isInteger(trials) || trials < 1 || trials > 10000) {
    throw new Error('Liczba prób musi być całkowita i wynosić od 1 do 10000')
  }

  const code = (card: Card) => card.rank + '-' + card.suit
  const knownCards = [...playerHand, ...communityCards]
  const knownCodes = new Set(knownCards.map(code))
  const deckCodes = new Set(deck.map(code))
  if (knownCodes.size !== knownCards.length || knownCards.some(card => !deckCodes.has(code(card)))) {
    throw new Error('Znane karty muszą być różnymi kartami ze standardowej talii')
  }

  // Wykluczamy wyłącznie znane graczowi karty. Nie używamy rzeczywistej talii rozdania,
  // kart przeciwnika ani kart spalonych, których gracz nie widział.
  const unknownCards = deck.filter(card => !knownCodes.has(code(card)))
  const cardsToDraw = 2 + 5 - communityCards.length
  let wins = 0
  let ties = 0
  let losses = 0

  for (let trial = 0; trial < trials; trial++) {
    const remaining = [...unknownCards]
    const drawn: Card[] = []
    for (let index = 0; index < cardsToDraw; index++) {
      const value = random()
      if (!Number.isFinite(value) || value < 0 || value >= 1) {
        throw new Error('Generator losowy musi zwracać liczby z przedziału [0, 1)')
      }
      const selectedIndex = Math.floor(value * remaining.length)
      drawn.push(remaining.splice(selectedIndex, 1)[0])
    }

    const opponentHand = drawn.slice(0, 2)
    const completedBoard = [...communityCards, ...drawn.slice(2)]
    const playerBest = findBestFiveCardHand([...playerHand, ...completedBoard])
    const opponentBest = findBestFiveCardHand([...opponentHand, ...completedBoard])
    const comparison = compareFiveCardHands(playerBest.cards, opponentBest.cards)

    if (comparison > 0) wins++
    else if (comparison < 0) losses++
    else ties++
  }

  return {
    trials,
    wins,
    ties,
    losses,
    winProbability: wins / trials,
    tieProbability: ties / trials,
    lossProbability: losses / trials,
    equity: (wins + ties / 2) / trials,
  }
}

// Dwustronna nierówność Hoeffdinga dla niezależnych prób w [0, 1].
// Wygrana = 1, remis = 0.5, przegrana = 0; alpha = 0.05.
// Źródło: https://ai.stanford.edu/~gwthomas/notes/concentration.html
export function getEquityInterval({ equity, trials }: Pick<EquityEstimate, 'equity' | 'trials'>) {
  if (!Number.isInteger(trials) || trials < 1 || !Number.isFinite(equity) || equity < 0 || equity > 1) {
    throw new Error('Nieprawidłowe equity lub liczba prób')
  }
  const margin = Math.sqrt(Math.log(40) / (2 * trials))
  return { lower: Math.max(0, equity - margin), upper: Math.min(1, equity + margin) }
}
