import { describe, expect, test } from 'vitest'
import { deck } from './blackjack'
import {
  startNewDeal, resetSession, revealFlop, revealNextCard,
  check, bet, call, raise, fold, revealOpponent, getShowdown, getPotOdds, getCallExpectedValue,
} from './texasHoldem'
import type { PokerDeal } from './texasHoldem'

function requireGame(game: PokerDeal | null): PokerDeal {
  if (game === null) throw new Error('Brak rozdania')
  return game
}

function freezeGame(game: PokerDeal) {
  Object.freeze(game.history)
  for (const cards of [
    game.playerHand, game.opponentHand, game.remainingDeck,
    game.communityCards, game.burnedCards,
  ]) {
    cards.forEach(Object.freeze)
    Object.freeze(cards)
  }
  return Object.freeze(game)
}

function newGame() {
  // Para przed flopem, trójka od flopa: rzeczywista strategia stawia i sprawdza.
  const prefix = [
    { rank: 'A', suit: 'spades' }, { rank: 'K', suit: 'spades' },
    { rank: 'A', suit: 'hearts' }, { rank: 'K', suit: 'hearts' },
    { rank: '3', suit: 'clubs' }, { rank: 'K', suit: 'diamonds' },
    { rank: '4', suit: 'diamonds' }, { rank: '7', suit: 'hearts' },
    { rank: '5', suit: 'clubs' }, { rank: '9', suit: 'spades' },
    { rank: '6', suit: 'clubs' }, { rank: 'J', suit: 'clubs' },
  ] as import('./blackjack').Card[]
  const ordered = [...prefix, ...deck.filter(card => !prefix.some(used => used.rank === card.rank && used.suit === card.suit))]
  return requireGame(startNewDeal(null, ordered.map(card => ({ ...card }))))
}

describe('samodzielny moduł Texas Hold’em', () => {
  test('rozdaje z przekazanej talii i nie zmienia jej', () => {
    const cards = deck.map((card) => Object.freeze({ ...card }))
    Object.freeze(cards)
    const first = requireGame(startNewDeal(null, cards))
    const second = requireGame(startNewDeal(null, cards))
    expect(first).toEqual(second)
    expect(first.playerHand).toEqual([cards[0], cards[2]])
    expect(first.opponentHand).toEqual([cards[1], cards[3]])
    expect(first.remainingDeck).toEqual(cards.slice(4))
    expect(cards).toEqual(deck)
  })

  test('pozwala przeprowadzić całe rozdanie bez Reacta, zachowując poprzednie stany', () => {
    let game = freezeGame(newGame())
    const initial = structuredClone(game)
    const moves = [
      check, raise, revealFlop,
      bet, (state: PokerDeal | null) => revealNextCard(state, 3),
      check, call, (state: PokerDeal | null) => revealNextCard(state, 4),
      check, raise, revealOpponent,
    ]
    for (const move of moves) {
      const previous = structuredClone(game)
      const next = requireGame(move(game))
      expect(game).toEqual(previous)
      expect(next.playerChips + next.opponentChips + next.pot).toBe(2000)
      expect(next).toEqual(move(game))
      game = freezeGame(next)
    }
    expect(initial.pot).toBe(20)
    expect(game.settledPot).toBe(260)
    expect(game.pot).toBe(0)
    expect(game.communityCards).toHaveLength(5)
    expect(game.burnedCards).toHaveLength(3)
    expect(game.remainingDeck).toHaveLength(40)
    const allCards = [
      ...game.playerHand, ...game.opponentHand, ...game.communityCards,
      ...game.burnedCards, ...game.remainingDeck,
    ]
    expect(new Set(allCards.map(card => card.rank + '-' + card.suit)).size).toBe(52)
    expect(getShowdown(game)).not.toBeNull()
  })

  test('nie ujawnia wyniku przed odsłonięciem przeciwnika ani po pasie', () => {
    expect(getShowdown(null)).toBeNull()
    let game = newGame()
    expect(getShowdown(game)).toBeNull()
    game = requireGame(revealFlop(bet(game)))
    game = requireGame(revealNextCard(bet(game), 3))
    game = requireGame(revealNextCard(bet(game), 4))
    game = requireGame(bet(game))
    expect(getShowdown(game)).toBeNull()
    const folded = requireGame(fold(freezeGame(game)))
    expect(getShowdown(folded)).toBeNull()
    expect(getShowdown(requireGame(revealOpponent(game)))).not.toBeNull()
  })

  test('zwraca ten sam stan dla niedozwolonych akcji i nie kasuje aktywnej puli', () => {
    const game = freezeGame(newGame())
    for (const move of [resetSession, revealFlop, call, raise, revealOpponent]) {
      expect(move(game)).toBe(game)
    }
    expect(revealNextCard(game, 3)).toBe(game)
    expect(startNewDeal(game, deck)).toBe(game)
    const pending = freezeGame(requireGame(check(game)))
    expect(check(pending)).toBe(pending)
    expect(bet(pending)).toBe(pending)
    expect(resetSession(pending)).toBe(pending)
  })

  test('obsługuje Fold, reset i kolejne rozdanie bez komponentu', () => {
    const game = freezeGame(newGame())
    const folded = freezeGame(requireGame(fold(check(game))))
    expect(folded).toMatchObject({ playerChips: 990, opponentChips: 1010, pot: 0 })
    expect(call(folded)).toBe(folded)
    expect(raise(folded)).toBe(folded)
    expect(resetSession(folded)).toBeNull()
    const next = requireGame(startNewDeal(folded, deck))
    expect(next).toMatchObject({ playerChips: 980, opponentChips: 1000, pot: 20 })
  })

  test('bez rozdania akcje nie tworzą stanu ani żetonów', () => {
    for (const move of [resetSession, revealFlop, check, bet, call, raise, fold, revealOpponent]) {
      expect(move(null)).toBeNull()
    }
    expect(revealNextCard(null, 3)).toBeNull()
  })
})

