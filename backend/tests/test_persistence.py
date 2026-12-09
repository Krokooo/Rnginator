from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import sqlite3
import pytest
from fastapi.testclient import TestClient
from app.main import create_app, COOKIE_NAME
from app.sqlite_sessions import SqliteSessionStore
from app.blackjack import Card, IllegalAction, shuffled_deck
from app.holdem import shuffled_deck as poker_deck

def bj_deck():
    prefix=[Card('8','clubs'),Card('6','clubs'),Card('8','hearts'),Card('10','hearts'),Card('3','diamonds'),Card('4','diamonds')]
    return prefix+[c for c in shuffled_deck() if c not in prefix]

def natural_deck():
    prefix=[Card('A','clubs'),Card('6','clubs'),Card('K','hearts'),Card('10','hearts')]
    return prefix+[c for c in shuffled_deck() if c not in prefix]

def test_reopen_restores_hidden_deck_split_both_games_and_revision(tmp_path):
    path=tmp_path/'sessions.db'
    store=SqliteSessionStore(path,deck_factory=bj_deck)
    token,session,_=store.get_or_create(None)
    store.blackjack(token,'start',0,session.id)
    store.blackjack(token,'split',1,session.id)
    store.poker(token,'start',0,session.id)
    saved=store.get(token)
    restarted=SqliteSessionStore(path)
    assert restarted.get(token)==saved
    assert restarted.blackjack(token)==store.blackjack(token)
    assert restarted.poker(token)==store.poker(token)
    assert restarted.get_or_create(token)[2] is False
    assert restarted.blackjack(token,'stand',2,session.id)['revision']==3
    assert restarted.poker(token)['revision']==1
    with pytest.raises(RuntimeError): store.blackjack(token,'stand',2,session.id)

def test_results_survive_restart_and_resets_without_duplicate_payout(tmp_path):
    path=tmp_path/'db'
    store=SqliteSessionStore(path,deck_factory=natural_deck)
    token,s,_=store.get_or_create(None)
    state=store.blackjack(token,'start',0,s.id)
    assert state['game']['roundFinished']
    rows=store.results(token)
    assert len(rows)==1 and rows[0]['net_profit']==15 and rows[0]['balance']==1015
    with pytest.raises(RuntimeError): store.blackjack(token,'start',0,s.id)
    with pytest.raises(IllegalAction): store.blackjack(token,'stand',1,s.id)
    assert store.results(token)==rows
    store.blackjack(token,'reset',1,s.id)
    store.poker(token,'start',0,s.id)
    store.poker(token,'fold',1,s.id)
    store.poker(token,'reset',2,s.id)
    fresh=SqliteSessionStore(path)
    assert len(fresh.results(token))==2
    assert fresh.results(token)[0]['net_profit']==-10
    assert fresh.results(token)[0]['module']=='poker'
    assert fresh.blackjack(token)['balance']==1000

def test_failed_result_insert_rolls_back_game_action(tmp_path,monkeypatch):
    store=SqliteSessionStore(tmp_path/'db',deck_factory=natural_deck)
    token,s,_=store.get_or_create(None)
    def fail(*args): raise sqlite3.OperationalError('Simulated storage failure')
    monkeypatch.setattr(store,'record_result',fail)
    with pytest.raises(sqlite3.OperationalError): store.blackjack(token,'start',0,s.id)
    assert store.blackjack(token)['revision']==0
    assert store.blackjack(token)['game'] is None
    assert store.results(token)==[]

def test_two_store_instances_commit_same_revision_once(tmp_path):
    path=tmp_path/'db'
    first=SqliteSessionStore(path); second=SqliteSessionStore(path)
    token,s,_=first.get_or_create(None)
    first.poker(token,'start',0,s.id)
    def attempt(store):
        try: store.poker(token,'fold',1,s.id); return 'ok'
        except RuntimeError: return 'conflict'
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt,[first,second]))==['conflict','ok']
    assert len(first.results(token))==1
    assert second.poker(token)['revision']==2

