import { beforeEach, describe, expect, test, vi } from 'vitest'
import { createElement, isValidElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode, ReactElement } from 'react'
import type { Card } from './blackjack'
import { deck } from './blackjack'
import TexasHoldemGame from './TexasHoldemGame'
import EquityPanel from './EquityPanel'

const harness = vi.hoisted(() => ({
  game: null as unknown,
  nextDeck: [] as unknown[],
  realStrategy: false,
  decisionInput: null as unknown,
}))

vi.mock('react', async importOriginal => ({
  ...await importOriginal<typeof import('react')>(),
  useState: (initial: unknown) => [typeof initial === 'function' ? initial() : initial, vi.fn()],
  useEffect: () => {},
  useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
}))
vi.mock('./pokerController', async () => {
  const rules = await import('./texasHoldem')
  function allowed(g: import('./texasHoldem').PokerDeal | null) {
    if (!g) return ['start']
    if (g.playerFolded || g.opponentFolded || g.opponentCardsRevealed) return [...(Math.min(g.playerChips,g.opponentChips) >= 10 ? ['start'] : []),'reset']
    const actions = ['fold']
    if (g.bettingRoundComplete) actions.push(({0:'flop',3:'turn',4:'river',5:'showdown'} as Record<number,string>)[g.communityCards.length])
    else if (g.amountToCall > 0) {
      if (g.playerChips >= g.amountToCall) actions.push('call')
      if (g.playerChips >= 40 && g.opponentChips >= 20) actions.push('raise')
    } else { actions.push('check'); if (Math.min(g.playerChips,g.opponentChips) >= 20) actions.push('bet') }
    return actions
  }
  return { createPokerController: () => ({
    load: vi.fn(), disconnect: vi.fn(), subscribe: vi.fn(),
    getSnapshot: () => {
      const g = harness.game as import('./texasHoldem').PokerDeal | null
      return { busy: false, error: null, data: { sessionId: 'test', revision: 0, allowedActions: allowed(g),
        game: g && { ...g, opponentHand: g.opponentCardsRevealed ? g.opponentHand : [null,null], remainingCount: g.remainingDeck.length, burnedCount: g.burnedCards.length },
        showdown: rules.getShowdown(g), potOdds: rules.getPotOdds(g) } }
    },
    act: (action: string) => {
      const g = harness.game as import('./texasHoldem').PokerDeal | null
      const apply: Record<string, () => unknown> = {
        start: () => rules.startNewDeal(g, harness.nextDeck as Card[]), reset: () => rules.resetSession(g),
        check: () => rules.check(g), bet: () => rules.bet(g), call: () => rules.call(g), raise: () => rules.raise(g), fold: () => rules.fold(g),
        flop: () => rules.revealFlop(g), turn: () => rules.revealNextCard(g,3), river: () => rules.revealNextCard(g,4), showdown: () => rules.revealOpponent(g),
      }
      harness.game = apply[action]()
    },
  }) }
})

vi.mock('./blackjack', async (importOriginal) => {
  const original = await importOriginal<typeof import('./blackjack')>()
  return { ...original, shuffleDeck: () => [...harness.nextDeck] }
})

// Dotychczasowe scenariusze rozliczeń używają przewidywalnego przeciwnika.
// Sekcja integracyjna poniżej włącza rzeczywistą strategię.
vi.mock('./opponentStrategy', async (importOriginal) => {
  const original = await importOriginal<typeof import('./opponentStrategy')>()
  return {
    ...original,
    chooseOpponentAction: (input: import('./opponentStrategy').OpponentDecisionInput) => {
      harness.decisionInput = input
      if (harness.realStrategy) return original.chooseOpponentAction(input)
      if (input.amountToCall > 0) return input.opponentChips >= input.amountToCall ? 'call' : 'fold'
      return input.playerChips >= input.betAmount && input.opponentChips >= input.betAmount ? 'bet' : 'check'
    },
  }
})
interface ChipState {
  history: string[]
  playerChips: number
  opponentChips: number
  pot: number
  opponentCardsRevealed: boolean
  bettingRoundComplete: boolean
  betThisStreet: boolean
  amountToCall: number
  settledPot: number
  communityCards: Card[]
}
type ButtonProps = { children?: ReactNode; onClick?: () => void; disabled?: boolean }

function findButton(node: ReactNode, label: string): ReactElement<ButtonProps> | undefined {
  if (Array.isArray(node)) {
    for (const child of node) {
      const found = findButton(child, label)
      if (found) return found
    }
  } else if (isValidElement<ButtonProps>(node)) {
    if (node.type === 'button' && node.props.children === label) return node
    return findButton(node.props.children, label)
  }
}

function button(label: string) {
  const result = findButton(TexasHoldemGame(), label)
  if (!result) throw new Error('Nie znaleziono przycisku: ' + label)
  return result
}

