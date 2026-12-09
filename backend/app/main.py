from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from starlette.responses import JSONResponse

from .sessions import SessionStore
from .sql_sessions import SqlSessionStore, StorageUnavailable
from .deployment import create_store, allowed_origins, secure_cookies
import sqlite3
from .blackjack_api import router as blackjack_router
from .cases_api import router as cases_router
from .poker_api import router as poker_router
from .ai_api import router as ai_router

COOKIE_NAME = 'simulator_session'



class HealthResponse(BaseModel):
    status: Literal['ok'] = 'ok'
    api_version: Literal['v1'] = 'v1'
    game_logic: Literal['backend'] = 'backend'
    blackjack: Literal['backend'] = 'backend'
    poker: Literal['backend'] = 'backend'
    cases: Literal['backend'] = 'backend'
    session_storage: Literal['memory', 'sqlite', 'postgres']


class ResultResponse(BaseModel):
    id: int
    module: Literal['blackjack','poker']
    revision: int
    finished_at: datetime
    outcome: Literal['win','loss','draw']
    net_profit: int
    balance: int


class SessionResponse(BaseModel):
    id: UUID
    created_at: datetime
    expires_at: datetime


def create_app(store: SessionStore | SqlSessionStore | None = None) -> FastAPI:
    app = FastAPI(title='Symulator gier — API', version='0.7.0', docs_url='/api/docs', redoc_url='/api/redoc', openapi_url='/api/openapi.json',
                  description='Sesje, wyniki, kolekcja i eksperymenty. SQLite lokalnie, PostgreSQL na hostingu.')
    app.state.sessions = store if store is not None else create_store()
    origins = allowed_origins()
    app.state.secure_cookies = secure_cookies()
    app.add_middleware(CORSMiddleware, allow_origins=origins,
                       allow_credentials=True, allow_methods=['GET', 'POST', 'DELETE'],
                       allow_headers=['Content-Type'])

    @app.exception_handler(StorageUnavailable)
    @app.exception_handler(sqlite3.Error)
    async def database_error(request: Request, error: sqlite3.Error):
        return JSONResponse(status_code=503, headers={'Cache-Control':'no-store'}, content={'detail':'Baza danych jest niedostępna. Odczytaj stan przed ponowieniem akcji.'})

    @app.get('/openapi.json', include_in_schema=False)
    def legacy_schema():
        return app.openapi()

    @app.get('/docs', include_in_schema=False)
    def legacy_docs():
        from starlette.responses import RedirectResponse
        return RedirectResponse('/api/docs')

    @app.get('/api/v1/results', response_model=list[ResultResponse], tags=['Wyniki'])
    def results(request: Request):
        try: return app.state.sessions.results(request.cookies.get(COOKIE_NAME))
        except KeyError: raise HTTPException(401,'Brak aktywnej sesji lub sesja wygasła.') from None

    @app.middleware('http')
    async def local_origin_guard(request: Request, call_next):
        origin = request.headers.get('origin')
        if request.method in {'POST', 'DELETE'} and origin is not None and origin not in origins:
            return JSONResponse(status_code=403, content={'detail': 'Niedozwolone źródło żądania'})
        response = await call_next(request)
        if request.url.path.startswith('/api/'):
            response.headers['Cache-Control'] = 'no-store'
        return response

    @app.get('/api/v1/health', response_model=HealthResponse, tags=['Status'])
    def health():
        return HealthResponse(session_storage=app.state.sessions.storage_kind)

    @app.post('/api/v1/sessions', response_model=SessionResponse, status_code=201,
              responses={200: {'model': SessionResponse, 'description': 'Istniejąca aktywna sesja'}}, tags=['Sesje'])
    def create_session(request: Request, response: Response):
        try:
            token, session, created = app.state.sessions.get_or_create(request.cookies.get(COOKIE_NAME))
        except OverflowError:
            raise HTTPException(status_code=503, detail='Limit aktywnych sesji. Spróbuj później.') from None
        response.status_code = 201 if created else 200
        # HTTPS cookies on Vercel; local HTTP remains usable.
        response.set_cookie(COOKIE_NAME, token, httponly=True, samesite='lax', secure=app.state.secure_cookies,
                            path='/api', expires=session.expires_at)
        return SessionResponse(id=session.id, created_at=session.created_at, expires_at=session.expires_at)

    @app.get('/api/v1/sessions/current', response_model=SessionResponse, tags=['Sesje'])
    def current_session(request: Request):
        session = app.state.sessions.get(request.cookies.get(COOKIE_NAME))
        if session is None:
            raise HTTPException(status_code=401, detail='Brak aktywnej sesji lub sesja wygasła.')
        return SessionResponse(id=session.id, created_at=session.created_at, expires_at=session.expires_at)

    @app.delete('/api/v1/sessions/current', status_code=204, tags=['Sesje'])
    def delete_session(request: Request):
        app.state.sessions.delete(request.cookies.get(COOKIE_NAME))
        response = Response(status_code=204)
        response.delete_cookie(COOKIE_NAME, path='/api', httponly=True, samesite='lax', secure=app.state.secure_cookies)
        return response

    app.include_router(blackjack_router)
    app.include_router(cases_router)
    app.include_router(poker_router)
    app.include_router(ai_router)
    return app


app = create_app()
