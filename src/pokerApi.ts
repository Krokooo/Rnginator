import { connectBackend } from './backendApi'
import type { Card } from './blackjack'
import type { PokerDeal, HoldemShowdown, PotOdds } from './texasHoldem'
import type { EquityInput, EquityEstimate } from './pokerEquity'

export type PokerAction = 'start' | 'reset' | 'check' | 'bet' | 'call' | 'raise' | 'fold' | 'flop' | 'turn' | 'river' | 'showdown'
export interface PokerDealView extends Omit<PokerDeal, 'remainingDeck' | 'burnedCards' | 'opponentHand'> {
  opponentHand: (Card | null)[]; remainingCount: number; burnedCount: number
}
export interface PokerView {
  sessionId: string; revision: number; game: PokerDealView | null; allowedActions: PokerAction[];
  showdown: HoldemShowdown | null; potOdds: PotOdds | null
}
export class PokerApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const signedInteger = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v)
const probability = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1
const card = (v: unknown): v is Card => object(v) && ['clubs','diamonds','spades','hearts'].includes(String(v.suit)) && ['2','3','4','5','6','7','8','9','10','J','Q','K','A'].includes(String(v.rank))
const cards = (v: unknown): v is Card[] => Array.isArray(v) && v.every(card)
const actions: PokerAction[] = ['start','reset','check','bet','call','raise','fold','flop','turn','river','showdown']
const categories = ['high-card','one-pair','two-pair','three-of-a-kind','straight','flush','full-house','four-of-a-kind','straight-flush','royal-flush']
const bestHand = (v: unknown) => object(v) && categories.includes(String(v.category)) && integer(v.strength) && v.strength < 10
  && Array.isArray(v.tieBreakers) && v.tieBreakers.length > 0 && v.tieBreakers.every(integer) && cards(v.cards) && v.cards.length === 5

export function parsePoker(v: unknown): PokerView {
  const invalid = () => { throw new Error('Nieprawidłowy stan pokera.') }
  if (!object(v) || typeof v.sessionId !== 'string' || !/^[0-9a-f-]{36}$/i.test(v.sessionId) || !integer(v.revision)
    || !Array.isArray(v.allowedActions) || !v.allowedActions.every(a => actions.includes(a))) return invalid()
  if (v.game !== null) {
    const g = v.game
    if (!object(g) || 'remainingDeck' in g || 'burnedCards' in g || !cards(g.playerHand) || g.playerHand.length !== 2
      || !cards(g.communityCards) || ![0,3,4,5].includes(g.communityCards.length)
      || !Array.isArray(g.opponentHand) || g.opponentHand.length !== 2 || !g.opponentHand.every(c => c === null || card(c))
      || !['playerChips','opponentChips','pot','remainingCount','burnedCount','amountToCall','settledPot'].every(key => integer(g[key]))
      || !['opponentCardsRevealed','playerFolded','opponentFolded','bettingRoundComplete','betThisStreet','opponentBetThisStreet','raisedThisStreet'].every(key => typeof g[key] === 'boolean')
      || !Array.isArray(g.history) || !g.history.every(entry => typeof entry === 'string')
      || !object(g.stats) || !integer(g.stats.wins) || !integer(g.stats.losses) || !integer(g.stats.draws) || !signedInteger(g.stats.balance)) return invalid()
    if (g.opponentCardsRevealed ? !g.opponentHand.every(card) : !g.opponentHand.every(c => c === null)) return invalid()
    if (Number(g.playerChips) + Number(g.opponentChips) + Number(g.pot) !== 2000
      || Number(g.remainingCount) + Number(g.burnedCount) + g.communityCards.length + 4 !== 52) return invalid()
    const visible = [...g.playerHand,...g.communityCards,...g.opponentHand.filter(card)]
    if (new Set(visible.map(c => c.rank + '-' + c.suit)).size !== visible.length) return invalid()
  }
  if (v.showdown !== null && (!object(v.showdown) || !bestHand(v.showdown.player) || !bestHand(v.showdown.opponent)
    || !['win','loss','draw'].includes(String(v.showdown.outcome)) || !object(v.game) || !v.game.opponentCardsRevealed)) return invalid()
  if (v.potOdds !== null && (!object(v.potOdds) || !integer(v.potOdds.callCost) || !integer(v.potOdds.currentPot)
    || !integer(v.potOdds.potAfterCall) || !probability(v.potOdds.minimumEquity))) return invalid()
  return v as unknown as PokerView
}

async function request(signal: AbortSignal, state?: PokerView, action?: PokerAction): Promise<PokerView> {
  const response = await fetch('/api/v1/poker' + (action ? '/actions' : ''), {
    method: action ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal,
    ...(action && state ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, revision: state.revision, sessionId: state.sessionId }) } : {}),
  })
  if (!response.ok) throw new PokerApiError(response.status, response.status === 401
    ? 'Sesja wygasła. Połącz ponownie, aby rozpocząć nową sesję.'
    : response.status === 409 ? 'Stan gry zmienił się lub akcja jest niedozwolona. Odśwież stan przed kolejnym ruchem.'
      : 'Nie udało się wykonać operacji. Odśwież stan gry.')
  return parsePoker(await response.json())
}
export async function loadPoker(signal: AbortSignal): Promise<PokerView> {
  try { return await request(signal) }
  catch (error) {
    if (!(error instanceof PokerApiError) || error.status !== 401) throw error
    await connectBackend(signal)
    return request(signal)
  }
}
export const sendPokerAction = (state: PokerView, action: PokerAction, signal: AbortSignal) => request(signal, state, action)

export async function estimateEquityOnServer(input: EquityInput): Promise<EquityEstimate> {
  const signal = AbortSignal.timeout(30000)
  // Does not create a session: a poker hand must already have an active one.
  const response = await fetch('/api/v1/poker/equity', { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })
  if (!response.ok) throw new Error(response.status === 401 ? 'Sesja wygasła. Odśwież stan gry.' : 'Nie udało się obliczyć equity na serwerze.')
  const v: unknown = await response.json()
  if (!object(v) || v.trials !== (input.trials ?? 2000) || !integer(v.trials) || v.trials < 1
    || !integer(v.wins) || !integer(v.ties) || !integer(v.losses) || v.wins + v.ties + v.losses !== v.trials
    || !['winProbability','tieProbability','lossProbability','equity'].every(key => probability(v[key]))
    || v.winProbability !== v.wins/v.trials || v.tieProbability !== v.ties/v.trials || v.lossProbability !== v.losses/v.trials
    || v.equity !== (v.wins + v.ties/2)/v.trials) throw new Error('Niespójny wynik equity.')
  return v as unknown as EquityEstimate
}
