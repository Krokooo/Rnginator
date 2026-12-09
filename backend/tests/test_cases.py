from app.sqlite_sessions import SqliteSessionStore
import pytest
from fastapi.testclient import TestClient
from app.main import create_app
from app.cases import CARDS, MODEL, draw, open_cases, simulate_cases

@pytest.mark.parametrize('value,rarity', [(0,'common'), (.599999,'common'), (.6,'rare'), (.85,'very-rare'), (.95,'epic'), (.99,'legendary')])
def test_boundaries(value, rarity):
    numbers = iter([value, 0])
    assert draw(lambda: next(numbers)) == (rarity, CARDS[rarity][0])

def test_catalogue_and_replacement():
    cards = [card for group in CARDS.values() for card in group]
    assert len(cards) == len(set(cards)) == 54
    assert [len(group) for group in CARDS.values()] == [16,16,12,8,2]
    assert open_cases(100, lambda: .999999) == ['joker-red'] * 100

def test_simulation_uses_same_draw_and_measures_seconds_as_ms():
    clock = iter([1, 1.25])
    result = simulate_cases(10, lambda: .99, lambda: next(clock))
    assert result['counts'] == {'common':0,'rare':0,'very-rare':0,'epic':0,'legendary':10}
    assert result['durationMs'] == 250
    assert result['model'] == MODEL

@pytest.mark.parametrize('value', [0, -1, 100001, True, 1.5, '10'])
def test_invalid_trials(value):
    with pytest.raises(ValueError):
        simulate_cases(value)

def test_endpoints_auth_schema_limits_and_results(tmp_path):
    with TestClient(create_app(SqliteSessionStore(tmp_path / "db"))) as client:
        assert client.post('/api/v1/cases/open', json={'count': 1}).status_code == 401
        assert client.post('/api/v1/cases/simulations', json={'trials': 10}).status_code == 401
        client.post('/api/v1/sessions')
        assert client.post('/api/v1/cases/library/import',json={}).status_code == 200
        for count in [1,10,25,50,100]:
            response = client.post('/api/v1/cases/open', json={'count': count})
            assert response.status_code == 200
            assert len(response.json()['cards']) == count
            assert all(card in {c for group in CARDS.values() for c in group} for card in response.json()['cards'])
        for path, key, invalid in [('open','count',101), ('simulations','trials',100001)]:
            for value in [0, -1, invalid, True, 1.5, '10']:
                assert client.post('/api/v1/cases/' + path, json={key:value}).status_code == 422
            assert client.post('/api/v1/cases/' + path, json={key:10,'seed':1}).status_code == 422
        result = client.post('/api/v1/cases/simulations', json={'trials':100000}).json()
        assert result['trials'] == sum(result['counts'].values()) == 100000
        assert result['durationMs'] >= 0
        assert sum(result['probabilities'].values()) == 1
        assert client.post('/api/v1/cases/open', json={'count':1}, headers={'Origin':'https://untrusted.test'}).status_code == 403
        client.delete('/api/v1/sessions/current')
        assert client.post('/api/v1/cases/open', json={'count':1}).status_code == 401
        schema = client.get('/openapi.json').json()
        assert '/api/v1/cases/simulations' in schema['paths']
