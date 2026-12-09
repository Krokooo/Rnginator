"""Shared transactional operations for SQLite and PostgreSQL stores."""
from dataclasses import asdict, replace
from datetime import datetime, timedelta, timezone
from hashlib import sha256
import json
from secrets import token_urlsafe
from uuid import uuid4

from .sessions import Session
from .case_library import CaseLibraryMixin
from .blackjack import Card, Hand, Round, State, apply_action, public_state, shuffled_deck
from .holdem import PokerState, active, apply_action as poker_action, public_state as poker_view, shuffled_deck as poker_deck

def encode_state(session):
    return json.dumps({'version':1,'blackjack':asdict(session.game),'poker':asdict(session.poker_game)},ensure_ascii=False,separators=(',',':'))

def decode_state(row):
    data=json.loads(row['state'])
    if data.get('version') != 1: raise ValueError('Nieobsługiwana wersja zapisu gry.')
    bj=data['blackjack']
    g=bj['game']
    if g is not None:
        g=Round(**{**g, 'hands':[Hand(**{**h,'cards':[Card(**c) for c in h['cards']]}) for h in g['hands']],
                   'dealer':[Card(**c) for c in g['dealer']], 'deck':[Card(**c) for c in g['deck']]})
    return Session(row['id'],datetime.fromisoformat(row['created_at']),datetime.fromisoformat(row['expires_at']),
                   State(**{**bj,'game':g}),PokerState(**data['poker']))

class StorageUnavailable(Exception):
    """Public-safe database failure; never expose connection strings."""


class SqlSessionStore(CaseLibraryMixin):
    def __init__(self, ttl_seconds=3600, capacity=1000, clock=None,
                 deck_factory=shuffled_deck, poker_deck_factory=poker_deck):
        self.ttl_seconds = ttl_seconds
        self.capacity = capacity
        self.clock = clock or (lambda: datetime.now(timezone.utc))
        self.deck_factory = deck_factory
        self.poker_deck_factory = poker_deck_factory

    @staticmethod
    def digest(token): return sha256(token.encode()).hexdigest()

    def lookup(self,con,token):
        if not token: return None
        row=con.execute('SELECT * FROM sessions WHERE token_hash=?',(self.digest(token),)).fetchone()
        return decode_state(row) if row else None

    def get(self,token):
        with self.transaction() as (con,_): return self.lookup(con,token)

    def get_or_create(self,token):
        with self.transaction() as (con,now):
            session=self.lookup(con,token)
            if session: return token,session,False
            if con.execute('SELECT COUNT(*) AS count FROM sessions').fetchone()['count'] >= self.capacity:
                raise OverflowError('Limit aktywnych sesji')
            token=token_urlsafe(32)
            session=Session(str(uuid4()),now,now+timedelta(seconds=self.ttl_seconds))
            con.execute('INSERT INTO sessions VALUES (?,?,?,?,?)',(self.digest(token),session.id,session.created_at.isoformat(),session.expires_at.isoformat(),encode_state(session)))
            return token,session,True

    def delete(self,token):
        with self.transaction() as (con,_):
            if token: con.execute('DELETE FROM sessions WHERE token_hash=?',(self.digest(token),))

    def record_result(self,con,session,previous,module,now,action):
        if module == 'blackjack':
            g=session.game.game; old=previous.game.game
            if g is None or not g.finished or (action != 'start' and old is not None and old.finished): return
            profit=g.net_profit; balance=session.game.balance; revision=session.game.revision
        else:
            g=session.poker_game.game; old=previous.poker_game.game
            if g is None or active(g) or old is None or not active(old): return
            profit=g['stats']['balance']-old['stats']['balance']; balance=g['playerChips']; revision=session.poker_game.revision
        outcome='win' if profit>0 else 'loss' if profit<0 else 'draw'
        con.execute('INSERT INTO results(session_id,module,revision,finished_at,outcome,net_profit,balance) VALUES (?,?,?,?,?,?,?)',
                    (session.id,module,revision,now.isoformat(),outcome,profit,balance))
        con.execute('DELETE FROM results WHERE session_id=? AND id NOT IN (SELECT id FROM results WHERE session_id=? ORDER BY id DESC LIMIT 100)',(session.id,session.id))

    def game(self,token,module,action=None,revision=None,session_id=None):
        with self.transaction() as (con,now):
            session=self.lookup(con,token)
            if session is None: raise KeyError('Brak sesji')
            state=session.game if module=='blackjack' else session.poker_game
            if action is not None:
                if session.id != session_id or state.revision != revision:
                    raise RuntimeError('Stan gry zmienił się. Odśwież stan przed kolejnym ruchem.')
                previous=session
                if module=='blackjack': session=replace(session,game=apply_action(state,action,self.deck_factory))
                else: session=replace(session,poker_game=poker_action(state,action,self.poker_deck_factory))
                con.execute('UPDATE sessions SET state=? WHERE id=?',(encode_state(session),session.id))
                self.record_result(con,session,previous,module,now,action)
            return public_state(session.game,session.id) if module=='blackjack' else poker_view(session.poker_game,session.id)

    def blackjack(self,token,action=None,revision=None,session_id=None):
        return self.game(token,'blackjack',action,revision,session_id)

    def poker(self,token,action=None,revision=None,session_id=None):
        return self.game(token,'poker',action,revision,session_id)

    def results(self,token):
        with self.transaction() as (con,_):
            session=self.lookup(con,token)
            if session is None: raise KeyError('Brak sesji')
            rows=con.execute('SELECT id,module,revision,finished_at,outcome,net_profit,balance FROM results WHERE session_id=? ORDER BY id DESC LIMIT 100',(session.id,)).fetchall()
            return [dict(row) for row in rows]
