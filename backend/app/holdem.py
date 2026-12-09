"""Authoritative simplified heads-up game. No blinds, partial calls or side pots."""
from copy import deepcopy
from dataclasses import dataclass
from random import SystemRandom
from .poker import DECK, best_hand, best_score, codes, compare
from .blackjack import IllegalAction

STARTING_CHIPS, ENTRY_FEE, BET, RAISE = 1000, 10, 20, 40

@dataclass(frozen=True)
class PokerState:
    revision: int = 0
    game: dict | None = None

def shuffled_deck():
    deck = [{'rank':rank,'suit':suit} for rank,suit in DECK]
    SystemRandom().shuffle(deck)
    return deck

def active(g):
    return g is not None and not (g['playerFolded'] or g['opponentFolded'] or g['opponentCardsRevealed'])

def allowed_actions(g):
    if g is None: return ['start']
    if not active(g):
        return (['start'] if min(g['playerChips'],g['opponentChips']) >= ENTRY_FEE else []) + ['reset']
    actions = ['fold']
    if g['bettingRoundComplete']:
        actions += [{0:'flop',3:'turn',4:'river',5:'showdown'}[len(g['communityCards'])]]
    elif g['amountToCall']:
        if g['playerChips'] >= g['amountToCall']: actions.append('call')
        if g['amountToCall'] == BET and g['playerChips'] >= RAISE and g['opponentChips'] >= RAISE-BET:
            actions.append('raise')
    else:
        actions.append('check')
        if min(g['playerChips'],g['opponentChips']) >= BET: actions.append('bet')
    return actions

def choose_opponent(opponent_hand, board, opponent_chips, player_chips, amount_to_call):
    # This function intentionally cannot see the player's hand or the deck.
    if not board:
        pair = opponent_hand[0]['rank'] == opponent_hand[1]['rank']
        wants_bet = pair
        wants_call = True  # Reach the flop with every starting hand if the call is affordable.
    else:
        strength = best_score(codes(opponent_hand + board))[0]
        wants_bet, wants_call = strength >= 2, strength >= 1
    if amount_to_call:
        return 'call' if wants_call and opponent_chips >= amount_to_call else 'fold'
    return 'bet' if wants_bet and min(opponent_chips,player_chips) >= BET else 'check'

def decision(g, amount):
    return choose_opponent(g['opponentHand'],g['communityCards'],g['opponentChips'],g['playerChips'],amount)

def record(g, *messages):
    stage = {0:'Preflop',3:'Flop',4:'Turn',5:'River'}[len(g['communityCards'])]
    g['history'].extend(stage + ': ' + message for message in messages)

def settle(g, outcome):
    payout = g['pot'] if outcome == 'wins' else g['pot']//2 if outcome == 'draws' else 0
    g['playerChips'] += payout
    g['opponentChips'] += g['pot'] - payout
    g['settledPot'], g['pot'], g['amountToCall'] = g['pot'], 0, 0
    g['stats'][outcome] += 1
    g['stats']['balance'] = g['playerChips'] - STARTING_CHIPS

def opponent_fold(g):
    g['opponentFolded'] = g['bettingRoundComplete'] = True
    record(g, 'Przeciwnik: Fold.', f"Pula {g['pot']} żetonów trafia do Ciebie.")
    settle(g,'wins')

def showdown(g):
    if g is None or not g['opponentCardsRevealed']: return None
    player = best_hand(g['playerHand'] + g['communityCards'])
    opponent = best_hand(g['opponentHand'] + g['communityCards'])
    comparison = compare(player,opponent)
    return {'player':player,'opponent':opponent,'outcome':'win' if comparison > 0 else 'loss' if comparison < 0 else 'draw'}

def pot_odds(g):
    if not active(g) or g['bettingRoundComplete'] or not g['amountToCall'] or g['playerChips'] < g['amountToCall']:
        return None
    total = g['pot'] + g['amountToCall']
    return {'callCost':g['amountToCall'],'currentPot':g['pot'],'potAfterCall':total,'minimumEquity':g['amountToCall']/total}