describe('integracja strategii z modułem rozdania', () => {
  test('zmiana kart gracza i ukrytej talii nie zmienia decyzji przeciwnika', () => {
    const game = newGame()
    const alternate = {
      ...game,
      playerHand: [{ rank: '2', suit: 'clubs' }, { rank: '3', suit: 'diamonds' }] as import('./blackjack').Card[],
      remainingDeck: [...game.remainingDeck].reverse(),
    }
    for (const move of [check, bet]) {
      const first = requireGame(move(freezeGame(game)))
      const second = requireGame(move(freezeGame(alternate)))
      expect(second.amountToCall).toBe(first.amountToCall)
      expect(second.opponentFolded).toBe(first.opponentFolded)
      expect(second.opponentChips).toBe(first.opponentChips)
      expect(second.pot).toBe(first.pot)
    }
  })

  test('mocny przeciwnik wyrównuje Raise, zachowując żetony i stan wejściowy', () => {
    const pending = freezeGame(requireGame(check(newGame())))
    const raised = requireGame(raise(pending))
    expect(raised).toMatchObject({ playerChips: 950, opponentChips: 950, pot: 100, opponentFolded: false })
    expect(pending.pot).toBe(40)
  })

  test('pas przeciwnika kończy rozdanie także na riverze', () => {
    let game = newGame()
    // W pełni określony stan rivera: przeciwnik ma tylko wysoką kartę.
    game = {
      ...game,
      opponentHand: [{ rank: '7', suit: 'spades' }, { rank: '2', suit: 'hearts' }],
      communityCards: [
        { rank: '3', suit: 'clubs' }, { rank: '5', suit: 'diamonds' },
        { rank: '9', suit: 'hearts' }, { rank: 'J', suit: 'spades' }, { rank: 'Q', suit: 'clubs' },
      ],
    }
    const ended = requireGame(bet(freezeGame(game)))
    expect(ended).toMatchObject({ playerChips: 1010, opponentChips: 990, opponentFolded: true, pot: 0, settledPot: 40 })
    expect(revealOpponent(ended)).toBe(ended)
    expect(getShowdown(ended)).toBeNull()
  })
})

