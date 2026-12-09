"""Explicit production configuration; local SQLite remains the default off Vercel."""
import os
from urllib.parse import urlsplit, parse_qs

from .config import load_backend_env
from .sqlite_sessions import SqliteSessionStore

LOCAL_ORIGINS = [
    'http://localhost:5173', 'http://127.0.0.1:5173',
    'http://localhost:8000', 'http://127.0.0.1:8000',
]


def on_vercel():
    return os.environ.get('VERCEL') == '1'


def secure_cookies():
    return on_vercel() or os.environ.get('COOKIE_SECURE', '').lower() in ('true', '1')


def allowed_origins():
    origins = [] if on_vercel() else list(LOCAL_ORIGINS)
    origins.extend(x.strip() for x in os.environ.get('ALLOWED_ORIGINS', '').split(',') if x.strip())
    for key in ('VERCEL_URL', 'VERCEL_PROJECT_PRODUCTION_URL', 'VERCEL_BRANCH_URL'):
        host = os.environ.get(key, '').strip()
        if host:
            origins.append('https://' + host)
    for origin in origins:
        parts = urlsplit(origin)
        if (parts.scheme not in ('http', 'https') or not parts.hostname or parts.path
                or parts.query or parts.fragment or parts.username or parts.password or '*' in origin):
            raise ValueError('ALLOWED_ORIGINS musi zawierać pełne adresy bez ścieżki, np. https://projekt.vercel.app.')
        if on_vercel() and parts.scheme != 'https':
            raise ValueError('Na Vercelu dozwolone źródła muszą używać HTTPS.')
    return list(dict.fromkeys(origins))


def create_store():
    load_backend_env()
    url = os.environ.get('DATABASE_URL', '').strip()
    if not url:
        if on_vercel():
            raise ValueError('Ustaw DATABASE_URL dla PostgreSQL. SQLite nie jest używany na Vercelu.')
        return SqliteSessionStore()
    # Do not echo invalid URLs: they may contain a password.
    try:
        parts = urlsplit(url)
        valid = parts.scheme in ('postgres', 'postgresql') and bool(parts.hostname) and bool(parts.path.strip('/'))
        mode = parse_qs(parts.query).get('sslmode', [''])[0]
    except ValueError:
        valid, mode = False, ''
    if not valid:
        raise ValueError('DATABASE_URL musi być adresem PostgreSQL.')
    if on_vercel() and mode not in ('require', 'verify-ca', 'verify-full'):
        raise ValueError('DATABASE_URL na Vercelu wymaga sslmode=require lub verify-full.')
    from .postgres_sessions import PostgresSessionStore
    return PostgresSessionStore(url)