function chips() {
  return harness.game as ChipState
}

function click(label: string) {
  // Wywołujemy też zablokowane akcje, aby sprawdzić ochronę w handlerach.
  button(label).props.onClick?.()
  if (harness.game !== null) {
    expect(chips().playerChips + chips().opponentChips + chips().pot).toBe(2000)
    expect(chips().playerChips).toBeGreaterThanOrEqual(0)
    expect(chips().opponentChips).toBeGreaterThanOrEqual(0)
  }
}

function prepareDeck(codes: string) {
  const suits: Record<string, Card['suit']> = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' }
  const prefix: Card[] = codes.split(' ').map((code) => ({
    rank: code.slice(0, -1) as Card['rank'],
    suit: suits[code.slice(-1)],
  }))
  harness.nextDeck = [
    ...prefix,
    ...deck.filter((card) => !prefix.some((used) => used.rank === card.rank && used.suit === card.suit)),
  ]
}

function checkAndAdvance(action: string) {
  click('Czekaj (Check)')
  if (chips().amountToCall > 0) click('Sprawdź 20 (Call)')
  click(action)
}

function finishRound() {
  checkAndAdvance('Odkryj flop')
  checkAndAdvance('Odkryj turn')
  checkAndAdvance('Odkryj river')
  checkAndAdvance('Pokaż karty przeciwnika')
}

beforeEach(() => {
  harness.realStrategy = false
  harness.decisionInput = null
  harness.game = null
  prepareDeck('As Ks Ah Kh 3c 2c 4d 7h 5c 9s 6c Jc')
})

describe('żetony w TexasHoldemGame', () => {
  test('pobiera wpisowe od obu graczy i tworzy pulę', () => {
    click('Nowe rozdanie')
    expect(chips()).toMatchObject({ playerChips: 990, opponentChips: 990, pot: 20 })
  })

  test('przekazuje pulę graczowi po wygranej', () => {
    click('Nowe rozdanie')
    finishRound()
    expect(chips()).toMatchObject({ playerChips: 1090, opponentChips: 910, pot: 0, opponentCardsRevealed: true })
  })

  test('przekazuje pulę przeciwnikowi po przegranej', () => {
    prepareDeck('Ks As Kh Ah 3c 2c 4d 7h 5c 9s 6c Jc')
    click('Nowe rozdanie')
    finishRound()
    expect(chips()).toMatchObject({ playerChips: 910, opponentChips: 1090, pot: 0 })
  })

  test('dzieli pulę przy remisie na wspólnym pokerze królewskim', () => {
    prepareDeck('2c 4c 3d 5d 6s 10h Jh Qh 7s Kh 8s Ah')
    click('Nowe rozdanie')
    finishRound()
    expect(chips()).toMatchObject({ playerChips: 1000, opponentChips: 1000, pot: 0 })
  })

  test('nie wypłaca puli ponownie po kolejnym odkryciu przeciwnika', () => {
    click('Nowe rozdanie')
    finishRound()
    const settled = harness.game
    click('Pokaż karty przeciwnika')
    expect(harness.game).toBe(settled)
  })

  test('blokuje nowe rozdanie, reset i przedwczesną wypłatę podczas gry', () => {
    click('Nowe rozdanie')
    const active = harness.game
    expect(button('Nowe rozdanie').props.disabled).toBe(true)
    expect(button('Resetuj sesję').props.disabled).toBe(true)
    click('Nowe rozdanie')
    click('Resetuj sesję')
    click('Pokaż karty przeciwnika')
    expect(harness.game).toBe(active)
  })

  test('przenosi salda do kolejnego rozdania i pobiera nowe wpisowe', () => {
    click('Nowe rozdanie')
    finishRound()
    click('Nowe rozdanie')
    expect(chips()).toMatchObject({ playerChips: 1080, opponentChips: 900, pot: 20, opponentCardsRevealed: false })
  })

  test.each(['playerChips', 'opponentChips'] as const)('blokuje rozdanie, gdy brakuje wpisowego: %s', (emptySide) => {
    click('Nowe rozdanie')
    finishRound()
    harness.game = {
      ...chips(),
      playerChips: emptySide === 'playerChips' ? 0 : 2000,
      opponentChips: emptySide === 'opponentChips' ? 0 : 2000,
    }
    const previous = harness.game
    expect(button('Nowe rozdanie').props.disabled).toBe(true)
    click('Nowe rozdanie')
    expect(harness.game).toBe(previous)
    click('Resetuj sesję')
    expect(harness.game).toBeNull()
    click('Nowe rozdanie')
    expect(chips()).toMatchObject({ playerChips: 990, opponentChips: 990, pot: 20 })
  })
})

