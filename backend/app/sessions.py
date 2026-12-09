from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta, timezone
from secrets import token_urlsafe
from threading import Lock
from typing import Callable
from uuid import uuid4
from .holdem import PokerState, apply_action as poker_action, public_state as poker_view, shuffled_deck as poker_deck
from .blackjack import State, apply_action, public_state, shuffled_deck


@dataclass(frozen=True)
class Session:
    id: str
    created_at: datetime
    expires_at: datetime
    game: State = field(default_factory=State)
    poker_game: PokerState = field(default_factory=PokerState)


class SessionStore:
    """Tymczasowy magazyn jednego procesu. Token cookie nie jest publicznym ID."""

    storage_kind = 'memory'

    def results(self, token):
        # In-memory store remains a test double; persistent storage uses SQLite or PostgreSQL.
        if self.get(token) is None: raise KeyError('Brak sesji')
        return []

    def __init__(self, ttl_seconds: int = 3600, capacity: int = 1000,
                 clock: Callable[[], datetime] | None = None, deck_factory=shuffled_deck, poker_deck_factory=poker_deck):
        self.ttl_seconds = ttl_seconds
        self.capacity = capacity
        self.clock = clock or (lambda: datetime.now(timezone.utc))
        self._sessions: dict[str, Session] = {}
        self._lock = Lock()
        self.deck_factory = deck_factory
        self.poker_deck_factory = poker_deck_factory

    def blackjack(self, token: str | None, action: str | None = None,
                  revision: int | None = None, session_id: str | None = None) -> dict:
        # Weryfikacja wersji i zapis są atomowe również przy dwóch kartach przeglądarki.
        with self._lock:
            self._prune(self.clock())
            session = self._sessions.get(token) if token else None
            if session is None:
                raise KeyError('Brak sesji')
            if action is not None:
                if session_id != session.id or revision != session.game.revision:
                    raise RuntimeError('Stan gry zmienił się. Odczytaj aktualny stan przed kolejną akcją.')
                state = apply_action(session.game, action, self.deck_factory)
                session = replace(session, game=state)
                self._sessions[token] = session
            return public_state(session.game, session.id)

    def poker(self, token, action=None, revision=None, session_id=None):
        with self._lock:
            self._prune(self.clock())
            session = self._sessions.get(token) if token else None
            if session is None: raise KeyError('Brak sesji')
            if action is not None:
                if session_id != session.id or revision != session.poker_game.revision:
                    raise RuntimeError('Stan gry zmienił się. Odśwież stan przed kolejnym ruchem.')
                state = poker_action(session.poker_game,action,self.poker_deck_factory)
                session = replace(session,poker_game=state)
                self._sessions[token] = session
            return poker_view(session.poker_game,session.id)

    def _prune(self, now: datetime) -> None:
        self._sessions = {token: session for token, session in self._sessions.items()
                          if session.expires_at > now}

    def get(self, token: str | None) -> Session | None:
        with self._lock:
            self._prune(self.clock())
            return self._sessions.get(token) if token else None

    def get_or_create(self, token: str | None) -> tuple[str, Session, bool]:
        with self._lock:
            now = self.clock()
            self._prune(now)
            if token and token in self._sessions:
                return token, self._sessions[token], False
            if len(self._sessions) >= self.capacity:
                raise OverflowError('Limit aktywnych sesji')
            token = token_urlsafe(32)
            session = Session(str(uuid4()), now, now + timedelta(seconds=self.ttl_seconds))
            self._sessions[token] = session
            return token, session, True

    def delete(self, token: str | None) -> None:
        with self._lock:
            if token:
                self._sessions.pop(token, None)
