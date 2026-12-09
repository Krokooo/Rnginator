from concurrent.futures import ThreadPoolExecutor
from datetime import datetime,timedelta,timezone
from copy import deepcopy
import json
import sqlite3
from threading import Event
import pytest
from fastapi.testclient import TestClient
from app.main import create_app
from app.sqlite_sessions import SqliteSessionStore
from app.case_library import empty_collection,validate_collection,validate_runs
from app.cases_api import PROFILE_COOKIE

def legacy():
    return {'version':1,'collection':{'joker-red':1},'history':[{'number':1,'id':'joker-red'}],'lastBatch':[{'number':1,'id':'joker-red'}]}
def run():
    return {'id':'old-1','finishedAt':'2026-11-29T10:00:00.000Z','model':'weighted-cards-v1','trials':10,'durationMs':2,
            'counts':{'common':6,'rare':3,'very-rare':1,'epic':0,'legendary':0},
            'probabilities':{'common':.6,'rare':.25,'very-rare':.1,'epic':.04,'legendary':.01}}

def test_migration_import_restart_and_expired_game_session(tmp_path):
    path=tmp_path/'db';now=[datetime.now(timezone.utc)]
    old=SqliteSessionStore(path,clock=lambda:now[0])
    game_token,session,_=old.get_or_create(None)
    old.poker(game_token,'start',0,session.id)
    with sqlite3.connect(path) as c:
        c.execute('DROP TABLE case_experiments');c.execute('DROP TABLE case_profiles');c.execute('PRAGMA user_version=1')
    token,view=old.bootstrap_library(None,legacy(),[run()])
    assert view['collection']==legacy() and view['runs']==[run()]
    assert old.poker(game_token)['revision']==1
    assert old.bootstrap_library(token,legacy(),[run()])[1]==view
    old.open_library_cases(token,25)
    completed=old.simulate_library(token,1000)
    saved=old.library(token)
    assert saved['runs'][0]==completed and len(saved['runs'])==2
    now[0]+=timedelta(hours=2)
    restarted=SqliteSessionStore(path,clock=lambda:now[0])
    assert restarted.get(game_token) is None
    assert restarted.library(token)==saved
    with sqlite3.connect(path) as c: assert c.execute('PRAGMA user_version').fetchone()[0]==2

def test_parallel_batches_are_added_and_profiles_isolated(tmp_path):
    path=tmp_path/'db';s=SqliteSessionStore(path)
    token,_=s.bootstrap_library(None,empty_collection(),[])
    other,_=s.bootstrap_library(None,empty_collection(),[])
    with ThreadPoolExecutor(max_workers=4) as pool:
        list(pool.map(lambda _:SqliteSessionStore(path).open_library_cases(token,100),range(8)))
    collection=s.library(token)['collection']
    assert sum(collection['collection'].values())==800
    assert collection['history'][0]['number']==800
    validate_collection(collection)
    assert s.library(other)['collection']==empty_collection()

def test_reset_does_not_reimport_or_remove_experiments(tmp_path):
    s=SqliteSessionStore(tmp_path/'db');token,_=s.bootstrap_library(None,legacy(),[run()])
    s.reset_library_collection(token)
    assert s.bootstrap_library(token,legacy(),[run()])[1]['collection']==empty_collection()
    assert s.library(token)['runs']==[run()]
    s.clear_library_runs(token)
    assert s.bootstrap_library(token,legacy(),[run()])[1]['runs']==[]

def test_clear_prevents_inflight_simulation_restoring_deleted_history(tmp_path,monkeypatch):
    from app import case_library
    s=SqliteSessionStore(tmp_path/'db');token,_=s.bootstrap_library(None,empty_collection(),[])
    started,finish=Event(),Event();original=case_library.simulate_cases
    def slow(trials):
        started.set();assert finish.wait(5);return original(trials)
    monkeypatch.setattr(case_library,'simulate_cases',slow)
    with ThreadPoolExecutor(max_workers=1) as pool:
        future=pool.submit(s.simulate_library,token,10)
        assert started.wait(5)
        s.clear_library_runs(token);finish.set()
        with pytest.raises(RuntimeError):future.result()
    assert s.library(token)['runs']==[]

def test_simulations_have_stable_ids_limit_and_do_not_change_collection(tmp_path):
    s=SqliteSessionStore(tmp_path/'db');token,_=s.bootstrap_library(None,legacy(),[])
    for _ in range(103): s.simulate_library(token,1)
    data=s.library(token)
    assert len(data['runs'])==100 and len({x['id'] for x in data['runs']})==100
    validate_runs(data['runs'])
    assert data['collection']==legacy()

def test_invalid_import_rolls_back(tmp_path):
    s=SqliteSessionStore(tmp_path/'db')
    bad=legacy();bad['collection']['joker-red']=True
    with pytest.raises(ValueError):s.bootstrap_library(None,bad,[])
    invalid=run();invalid['counts']['common']=8
    with pytest.raises(ValueError):s.bootstrap_library(None,legacy(),[invalid])
    s.get(None) # Initialize after rolled-back schema creation.
    with sqlite3.connect(s.path) as c:assert c.execute('SELECT COUNT(*) FROM case_profiles').fetchone()[0]==0

def test_http_import_cookie_resets_and_session_independence(tmp_path):
    app=create_app(SqliteSessionStore(tmp_path/'db'))
    with TestClient(app) as c,TestClient(app) as other:
        assert c.get('/api/v1/cases/library').status_code==401
        assert c.post('/api/v1/cases/library/import',json={'collection':legacy(),'runs':[run()]},headers={'Origin':'https://untrusted.test'}).status_code==403
        response=c.post('/api/v1/cases/library/import',json={'collection':legacy(),'runs':[run()]})
        assert response.status_code==200
        assert 'HttpOnly' in response.headers['set-cookie'] and 'Max-Age=31536000' in response.headers['set-cookie']
        assert other.get('/api/v1/cases/library').status_code==401
        c.post('/api/v1/sessions')
        opened=c.post('/api/v1/cases/open',json={'count':10}).json()
        assert sum(opened['collection']['collection'].values())==11
        result=c.post('/api/v1/cases/simulations',json={'trials':10}).json()
        assert c.get('/api/v1/cases/library').json()['runs'][0]['id']==result['id']
        c.delete('/api/v1/sessions/current')
        assert c.get('/api/v1/cases/library').status_code==200
        assert c.delete('/api/v1/cases/library/collection').json()==empty_collection()
        assert len(c.get('/api/v1/cases/library').json()['runs'])==2
        assert c.delete('/api/v1/cases/library/experiments').status_code==204
        assert c.get('/api/v1/cases/library').json()['runs']==[]