describe('pasowanie w TexasHoldemGame', () => {
  test('nie pozwala spasować przed rozdaniem', () => {
    expect(button('Pas (Fold)').props.disabled).toBe(true)
    click('Pas (Fold)')
    expect(harness.game).toBeNull()
  })

  test.each([0, 3, 4, 5])('pas na etapie z %i kartami wspólnymi kończy rozdanie i wypłaca pulę tylko raz', (boardSize) => {
    click('Nowe rozdanie')
    if (boardSize >= 3) checkAndAdvance('Odkryj flop')
    if (boardSize >= 4) checkAndAdvance('Odkryj turn')
    if (boardSize >= 5) checkAndAdvance('Odkryj river')
    expect(button('Pas (Fold)').props.disabled).toBe(false)
    click('Pas (Fold)')
    expect(chips()).toMatchObject({
      playerChips: 990 - 20 * [0, 3, 4, 5].indexOf(boardSize),
      opponentChips: 1010 + 20 * [0, 3, 4, 5].indexOf(boardSize), pot: 0,
      playerFolded: true, opponentCardsRevealed: false,
    })
    const folded = harness.game
    for (const action of ['Pas (Fold)', 'Odkryj flop', 'Odkryj turn', 'Odkryj river', 'Pokaż karty przeciwnika']) {
      expect(button(action).props.disabled).toBe(true)
      click(action)
      expect(harness.game).toBe(folded)
    }
    const html = renderToStaticMarkup(createElement(TexasHoldemGame))
    expect(html).toContain('Pasujesz. Wygrywa przeciwnik.')
    expect(html).toContain('Rozdanie zakończone — pas')
    expect(html.match(/aria-label="Karta zakryta"/g)).toHaveLength(2)
    expect(html).not.toContain('Twój układ:')
    expect(html).not.toContain('Układ przeciwnika:')
  })

  test('po pasie pozwala rozdać ponownie z zachowaniem sald', () => {
    click('Nowe rozdanie')
    click('Pas (Fold)')
    expect(button('Nowe rozdanie').props.disabled).toBe(false)
    click('Nowe rozdanie')
    expect(chips()).toMatchObject({
      playerChips: 980, opponentChips: 1000, pot: 20,
      playerFolded: false, opponentCardsRevealed: false,
    })
    expect(button('Pas (Fold)').props.disabled).toBe(false)
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).not.toContain('Pasujesz.')
  })

  test('po pasie pozwala zresetować sesję', () => {
    click('Nowe rozdanie')
    click('Pas (Fold)')
    expect(button('Resetuj sesję').props.disabled).toBe(false)
    click('Resetuj sesję')
    expect(harness.game).toBeNull()
  })

  test('pas po rozliczeniu odkrytych kart nie zmienia sald ani wyniku', () => {
    click('Nowe rozdanie')
    finishRound()
    const settled = harness.game
    expect(button('Pas (Fold)').props.disabled).toBe(true)
    click('Pas (Fold)')
    expect(harness.game).toBe(settled)
  })
})

