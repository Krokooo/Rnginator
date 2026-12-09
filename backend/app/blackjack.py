"""Silnik blackjacka. Stan wewnętrzny nigdy nie jest odpowiedzią HTTP."""
from copy import deepcopy
from dataclasses import dataclass
from random import SystemRandom
from typing import Callable

BASE_BET = 10
STARTING_BALANCE = 1000


@dataclass(frozen=True)
class Card:
    rank: str
    suit: str


@dataclass
class Hand:
    cards: list[Card]
    bet: int = BASE_BET
    doubled: bool = False
    from_split: bool = False
    finished: bool = False
    result: str | None = None
    net_profit: int | None = None


@dataclass
class Round:
    hands: list[Hand]
    dealer: list[Card]
    deck: list[Card]
    active: int = 0
    finished: bool = False
    net_profit: int | None = None


@dataclass
class State:
    balance: int = STARTING_BALANCE
    revision: int = 0
    game: Round | None = None


class IllegalAction(ValueError):
    pass


def shuffled_deck() -> list[Card]:
    cards = [Card(rank, suit) for suit in ('clubs', 'diamonds', 'spades', 'hearts')
             for rank in ('2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A')]
    SystemRandom().shuffle(cards)
    return cards


def score(cards: list[Card]) -> int:
    total = sum(11 if c.rank == 'A' else 10 if c.rank in ('K', 'Q', 'J') else int(c.rank) for c in cards)
    aces = sum(c.rank == 'A' for c in cards)
    while total > 21 and aces:
        total -= 10
        aces -= 1
    return total


def natural(cards: list[Card]) -> bool:
    return len(cards) == 2 and score(cards) == 21


def allowed_actions(state: State) -> list[str]:
    game = state.game
    if game is None or game.finished:
        return (['start'] if state.balance >= BASE_BET else []) + ['reset']
    hand = game.hands[game.active]
    actions = ['stand']
    if not hand.finished and score(hand.cards) < 21 and game.deck:
        actions.append('hit')
        if len(hand.cards) == 2 and not hand.doubled and state.balance >= hand.bet:
            actions.append('double')
    if len(game.hands) == 1 and not hand.from_split and len(hand.cards) == 2 and hand.cards[0].rank == hand.cards[1].rank and state.balance >= hand.bet and len(game.deck) >= 2:
        actions.append('split')
    return actions


def winner(hand: Hand, dealer: list[Card]) -> str:
    p, d = score(hand.cards), score(dealer)
    if p > 21:
        return 'loss'
    if d > 21:
        return 'win'
    player_natural = not hand.from_split and natural(hand.cards)
    dealer_natural = natural(dealer)
    if player_natural or dealer_natural:
        return 'draw' if player_natural and dealer_natural else 'win' if player_natural else 'loss'
    return 'win' if p > d else 'loss' if p < d else 'draw'


def settle(state: State) -> None:
    game = state.game
    assert game is not None and not game.finished
    game.net_profit = 0
    for hand in game.hands:
        hand.result = winner(hand, game.dealer)
        payout = 0
        if hand.result == 'draw':
            payout = hand.bet
        elif hand.result == 'win':
            payout = hand.bet * 5 // 2 if not hand.from_split and natural(hand.cards) else hand.bet * 2
        hand.net_profit = payout - hand.bet
        hand.finished = True
        game.net_profit += hand.net_profit
        state.balance += payout
    game.finished = True


def advance(state: State) -> None:
    game = state.game
    assert game is not None
    for index, hand in enumerate(game.hands):
        if not hand.finished:
            game.active = index
            return
    if any(score(hand.cards) <= 21 for hand in game.hands):
        while score(game.dealer) < 17:
            if not game.deck:
                raise ValueError('Brak kart na turę krupiera')
            game.dealer.append(game.deck.pop(0))
    settle(state)


def apply_action(previous: State, action: str, deck_factory: Callable[[], list[Card]] = shuffled_deck) -> State:
    if action not in allowed_actions(previous):
        raise IllegalAction('Ta akcja nie jest teraz dozwolona.')
    state = deepcopy(previous)
    state.revision += 1
    if action == 'reset':
        return State(revision=state.revision)
    if action == 'start':
        cards = list(deck_factory())
        if len(cards) < 4:
            raise ValueError('Za mało kart do rozdania')
        state.balance -= BASE_BET
        state.game = Round([Hand([cards[0], cards[2]])], [cards[1], cards[3]], cards[4:])
        if natural(state.game.hands[0].cards) or natural(state.game.dealer):
            settle(state)
        return state
    game = state.game
    assert game is not None
    hand = game.hands[game.active]
    if action == 'split':
        state.balance -= hand.bet
        game.hands = [Hand([card, game.deck.pop(0)], bet=hand.bet, from_split=True) for card in hand.cards]
        for new_hand in game.hands:
            new_hand.finished = hand.cards[0].rank == 'A' or score(new_hand.cards) == 21
    elif action == 'stand':
        hand.finished = True
    else:
        if action == 'double':
            state.balance -= hand.bet
            hand.bet *= 2
            hand.doubled = True
        hand.cards.append(game.deck.pop(0))
        hand.finished = action == 'double' or score(hand.cards) >= 21
    advance(state)
    return state


def public_state(state: State, session_id: str) -> dict:
    def card(c: Card) -> dict:
        return {'rank': c.rank, 'suit': c.suit}
    game = state.game
    visible_game = None
    if game is not None:
        visible_game = {
            'hands': [{'cards': [card(c) for c in h.cards], 'score': score(h.cards), 'bet': h.bet,
                       'doubled': h.doubled, 'fromSplit': h.from_split, 'finished': h.finished,
                       'result': h.result, 'netProfit': h.net_profit} for h in game.hands],
            'activeHandIndex': game.active, 'roundFinished': game.finished, 'netProfit': game.net_profit,
            'dealerHand': [card(c) if game.finished or i == 0 else None for i, c in enumerate(game.dealer)],
            'dealerScore': score(game.dealer) if game.finished else None,
            'remainingCount': len(game.deck), 'totalBet': sum(h.bet for h in game.hands),
        }
    return {'sessionId': session_id, 'revision': state.revision, 'balance': state.balance,
            'baseBet': BASE_BET, 'allowedActions': allowed_actions(state), 'game': visible_game}
