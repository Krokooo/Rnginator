# Rnginator - symulator gier

Edukacyjna aplikacja React + TypeScript z API FastAPI. Zawiera blackjacka, uproszczonego Texas Hold'em, losowanie kart w skrzynkach, eksperymenty Monte Carlo, raporty i asystenta Gemini. Nie obsługuje prawdziwych pieniędzy.

## Uruchomienie lokalne

```powershell
npm ci
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-lock.txt
```

W dwóch terminalach:

```powershell
npm run dev
```

```powershell
backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000
```

Interfejs: http://localhost:5173. Dokumentacja API: http://127.0.0.1:8000/api/docs.
Dla Gemini skopiuj `backend/.env.example` do `backend/.env` i wpisz własny klucz wyłącznie w lokalnym pliku. Zmienne procesu mają pierwszeństwo. Bez `DATABASE_URL` lokalnie używany jest SQLite.

## Hosting

Konfiguracja `vercel.json` wdraża Vite i FastAPI jako Services w jednym projekcie. Na Vercelu wymagany jest PostgreSQL w `DATABASE_URL`; lokalny SQLite nie jest tam używany.

Instrukcja krok po kroku: [docs/VERCEL.md](docs/VERCEL.md).
Opis API i reguł gier: [backend/README.md](backend/README.md).

## Testy

```powershell
npm run test:run
npm run build
backend/.venv/Scripts/python.exe -m pytest backend/tests -q
```

Testy PostgreSQL uruchamiają się po ustawieniu `TEST_POSTGRES_URL` do oddzielnej bazy testowej. Tworzą własne losowo nazwane schematy i usuwają tylko te schematy po wykonaniu testów. Bez tej zmiennej testy PostgreSQL są pomijane. Nigdy nie używają automatycznie produkcyjnego `DATABASE_URL`.

Nie dodawaj do repozytorium `.env`, `.venv`, `node_modules`, lokalnej bazy ani katalogu `.vercel`.
