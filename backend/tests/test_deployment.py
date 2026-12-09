import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import deployment
from app.main import create_app
from app.sessions import SessionStore
from app.sqlite_sessions import SqliteSessionStore
from app.sql_sessions import StorageUnavailable


@pytest.fixture(autouse=True)
def clean_config(monkeypatch):
    for key in ('DATABASE_URL', 'VERCEL', 'VERCEL_URL', 'VERCEL_PROJECT_PRODUCTION_URL',
                'VERCEL_BRANCH_URL', 'ALLOWED_ORIGINS', 'COOKIE_SECURE'):
        monkeypatch.delenv(key, raising=False)
    monkeypatch.setattr(deployment, 'load_backend_env', lambda: None)


def test_local_sqlite_and_no_cloud_sqlite_fallback(monkeypatch):
    assert isinstance(deployment.create_store(), SqliteSessionStore)
    monkeypatch.setenv('VERCEL', '1')
    with pytest.raises(ValueError, match='DATABASE_URL'):
        deployment.create_store()


def test_postgres_selection_is_lazy_and_requires_tls_on_vercel(monkeypatch):
    monkeypatch.setenv('VERCEL', '1')
    monkeypatch.setenv('DATABASE_URL', 'postgresql://test:secret@localhost/app?sslmode=require')
    assert deployment.create_store().storage_kind == 'postgres'  # no connection during import/build
    monkeypatch.setenv('DATABASE_URL', 'postgresql://test:secret@localhost/app?sslmode=disable')
    with pytest.raises(ValueError, match='sslmode') as error:
        deployment.create_store()
    assert 'secret' not in str(error.value)
    monkeypatch.setenv('DATABASE_URL', 'not-a-database-secret')
    with pytest.raises(ValueError) as error:
        deployment.create_store()
    assert 'not-a-database-secret' not in str(error.value)


def test_exact_production_preview_origins_and_secure_cookies(monkeypatch, tmp_path):
    monkeypatch.setenv('VERCEL', '1')
    monkeypatch.setenv('VERCEL_URL', 'demo-preview.vercel.app')
    monkeypatch.setenv('VERCEL_PROJECT_PRODUCTION_URL', 'demo.vercel.app')
    monkeypatch.setenv('ALLOWED_ORIGINS', 'https://gry.example.org')
    with TestClient(create_app(SqliteSessionStore(tmp_path/'db')), base_url='https://demo.vercel.app') as client:
        for origin in ('https://demo.vercel.app', 'https://demo-preview.vercel.app', 'https://gry.example.org'):
            response = client.post('/api/v1/sessions', headers={'Origin': origin})
            assert response.status_code in (200, 201)
            assert 'Secure' in response.headers['set-cookie']
        for origin in ('https://other.vercel.app', 'http://localhost:5173', 'https://demo.vercel.app.evil.org', 'null'):
            assert client.post('/api/v1/sessions', headers={'Origin': origin}).status_code == 403
        assert client.get('/api/v1/sessions/current').status_code == 200
        response = client.post('/api/v1/cases/library/import', json={})
        assert response.status_code == 200
        assert 'Secure' in response.headers['set-cookie']
        assert client.get('/api/v1/cases/library').status_code == 200
        assert 'Secure' in client.delete('/api/v1/sessions/current').headers['set-cookie']


@pytest.mark.parametrize('origin', ['*', 'https://*.vercel.app', 'https://example.org/', 'https://user:password@example.org'])
def test_reject_ambiguous_origins(monkeypatch, origin):
    monkeypatch.setenv('ALLOWED_ORIGINS', origin)
    with pytest.raises(ValueError):
        deployment.allowed_origins()


def test_cloud_database_errors_do_not_leak_details(monkeypatch):
    store = SessionStore()
    def fail(_):
        raise StorageUnavailable('postgresql://private:password@host/db')
    monkeypatch.setattr(store, 'get', fail)
    with TestClient(create_app(store)) as client:
        response = client.get('/api/v1/sessions/current')
        assert response.status_code == 503
        assert 'password' not in response.text and 'postgresql' not in response.text


def test_docs_and_openapi_reachable_under_api_prefix():
    with TestClient(create_app(SessionStore())) as client:
        assert client.get('/api/docs').status_code == 200
        assert '/api/openapi.json' in client.get('/api/docs').text
        assert '/api/v1/poker' in client.get('/api/openapi.json').json()['paths']


def test_services_preserve_api_prefix_and_separate_builds():
    config = json.loads((Path(__file__).resolve().parents[2]/'vercel.json').read_text())
    assert config['services']['backend']['entrypoint'] == 'app.main:app'
    assert config['services']['app']['buildCommand'] == 'npm run build'
    assert config['rewrites'][0] == {'source':'/api/:path*', 'destination':{'service':'backend'}}
