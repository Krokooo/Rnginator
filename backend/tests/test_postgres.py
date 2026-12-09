"""Real PostgreSQL integration tests. Each test owns a fresh, isolated schema.

Set TEST_POSTGRES_URL to a disposable database with CREATE SCHEMA permission.
Never reuse DATABASE_URL implicitly, so a normal test run cannot touch production.
"""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import os
from threading import Event
from uuid import uuid4

import pytest

psycopg = pytest.importorskip('psycopg')
from psycopg import sql
from psycopg.conninfo import make_conninfo
from app.postgres_sessions import PostgresSessionStore
from app.sql_sessions import StorageUnavailable
from app.case_library import empty_collection, validate_collection, validate_runs
from app.blackjack import Card, shuffled_deck
from app.main import create_app
from fastapi.testclient import TestClient

pytestmark = pytest.mark.skipif(not os.environ.get('TEST_POSTGRES_URL'), reason='Set TEST_POSTGRES_URL for real PostgreSQL integration tests')


@pytest.fixture
def factory():
    url = os.environ['TEST_POSTGRES_URL']
    schema = 'test_simulator_' + uuid4().hex
    with psycopg.connect(url, autocommit=True) as con:
        con.execute(sql.SQL('CREATE SCHEMA {}').format(sql.Identifier(schema)))
    scoped = make_conninfo(url, options=f'-c search_path={schema}')
    try:
        yield lambda **kwargs: PostgresSessionStore(scoped, **kwargs)
    finally:
        with psycopg.connect(url, autocommit=True) as con:
            con.execute(sql.SQL('DROP SCHEMA {} CASCADE').format(sql.Identifier(schema)))


def natural_deck():
    cards = [Card('A','clubs'), Card('6','clubs'), Card('K','hearts'), Card('10','hearts')]
    return cards + [c for c in shuffled_deck() if c not in cards]


def test_both_games_results_and_hidden_state_survive_new_instance(factory):
    store = factory(deck_factory=natural_deck)
    token, session, _ = store.get_or_create(None)
    view = store.blackjack(token, 'start', 0, session.id)
    assert view['balance'] == 1015
    store.poker(token, 'start', 0, session.id)
    saved = store.get(token)
    fresh = factory()
    assert fresh.get(token) == saved
    assert fresh.poker(token)['game']['opponentHand'] == [None, None]
    fresh.poker(token, 'fold', 1, session.id)
    assert [r['module'] for r in store.results(token)] == ['poker', 'blackjack']
    assert store.results(token)[1]['net_profit'] == 15


def test_same_revision_commits_once_across_connections(factory):
    first, second = factory(), factory()
    token, session, _ = first.get_or_create(None)
    first.poker(token, 'start', 0, session.id)
    def attempt(store):
        try:
            store.poker(token, 'fold', 1, session.id)
            return 'ok'
        except RuntimeError:
            return 'conflict'
    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(attempt, [first, second])) == ['conflict', 'ok']
    assert len(first.results(token)) == 1
    assert second.poker(token)['revision'] == 2


def test_failed_result_write_rolls_back_state(factory, monkeypatch):
    store = factory(deck_factory=natural_deck)
    token, session, _ = store.get_or_create(None)
    def fail(con, *args):
        con.execute('INSERT INTO missing_test_table VALUES (1)')
    monkeypatch.setattr(store, 'record_result', fail)
    with pytest.raises(StorageUnavailable):
        store.blackjack(token, 'start', 0, session.id)
    assert factory().blackjack(token)['revision'] == 0
    assert store.blackjack(token)['balance'] == 1000
    assert store.results(token) == []


def test_parallel_collection_updates_and_independent_profiles(factory):
    store = factory()
    token, _ = store.bootstrap_library(None, empty_collection(), [])
    other, _ = store.bootstrap_library(None, empty_collection(), [])
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda _: factory().open_library_cases(token, 100), range(8)))
    collection = factory().library(token)['collection']
    assert sum(collection['collection'].values()) == 800
    validate_collection(collection)
    assert store.library(other)['collection'] == empty_collection()
    run = store.simulate_library(token, 1000)
    assert factory().library(token)['runs'] == [run]
    validate_runs([run])
    store.reset_library_collection(token)
    assert store.library(token)['runs'] == [run]
    store.clear_library_runs(token)
    assert factory().library(token)['runs'] == []


def test_clear_during_simulation_does_not_restore_history(factory, monkeypatch):
    from app import case_library
    store = factory()
    token, _ = store.bootstrap_library(None, empty_collection(), [])
    started, finish = Event(), Event()
    original = case_library.simulate_cases
    def slow(trials):
        started.set()
        assert finish.wait(5)
        return original(trials)
    monkeypatch.setattr(case_library, 'simulate_cases', slow)
    with ThreadPoolExecutor(max_workers=1) as pool:
        result = pool.submit(store.simulate_library, token, 10)
        assert started.wait(5)
        factory().clear_library_runs(token)
        finish.set()
        with pytest.raises(RuntimeError):
            result.result()
    assert store.library(token)['runs'] == []


def test_expiry_capacity_and_profile_survival(factory):
    now = [datetime.now(timezone.utc)]
    store = factory(capacity=1, ttl_seconds=1, clock=lambda: now[0], deck_factory=natural_deck)
    token, session, _ = store.get_or_create(None)
    profile, _ = store.bootstrap_library(None, empty_collection(), [])
    store.blackjack(token, 'start', 0, session.id)
    with pytest.raises(OverflowError):
        store.get_or_create(None)
    now[0] += timedelta(seconds=2)
    assert store.get(token) is None
    with pytest.raises(KeyError):
        store.results(token)
    assert store.library(profile)['collection'] == empty_collection()
    assert store.get_or_create(None)[2] is True


def test_postgres_api_contract_and_session_restoration(factory):
    with TestClient(create_app(factory())) as client:
        assert client.get('/api/v1/health').json()['session_storage'] == 'postgres'
        response = client.post('/api/v1/sessions')
        assert response.status_code == 201
        cookies = client.cookies
        assert client.post('/api/v1/cases/library/import', json={}).status_code == 200
        assert client.post('/api/v1/cases/open', json={'count':10}).status_code == 200
    with TestClient(create_app(factory())) as fresh:
        fresh.cookies.update(cookies)
        assert fresh.get('/api/v1/sessions/current').json() == response.json()
        assert sum(fresh.get('/api/v1/cases/library').json()['collection']['collection'].values()) == 10
