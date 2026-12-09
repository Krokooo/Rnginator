import { calculateHandValue, dealInitialHands, determineWinner, drawCard, isBlackjack, playDealerTurn } from './blackjack'
import type { Card } from './blackjack'

export const blackjackBaseBet = 10
export const blackjackStartingBalance = 1000
export interface BlackjackHand {
  cards: Card[]
  bet: number
  doubled: boolean
  fromSplit: boolean
  finished: boolean
  result: 'win' | 'loss' | 'draw' | null
  netProfit: number | null
}
export interface BlackjackRound {
  hands: BlackjackHand[]
  activeHandIndex: number
  dealerHand: Card[]
  remainingDeck: Card[]
  roundFinished: boolean
  netProfit: number | null
}
export interface BlackjackSession { balance: number; game: BlackjackRound | null }
export function createBlackjackSession(): BlackjackSession {
  return { balance: blackjackStartingBalance, game: null }
}
function createHand(cards: Card[], bet = blackjackBaseBet, fromSplit = false): BlackjackHand {
  return { cards, bet, fromSplit, doubled: false, finished: false, result: null, netProfit: null }
}
export function canStartBlackjackRound(session: BlackjackSession): boolean {
  return (!session.game || session.game.roundFinished) && session.balance >= blackjackBaseBet
}
function activeHand(session: BlackjackSession): BlackjackHand | null {
  const game = session.game
  if (!game || game.roundFinished) return null
  const hand = game.hands[game.activeHandIndex]
  return hand && !hand.finished ? hand : null
}
function updateHand(session: BlackjackSession, hand: BlackjackHand, remainingDeck = session.game!.remainingDeck): BlackjackSession {
  const game = session.game!
  return { ...session, game: { ...game, remainingDeck,
    hands: game.hands.map((previous, index) => index === game.activeHandIndex ? hand : previous) } }
}
function handWinner(hand: BlackjackHand, dealer: Card[]): 'win' | 'loss' | 'draw' {
  if (!hand.fromSplit) return determineWinner(hand.cards, dealer)
  const playerScore = calculateHandValue(hand.cards)
  const dealerScore = calculateHandValue(dealer)
  if (playerScore > 21 || isBlackjack(dealer)) return 'loss'
  if (dealerScore > 21 || playerScore > dealerScore) return 'win'
  return playerScore === dealerScore ? 'draw' : 'loss'
}
// Wszystkie stawki są pobrane przed rozliczeniem. Wypłacamy raz po zakończeniu całej rundy.
function settle(session: BlackjackSession): BlackjackSession {
  const game = session.game
  if (!game || game.roundFinished) return session
  let payoutTotal = 0
  let netProfit = 0
  const hands = game.hands.map(hand => {
    const result = handWinner(hand, game.dealerHand)
    const natural = !hand.fromSplit && isBlackjack(hand.cards)
    const payout = result === 'loss' ? 0 : result === 'draw' ? hand.bet : hand.bet * (natural ? 2.5 : 2)
    payoutTotal += payout
    netProfit += payout - hand.bet
    return { ...hand, finished: true, result, netProfit: payout - hand.bet }
  })
  return { balance: session.balance + payoutTotal, game: { ...game, hands, roundFinished: true, netProfit } }
}
// Przechodzimy do następnej ręki. Krupier gra tylko raz, po zakończeniu wszystkich rąk.
function advance(session: BlackjackSession): BlackjackSession {
  const game = session.game!
  const nextIndex = game.hands.findIndex(hand => !hand.finished)
  if (nextIndex !== -1) return { ...session, game: { ...game, activeHandIndex: nextIndex } }
  if (game.hands.every(hand => calculateHandValue(hand.cards) > 21)) return settle(session)
  const dealer = playDealerTurn({ playerHand: [], dealerHand: game.dealerHand, remainingDeck: game.remainingDeck })
  return settle({ ...session, game: { ...game, dealerHand: dealer.dealerHand, remainingDeck: dealer.remainingDeck } })
}
export function startBlackjackRound(session: BlackjackSession, cards: Card[]): BlackjackSession {
  if (!canStartBlackjackRound(session)) return session
  const deal = dealInitialHands(cards)
  const next: BlackjackSession = { balance: session.balance - blackjackBaseBet,
    game: { hands: [createHand(deal.playerHand)], activeHandIndex: 0, dealerHand: deal.dealerHand,
      remainingDeck: deal.remainingDeck, roundFinished: false, netProfit: null } }
  return isBlackjack(deal.playerHand) || isBlackjack(deal.dealerHand) ? settle(next) : next
}
export function canHitBlackjack(session: BlackjackSession): boolean {
  const hand = activeHand(session)
  return !!hand && calculateHandValue(hand.cards) < 21 && session.game!.remainingDeck.length > 0
}
export function hitBlackjack(session: BlackjackSession): BlackjackSession {
  if (!canHitBlackjack(session)) return session
  const hand = activeHand(session)!
  const drawn = drawCard(session.game!.remainingDeck)
  const cards = [...hand.cards, drawn.card]
  const finished = calculateHandValue(cards) >= 21
  const next = updateHand(session, { ...hand, cards, finished }, drawn.remainingDeck)
  return finished ? advance(next) : next
}
export function standBlackjack(session: BlackjackSession): BlackjackSession {
  const hand = activeHand(session)
  return hand ? advance(updateHand(session, { ...hand, finished: true })) : session
}
export function canDoubleBlackjack(session: BlackjackSession): boolean {
  const hand = activeHand(session)
  return !!hand && !hand.doubled && hand.cards.length === 2 && canHitBlackjack(session) && session.balance >= hand.bet
}
export function doubleBlackjack(session: BlackjackSession): BlackjackSession {
  if (!canDoubleBlackjack(session)) return session
  const hand = activeHand(session)!
  const drawn = drawCard(session.game!.remainingDeck)
  const next = updateHand({ ...session, balance: session.balance - hand.bet }, {
    ...hand, bet: hand.bet * 2, doubled: true, cards: [...hand.cards, drawn.card], finished: true,
  }, drawn.remainingDeck)
  return advance(next)
}
export function canSplitBlackjack(session: BlackjackSession): boolean {
  const hand = activeHand(session)
  return !!hand && session.game!.hands.length === 1 && !hand.fromSplit && hand.cards.length === 2
    && hand.cards[0].rank === hand.cards[1].rank && session.balance >= hand.bet && session.game!.remainingDeck.length >= 2
}
export function splitBlackjack(session: BlackjackSession): BlackjackSession {
  if (!canSplitBlackjack(session)) return session
  const game = session.game!
  const hand = activeHand(session)!
  const first = drawCard(game.remainingDeck)
  const second = drawCard(first.remainingDeck)
  const aces = hand.cards[0].rank === 'A'
  const hands = [createHand([hand.cards[0], first.card], hand.bet, true), createHand([hand.cards[1], second.card], hand.bet, true)]
    .map(next => ({ ...next, finished: aces || calculateHandValue(next.cards) === 21 }))
  return advance({ balance: session.balance - hand.bet,
    game: { ...game, hands, activeHandIndex: 0, remainingDeck: second.remainingDeck } })
}