def test_expiry_capacity_deletion_and_cookie_hash(tmp_path):
    now=[datetime.now(timezone.utc)]
    path=tmp_path/'db'
    store=SqliteSessionStore(path,clock=lambda:now[0],capacity=1,ttl_seconds=10)
    token,s,_=store.get_or_create(None)
    store.poker(token,'start',0,s.id); store.poker(token,'fold',1,s.id)
    with sqlite3.connect(path) as c:
        stored=c.execute('SELECT token_hash FROM sessions').fetchone()[0]
        assert stored!=token and len(stored)==64
    assert store.get(s.id) is None
    with pytest.raises(OverflowError): store.get_or_create(None)
    now[0]+=timedelta(seconds=10)
    assert store.get(token) is None
    with pytest.raises(KeyError): store.results(token)
    token2,_,_=store.get_or_create(None)
    with sqlite3.connect(path) as c: assert c.execute('SELECT count(*) FROM results').fetchone()[0]==0
    store.delete(token2)
    assert store.get(token2) is None

def test_history_limit_and_session_isolation(tmp_path):
    store=SqliteSessionStore(tmp_path/'db',deck_factory=natural_deck)
    token,s,_=store.get_or_create(None)
    other,_,_=store.get_or_create(None)
    for rev in range(105): store.blackjack(token,'start',rev,s.id)
    rows=store.results(token)
    assert len(rows)==100 and rows[0]['revision']==105 and rows[-1]['revision']==6
    assert store.results(other)==[]
    store.delete(token)
    with sqlite3.connect(store.path) as c: assert c.execute('SELECT count(*) FROM results').fetchone()[0]==0

def test_api_recreation_restores_session_and_history(tmp_path):
    path=tmp_path/'db'
    with TestClient(create_app(SqliteSessionStore(path))) as c:
        assert c.get('/api/v1/health').json()['session_storage']=='sqlite'
        assert c.get('/api/v1/results').status_code==401
        session=c.post('/api/v1/sessions').json()
        token=c.cookies.get(COOKIE_NAME)
        body={'sessionId':session['id'],'revision':0,'action':'start'}
        assert c.post('/api/v1/poker/actions',json=body).status_code==200
        ended=c.post('/api/v1/poker/actions',json={**body,'action':'fold','revision':1}).json()
        rows=c.get('/api/v1/results').json()
        assert len(rows)==1 and rows[0]['net_profit']==-10
    with TestClient(create_app(SqliteSessionStore(path))) as fresh:
        fresh.cookies.set(COOKIE_NAME,token)
        assert fresh.get('/api/v1/poker').json()==ended
        assert fresh.get('/api/v1/results').json()==rows
        assert fresh.post('/api/v1/sessions').status_code==200
        assert 'state' not in fresh.get('/api/v1/results').text
        fresh.delete('/api/v1/sessions/current')
        assert fresh.get('/api/v1/results').status_code==401

def test_unknown_schema_is_not_replaced_and_storage_failure_is_503(tmp_path):
    path=tmp_path/'future.db'
    with sqlite3.connect(path) as c:c.execute('PRAGMA user_version=99')
    with pytest.raises(RuntimeError): SqliteSessionStore(path).get(None)
    with sqlite3.connect(path) as c:assert c.execute('PRAGMA user_version').fetchone()[0]==99
    with TestClient(create_app(SqliteSessionStore(tmp_path))) as c:
        assert c.get('/api/v1/poker').status_code==503

def test_database_path_can_be_configured(tmp_path,monkeypatch):
    path=tmp_path/'custom.sqlite3'
    monkeypatch.setenv('SIMULATOR_DB_PATH',str(path))
    with TestClient(create_app()) as c:
        assert c.post('/api/v1/sessions').status_code==201
    assert path.exists()