describe('zakład i automatyczny Call', () => {
  test.each([0, 3, 4, 5])('zakład na etapie z %i kartami pobiera po 20 i zamyka rundę licytacji', (boardSize) => {
    click('Nowe rozdanie')
    if (boardSize >= 3) checkAndAdvance('Odkryj flop')
    if (boardSize >= 4) checkAndAdvance('Odkryj turn')
    if (boardSize >= 5) checkAndAdvance('Odkryj river')
    const beforeChips = chips()
    const beforeCards = chips().communityCards
    expect(button('Postaw 20 (Bet)').props.disabled).toBe(false)
    click('Postaw 20 (Bet)')
    expect(chips()).toMatchObject({
      playerChips: beforeChips.playerChips - 20, opponentChips: beforeChips.opponentChips - 20, pot: beforeChips.pot + 40,
      bettingRoundComplete: true, betThisStreet: true,
    })
    expect(chips().communityCards).toBe(beforeCards)
    const after = harness.game
    for (const action of ['Postaw 20 (Bet)', 'Czekaj (Check)']) {
      expect(button(action).props.disabled).toBe(true)
      click(action)
      expect(harness.game).toBe(after)
    }
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('Przeciwnik wyrównuje 20 (Call).')
  })

  test('cztery zakłady tworzą pulę 180, wypłacaną zwycięzcy tylko raz', () => {
    click('Nowe rozdanie')
    for (const action of ['Odkryj flop', 'Odkryj turn', 'Odkryj river', 'Pokaż karty przeciwnika']) {
      expect(chips().betThisStreet).toBe(false)
      expect(button('Postaw 20 (Bet)').props.disabled).toBe(false)
      click('Postaw 20 (Bet)')
      expect(button(action).props.disabled).toBe(false)
      click(action)
    }
    expect(chips()).toMatchObject({ playerChips: 1090, opponentChips: 910, pot: 0, settledPot: 180 })
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('Pula 180 żetonów')
    const settled = harness.game
    click('Pokaż karty przeciwnika')
    expect(harness.game).toBe(settled)
    click('Nowe rozdanie')
    expect(chips()).toMatchObject({ playerChips: 1080, opponentChips: 900, pot: 20, settledPot: 0, betThisStreet: false })
  })

  test.each(['loss', 'draw', 'fold'])('rozlicza powiększoną pulę: %s', (outcome) => {
    if (outcome === 'loss') prepareDeck('Ks As Kh Ah 3c 2c 4d 7h 5c 9s 6c Jc')
    if (outcome === 'draw') prepareDeck('2c 4c 3d 5d 6s 10h Jh Qh 7s Kh 8s Ah')
    click('Nowe rozdanie')
    click('Postaw 20 (Bet)')
    if (outcome === 'fold') click('Pas (Fold)')
    else finishRound()
    expect(chips()).toMatchObject({
      playerChips: outcome === 'draw' ? 1000 : outcome === 'fold' ? 970 : 910,
      opponentChips: outcome === 'draw' ? 1000 : outcome === 'fold' ? 1030 : 1090,
      pot: 0, settledPot: outcome === 'fold' ? 60 : 180,
    })
    const html = renderToStaticMarkup(createElement(TexasHoldemGame))
    expect(html).toContain(outcome === 'draw' ? 'każdy gracz otrzymuje 90 żetonów' : outcome === 'fold' ? 'Pula 60 żetonów' : 'Pula 180 żetonów')
  })

  test.each(['playerChips', 'opponentChips'] as const)('blokuje zakład przy braku żetonów: %s', (side) => {
    click('Nowe rozdanie')
    harness.game = {
      ...chips(),
      playerChips: side === 'playerChips' ? 10 : 1970,
      opponentChips: side === 'opponentChips' ? 10 : 1970,
    }
    expect(button('Postaw 20 (Bet)').props.disabled).toBe(true)
    const before = harness.game
    click('Postaw 20 (Bet)')
    expect(harness.game).toBe(before)
    expect(button('Czekaj (Check)').props.disabled).toBe(false)
  })

  test('po wpłacie ostatnich 20 żetonów nadal pozwala dokończyć rozdanie przez Check', () => {
    click('Nowe rozdanie')
    harness.game = { ...chips(), playerChips: 20, opponentChips: 1960 }
    click('Postaw 20 (Bet)')
    expect(chips()).toMatchObject({ playerChips: 0, opponentChips: 1940, pot: 60 })
    click('Odkryj flop')
    expect(button('Postaw 20 (Bet)').props.disabled).toBe(true)
    checkAndAdvance('Odkryj turn')
    checkAndAdvance('Odkryj river')
    checkAndAdvance('Pokaż karty przeciwnika')
    expect(chips()).toMatchObject({ playerChips: 60, opponentChips: 1940, pot: 0 })
  })

  test('blokuje Bet przed rozdaniem, po Check, po pasie i po rozstrzygnięciu', () => {
    for (const phase of ['before', 'checked', 'folded', 'showdown']) {
      harness.game = null
      if (phase !== 'before') {
        click('Nowe rozdanie')
        if (phase === 'checked') click('Czekaj (Check)')
        if (phase === 'folded') click('Pas (Fold)')
        if (phase === 'showdown') finishRound()
      }
      const previous = harness.game
      expect(button('Postaw 20 (Bet)').props.disabled).toBe(true)
      click('Postaw 20 (Bet)')
      expect(harness.game).toBe(previous)
    }
  })
})

