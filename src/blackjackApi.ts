import type { Card } from './blackjack'
import { connectBackend } from './backendApi'

export type BlackjackAction = 'start' | 'hit' | 'stand' | 'double' | 'split' | 'reset'
export interface HandView {
  cards: Card[]; score: number; bet: number; doubled: boolean; fromSplit: boolean;
  finished: boolean; result: 'win' | 'loss' | 'draw' | null; netProfit: number | null
}
export interface BlackjackView {
  sessionId: string; revision: number; balance: number; baseBet: number; allowedActions: BlackjackAction[];
  game: null | { hands: HandView[]; activeHandIndex: number; roundFinished: boolean;
    netProfit: number | null; dealerHand: (Card | null)[]; dealerScore: number | null; remainingCount: number; totalBet: number }
}
export class BlackjackApiError extends Error {
  status: number
  constructor(status: number, message: string) { super(message); this.status = status }
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object'
const integer = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
const nullableNumber = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v))
const card = (v: unknown): boolean => object(v) && ['clubs', 'diamonds', 'spades', 'hearts'].includes(String(v.suit)) && ['2','3','4','5','6','7','8','9','10','J','Q','K','A'].includes(String(v.rank))
const actions: BlackjackAction[] = ['start', 'hit', 'stand', 'double', 'split', 'reset']
export function parseBlackjack(v: unknown): BlackjackView {
  if (!object(v) || typeof v.sessionId !== 'string' || !integer(v.revision) || !integer(v.balance) || !integer(v.baseBet)
    || !Array.isArray(v.allowedActions) || !v.allowedActions.every(a => actions.includes(a))) throw new Error('Nieprawidłowa odpowiedź blackjacka.')
  if (v.game !== null) {
    const g = v.game
    if (!object(g) || !Array.isArray(g.hands) || g.hands.length < 1 || g.hands.length > 2
      || !integer(g.activeHandIndex) || g.activeHandIndex >= g.hands.length || typeof g.roundFinished !== 'boolean'
      || !nullableNumber(g.netProfit) || !nullableNumber(g.dealerScore) || !integer(g.remainingCount) || !integer(g.totalBet)
      || !Array.isArray(g.dealerHand) || !g.dealerHand.every(c => c === null || card(c))
      || !g.hands.every(h => object(h) && Array.isArray(h.cards) && h.cards.every(card) && integer(h.score) && integer(h.bet)
        && typeof h.doubled === 'boolean' && typeof h.fromSplit === 'boolean' && typeof h.finished === 'boolean'
        && ['win','loss','draw',null].includes(h.result as string | null) && nullableNumber(h.netProfit))) throw new Error('Nieprawidłowy stan rozdania.')
  }
  return v as unknown as BlackjackView
}
async function request(signal: AbortSignal, state?: BlackjackView, action?: BlackjackAction): Promise<BlackjackView> {
  const response = await fetch('/api/v1/blackjack' + (action ? '/actions' : ''), {
    method: action ? 'POST' : 'GET', credentials: 'same-origin', cache: 'no-store', signal,
    ...(action && state ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, revision: state.revision, sessionId: state.sessionId }) } : {}),
  })
  if (!response.ok) throw new BlackjackApiError(response.status, response.status === 401
    ? 'Sesja wygasła. Połącz ponownie, aby rozpocząć nową sesję.'
    : response.status === 409 ? 'Stan gry zmienił się lub akcja jest niedozwolona. Odśwież stan przed kolejnym ruchem.'
      : 'Nie udało się wykonać operacji. Odśwież stan gry.')
  return parseBlackjack(await response.json())
}
export async function loadBlackjack(signal: AbortSignal): Promise<BlackjackView> {
  try { return await request(signal) }
  catch (error) {
    if (!(error instanceof BlackjackApiError) || error.status !== 401) throw error
    await connectBackend(signal)
    return request(signal)
  }
}
export const sendBlackjackAction = (state: BlackjackView, action: BlackjackAction, signal: AbortSignal) => request(signal, state, action)
