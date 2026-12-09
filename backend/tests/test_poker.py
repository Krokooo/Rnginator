from copy import deepcopy
from datetime import datetime, timedelta, timezone
from random import Random
from concurrent.futures import ThreadPoolExecutor
import pytest
from fastapi.testclient import TestClient
from app.main import create_app
from app.sessions import SessionStore
from app.poker import DECK, evaluate_five, best_hand, estimate_equity
from app.holdem import PokerState, apply_action, public_state, allowed_actions
from app.blackjack import IllegalAction

def cards(text):
    suits = {'s':'spades','h':'hearts','d':'diamonds','c':'clubs'}
    return [{'rank':c[:-1],'suit':suits[c[-1]]} for c in text.split()]

def deck(text='As Ks Ah Kh 3c 2c 4d 7h 5c 9s 6c Jc'):
    prefix = cards(text)
    return prefix + [dict(rank=r,suit=s) for r,s in DECK if dict(rank=r,suit=s) not in prefix]

@pytest.mark.parametrize('hand,category', [
    ('Ah Kh Qh Jh 10h','royal-flush'),('Ah 2h 3h 4h 5h','straight-flush'),
    ('Ac Ad Ah As 2h','four-of-a-kind'),('Ac Ad Ah 2s 2h','full-house'),
    ('Ah Kh 9h 5h 2h','flush'),('Ac 2d 3h 4s 5h','straight'),
    ('Ac Ad Ah 3s 2h','three-of-a-kind'),('Ac Ad 3h 3s 2h','two-pair'),
    ('Ac Ad 3h 4s 2h','one-pair'),('Ac Kd 3h 4s 2h','high-card')])
def test_categories(hand,category):
    assert evaluate_five(cards(hand))['category'] == category

def test_best_hand_tiebreakers_and_duplicates():
    assert best_hand(cards('Ac Ad Ah Kc Kd Kh 2s'))['tieBreakers'] == [14,13]
    assert best_hand(cards('Ac 2d 3h 4s 5h 9c Ks'))['tieBreakers'] == [5]
    with pytest.raises(ValueError): best_hand(cards('Ac Ac 3h 4s 5h 9c Ks'))

def test_full_round_conservation_immutability_and_single_payment():
    state = apply_action(PokerState(),'start',deck)
    initial = deepcopy(state)
    for action in ['check','raise','flop','bet','turn','bet','river','bet','showdown']:
        old = deepcopy(state)
        state = apply_action(state,action)
        assert state.game['playerChips']+state.game['opponentChips']+state.game['pot'] == 2000
        assert old.revision == state.revision-1
    assert initial.game['playerChips'] == 990
    assert state.game['stats']['wins'] == 1
    assert state.game['playerChips'] == 1110
    before = deepcopy(state)
    with pytest.raises(IllegalAction): apply_action(state,'showdown')
    assert state == before

def test_fold_and_hidden_projection():
    state = apply_action(PokerState(),'start',lambda: deck('As 7s Ah 2h 3c 4c 6d 9s'))
    state = apply_action(state,'bet')
    assert not state.game['opponentFolded'] and state.game['pot'] == 60
    state = apply_action(state,'flop')
    before = deepcopy(state)
    state = apply_action(state,'bet')
    assert before.game['pot'] == 60
    assert state.game['opponentFolded'] and state.game['playerChips'] == 1030
    view = public_state(state,'test')
    assert view['game']['opponentHand'] == [None,None]
    assert 'remainingDeck' not in view['game'] and 'burnedCards' not in view['game']
    assert view['showdown'] is None
    assert allowed_actions(state.game) == ['start','reset']
    assert apply_action(state,'reset').game is None

def test_equity_known_board_and_inputs():
    board = cards('10h Jh Qh Kh Ah')
    result = estimate_equity(cards('2c 3c'),board,25,Random(1))
    assert result['ties'] == 25 and result['equity'] == .5
    assert result['wins'] + result['ties'] + result['losses'] == 25
    for trials in [True,0,10001,1.5]:
        with pytest.raises(ValueError): estimate_equity(cards('2c 3c'),board,trials)
    with pytest.raises(ValueError): estimate_equity(cards('Ah 3c'),board,1)