describe('zakład przeciwnika i odpowiedź gracza', () => {
  test.each([
    { boardSize: 0, next: 'Odkryj flop' },
    { boardSize: 3, next: 'Odkryj turn' },
    { boardSize: 4, next: 'Odkryj river' },
    { boardSize: 5, next: 'Pokaż karty przeciwnika' },
  ])('Check, zakład przeciwnika i Call na etapie $boardSize', ({ boardSize, next }) => {
    click('Nowe rozdanie')
    if (boardSize >= 3) checkAndAdvance('Odkryj flop')
    if (boardSize >= 4) checkAndAdvance('Odkryj turn')
    if (boardSize >= 5) checkAndAdvance('Odkryj river')
    expect(chips().communityCards).toHaveLength(boardSize)
    const before = chips()
    click('Czekaj (Check)')
    expect(chips()).toMatchObject({
      playerChips: before.playerChips,
      opponentChips: before.opponentChips - 20,
      pot: before.pot + 20,
      amountToCall: 20,
      bettingRoundComplete: false,
    })
    expect(chips().communityCards).toBe(before.communityCards)
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('Do wyrównania: 20')
    const pending = harness.game
    for (const action of ['Czekaj (Check)', 'Postaw 20 (Bet)', 'Odkryj flop', 'Odkryj turn', 'Odkryj river', 'Pokaż karty przeciwnika']) {
      expect(button(action).props.disabled).toBe(true)
      click(action)
      expect(harness.game).toBe(pending)
    }
    expect(button('Sprawdź 20 (Call)').props.disabled).toBe(false)
    click('Sprawdź 20 (Call)')
    expect(chips()).toMatchObject({
      playerChips: before.playerChips - 20,
      opponentChips: before.opponentChips - 20,
      pot: before.pot + 40,
      amountToCall: 0, bettingRoundComplete: true,
    })
    const called = harness.game
    expect(button('Sprawdź 20 (Call)').props.disabled).toBe(true)
    click('Sprawdź 20 (Call)')
    expect(harness.game).toBe(called)
    expect(button(next).props.disabled).toBe(false)
    click(next)
    if (boardSize < 5) {
      expect(chips()).toMatchObject({ amountToCall: 0, bettingRoundComplete: false, opponentBetThisStreet: false })
      expect(button('Czekaj (Check)').props.disabled).toBe(false)
    } else {
      expect(chips()).toMatchObject({ playerChips: 1090, opponentChips: 910, settledPot: 180, pot: 0 })
    }
  })

  test('Fold wobec zakładu nie pobiera Call i pozostawia karty przeciwnika zakryte', () => {
    click('Nowe rozdanie')
    click('Czekaj (Check)')
    click('Pas (Fold)')
    expect(chips()).toMatchObject({
      playerChips: 990, opponentChips: 1010, pot: 0,
      settledPot: 40, amountToCall: 0, opponentCardsRevealed: false,
    })
    const folded = harness.game
    click('Sprawdź 20 (Call)')
    click('Pas (Fold)')
    expect(harness.game).toBe(folded)
    const html = renderToStaticMarkup(createElement(TexasHoldemGame))
    expect(html.match(/aria-label="Karta zakryta"/g)).toHaveLength(2)
    expect(html).not.toContain('Do wyrównania:')
    click('Nowe rozdanie')
    expect(chips()).toMatchObject({ playerChips: 980, opponentChips: 1000, amountToCall: 0, opponentBetThisStreet: false })
  })

  test.each(['playerChips', 'opponentChips'] as const)('przeciwnik czeka, gdy brakuje środków na pełny zakład: %s', (side) => {
    click('Nowe rozdanie')
    harness.game = {
      ...chips(),
      playerChips: side === 'playerChips' ? 10 : 1970,
      opponentChips: side === 'opponentChips' ? 10 : 1970,
    }
    const before = chips()
    click('Czekaj (Check)')
    expect(chips()).toEqual({ ...before, bettingRoundComplete: true, history: [...before.history, 'Preflop: Ty: Check.', 'Preflop: Przeciwnik: Check.'] })
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('Obaj gracze czekają.')
    expect(button('Sprawdź 20 (Call)').props.disabled).toBe(true)
    expect(button('Odkryj flop').props.disabled).toBe(false)
  })

  test('Call może wykorzystać ostatnie 20 żetonów gracza', () => {
    click('Nowe rozdanie')
    harness.game = { ...chips(), playerChips: 20, opponentChips: 1960 }
    click('Czekaj (Check)')
    click('Sprawdź 20 (Call)')
    expect(chips()).toMatchObject({ playerChips: 0, opponentChips: 1940, pot: 60, amountToCall: 0 })
    click('Odkryj flop')
    checkAndAdvance('Odkryj turn')
    checkAndAdvance('Odkryj river')
    checkAndAdvance('Pokaż karty przeciwnika')
    expect(chips()).toMatchObject({ playerChips: 60, opponentChips: 1940, pot: 0 })
  })

  test('Call jest zablokowany bez zakładu, po zakończeniu i przy niewystarczającym saldzie', () => {
    expect(button('Sprawdź 20 (Call)').props.disabled).toBe(true)
    click('Sprawdź 20 (Call)')
    expect(harness.game).toBeNull()
    click('Nowe rozdanie')
    const initial = harness.game
    click('Sprawdź 20 (Call)')
    expect(harness.game).toBe(initial)
    finishRound()
    const ended = harness.game
    expect(button('Sprawdź 20 (Call)').props.disabled).toBe(true)
    click('Sprawdź 20 (Call)')
    click('Czekaj (Check)')
    expect(harness.game).toBe(ended)
    click('Nowe rozdanie')
    click('Czekaj (Check)')
    harness.game = { ...chips(), playerChips: 10, opponentChips: 1950 }
    const poor = harness.game
    expect(button('Sprawdź 20 (Call)').props.disabled).toBe(true)
    click('Sprawdź 20 (Call)')
    expect(harness.game).toBe(poor)
  })
})

