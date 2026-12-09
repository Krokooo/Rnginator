"""PostgreSQL storage, including transaction-pooler compatible serialization."""
from contextlib import contextmanager
from datetime import timezone
from pathlib import Path

import psycopg
from psycopg.rows import dict_row

from .sql_sessions import SqlSessionStore, StorageUnavailable

# Transaction-level, not session-level: safe with Neon/PgBouncer transaction pooling.
# Serialize the short read/modify/write operations just like SQLite BEGIN IMMEDIATE.
# Monte Carlo and Gemini calls run outside these transactions.
LOCK_ID = 736492018


class ConnectionAdapter:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, query, parameters=()):
        # Only application-owned SQL uses this adapter, with ? parameter markers.
        # Values are always bound separately, never interpolated into the SQL.
        return self.connection.execute(query.replace('?', '%s'), parameters)


class PostgresSessionStore(SqlSessionStore):
    storage_kind = 'postgres'

    def __init__(self, database_url, **kwargs):
        super().__init__(**kwargs)
        self._database_url = database_url
        self._schema_ready = False

    @contextmanager
    def transaction(self):
        try:
            # One short-lived connection per transaction. Use a pooled DATABASE_URL
            # on Vercel; no stale connections or process-local pool to keep alive.
            with psycopg.connect(self._database_url, connect_timeout=8,
                                 prepare_threshold=None, row_factory=dict_row) as connection:
                connection.execute("SET LOCAL statement_timeout = '10s'")
                connection.execute("SET LOCAL lock_timeout = '5s'")
                connection.execute('SELECT pg_advisory_xact_lock(%s)', (LOCK_ID,))
                if not self._schema_ready:
                    schema = Path(__file__).with_name('postgres_schema.sql').read_text(encoding='utf-8')
                    # Individual statements also work through transaction poolers.
                    for statement in schema.split(';'):
                        if statement.strip():
                            connection.execute(statement)
                    version = connection.execute('SELECT version FROM simulator_schema WHERE id=1').fetchone()
                    if version['version'] != 1:
                        raise StorageUnavailable('Nieobsługiwana wersja schematu PostgreSQL.')
                now = self.clock().astimezone(timezone.utc)
                con = ConnectionAdapter(connection)
                con.execute('DELETE FROM sessions WHERE expires_at <= ?', (now.isoformat(),))
                yield con, now
            # Set only after commit succeeds. On an exception the context rolls back.
            self._schema_ready = True
        except psycopg.Error:
            raise StorageUnavailable('Baza danych jest niedostępna.') from None
