from copy import deepcopy
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.blackjack import Card, State, IllegalAction, allowed_actions, apply_action, score, shuffled_deck, public_state
from app.main import create_app
from app.sessions import SessionStore


def cards(*ranks):
    return [Card(rank, ('clubs', 'diamonds', 'hearts', 'spades')[i % 4]) for i, rank in enumerate(ranks)]


def start(*ranks, balance=1000):
    return apply_action(State(balance=balance), 'start', lambda: cards(*ranks))


@pytest.mark.parametrize('ranks,expected', [([], 0), (['A','A','9'],21), (['A','9','5'],15), (['A','A','K','K'],22), (['K','Q','5'],25)])
def test_scores(ranks, expected):
    assert score(cards(*ranks)) == expected


def test_deck():
    deck = shuffled_deck()
    assert len(deck) == len(set(deck)) == 52


@pytest.mark.parametrize('ranks,balance', [(['A','10','K','8'],1015), (['10','A','8','K'],990), (['A','A','K','K'],1000)])
def test_naturals(ranks, balance):
    state = start(*ranks)
    assert state.balance == balance and state.game.finished
    assert state.game.net_profit == balance - 1000
    with pytest.raises(IllegalAction):
        apply_action(state, 'stand')


@pytest.mark.parametrize('last,balance', [('K',1020), ('8',1000), ('5',980)])
def test_double(last, balance):
    before = start('4','10','6','8',last,'2')
    saved = deepcopy(before)
    after = apply_action(before, 'double')
    assert before == saved
    assert after.balance == balance
    assert after.game.hands[0].bet == 20
    assert len(after.game.hands[0].cards) == 3
    assert after.game.finished and len(after.game.deck) == 1
    with pytest.raises(IllegalAction):
        apply_action(after, 'double')


def test_split_double_mixed_results():
    state = start('8','10','8','8','10','2','K')
    state = apply_action(state, 'split')
    assert state.balance == 980 and len(state.game.hands) == 2
    assert 'split' not in allowed_actions(state)
    state = apply_action(state, 'stand')
    assert state.game.active == 1 and not state.game.finished
    state = apply_action(state, 'double')
    assert state.balance == 1020
    assert [h.result for h in state.game.hands] == ['draw','win']
    assert [h.bet for h in state.game.hands] == [10,20]
    assert state.game.net_profit == 20


def test_split_aces_single_card_and_no_natural_bonus():
    state = apply_action(start('A','10','A','8','K','9','4'), 'split')
    assert state.game.finished and state.balance == 1020
    assert [len(h.cards) for h in state.game.hands] == [2,2]
    assert [h.net_profit for h in state.game.hands] == [10,10]
    assert len(state.game.deck) == 1


def test_both_bust_without_dealer_draw():
    state = apply_action(start('8','9','8','6','K','Q','10','J','2'), 'split')
    state = apply_action(state, 'hit')
    assert state.game.active == 1
    state = apply_action(state, 'hit')
    assert state.balance == 980 and state.game.finished
    assert len(state.game.dealer) == 2 and len(state.game.deck) == 1


def test_split_21_skipped_and_dealer_once():
    state = apply_action(start('K','9','K','6','A','2','3','4'), 'split')
    assert state.game.active == 1
    state = apply_action(state, 'stand')
    assert state.balance == 1000
    assert len(state.game.dealer) == 3 and len(state.game.deck) == 1


def test_soft_17_stands_and_hit_21_finishes():
    state = apply_action(start('5','A','6','6','K','2'), 'hit')
    assert state.game.finished and state.balance == 1010
    assert len(state.game.dealer) == 2 and len(state.game.deck) == 1


def test_invalid_actions_and_balance():
    state = start('8','10','8','7','2','3',balance=19)
    assert 'double' not in allowed_actions(state) and 'split' not in allowed_actions(state)
    for action in ['double','split','reset','start']:
        with pytest.raises(IllegalAction):
            apply_action(state, action)
    assert 'start' not in allowed_actions(State(balance=9))
    assert 'split' not in allowed_actions(start('K','10','Q','7','2','3'))
    hit = apply_action(start('8','10','8','7','2','3'), 'hit')
    assert 'double' not in allowed_actions(hit) and 'split' not in allowed_actions(hit)


def test_hidden_state_projection():
    state = start('5','9','6','Q','K','2')
    public = public_state(state, 'id')
    assert public['game']['dealerHand'] == [{'rank':'9','suit':'diamonds'}, None]
    assert public['game']['dealerScore'] is None
    assert 'deck' not in public['game'] and 'remainingDeck' not in public['game']
    assert public['game']['remainingCount'] == 2
    assert public_state(apply_action(state, 'stand'), 'id')['game']['dealerHand'][1]['rank'] == 'Q'


def test_api_authority_revision_and_isolation():
    store = SessionStore(deck_factory=lambda: cards('8','10','8','7','2','3','K'))
    with TestClient(create_app(store)) as a, TestClient(create_app(store)) as b:
        assert a.get('/api/v1/blackjack').status_code == 401
        a.post('/api/v1/sessions'); b.post('/api/v1/sessions')
        initial = a.get('/api/v1/blackjack').json()
        request = {'action':'start','revision':initial['revision'],'sessionId':initial['sessionId']}
        first = a.post('/api/v1/blackjack/actions',json=request)
        assert first.status_code == 200
        assert a.post('/api/v1/blackjack/actions',json=request).status_code == 409
        assert a.get('/api/v1/blackjack').json() == first.json()
        assert b.get('/api/v1/blackjack').json()['balance'] == 1000
        assert b.post('/api/v1/blackjack/actions',json=request).status_code == 409
        for extra in [{'balance':999999}, {'cards':[]}, {'action':'cheat'}, {'revision':True}]:
            assert a.post('/api/v1/blackjack/actions',json={**request, **extra}).status_code == 422
        reset = {**request,'revision':1,'action':'reset'}
        assert a.post('/api/v1/blackjack/actions',json=reset).status_code == 409
        assert a.post('/api/v1/blackjack/actions',json={**reset,'action':'split'},headers={'Origin':'https://example.org'}).status_code == 403
        result = a.post('/api/v1/blackjack/actions',json={**reset,'action':'split'}).json()
        assert len(result['game']['hands']) == 2 and result['game']['dealerHand'][1] is None


def test_expiration_discards_game():
    now = [datetime.now(timezone.utc)]
    store = SessionStore(ttl_seconds=1, clock=lambda:now[0])
    token, session, _ = store.get_or_create(None)
    store.blackjack(token, 'start', 0, session.id)
    now[0] += timedelta(seconds=2)
    with pytest.raises(KeyError):
        store.blackjack(token)
    new_token, new_session, _ = store.get_or_create(token)
    assert new_session.id != session.id
    assert store.blackjack(new_token)['balance'] == 1000


def test_concurrent_actions_apply_once_and_reset_keeps_revision():
    store = SessionStore(deck_factory=lambda:cards('A','10','K','8'))
    token, session, _ = store.get_or_create(None)
    def call():
        try:
            return store.blackjack(token,'start',0,session.id)['revision']
        except RuntimeError:
            return 'conflict'
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _:call(), range(2)))
    assert sorted(map(str,results)) == ['1','conflict']
    assert store.blackjack(token)['balance'] == 1015
    reset = store.blackjack(token,'reset',1,session.id)
    assert reset['balance'] == 1000 and reset['revision'] == 2 and reset['game'] is None
    with pytest.raises(RuntimeError):
        store.blackjack(token,'start',0,session.id)
