from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.main import COOKIE_NAME, create_app
from app.sessions import SessionStore


def test_health_and_schema():
    with TestClient(create_app(SessionStore())) as client:
        result = client.get('/api/v1/health')
        assert result.json() == {'status': 'ok', 'api_version': 'v1', 'game_logic': 'backend', 'blackjack': 'backend', 'cases': 'backend', 'poker': 'backend', 'session_storage': 'memory'}
        assert result.headers['cache-control'] == 'no-store'
        assert '/api/v1/sessions/current' in client.get('/openapi.json').json()['paths']


def test_create_read_reuse_delete():
    with TestClient(create_app(SessionStore())) as client:
        assert client.get('/api/v1/sessions/current').status_code == 401
        created = client.post('/api/v1/sessions')
        assert created.status_code == 201
        assert 'HttpOnly' in created.headers['set-cookie']
        assert 'SameSite=lax' in created.headers['set-cookie']
        assert 'Path=/api' in created.headers['set-cookie']
        assert set(created.json()) == {'id', 'created_at', 'expires_at'}
        assert created.json()['id'] != client.cookies.get(COOKIE_NAME)
        assert client.get('/api/v1/sessions/current').json() == created.json()
        reused = client.post('/api/v1/sessions')
        assert reused.status_code == 200
        assert reused.json() == created.json()
        assert client.delete('/api/v1/sessions/current').status_code == 204
        assert client.get('/api/v1/sessions/current').status_code == 401
        assert client.delete('/api/v1/sessions/current').status_code == 204


def test_separate_clients_and_invalid_cookie():
    app = create_app(SessionStore())
    with TestClient(app) as first, TestClient(app) as second:
        a = first.post('/api/v1/sessions').json()
        b = second.post('/api/v1/sessions').json()
        assert a['id'] != b['id']
        first.delete('/api/v1/sessions/current')
        assert second.get('/api/v1/sessions/current').json() == b
        first.cookies.set(COOKIE_NAME, b['id'])
        assert first.get('/api/v1/sessions/current').status_code == 401


def test_expiration_and_capacity():
    now = [datetime.now(timezone.utc)]
    store = SessionStore(ttl_seconds=10, capacity=1, clock=lambda: now[0])
    with TestClient(create_app(store)) as a, TestClient(create_app(store)) as b:
        previous = a.post('/api/v1/sessions').json()
        assert b.post('/api/v1/sessions').status_code == 503
        now[0] += timedelta(seconds=10)
        assert a.get('/api/v1/sessions/current').status_code == 401
        assert a.post('/api/v1/sessions').json()['id'] != previous['id']


def test_origins():
    with TestClient(create_app(SessionStore())) as client:
        assert client.post('/api/v1/sessions', headers={'Origin': 'https://example.org'}).status_code == 403
        assert client.post('/api/v1/sessions', headers={'Origin': 'http://localhost:5173'}).status_code == 201
        assert client.delete('/api/v1/sessions/current', headers={'Origin': 'https://example.org'}).status_code == 403
        assert client.get('/api/v1/sessions/current').status_code == 200
        preflight = client.options('/api/v1/sessions', headers={
            'Origin': 'http://localhost:5173', 'Access-Control-Request-Method': 'POST'})
        assert preflight.status_code == 200
        assert preflight.headers['access-control-allow-origin'] == 'http://localhost:5173'
        assert preflight.headers['access-control-allow-credentials'] == 'true'


def test_restart_invalidates_session():
    with TestClient(create_app(SessionStore())) as client:
        client.post('/api/v1/sessions')
        token = client.cookies.get(COOKIE_NAME)
    with TestClient(create_app(SessionStore())) as restarted:
        restarted.cookies.set(COOKIE_NAME, token)
        assert restarted.get('/api/v1/sessions/current').status_code == 401