describe('historia rozdania', () => {
  test('zapisuje Check, Bet, Raise i dopłatę w kolejności, bez zmiany starej historii', () => {
    const game = freezeGame(newGame())
    const pending = requireGame(check(game))
    const raised = requireGame(raise(freezeGame(pending)))
    expect(game.history).toEqual(['Preflop: Nowe rozdanie. Wpisowe: po 10 żetonów. Pula: 20.'])
    expect(raised.history).toEqual([
      ...game.history,
      'Preflop: Ty: Check.',
      'Preflop: Przeciwnik: Bet 20. Pula: 40.',
      'Preflop: Ty: Raise do 40, wpłata 40. Pula: 80.',
      'Preflop: Przeciwnik: Call 20. Pula: 100.',
    ])
    expect(raise(raised)).toBe(raised)
    const flop = requireGame(revealFlop(raised))
    expect(flop.history.at(-1)).toBe('Flop: Odkryto trzy karty wspólne.')
    const withBet = requireGame(bet(flop))
    expect(withBet.history.slice(-2)).toEqual([
      'Flop: Ty: Bet 20. Pula: 120.',
      'Flop: Przeciwnik: Call 20. Pula: 140.',
    ])
    const turn = requireGame(revealNextCard(withBet, 3))
    expect(turn.history.at(-1)).toBe('Turn: Odkryto czwartą kartę wspólną.')
    const called = requireGame(call(check(turn)))
    expect(called.history.at(-1)).toBe('Turn: Ty: Call 20. Pula: 180.')
    const river = requireGame(revealNextCard(called, 4))
    expect(river.history.at(-1)).toBe('River: Odkryto piątą kartę wspólną.')
    const finished = requireGame(revealOpponent(call(check(river))))
    expect(finished.history.slice(-2)).toEqual([
      'River: Odkryto karty przeciwnika. Porównanie układów.',
      'River: Pula 220 żetonów trafia do przeciwnika.',
    ])
    expect(revealOpponent(finished)).toBe(finished)
  })

  test('zapisuje Check obu stron i Fold gracza, bez kart i powodów decyzji', () => {
    const game = { ...newGame(), playerChips: 10, opponentChips: 1970 }
    const checked = requireGame(check(game))
    expect(checked.history.slice(-2)).toEqual(['Preflop: Ty: Check.', 'Preflop: Przeciwnik: Check.'])
    const folded = requireGame(fold(checked))
    expect(folded.history.slice(-2)).toEqual(['Preflop: Ty: Fold.', 'Preflop: Pula 20 żetonów trafia do przeciwnika.'])
    expect(folded.history.join(' ')).not.toMatch(/spades|hearts|diamonds|clubs|para|trójka/)
    expect(fold(folded)).toBe(folded)
  })

  test('pas przeciwnika zachowuje wpis o zakładzie gracza i historia resetuje się z nowym rozdaniem', () => {
    const game: PokerDeal = {
      ...newGame(),
      communityCards: [{ rank: '5', suit: 'hearts' }, { rank: '8', suit: 'spades' }, { rank: 'J', suit: 'clubs' }],
      opponentHand: [{ rank: '7', suit: 'spades' }, { rank: '2', suit: 'hearts' }],
    }
    const ended = requireGame(bet(game))
    expect(ended.history.slice(-3)).toEqual([
      'Flop: Ty: Bet 20. Pula: 40.',
      'Flop: Przeciwnik: Fold.',
      'Flop: Pula 40 żetonów trafia do Ciebie.',
    ])
    expect(bet(ended)).toBe(ended)
    const next = requireGame(startNewDeal(ended, deck))
    expect(next.history).toEqual(game.history)
    expect(next.history).not.toBe(game.history)
    expect(resetSession(ended)).toBeNull()
  })

  test('zapisuje podział puli przy remisie', () => {
    const game: PokerDeal = {
      ...newGame(),
      playerHand: [{ rank: '2', suit: 'clubs' }, { rank: '3', suit: 'diamonds' }],
      opponentHand: [{ rank: '4', suit: 'clubs' }, { rank: '5', suit: 'diamonds' }],
      communityCards: [
        { rank: '10', suit: 'hearts' }, { rank: 'J', suit: 'hearts' },
        { rank: 'Q', suit: 'hearts' }, { rank: 'K', suit: 'hearts' }, { rank: 'A', suit: 'hearts' },
      ],
      bettingRoundComplete: true,
    }
    expect(requireGame(revealOpponent(game)).history.at(-1)).toBe('River: Remis. Każdy gracz otrzymuje 10 żetonów.')
  })
})