def apply_action(state, action, deck_factory=shuffled_deck):
    if action not in allowed_actions(state.game): raise IllegalAction('Niedozwolona akcja pokera.')
    g = deepcopy(state.game)
    if action == 'reset': return PokerState(state.revision + 1)
    if action == 'start':
        deck = deck_factory()
        if len(deck) != 52: raise ValueError('Talia musi zawierać 52 karty.')
        codes(deck)
        p, o = (g['playerChips'],g['opponentChips']) if g else (STARTING_CHIPS,STARTING_CHIPS)
        g = {'stats':g['stats'] if g else {'wins':0,'losses':0,'draws':0,'balance':0},
             'playerHand':[deck[0],deck[2]],'opponentHand':[deck[1],deck[3]],'remainingDeck':deck[4:],
             'communityCards':[],'burnedCards':[],
             **dict.fromkeys(('opponentCardsRevealed','playerFolded','opponentFolded','bettingRoundComplete',
                              'betThisStreet','opponentBetThisStreet','raisedThisStreet'),False),
             'amountToCall':0,'playerChips':p-ENTRY_FEE,'opponentChips':o-ENTRY_FEE,'pot':2*ENTRY_FEE,
             'settledPot':0,'history':['Preflop: Nowe rozdanie. Wpisowe: po 10 żetonów. Pula: 20.']}
    elif action in ('flop','turn','river'):
        count = 3 if action == 'flop' else 1
        g['burnedCards'].append(g['remainingDeck'][0])
        g['communityCards'].extend(g['remainingDeck'][1:count+1])
        g['remainingDeck'] = g['remainingDeck'][count+1:]
        for field in ('bettingRoundComplete','betThisStreet','opponentBetThisStreet','raisedThisStreet'): g[field] = False
        g['amountToCall'] = 0
        g['history'].append({'flop':'Flop: Odkryto trzy karty wspólne.', 'turn':'Turn: Odkryto czwartą kartę wspólną.', 'river':'River: Odkryto piątą kartę wspólną.'}[action])
    elif action == 'check':
        if decision(g,0) == 'bet':
            g['opponentChips'] -= BET
            g['pot'] += BET
            g['amountToCall'] = BET
            g['opponentBetThisStreet'] = g['betThisStreet'] = True
            record(g,'Ty: Check.',f"Przeciwnik: Bet 20. Pula: {g['pot']}.")
        else:
            g['bettingRoundComplete'] = True
            record(g,'Ty: Check.','Przeciwnik: Check.')
    elif action in ('bet','raise'):
        amount = BET if action == 'bet' else RAISE
        g['playerChips'] -= amount
        g['pot'] += amount
        g['amountToCall'] = 0
        g['betThisStreet' if action == 'bet' else 'raisedThisStreet'] = True
        record(g, f"Ty: Bet 20. Pula: {g['pot']}." if action == 'bet' else f"Ty: Raise do 40, wpłata 40. Pula: {g['pot']}.")
        if decision(g,BET) == 'fold': opponent_fold(g)
        else:
            g['opponentChips'] -= BET
            g['pot'] += BET
            g['bettingRoundComplete'] = True
            record(g,f"Przeciwnik: Call 20. Pula: {g['pot']}.")
    elif action == 'call':
        amount = g['amountToCall']
        g['playerChips'] -= amount
        g['pot'] += amount
        g['amountToCall'] = 0
        g['bettingRoundComplete'] = True
        record(g,f"Ty: Call {amount}. Pula: {g['pot']}.")
    elif action == 'fold':
        g['playerFolded'] = True
        record(g,'Ty: Fold.',f"Pula {g['pot']} żetonów trafia do przeciwnika.")
        settle(g,'losses')
    elif action == 'showdown':
        g['opponentCardsRevealed'] = True
        result = showdown(g)['outcome']
        record(g,'Odkryto karty przeciwnika. Porównanie układów.',
               f"Remis. Każdy gracz otrzymuje {g['pot']//2} żetonów." if result == 'draw' else
               f"Pula {g['pot']} żetonów trafia do Ciebie." if result == 'win' else
               f"Pula {g['pot']} żetonów trafia do przeciwnika.")
        settle(g,{'win':'wins','loss':'losses','draw':'draws'}[result])
    assert g['playerChips'] + g['opponentChips'] + g['pot'] == 2*STARTING_CHIPS
    assert min(g['playerChips'],g['opponentChips'],g['pot']) >= 0
    return PokerState(state.revision+1,g)

PUBLIC_FIELDS = ('stats','history','playerChips','opponentChips','pot','playerHand','communityCards',
    'opponentCardsRevealed','playerFolded','opponentFolded','bettingRoundComplete','betThisStreet',
    'opponentBetThisStreet','raisedThisStreet','amountToCall','settledPot')

def public_state(state, session_id):
    g = state.game
    view = None if g is None else {**{key:deepcopy(g[key]) for key in PUBLIC_FIELDS},
        'opponentHand':deepcopy(g['opponentHand']) if g['opponentCardsRevealed'] else [None,None],
        'remainingCount':len(g['remainingDeck']),'burnedCount':len(g['burnedCards'])}
    return {'sessionId':session_id,'revision':state.revision,'game':view,
            'allowedActions':allowed_actions(g),'showdown':showdown(g),'potOdds':pot_odds(g)}
