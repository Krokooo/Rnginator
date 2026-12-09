import json
from io import BytesIO
from urllib.error import HTTPError
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from app.main import create_app
from app.sessions import SessionStore
from app import ai_api
from app.blackjack import Card

@pytest.fixture
def client(monkeypatch):
    monkeypatch.setenv('GEMINI_API_KEY', 'test-secret')
    with TestClient(create_app(SessionStore(deck_factory=lambda: [Card(rank, suit) for suit in ('clubs','diamonds','spades','hearts') for rank in ('2','3','4','5','6','7','8','9','10','J','Q','K','A')]))) as client:
        client.post('/api/v1/sessions')
        yield client

def test_missing_key_and_validation(client, monkeypatch):
    monkeypatch.delenv('GEMINI_API_KEY')
    assert client.get('/api/v1/ai/status').json()['configured'] is False
    assert client.post('/api/v1/ai/chat', json={'module':'cases','message':'Pomoc'}).status_code == 503
    assert client.post('/api/v1/ai/chat', json={'module':'cases','message':' '*3}).status_code == 422
    assert client.post('/api/v1/ai/chat', json={'module':'cases','message':'x'*2001}).status_code == 422

def test_session_required(client):
    client.cookies.clear()
    assert client.post('/api/v1/ai/chat', json={'module':'cases','message':'Pomoc'}).status_code == 401

@pytest.mark.parametrize('module', ['blackjack','poker'])
def test_context_uses_public_view(client, monkeypatch, module):
    state = client.get('/api/v1/' + module).json()
    state = client.post('/api/v1/' + module + '/actions', json={'action':'start','revision':state['revision'],'sessionId':state['sessionId']}).json()
    captured = {}
    def fake(key, model, payload):
        captured.update(payload)
        return 'Rozważ dozwolony ruch.'
    monkeypatch.setattr(ai_api, 'generate', fake)
    response = client.post('/api/v1/ai/chat', json={'module':module,'message':'Co teraz?','history':[{'role':'user','text':'Zasady?'},{'role':'model','text':'Pomogę.'}]})
    assert response.status_code == 200
    instruction = captured['systemInstruction']['parts'][0]['text']
    context = json.loads(instruction.split('Aktualny stan: ')[1])
    assert 'sessionId' not in context
    assert context['game']['dealerHand' if module == 'blackjack' else 'opponentHand'].count(None) >= 1
    assert 'deck' not in json.dumps(context)
    assert len(captured['contents']) == 3

def test_transport_and_no_secret_in_errors(monkeypatch):
    def fake(request, timeout):
        assert request.get_header('X-goog-api-key') == 'secret'
        assert 'secret' not in request.full_url
        return BytesIO(json.dumps({'candidates':[{'finishReason':'STOP','content':{'parts':[{'text':'Ukryte','thought':True},{'text':'Pomoc'}]}}]}).encode())
    monkeypatch.setattr(ai_api, 'urlopen', fake)
    assert ai_api.generate('secret','gemini-test',{}) == 'Pomoc'
    def limited(*args, **kwargs):
        raise HTTPError('url',429,'secret',{},None)
    monkeypatch.setattr(ai_api,'urlopen',limited)
    with pytest.raises(HTTPException) as error:
        ai_api.generate('secret','gemini-test',{})
    assert error.value.status_code == 429
    assert 'secret' not in error.value.detail

def test_blocked_or_incomplete_response(monkeypatch):
    monkeypatch.setattr(ai_api,'urlopen',lambda *a, **k: BytesIO(b'{"candidates": []}'))
    with pytest.raises(HTTPException) as error:
        ai_api.generate('secret','gemini-test',{})
    assert error.value.status_code == 502

def test_cases_probabilities_and_gate(client, monkeypatch):
    def fake(key, model, payload):
        assert '0.01' in payload['systemInstruction']['parts'][0]['text']
        return 'Szansa wynosi 1%.'
    monkeypatch.setattr(ai_api,'generate',fake)
    assert client.post('/api/v1/ai/chat',json={'module':'cases','message':'Joker?'}).status_code == 200
    ai_api._gate.acquire()
    try:
        assert client.post('/api/v1/ai/chat',json={'module':'cases','message':'Joker?'}).status_code == 429
    finally:
        ai_api._gate.release()