describe('podbicie do 40 i odpowiedź przeciwnika', () => {
  test.each([
    { boardSize: 0, next: 'Odkryj flop' },
    { boardSize: 3, next: 'Odkryj turn' },
    { boardSize: 4, next: 'Odkryj river' },
    { boardSize: 5, next: 'Pokaż karty przeciwnika' },
  ])('Raise na etapie $boardSize pobiera 40 od gracza i tylko 20 od przeciwnika', ({ boardSize, next }) => {
    click('Nowe rozdanie')
    if (boardSize >= 3) checkAndAdvance('Odkryj flop')
    if (boardSize >= 4) checkAndAdvance('Odkryj turn')
    if (boardSize >= 5) checkAndAdvance('Odkryj river')
    click('Czekaj (Check)')
    const before = chips()
    expect(button('Podbij do 40 (Raise)').props.disabled).toBe(false)
    click('Podbij do 40 (Raise)')
    expect(chips()).toMatchObject({
      playerChips: before.playerChips - 40,
      opponentChips: before.opponentChips - 20,
      pot: before.pot + 60,
      amountToCall: 0,
      bettingRoundComplete: true,
      raisedThisStreet: true,
    })
    expect(chips().communityCards).toBe(before.communityCards)
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('Podbijasz do 40. Przeciwnik dopłaca 20 (Call).')
    const raised = harness.game
    for (const action of ['Podbij do 40 (Raise)', 'Sprawdź 20 (Call)', 'Czekaj (Check)', 'Postaw 20 (Bet)']) {
      expect(button(action).props.disabled).toBe(true)
      click(action)
      expect(harness.game).toBe(raised)
    }
    expect(button(next).props.disabled).toBe(false)
    click(next)
    if (boardSize < 5) {
      expect(chips()).toMatchObject({ raisedThisStreet: false, bettingRoundComplete: false, amountToCall: 0 })
      expect(button('Podbij do 40 (Raise)').props.disabled).toBe(true)
    }
  })

  test.each(['win', 'loss', 'draw'])('rozlicza pulę 340 po czterech podbiciach: %s', (outcome) => {
    if (outcome === 'loss') prepareDeck('Ks As Kh Ah 3c 2c 4d 7h 5c 9s 6c Jc')
    if (outcome === 'draw') prepareDeck('2c 4c 3d 5d 6s 10h Jh Qh 7s Kh 8s Ah')
    click('Nowe rozdanie')
    for (const next of ['Odkryj flop', 'Odkryj turn', 'Odkryj river', 'Pokaż karty przeciwnika']) {
      click('Czekaj (Check)')
      click('Podbij do 40 (Raise)')
      click(next)
    }
    expect(chips()).toMatchObject({
      playerChips: outcome === 'win' ? 1170 : outcome === 'loss' ? 830 : 1000,
      opponentChips: outcome === 'win' ? 830 : outcome === 'loss' ? 1170 : 1000,
      pot: 0, settledPot: 340,
    })
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain(
      outcome === 'draw' ? 'każdy gracz otrzymuje 170 żetonów' : 'Pula 340 żetonów',
    )
    const settled = harness.game
    click('Podbij do 40 (Raise)')
    click('Pokaż karty przeciwnika')
    expect(harness.game).toBe(settled)
    click('Nowe rozdanie')
    expect(chips()).toMatchObject({ raisedThisStreet: false, settledPot: 0 })
  })

  test.each(['player', 'opponent'])('blokuje podbicie przy braku środków: %s, ale zostawia Call', (side) => {
    click('Nowe rozdanie')
    harness.game = {
      ...chips(),
      playerChips: side === 'player' ? 30 : 1950,
      opponentChips: side === 'opponent' ? 30 : 1950,
    }
    click('Czekaj (Check)')
    expect(button('Podbij do 40 (Raise)').props.disabled).toBe(true)
    const pending = harness.game
    click('Podbij do 40 (Raise)')
    expect(harness.game).toBe(pending)
    expect(button('Sprawdź 20 (Call)').props.disabled).toBe(false)
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('Podbicie niedostępne')
    click('Sprawdź 20 (Call)')
    expect(chips().amountToCall).toBe(0)
  })

  test.each(['player', 'opponent'])('pozwala wykorzystać dokładnie dostępne środki: %s', (side) => {
    click('Nowe rozdanie')
    harness.game = {
      ...chips(),
      playerChips: side === 'player' ? 40 : 1940,
      opponentChips: side === 'opponent' ? 40 : 1940,
    }
    click('Czekaj (Check)')
    expect(button('Podbij do 40 (Raise)').props.disabled).toBe(false)
    click('Podbij do 40 (Raise)')
    expect(chips()).toMatchObject({
      playerChips: side === 'player' ? 0 : 1900,
      opponentChips: side === 'opponent' ? 0 : 1900,
      pot: 100,
    })
    click('Odkryj flop')
    checkAndAdvance('Odkryj turn')
    checkAndAdvance('Odkryj river')
    checkAndAdvance('Pokaż karty przeciwnika')
    expect(chips().pot).toBe(0)
  })

  test('blokuje Raise przed rozdaniem, bez zakładu, po Bet, Call i Fold', () => {
    for (const phase of ['before', 'initial', 'bet', 'call', 'fold']) {
      harness.game = null
      if (phase !== 'before') {
        click('Nowe rozdanie')
        if (phase === 'bet') click('Postaw 20 (Bet)')
        if (phase === 'call' || phase === 'fold') {
          click('Czekaj (Check)')
          click(phase === 'call' ? 'Sprawdź 20 (Call)' : 'Pas (Fold)')
        }
      }
      const previous = harness.game
      expect(button('Podbij do 40 (Raise)').props.disabled).toBe(true)
      click('Podbij do 40 (Raise)')
      expect(harness.game).toBe(previous)
    }
  })

  test('pas na następnym etapie przekazuje pulę zawierającą wcześniejsze podbicie', () => {
    click('Nowe rozdanie')
    click('Czekaj (Check)')
    click('Podbij do 40 (Raise)')
    click('Odkryj flop')
    click('Pas (Fold)')
    expect(chips()).toMatchObject({ playerChips: 950, opponentChips: 1050, pot: 0, settledPot: 100 })
  })
})

