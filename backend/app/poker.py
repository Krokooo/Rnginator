"""Five/seven-card evaluation and equity against one uniformly random hand."""
from collections import Counter
from itertools import combinations
from random import SystemRandom

RANKS = ('2','3','4','5','6','7','8','9','10','J','Q','K','A')
SUITS = ('clubs','diamonds','spades','hearts')
VALUES = {rank: value for value, rank in enumerate(RANKS, 2)}
CATEGORIES = ('high-card','one-pair','two-pair','three-of-a-kind','straight','flush',
              'full-house','four-of-a-kind','straight-flush','royal-flush')
DECK = tuple((rank, suit) for suit in SUITS for rank in RANKS)

def codes(cards):
    result = [(c['rank'], c['suit']) for c in cards]
    if len(set(result)) != len(result) or any(c not in DECK for c in result):
        raise ValueError('Karty muszą być różnymi kartami standardowej talii.')
    return result

def score_five(cards):
    values = sorted((VALUES[rank] for rank, _ in cards), reverse=True)
    groups = sorted(Counter(values).items(), key=lambda item: (item[1], item[0]), reverse=True)
    sizes = [count for _, count in groups]
    flush = len({suit for _, suit in cards}) == 1
    wheel = values == [14,5,4,3,2]
    straight = wheel or all(values[i] == values[0] - i for i in range(5))
    if straight and flush:
        strength = 9 if values[-1] == 10 else 8
    elif sizes[0] == 4: strength = 7
    elif sizes == [3,2]: strength = 6
    elif flush: strength = 5
    elif straight: strength = 4
    elif sizes[0] == 3: strength = 3
    elif sizes[:2] == [2,2]: strength = 2
    elif sizes[0] == 2: strength = 1
    else: strength = 0
    ties = (5 if wheel else values[0],) if straight else tuple(rank for rank, _ in groups)
    return (strength, *ties)

def evaluate_five(cards):
    if len(cards) != 5: raise ValueError('Do oceny potrzeba pięciu kart.')
    score = score_five(codes(cards))
    return {'category': CATEGORIES[score[0]], 'strength': score[0], 'tieBreakers': list(score[1:])}

def best_score(cards):
    return max(score_five(hand) for hand in combinations(cards, 5))

def best_hand(cards):
    if len(cards) != 7: raise ValueError('Do wyboru układu potrzeba siedmiu kart.')
    codes(cards)
    best = cards[:5]
    best_value = score_five([(c['rank'],c['suit']) for c in best])
    # Preserve the browser's deterministic choice among equally strong subsets.
    for a, b in combinations(range(7), 2):
        candidate = [c for i,c in enumerate(cards) if i not in (a,b)]
        value = score_five([(c['rank'],c['suit']) for c in candidate])
        if value > best_value: best, best_value = candidate, value
    return {**evaluate_five(best), 'cards': best}

def compare(first, second):
    a = (first['strength'], *first['tieBreakers'])
    b = (second['strength'], *second['tieBreakers'])
    return (a > b) - (a < b)

def estimate_equity(player, board, trials=2000, rng=None):
    if len(player) != 2 or len(board) not in (0,3,4,5):
        raise ValueError('Podaj dwie karty gracza i 0, 3, 4 lub 5 wspólnych.')
    if type(trials) is not int or not 1 <= trials <= 10000:
        raise ValueError('Liczba prób musi wynosić od 1 do 10000.')
    known = codes(player + board)
    unknown = [card for card in DECK if card not in known]
    player_codes, board_codes = known[:2], known[2:]
    rng = rng or SystemRandom()
    wins = ties = losses = 0
    for _ in range(trials):
        drawn = rng.sample(unknown, 7 - len(board))
        completed = board_codes + drawn[2:]
        p, o = best_score(player_codes + completed), best_score(drawn[:2] + completed)
        if p > o: wins += 1
        elif p < o: losses += 1
        else: ties += 1
    return {'trials': trials, 'wins': wins, 'ties': ties, 'losses': losses,
            'winProbability': wins/trials, 'tieProbability': ties/trials,
            'lossProbability': losses/trials, 'equity': (wins + ties/2)/trials}