describe('pot odds', () => {
  test('przy puli 40 i koszcie 20 próg wynosi jedną trzecią', () => {
    const game = freezeGame(requireGame(check(newGame())))
    const odds = getPotOdds(game)
    expect(odds).toMatchObject({ callCost: 20, currentPot: 40, potAfterCall: 60 })
    expect(odds?.minimumEquity).toBeCloseTo(1 / 3)
    expect(game.pot).toBe(40)
    expect(game.amountToCall).toBe(20)
  })

  test('uwzględnia pulę z wcześniejszych etapów', () => {
    const flop = requireGame(revealFlop(call(check(newGame()))))
    const odds = getPotOdds(check(flop))
    expect(odds).toEqual({ callCost: 20, currentPot: 80, potAfterCall: 100, minimumEquity: 0.2 })
  })

  test('nie zależy od kart gracza ani przeciwnika', () => {
    const game = requireGame(check(newGame()))
    expect(getPotOdds({
      ...game,
      playerHand: [...game.opponentHand],
      opponentHand: [...game.playerHand],
      remainingDeck: [...game.remainingDeck].reverse(),
    })).toEqual(getPotOdds(game))
  })

  test('nie pokazuje progu bez oczekującego Call ani po zakończeniu', () => {
    const game = newGame()
    const pending = requireGame(check(game))
    expect(getPotOdds(null)).toBeNull()
    expect(getPotOdds(game)).toBeNull()
    expect(getPotOdds(call(pending))).toBeNull()
    expect(getPotOdds(raise(pending))).toBeNull()
    expect(getPotOdds(fold(pending))).toBeNull()
    expect(getPotOdds({ ...pending, opponentFolded: true })).toBeNull()
    expect(getPotOdds({ ...pending, opponentCardsRevealed: true })).toBeNull()
  })

  test('pozwala obliczyć próg dla ostatnich żetonów, ale ukrywa go przy braku środków', () => {
    const game = requireGame(check(newGame()))
    expect(getPotOdds({ ...game, playerChips: 20 })).not.toBeNull()
    expect(getPotOdds({ ...game, playerChips: 19 })).toBeNull()
  })
})

describe('wartość oczekiwana Call', () => {
  const odds = { callCost: 20, currentPot: 40, potAfterCall: 60, minimumEquity: 1 / 3 }
  test.each([[0, -20], [1, 40], [1 / 3, 0], [0.5, 10]])('equity %s daje EV %s', (equity, expected) => {
    expect(getCallExpectedValue(equity, odds)).toBeCloseTo(expected)
  })
  test('remis pewny zwraca połowę puli pomniejszoną o Call', () => {
    expect(getCallExpectedValue(0.5, { ...odds, currentPot: 100, potAfterCall: 120 })).toBe(40)
  })
  test.each([-0.1, 1.1, NaN, Infinity])('odrzuca błędne equity %s', equity => {
    expect(() => getCallExpectedValue(equity, odds)).toThrow()
  })
})