describe('rzeczywista strategia w interfejsie', () => {
  test('słaba ręka przeciwnika daje Check, a para Bet', () => {
    harness.realStrategy = true
    prepareDeck('As 7s Ah 2h 3c 4c 6d 9s 5c Jh 8c Qd')
    click('Nowe rozdanie')
    click('Czekaj (Check)')
    expect(chips()).toMatchObject({ playerChips: 990, opponentChips: 990, pot: 20, amountToCall: 0, bettingRoundComplete: true })
    expect(button('Odkryj flop').props.disabled).toBe(false)
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('Obaj gracze czekają.')
    harness.game = null
    prepareDeck('As Ks Ah Kh 3c 2c 4d 7h 5c 9s 6c Jc')
    click('Nowe rozdanie')
    click('Czekaj (Check)')
    expect(chips()).toMatchObject({ playerChips: 990, opponentChips: 970, pot: 40, amountToCall: 20, bettingRoundComplete: false })
    expect(button('Sprawdź 20 (Call)').props.disabled).toBe(false)
  })

  test('pas przeciwnika wypłaca pulę raz, ukrywa jego karty i odblokowuje nową grę', () => {
    harness.realStrategy = true
    prepareDeck('As 7s Ah 2h 3c 4c 6d 9s 5c Jh 8c Qd')
    click('Nowe rozdanie')
    click('Postaw 20 (Bet)')
    expect(chips()).toMatchObject({ opponentFolded: false, pot: 60 })
    click('Odkryj flop')
    click('Postaw 20 (Bet)')
    expect(chips()).toMatchObject({ playerChips: 1030, opponentChips: 970, pot: 0, settledPot: 80, opponentFolded: true, opponentCardsRevealed: false })
    const ended = harness.game
    for (const action of ['Czekaj (Check)', 'Postaw 20 (Bet)', 'Sprawdź 20 (Call)', 'Podbij do 40 (Raise)', 'Pas (Fold)', 'Odkryj flop', 'Odkryj turn', 'Odkryj river', 'Pokaż karty przeciwnika']) {
      expect(button(action).props.disabled).toBe(true)
      click(action)
      expect(harness.game).toBe(ended)
    }
    const html = renderToStaticMarkup(createElement(TexasHoldemGame))
    expect(html).toContain('Przeciwnik pasuje. Wygrywasz!')
    expect(html.match(/aria-label="Karta zakryta"/g)).toHaveLength(2)
    expect(html).not.toContain('Twój układ:')
    expect(button('Nowe rozdanie').props.disabled).toBe(false)
    expect(button('Resetuj sesję').props.disabled).toBe(false)
    click('Nowe rozdanie')
    expect(chips()).toMatchObject({ playerChips: 1020, opponentChips: 960, pot: 20, opponentFolded: false })
    click('Postaw 20 (Bet)')
    click('Odkryj flop')
    click('Postaw 20 (Bet)')
    click('Resetuj sesję')
    expect(harness.game).toBeNull()
  })

  test('król przed flopem daje Call i strategia otrzymuje tylko dozwolone informacje', () => {
    harness.realStrategy = true
    prepareDeck('As Ks Ah 8h 3c 2c 4d 7h 5c 9s 6c Jc')
    click('Nowe rozdanie')
    click('Postaw 20 (Bet)')
    expect(chips()).toMatchObject({ playerChips: 970, opponentChips: 970, pot: 60, opponentFolded: false, bettingRoundComplete: true })
    expect(Object.keys(harness.decisionInput as object).sort()).toEqual([
      'amountToCall', 'betAmount', 'communityCards', 'opponentChips', 'opponentHand', 'playerChips',
    ])
    expect(harness.decisionInput).toMatchObject({ amountToCall: 20, opponentChips: 990, playerChips: 970 })
  })

  test('strategia ponownie ocenia karty po flopie i może wtedy spasować', () => {
    harness.realStrategy = true
    prepareDeck('As Ks Ah 8h 3c 2c 4d 7h 5c 9s 6c Jc')
    click('Nowe rozdanie')
    click('Postaw 20 (Bet)')
    click('Odkryj flop')
    click('Postaw 20 (Bet)')
    expect(chips()).toMatchObject({ playerChips: 1030, opponentChips: 970, settledPot: 80, pot: 0, opponentFolded: true })
    expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('Przeciwnik pasuje. Wygrywasz!')
  })
})

