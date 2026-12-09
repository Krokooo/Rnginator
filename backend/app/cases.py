"""Weighted draws with replacement; same catalogue as the browser's presentation."""
from math import isfinite
from random import SystemRandom
from time import perf_counter

MODEL = 'weighted-cards-python-v1'
TIERS = (
    ('common', 60, ('2', '3', '4', '5')),
    ('rare', 25, ('6', '7', '8', '9')),
    ('very-rare', 10, ('10', 'J', 'Q')),
    ('epic', 4, ('K', 'A')),
    ('legendary', 1, ()),
)
CARDS = {
    rarity: tuple(f'{rank}-{suit}' for suit in ('clubs', 'diamonds', 'spades', 'hearts') for rank in ranks)
    if ranks else ('joker-black', 'joker-red')
    for rarity, _, ranks in TIERS
}
PROBABILITIES = {rarity: weight / 100 for rarity, weight, _ in TIERS}

def sample(random):
    value = random()
    if not isfinite(value) or not 0 <= value < 1:
        raise ValueError('Generator must return a number in [0, 1).')
    return value

def draw(random):
    target = sample(random) * 100
    cumulative = 0
    for rarity, weight, _ in TIERS:
        cumulative += weight
        if target < cumulative:
            cards = CARDS[rarity]
            return rarity, cards[int(sample(random) * len(cards))]
    raise ValueError('Invalid distribution')

def validate_count(value, maximum):
    if type(value) is not int or not 1 <= value <= maximum:
        raise ValueError('Invalid count')

def open_cases(count, random=None):
    validate_count(count, 100)
    random = random or SystemRandom().random
    return [draw(random)[1] for _ in range(count)]

def simulate_cases(trials, random=None, now=perf_counter):
    validate_count(trials, 100000)
    random = random or SystemRandom().random
    start = now()
    counts = dict.fromkeys(PROBABILITIES, 0)
    for _ in range(trials):
        rarity, _ = draw(random)
        counts[rarity] += 1
    return {'trials': trials, 'counts': counts, 'durationMs': max(0, (now() - start) * 1000),
            'model': MODEL, 'probabilities': PROBABILITIES.copy()}
