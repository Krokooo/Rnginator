import { chooseOpponentAction } from './opponentStrategy'
import { dealInitialHands } from './blackjack'
import type { Card } from './blackjack'
import { compareFiveCardHands, findBestFiveCardHand } from './poker'
import type { BestPokerHand } from './poker'

export const startingChips = 1000
export const entryFee = 10
export const betAmount = 20
export const raiseToAmount = 40

export interface SessionStats {
  wins: number
  losses: number
  draws: number
  balance: number
}

function recordResult(game: PokerDeal, outcome: 'wins' | 'losses' | 'draws', finalChips: number): SessionStats {
  return { ...game.stats, [outcome]: game.stats[outcome] + 1, balance: finalChips - startingChips }
}

export interface PokerDeal {
  stats: SessionStats
  history: string[]
  playerChips: number
  opponentChips: number
  pot: number
  playerHand: Card[]
  opponentHand: Card[]
  remainingDeck: Card[]
  communityCards: Card[]
  burnedCards: Card[]
  opponentCardsRevealed: boolean
  playerFolded: boolean
  opponentFolded: boolean
  bettingRoundComplete: boolean
  betThisStreet: boolean
  opponentBetThisStreet: boolean
  raisedThisStreet: boolean
  amountToCall: number
  settledPot: number
}

// Zwracamy nową tablicę; historia poprzedniego stanu pozostaje bez zmian.
function recordActions(game: PokerDeal, ...messages: string[]): string[] {
  const stage = game.communityCards.length === 0 ? 'Preflop'
    : game.communityCards.length === 3 ? 'Flop'
      : game.communityCards.length === 4 ? 'Turn' : 'River'
  return [...game.history, ...messages.map(message => stage + ': ' + message)]
}
// Przekazujemy strategii wyłącznie informacje dostępne przeciwnikowi.
function opponentDecision(game: PokerDeal, amountToCall: number) {
  return chooseOpponentAction({
    opponentHand: game.opponentHand,
    communityCards: game.communityCards,
    opponentChips: game.opponentChips,
    playerChips: game.playerChips,
    amountToCall,
    betAmount,
  })
}

function settleOpponentFold(game: PokerDeal): PokerDeal {
  return {
    ...game,
    opponentFolded: true,
    stats: recordResult(game, 'wins', game.playerChips + game.pot),
    history: recordActions(game, 'Przeciwnik: Fold.', 'Pula ' + game.pot + ' żetonów trafia do Ciebie.'),
    playerChips: game.playerChips + game.pot,
    settledPot: game.pot,
    pot: 0,
    amountToCall: 0,
    bettingRoundComplete: true,
  }
}
// Funkcje przejść przyjmują poprzedni stan i zwracają nowy.
// Niedozwolona akcja zwraca ten sam obiekt. Losowanie odbywa się poza modułem.
export function startNewDeal(previousGame: PokerDeal | null, shuffledDeck: Card[]): PokerDeal | null {
  const initialDeal = dealInitialHands(shuffledDeck)

  // Nie przerywamy rozdania, w którym żetony trafiły już do puli.
  if (previousGame !== null && !previousGame.opponentCardsRevealed && !previousGame.playerFolded && !previousGame.opponentFolded) return previousGame

  const playerChips = previousGame?.playerChips ?? startingChips
  const opponentChips = previousGame?.opponentChips ?? startingChips
  if (playerChips < entryFee || opponentChips < entryFee) return previousGame

  return {
    stats: previousGame?.stats ?? { wins: 0, losses: 0, draws: 0, balance: 0 },
    playerHand: initialDeal.playerHand,
    opponentHand: initialDeal.dealerHand,
    remainingDeck: initialDeal.remainingDeck,
    communityCards: [],
    burnedCards: [],
    opponentCardsRevealed: false,
    playerFolded: false,
    opponentFolded: false,
    bettingRoundComplete: false,
    betThisStreet: false,
    opponentBetThisStreet: false,
    raisedThisStreet: false,
    amountToCall: 0,
    playerChips: playerChips - entryFee,
    opponentChips: opponentChips - entryFee,
    pot: entryFee * 2,
    settledPot: 0,
    history: ['Preflop: Nowe rozdanie. Wpisowe: po ' + entryFee + ' żetonów. Pula: ' + entryFee * 2 + '.'],
  }
}