describe('statystyki i zamknięcie sesji', () => {
  test('liczy pas raz, zachowuje wynik między rozdaniami i resetuje sesję', () => {
    const first = freezeGame(newGame())
    const ended = requireGame(fold(first))
    expect(ended.stats).toEqual({ wins: 0, losses: 1, draws: 0, balance: -10 })
    expect(fold(ended)).toBe(ended)
    expect(revealOpponent(ended)).toBe(ended)
    const next = requireGame(startNewDeal(ended, deck))
    expect(next.stats).toEqual(ended.stats)
    expect(first.stats.losses).toBe(0)
    expect(resetSession(next)).toBe(next)
    expect(resetSession(ended)).toBeNull()
    expect(requireGame(startNewDeal(resetSession(ended), deck)).stats).toEqual(first.stats)
  })
  test('liczy zwycięstwo po pasie przeciwnika', () => {
    const game = { ...newGame(), communityCards: [{ rank: '5', suit: 'hearts' }, { rank: '8', suit: 'spades' }, { rank: 'J', suit: 'clubs' }], opponentHand: [{ rank: '2', suit: 'clubs' }, { rank: '7', suit: 'diamonds' }] } as PokerDeal
    const ended = requireGame(bet(game))
    expect(ended.opponentFolded).toBe(true)
    expect(ended.stats).toEqual({ wins: 1, losses: 0, draws: 0, balance: 10 })
    expect(bet(ended)).toBe(ended)
  })
  test.each(['win', 'loss', 'draw'])('rozlicza showdown %s dokładnie raz', outcome => {
    const cards = (ranks: string[], suit: import('./blackjack').Card['suit']) => ranks.map(rank => ({ rank, suit })) as import('./blackjack').Card[]
    const game = { ...newGame(), bettingRoundComplete: true,
      playerHand: cards(['A', 'A'], 'hearts'), opponentHand: cards(['K', 'K'], 'clubs'),
      communityCards: cards(['2', '4', '6', '8', '10'], 'diamonds') }
    game.playerHand = [{ rank: 'A', suit: 'hearts' }, { rank: 'A', suit: 'spades' }]
    game.opponentHand = [{ rank: 'K', suit: 'clubs' }, { rank: 'K', suit: 'spades' }]
    if (outcome !== 'draw') game.communityCards[4] = { rank: '10', suit: 'clubs' }
    if (outcome === 'loss') [game.playerHand, game.opponentHand] = [game.opponentHand, game.playerHand]
    const ended = requireGame(revealOpponent(game))
    expect(ended.stats).toEqual({ wins: +(outcome === 'win'), losses: +(outcome === 'loss'), draws: +(outcome === 'draw'), balance: outcome === 'win' ? 10 : outcome === 'loss' ? -10 : 0 })
    expect(revealOpponent(ended)).toBe(ended)
    expect(ended.playerChips + ended.opponentChips + ended.pot).toBe(2000)
  })
  test('kończy sesję bez wpisowego i pozwala grać przy zerze żetonów po wpisowym', () => {
    const ended = { ...requireGame(fold(newGame())), playerChips: 0, opponentChips: 2000 }
    expect(startNewDeal(ended, deck)).toBe(ended)
    expect(resetSession(ended)).toBeNull()
    let game = requireGame(startNewDeal({ ...ended, playerChips: 10, opponentChips: 1990 }, deck))
    expect(game.playerChips).toBe(0)
    expect(bet(game)).toBe(game)
    for (const action of [check, revealFlop, check, (g: PokerDeal | null) => revealNextCard(g, 3), check, (g: PokerDeal | null) => revealNextCard(g, 4), check, revealOpponent]) {
      game = requireGame(action(game))
      expect(game.playerChips + game.opponentChips + game.pot).toBe(2000)
      expect(Math.min(game.playerChips, game.opponentChips)).toBeGreaterThanOrEqual(0)
    }
    expect(game.opponentCardsRevealed).toBe(true)
  })
})
