"""SQLite persistence for local development."""
from contextlib import contextmanager
from datetime import timezone
import os
from pathlib import Path
import sqlite3
from .sql_sessions import SqlSessionStore


class SqliteSessionStore(SqlSessionStore):
    storage_kind = 'sqlite'

    def __init__(self, path=None, **kwargs):
        super().__init__(**kwargs)
        default = Path(__file__).resolve().parents[1] / 'data' / 'simulator.sqlite3'
        self.path = Path(path or os.environ.get('SIMULATOR_DB_PATH') or default).resolve()

    @contextmanager
    def transaction(self):
        self.path.parent.mkdir(parents=True,exist_ok=True)
        con=sqlite3.connect(self.path,timeout=10)
        con.row_factory=sqlite3.Row
        try:
            con.execute('PRAGMA foreign_keys=ON')
            # Serializes writers across separate store instances and processes too.
            con.execute('BEGIN IMMEDIATE')
            version=con.execute('PRAGMA user_version').fetchone()[0]
            if version not in (0,1,2): raise RuntimeError('Nieobsługiwana wersja bazy danych. Wymagana migracja.')
            if version == 0:
                con.execute("CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, state TEXT NOT NULL)")
                con.execute("CREATE INDEX sessions_expiry ON sessions(expires_at)")
                con.execute("CREATE TABLE results (id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, module TEXT NOT NULL, revision INTEGER NOT NULL, finished_at TEXT NOT NULL, outcome TEXT NOT NULL, net_profit INTEGER NOT NULL, balance INTEGER NOT NULL, UNIQUE(session_id,module,revision))")
                con.execute('CREATE INDEX results_session ON results(session_id,id DESC)')
                con.execute('PRAGMA user_version=1')
            if version < 2:
                con.execute('CREATE TABLE case_profiles (token_hash TEXT PRIMARY KEY, id TEXT NOT NULL UNIQUE, collection TEXT NOT NULL, generation INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)')
                con.execute('CREATE TABLE case_experiments (sequence INTEGER PRIMARY KEY, profile_id TEXT NOT NULL REFERENCES case_profiles(id) ON DELETE CASCADE, run_id TEXT NOT NULL, payload TEXT NOT NULL, UNIQUE(profile_id,run_id))')
                con.execute('CREATE INDEX case_experiments_profile ON case_experiments(profile_id,sequence DESC)')
                con.execute('PRAGMA user_version=2')
            now=self.clock().astimezone(timezone.utc)
            con.execute('DELETE FROM sessions WHERE expires_at <= ?',(now.isoformat(),))
            yield con,now
            con.commit()
        except BaseException:
            con.rollback()
            raise
        finally:
            con.close()