def test_api_actions_revision_expiry_isolation_and_schema():
    now = [datetime.now(timezone.utc)]
    store = SessionStore(clock=lambda:now[0],poker_deck_factory=deck)
    app = create_app(store)
    with TestClient(app) as c, TestClient(app) as other:
        assert c.get('/api/v1/poker').status_code == 401
        c.post('/api/v1/sessions'); other.post('/api/v1/sessions')
        start = c.get('/api/v1/poker').json()
        body = {'action':'start','revision':start['revision'],'sessionId':start['sessionId']}
        assert c.post('/api/v1/poker/actions',json={**body,'deck':[]}).status_code == 422
        response = c.post('/api/v1/poker/actions',json=body)
        assert response.status_code == 200
        current = response.json()
        assert current['game']['opponentHand'] == [None,None]
        assert current['game']['remainingCount'] == 48
        assert 'remainingDeck' not in response.text and 'burnedCards' not in response.text
        assert c.post('/api/v1/poker/actions',json=body).status_code == 409
        assert c.get('/api/v1/poker').json() == current
        assert other.get('/api/v1/poker').json()['game'] is None
        assert c.get('/api/v1/blackjack').json()['revision'] == 0
        assert c.post('/api/v1/poker/actions',json={**body,'action':'showdown','revision':1}).status_code == 409
        assert c.post('/api/v1/poker/actions',json={**body,'revision':True}).status_code == 422
        assert c.post('/api/v1/poker/actions',json={**body,'revision':1,'action':'fold'},headers={'Origin':'https://untrusted.test'}).status_code == 403
        now[0] += timedelta(hours=1)
        assert c.get('/api/v1/poker').status_code == 401
        c.post('/api/v1/sessions')
        assert c.post('/api/v1/poker/actions',json=body).status_code == 409
        assert '/api/v1/poker/equity' in c.get('/openapi.json').json()['paths']

def test_equity_endpoint_validation_and_no_game_changes():
    with TestClient(create_app(SessionStore())) as c:
        body = {'playerHand':cards('2c 3c'),'communityCards':cards('10h Jh Qh Kh Ah'),'trials':10}
        assert c.post('/api/v1/poker/equity',json=body).status_code == 401
        c.post('/api/v1/sessions')
        state = c.get('/api/v1/poker').json()
        assert c.post('/api/v1/poker/equity',json=body).json()['equity'] == .5
        assert c.get('/api/v1/poker').json() == state
        for bad in [{**body,'trials':10001},{**body,'trials':True},{**body,'communityCards':cards('10h Jh')},
                    {**body,'playerHand':cards('10h 3c')},{**body,'opponentHand':cards('Ac Ad')}]:
            assert c.post('/api/v1/poker/equity',json=bad).status_code == 422

def test_simultaneous_actions_commit_once():
    store = SessionStore(poker_deck_factory=deck)
    token,session,_ = store.get_or_create(None)
    def attempt(_):
        try: store.poker(token,'start',0,session.id); return 'ok'
        except RuntimeError: return 'conflict'
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt,range(2))) == ['conflict','ok']
    assert store.poker(token)['revision'] == 1

def test_parity_with_typescript_reference():
    import json
    from pathlib import Path
    fixtures = json.loads((Path(__file__).parent/'fixtures/poker_reference.json').read_text(encoding='utf-8'))
    for hand in fixtures['hands']:
        assert best_hand(hand['cards']) == hand['best']
    for scenario in fixtures['games']:
        state = PokerState()
        for step in scenario['steps']:
            previous = deepcopy(state)
            state = apply_action(state,step['action'],lambda:deepcopy(scenario['deck']))
            assert state.game == step['game'], (step['action'],state.game,step['game'])
            assert previous.revision == state.revision - 1

def test_zero_chips_can_check_but_not_bet_and_reset_requires_finished_game():
    state = apply_action(PokerState(),'start',deck)
    with pytest.raises(IllegalAction): apply_action(state,'reset')
    state.game['playerChips'],state.game['opponentChips'] = 20,1960
    state = apply_action(state,'bet')
    assert state.game['playerChips'] == 0
    state = apply_action(state,'flop')
    assert 'bet' not in allowed_actions(state.game)
    state = apply_action(state,'check')
    assert state.game['amountToCall'] == 0
    state = apply_action(state,'fold')
    assert 'start' not in allowed_actions(state.game)
    assert apply_action(state,'reset').game is None

def test_every_starting_hand_calls_before_flop_with_enough_chips():
    from itertools import combinations
    from app.holdem import choose_opponent
    for hand in combinations(DECK,2):
        assert choose_opponent([dict(rank=r,suit=s) for r,s in hand],[],990,970,20) == 'call'

@pytest.mark.parametrize('board', ['4c 6d 9s','4c 6d 9s Jh','4c 6d 9s Jh Qd'])
def test_weak_hand_can_fold_after_flop_but_not_when_checking_is_free(board):
    from app.holdem import choose_opponent
    assert choose_opponent(cards('7s 2h'),cards(board),990,970,20) == 'fold'
    assert choose_opponent(cards('7s 2h'),cards(board),990,990,0) == 'check'

def test_pair_continues_after_flop():
    from app.holdem import choose_opponent
    assert choose_opponent(cards('7s 2h'),cards('7c 6d 9s'),990,970,20) == 'call'