test('wyświetla historię i zaczyna nową przy następnym rozdaniu', () => {
  expect(renderToStaticMarkup(createElement(TexasHoldemGame))).not.toContain('Historia rozdania')
  click('Nowe rozdanie')
  click('Czekaj (Check)')
  click('Sprawdź 20 (Call)')
  const html = renderToStaticMarkup(createElement(TexasHoldemGame))
  expect(html).toContain('Historia rozdania')
  expect(html).toContain('Preflop: Ty: Call 20. Pula: 60.')
  click('Pas (Fold)')
  click('Nowe rozdanie')
  const fresh = renderToStaticMarkup(createElement(TexasHoldemGame))
  expect(fresh).toContain('Wpisowe: po 10 żetonów.')
  expect(fresh).not.toContain('Preflop: Ty: Call')
})

test('pokazuje cenę Call wyłącznie podczas oczekiwania na odpowiedź', () => {
  expect(renderToStaticMarkup(createElement(TexasHoldemGame))).not.toContain('Pot odds')
  click('Nowe rozdanie')
  expect(renderToStaticMarkup(createElement(TexasHoldemGame))).not.toContain('Pot odds')
  click('Czekaj (Check)')
  const pending = renderToStaticMarkup(createElement(TexasHoldemGame))
  expect(pending).toContain('Pot odds — cena sprawdzenia')
  expect(pending).toContain('33,3%')
  expect(pending).toContain('20 / 60 × 100%')
  expect(pending).toContain('Szacowanie equity możesz uruchomić w panelu Monte Carlo.')
  click('Sprawdź 20 (Call)')
  expect(renderToStaticMarkup(createElement(TexasHoldemGame))).not.toContain('Pot odds')
  click('Odkryj flop')
  click('Czekaj (Check)')
  expect(renderToStaticMarkup(createElement(TexasHoldemGame))).toContain('20 / 100 × 100%')
  click('Pas (Fold)')
  expect(renderToStaticMarkup(createElement(TexasHoldemGame))).not.toContain('Pot odds')
})


test('zmiana kart wymienia panel equity, a zakończenie rozdania go usuwa', () => {
  function panel(node: ReactNode): ReactElement<Parameters<typeof EquityPanel>[0]> | undefined {
    if (Array.isArray(node)) {
      for (const child of node) {
        const found = panel(child)
        if (found) return found
      }
    } else if (isValidElement<{ children?: ReactNode }>(node)) {
      if (node.type === EquityPanel) return node as ReactElement<Parameters<typeof EquityPanel>[0]>
      return panel(node.props.children)
    }
  }
  expect(panel(TexasHoldemGame())).toBeUndefined()
  click('Nowe rozdanie')
  const initial = panel(TexasHoldemGame())
  expect(initial).toBeDefined()
  expect(Object.keys(initial!.props).sort()).toEqual(['communityCards', 'playerHand', 'potOdds'])
  click('Czekaj (Check)')
  expect(panel(TexasHoldemGame())?.key).toBe(initial?.key)
  expect(panel(TexasHoldemGame())?.props.potOdds?.minimumEquity).toBeCloseTo(1 / 3)
  click('Sprawdź 20 (Call)')
  click('Odkryj flop')
  expect(panel(TexasHoldemGame())?.key).not.toBe(initial?.key)
  expect(panel(TexasHoldemGame())?.props.communityCards).toHaveLength(3)
  click('Pas (Fold)')
  expect(panel(TexasHoldemGame())).toBeUndefined()
  click('Nowe rozdanie')
  expect(panel(TexasHoldemGame())?.props.communityCards).toHaveLength(0)
})