export function resetSession(previousGame: PokerDeal | null): PokerDeal | null {
  if (previousGame !== null && !previousGame.opponentCardsRevealed && !previousGame.playerFolded && !previousGame.opponentFolded) return previousGame
  return null
}

export function revealFlop(previousGame: PokerDeal | null): PokerDeal | null {
  if (
    previousGame === null ||
    previousGame.playerFolded ||
    previousGame.opponentFolded ||
    !previousGame.bettingRoundComplete ||
    previousGame.communityCards.length !== 0 ||
    previousGame.remainingDeck.length < 4
  ) {
    return previousGame
  }

  return {
    ...previousGame,
    bettingRoundComplete: false,
    betThisStreet: false,
    opponentBetThisStreet: false,
    raisedThisStreet: false,
    amountToCall: 0,
    burnedCards: [
      ...previousGame.burnedCards,
      ...previousGame.remainingDeck.slice(0, 1),
    ],
    communityCards: previousGame.remainingDeck.slice(1, 4),
    remainingDeck: previousGame.remainingDeck.slice(4),
    history: [...previousGame.history, 'Flop: Odkryto trzy karty wspólne.'],
  }
}

export function revealNextCard(previousGame: PokerDeal | null, expectedCardCount: 3 | 4): PokerDeal | null {
  if (
    previousGame === null ||
    previousGame.playerFolded ||
    previousGame.opponentFolded ||
    !previousGame.bettingRoundComplete ||
    previousGame.communityCards.length !== expectedCardCount ||
    previousGame.remainingDeck.length < 2
  ) {
    return previousGame
  }

  return {
    ...previousGame,
    bettingRoundComplete: false,
    betThisStreet: false,
    opponentBetThisStreet: false,
    raisedThisStreet: false,
    amountToCall: 0,
    burnedCards: [
      ...previousGame.burnedCards,
      ...previousGame.remainingDeck.slice(0, 1),
    ],
    communityCards: [
      ...previousGame.communityCards,
      ...previousGame.remainingDeck.slice(1, 2),
    ],
    remainingDeck: previousGame.remainingDeck.slice(2),
    history: [...previousGame.history, expectedCardCount === 3 ? 'Turn: Odkryto czwartą kartę wspólną.' : 'River: Odkryto piątą kartę wspólną.'],
  }
}

export function check(previousGame: PokerDeal | null): PokerDeal | null {
  if (
    previousGame === null ||
    previousGame.playerFolded ||
    previousGame.opponentFolded ||
    previousGame.opponentCardsRevealed ||
    previousGame.amountToCall > 0 ||
    previousGame.bettingRoundComplete
  ) {
    return previousGame
  }

  if (opponentDecision(previousGame, 0) === 'bet') {
    return {
      ...previousGame,
      opponentChips: previousGame.opponentChips - betAmount,
      pot: previousGame.pot + betAmount,
      amountToCall: betAmount,
      history: recordActions(previousGame, 'Ty: Check.', 'Przeciwnik: Bet ' + betAmount + '. Pula: ' + (previousGame.pot + betAmount) + '.'),
      opponentBetThisStreet: true,
      betThisStreet: true,
    }
  }
  return { ...previousGame, bettingRoundComplete: true, history: recordActions(previousGame, 'Ty: Check.', 'Przeciwnik: Check.') }
}

