# Wdrożenie Rnginator: Vercel Services + PostgreSQL

Konfiguracja przygotowana 9 grudnia 2026 r. Wdrożenie nadal wymaga utworzenia bazy i uzupełnienia zmiennych w panelu użytkownika.

## 1. Prześlij zmienione pliki do GitHuba

Zachowaj dotychczasowe `src`, `public`, kod backendu i pliki główne. Dodaj lub zastąp pliki z paczki aktualizacji, zachowując ich ścieżki. Rozpakuj ZIP na komputerze; nie przesyłaj samego ZIP-a jako kodu aplikacji.

Szczególnie ważne: `vercel.json`, `backend/app/postgres_sessions.py`, `backend/app/postgres_schema.sql`, `backend/app/sql_sessions.py`, `backend/app/deployment.py` oraz wszystkie zmienione pliki backendu i jego zależności.

Nie przesyłaj `backend/.env`, `backend/data`, `.venv`, `node_modules`, `.vercel`. `.gitignore` nie usuwa sekretów, które już wcześniej dodano do historii repozytorium. `.env.example` jest tylko pustym szablonem.

## 2. Utwórz bazę Neon przed wdrożeniem

1. Otwórz https://console.neon.tech i utwórz projekt PostgreSQL, np. `rnginator`.
2. Wybierz dostępny plan odpowiadający Twoim potrzebom; sprawdź warunki i limity w panelu. Wybierz europejski region blisko regionu funkcji Vercel.
3. W panelu bazy wybierz **Connect** i połączenie z włączonym **Connection pooling**.
4. Skopiuj sam connection string zaczynający się od `postgresql://`, bez polecenia `psql` i bez otaczających cudzysłowów. Zachowaj parametry TLS dostarczone przez Neon, w tym `sslmode=require` (ewentualnie `verify-full`) i `channel_binding`, jeżeli występuje.
5. Wklej go wyłącznie jako `DATABASE_URL` w Environment Variables projektu Vercel. Nie przesyłaj go w czacie, kodzie ani zrzucie ekranu.

Możesz zamiast tego utworzyć Neon przez Marketplace Vercela i połączyć z projektem. Dla bieżącego ekranu importu prostsze jest wcześniejsze utworzenie bazy w panelu Neon i ręczne dodanie DATABASE_URL.

## 3. Zmienne środowiskowe

| Nazwa | Wartość |
| --- | --- |
| `DATABASE_URL` | Prawdziwy adres połączenia PostgreSQL z poolerem i TLS |
| `GEMINI_API_KEY` | Klucz używany przez asystenta |
| `GEMINI_MODEL` | Dokładna nazwa modelu, który działa lokalnie |
| `ALLOWED_ORIGINS` | Tylko jeśli potrzebna jest własna domena: np. `https://gry.example.org`, bez końcowego `/` |

Nie dodawaj przedrostka `VITE_` do sekretów. Zmienne systemowe Vercela `VERCEL`, `VERCEL_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_BRANCH_URL` obsługiwane są automatycznie. Jeśli ich udostępnianie zostało wyłączone w ustawieniach projektu, włącz je. Backend używa dokładnych domen, a nie dowolnej domeny `*.vercel.app`.

Na początek ustaw zmienne dla Production. Jeśli uruchamiasz także Preview, użyj dla niego osobnej bazy/gałęzi Neon i osobnego DATABASE_URL, żeby testowe wdrożenia nie zmieniały danych produkcyjnych.

## 4. Import w Vercelu

- Root Directory: `./`.
- Application Preset: **Services**.
- Nie wybieraj **Import single project** przy jednej z usług.
- Kod `vercel.json` określa usługę `app` (Vite, `npm ci`, `npm run build`, `dist`) i usługę `backend` (FastAPI, katalog `backend`, punkt wejścia `app.main:app`).
- Najpierw `/api/:path*` trafia do backendu z zachowaniem całej ścieżki, następnie pozostałe adresy do frontendu. Nie dopisuj drugiego prefiksu `/api` w Pythonie.
- Po przesłaniu aktualizacji do GitHuba odśwież formularz importu, sprawdź zmienne i wybierz **Deploy**.
- Jeśli projekt został już utworzony, wdrażaj najnowszy commit z tymi zmianami. Samo odświeżenie starego deploymentu nie pobierze nowych plików.

## 5. Sprawdź wdrożenie

1. Otwórz `https://twoja-domena.vercel.app/api/v1/health`. Powinien pojawić się JSON z `session_storage: "postgres"`. Ten endpoint sam nie potwierdza jeszcze dostępu do bazy.
2. Otwórz stronę główną i kliknij **Sprawdź połączenie**. Ta operacja odczytuje lub tworzy sesję w PostgreSQL, a przy pierwszym użyciu zakłada tabele.
3. Rozegraj rozdanie blackjacka i pokera, odśwież stronę, sprawdź stan i historię.
4. Otwórz skrzynki, wykonaj symulację, przejdź do raportów i ponownie odśwież stronę.
5. Zapytaj asystenta o dozwolony ruch. Dopiero ten krok sprawdza poprawność klucza i dostępność modelu.
6. Dokumentacja API jest pod `/api/docs`, nie pod głównym `/docs`, który routing Vercela przypisuje frontendowi.

Dane lokalnego SQLite nie są automatycznie przenoszone do nowej bazy. Nowa domena to nowe cookies i nowy profil przeglądarki. Lokalna aplikacja nadal działa na dotychczasowym SQLite, dopóki nie ustawisz w niej DATABASE_URL.

## 6. Rozwiązywanie problemów

- Błąd startu o DATABASE_URL: zmienna nie została dodana do właściwego środowiska lub wdrożenie nie zostało ponowione po jej dodaniu.
- HTTP 503 przy operacji bazy: sprawdź connection string, dostępność Neon i uprawnienia roli do tworzenia tabel. Nie zastępuj PostgreSQL plikiem `/tmp`.
- HTTP 403 po kliknięciu: sprawdź dozwoloną domenę i systemowe zmienne Vercela. Dla własnej domeny dodaj pełny adres HTTPS do ALLOWED_ORIGINS i wykonaj Redeploy.
- HTTP 404 dla `/api/v1/...`: sprawdź aktualny `vercel.json` i obecność obu usług w tym samym deployment.
- 429 od Gemini: limit dostawcy lub równoczesne pytanie w tej samej instancji, nie błąd bazy.

## Źródła konfiguracji

- https://vercel.com/docs/services
- https://vercel.com/docs/services/config-reference
- https://vercel.com/docs/services/routing
- https://vercel.com/docs/frameworks/backend/fastapi
- https://neon.com/docs/guides/vercel-overview
- https://www.psycopg.org/psycopg3/docs/basic/install.html