export function bet(previousGame: PokerDeal | null): PokerDeal | null {
  if (
    previousGame === null ||
    previousGame.playerFolded ||
    previousGame.opponentFolded ||
    previousGame.opponentCardsRevealed ||
    previousGame.amountToCall > 0 ||
    previousGame.bettingRoundComplete ||
    previousGame.playerChips < betAmount ||
    previousGame.opponentChips < betAmount
  ) {
    return previousGame
  }

  const afterPlayerBet: PokerDeal = {
    ...previousGame,
    playerChips: previousGame.playerChips - betAmount,
    pot: previousGame.pot + betAmount,
    history: recordActions(previousGame, 'Ty: Bet ' + betAmount + '. Pula: ' + (previousGame.pot + betAmount) + '.'),
    betThisStreet: true,
  }
  if (opponentDecision(afterPlayerBet, betAmount) === 'fold') {
    return settleOpponentFold(afterPlayerBet)
  }

  return {
    ...previousGame,
    playerChips: previousGame.playerChips - betAmount,
    opponentChips: previousGame.opponentChips - betAmount,
    pot: previousGame.pot + betAmount * 2,
    history: recordActions(afterPlayerBet, 'Przeciwnik: Call ' + betAmount + '. Pula: ' + (previousGame.pot + betAmount * 2) + '.'),
    bettingRoundComplete: true,
    betThisStreet: true,
  }
}

export function call(previousGame: PokerDeal | null): PokerDeal | null {
  if (
    previousGame === null ||
    previousGame.playerFolded ||
    previousGame.opponentFolded ||
    previousGame.opponentCardsRevealed ||
    previousGame.bettingRoundComplete ||
    previousGame.amountToCall <= 0 ||
    previousGame.playerChips < previousGame.amountToCall
  ) {
    return previousGame
  }

  // Przeciwnik wpłacił już swój zakład; dopłaca tylko gracz.
  return {
    ...previousGame,
    playerChips: previousGame.playerChips - previousGame.amountToCall,
    pot: previousGame.pot + previousGame.amountToCall,
    history: recordActions(previousGame, 'Ty: Call ' + previousGame.amountToCall + '. Pula: ' + (previousGame.pot + previousGame.amountToCall) + '.'),
    amountToCall: 0,
    bettingRoundComplete: true,
  }
}

export function raise(previousGame: PokerDeal | null): PokerDeal | null {
  const opponentTopUp = raiseToAmount - betAmount
  if (
    previousGame === null ||
    previousGame.playerFolded ||
    previousGame.opponentFolded ||
    previousGame.opponentCardsRevealed ||
    previousGame.bettingRoundComplete ||
    previousGame.amountToCall !== betAmount ||
    previousGame.playerChips < raiseToAmount ||
    previousGame.opponentChips < opponentTopUp
  ) {
    return previousGame
  }

  const afterPlayerRaise: PokerDeal = {
    ...previousGame,
    playerChips: previousGame.playerChips - raiseToAmount,
    pot: previousGame.pot + raiseToAmount,
    history: recordActions(previousGame, 'Ty: Raise do ' + raiseToAmount + ', wpłata ' + raiseToAmount + '. Pula: ' + (previousGame.pot + raiseToAmount) + '.'),
    raisedThisStreet: true,
    amountToCall: 0,
  }
  if (opponentDecision(afterPlayerRaise, opponentTopUp) === 'fold') {
    return settleOpponentFold(afterPlayerRaise)
  }

  // Przeciwnik wpłacił już 20, więc dopłaca tylko kolejne 20.
  return {
    ...previousGame,
    playerChips: previousGame.playerChips - raiseToAmount,
    opponentChips: previousGame.opponentChips - opponentTopUp,
    pot: previousGame.pot + raiseToAmount + opponentTopUp,
    history: recordActions(afterPlayerRaise, 'Przeciwnik: Call ' + opponentTopUp + '. Pula: ' + (previousGame.pot + raiseToAmount + opponentTopUp) + '.'),
    amountToCall: 0,
    bettingRoundComplete: true,
    raisedThisStreet: true,
  }
}

export function fold(previousGame: PokerDeal | null): PokerDeal | null {
  if (
    previousGame === null ||
    previousGame.playerFolded ||
    previousGame.opponentFolded ||
    previousGame.opponentCardsRevealed
  ) {
    return previousGame
  }

  return {
    ...previousGame,
    playerFolded: true,
    stats: recordResult(previousGame, 'losses', previousGame.playerChips),
    history: recordActions(previousGame, 'Ty: Fold.', 'Pula ' + previousGame.pot + ' żetonów trafia do przeciwnika.'),
    amountToCall: 0,
    opponentChips: previousGame.opponentChips + previousGame.pot,
    settledPot: previousGame.pot,
    pot: 0,
  }
}

export function revealOpponent(previousGame: PokerDeal | null): PokerDeal | null {
  if (
    previousGame === null ||
    previousGame.playerFolded ||
    previousGame.opponentFolded ||
    !previousGame.bettingRoundComplete ||
    previousGame.communityCards.length !== 5 ||
    previousGame.opponentCardsRevealed
  ) {
    return previousGame
  }

  const player = findBestFiveCardHand([...previousGame.playerHand, ...previousGame.communityCards])
  const opponent = findBestFiveCardHand([...previousGame.opponentHand, ...previousGame.communityCards])
  const comparison = compareFiveCardHands(player.cards, opponent.cards)
  // Przy jednakowych wpłatach pula jest parzysta, więc remis dzieli ją równo.
  const playerPayout = comparison > 0
    ? previousGame.pot
    : comparison === 0 ? previousGame.pot / 2 : 0

  return {
    ...previousGame,
    opponentCardsRevealed: true,
    stats: recordResult(previousGame, comparison > 0 ? 'wins' : comparison < 0 ? 'losses' : 'draws', previousGame.playerChips + playerPayout),
    history: recordActions(
      previousGame,
      'Odkryto karty przeciwnika. Porównanie układów.',
      comparison === 0
        ? `Remis. Każdy gracz otrzymuje ${previousGame.pot / 2} żetonów.`
        : comparison > 0
          ? `Pula ${previousGame.pot} żetonów trafia do Ciebie.`
          : `Pula ${previousGame.pot} żetonów trafia do przeciwnika.`,
    ),
    playerChips: previousGame.playerChips + playerPayout,
    opponentChips: previousGame.opponentChips + previousGame.pot - playerPayout,
    settledPot: previousGame.pot,
    pot: 0,
  }
}

export interface HoldemShowdown {
  player: BestPokerHand
  opponent: BestPokerHand
  outcome: 'win' | 'loss' | 'draw'
}

// Wynik udostępniamy dopiero po odsłonięciu przeciwnika.
export function getShowdown(game: PokerDeal | null): HoldemShowdown | null {
  if (game === null || game.opponentFolded || !game.opponentCardsRevealed || game.communityCards.length !== 5) {
    return null
  }
  const player = findBestFiveCardHand([...game.playerHand, ...game.communityCards])
  const opponent = findBestFiveCardHand([...game.opponentHand, ...game.communityCards])
  const comparison = compareFiveCardHands(player.cards, opponent.cards)
  return {
    player,
    opponent,
    outcome: comparison > 0 ? 'win' : comparison < 0 ? 'loss' : 'draw',
  }
}




export interface PotOdds {
  callCost: number
  currentPot: number
  potAfterCall: number
  minimumEquity: number
}

// Pula zawiera już zakład przeciwnika. Do mianownika dodajemy tylko nasz Call.
// Próg zakłada brak dalszych zakładów; nie jest obliczoną szansą wygranej.
export function getPotOdds(game: PokerDeal | null): PotOdds | null {
  if (
    game === null ||
    game.playerFolded ||
    game.opponentFolded ||
    game.opponentCardsRevealed ||
    game.bettingRoundComplete ||
    game.amountToCall <= 0 ||
    game.playerChips < game.amountToCall
  ) {
    return null
  }

  const potAfterCall = game.pot + game.amountToCall
  return {
    callCost: game.amountToCall,
    currentPot: game.pot,
    potAfterCall,
    minimumEquity: game.amountToCall / potAfterCall,
  }
}

// EV względem spasowania (0), bez dalszych zakładów. Equity zawiera udział w remisach.
export function getCallExpectedValue(equity: number, potOdds: PotOdds): number {
  if (!Number.isFinite(equity) || equity < 0 || equity > 1) {
    throw new Error('Equity musi być liczbą od 0 do 1.')
  }
  return equity * potOdds.potAfterCall - potOdds.callCost
}
