# Backend - SQLite lokalnie i PostgreSQL na Vercelu

FastAPI udostępnia status, anonimowe sesje i pełną logikę blackjacka (w tym
Double Down i Split). Losowanie skrzynek i duże symulacje obsługuje Python. Poker i equity są obsługiwane w Pythonie. Kolekcja i eksperymenty skrzynek są zapisane w bazie, a przeglądarka wyświetla raporty i zachowuje kopię danych.
Wybrana baza (SQLite lokalnie lub PostgreSQL przez DATABASE_URL) zapisuje oba stany gier i 100 ostatnich zakończonych rozdań sesji. Restart serwera nie usuwa zapisu. Sesja nadal wygasa po godzinie od utworzenia, bez przedłużania.

## Uruchomienie lokalne (PowerShell)

Z katalogu `C:\engineer-project`:

```powershell
python -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-lock.txt
backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --reload
```

Środowisko `.venv` tworzy się raz. Po instalacji wystarcza ostatnie polecenie.
Plik `requirements-lock.txt` zawiera dokładne wersje zweryfikowane w tym etapie
(również narzędzia testowe); `requirements-dev.txt` służy do świadomej aktualizacji zależności.
W drugim terminalu: `npm run dev`. Otwórz `http://localhost:5173`,
stronę główną i kliknij „Sprawdź połączenie”. Po zmianie konfiguracji Vite
uruchom ponownie frontend. Port 5173 jest stały; nie uruchamiaj dwóch kopii.

Dokumentacja interaktywna: `http://127.0.0.1:8000/docs`.
Specyfikacja: `http://127.0.0.1:8000/openapi.json`.

## API v1

| Metoda | Ścieżka | Wynik |
| --- | --- | --- |
| GET | `/api/v1/health` | Stan API, logika na serwerze, rodzaj magazynu sesji |
| POST | `/api/v1/sessions` | Nowa sesja (201) lub ta sama aktywna (200), cookie HttpOnly |
| GET | `/api/v1/sessions/current` | Dane bieżącej sesji albo 401 |
| DELETE | `/api/v1/sessions/current` | Usunięcie własnej sesji i cookie, 204 |

Odpowiedź sesji: `id`, `created_at`, `expires_at` (daty ISO 8601, UTC).
Publiczne `id` nie zastępuje tajnego tokenu cookie. Sesja nie jest kontem użytkownika.
Frontend nie przesyła salda, kart ani wyników; serwer oblicza je samodzielnie.

## Blackjack

- `GET /api/v1/blackjack` — widoczny stan bieżącej gry, w tym dozwolone akcje.
- `POST /api/v1/blackjack/actions` — JSON z `action`, `revision` i `sessionId`.
- Akcje: `start`, `hit`, `stand`, `double`, `split`, `reset`.
- `revision` to wersja otrzymana w ostatnim stanie; każda przyjęta akcja ją zwiększa,
  również reset. `sessionId` wiąże żądanie z konkretną sesją.
- 401 oznacza brak/wygasłą sesję; 409 — starą wersję, inną sesję albo niedozwoloną
  akcję; 422 — nieprawidłowe dane (także dodatkowe pola).
- Weryfikacja wersji, zapis stanu i wyniku odbywają się w jednej transakcji bazy danych. Dwa równoległe
  żądania tej samej wersji nie wykonają akcji dwukrotnie.
- `dealerHand` zawiera `null` zamiast zakrytej karty, a `dealerScore` jest wtedy
  `null`. Pozostała talia nie jest wysyłana — jedynie `remainingCount`.
- Każde rozdanie korzysta z nowej talii 52 kart tasowanej na serwerze.
- Po timeout lub 409 frontend blokuje ruchy do odczytu aktualnego stanu.
  Nie powtarza automatycznie akcji, bo serwer mógł ją już wykonać.
- Przerwanie żądania w przeglądarce nie cofa działania serwera.

Stawka 10, startowe saldo 1000, wygrana 1:1, naturalny blackjack 3:2,
krupier stoi na miękkim 17. Jednorazowy Split tych samych rang do dwóch rąk,
Double Down po Splicie, asy po podziale dostają jedną kartę; 21 po podziale
nie jest naturalnym blackjackiem. Wszystkie ręce rozliczane są raz na końcu rundy.

`src/blackjackSession.ts` i jego testy pozostają jako referencja poprzedniej
implementacji. Widok blackjacka już ich nie importuje. Wspólne funkcje
`src/blackjack.ts` nadal definiują katalog kart używany przez prezentację skrzynek i testy referencyjne.

Sesje trwają godzinę od utworzenia (bez przedłużania); ponowny POST je wykorzystuje.
Restart i przeładowanie kodu zachowują sesje w bazie. Limit: 1000 aktywnych sesji,
po jego osiągnięciu POST zwraca 503. Wygasłe wpisy są usuwane przy odczycie/tworzeniu.
SQLite synchronizuje transakcje również między instancjami magazynu używającymi tego samego pliku. Lokalnie nadal wystarczy jeden proces Uvicorn.

Proxy Vite przekazuje `/api` do portu 8000. Dopuszczone źródła to lokalne
adresy localhost/127.0.0.1 na portach 5173 i 8000. Publikacja wymaga osobnej
konfiguracji reverse proxy, HTTPS i cookie Secure.
Proxy developerskie nie jest częścią plików produkcyjnego buildu Reacta.

## Testy

```powershell
Set-Location C:\engineer-project\backend
.venv/Scripts/python.exe -m pytest -q
```

Diagram bieżącego etapu i planu: `../docs/uml/architecture.puml`.
## Skrzynki — etap 3

- `POST /api/v1/cases/open`: `{ "count": 1 }`, od 1 do 100 kart.
- `POST /api/v1/cases/simulations`: `{ "trials": 100000 }`, od 1 do 100 000 prób.
- Oba endpointy wymagają cookie aktywnej sesji gry i profilu skrzynek. Nie przyjmują wag ani kart klienta.
- Losowanie z powtórzeniami: wagi 60/25/10/4/1, następnie równomierny wybór karty.
- Python używa SystemRandom. Pomiar perf_counter obejmuje pętlę losowania, bez HTTP i renderowania.
- Model `weighted-cards-python-v1` oddziela nowe pomiary od archiwalnych `weighted-cards-v1`.
- Worker przeglądarki przekazuje żądania do API; nie losuje. Anulowanie odrzuca bieżący wynik i zatrzymuje serię. Serwer może dokończyć przyjęte obliczenia.
- Otwarcia atomowo aktualizują kolekcję na serwerze; odpowiedź zawiera jej pełny stan. Symulacje zapisują wynik w bazie przed odpowiedzią. Klient nie ponawia automatycznie POST po błędzie; po błędzie otwarcia wymaga odświeżenia danych. CSV jest generowany w przeglądarce.

## Poker — etap 4

- `GET /api/v1/poker`: widoczny stan gry, wynik showdown, pot odds i dozwolone akcje.
- `POST /api/v1/poker/actions`: `{ "action": "start", "revision": 0, "sessionId": "UUID" }`.
- Akcje: start, reset, check, bet, call, raise, fold, flop, turn, river, showdown.
- `POST /api/v1/poker/equity`: playerHand (2 karty), communityCards (0/3/4/5 kart), trials (1–10000, domyślnie 2000).
- Cookie sesji wymagane. Akcje sprawdzają UUID sesji i wersję pod blokadą; ponowione/stare żądanie zwraca 409. Frontend nie ponawia POST automatycznie.
- W bazie serwera: talia, spalone karty, obie ręce, historia, pula i żetony. Zakryta ręka jest zwracana jako `[null, null]`; talia i spalone karty tylko jako liczności. Po Fold nie ujawniamy przeciwnika.
- Zachowane uproszczone zasady: wpisowe po 10, Bet 20, Raise do 40, jeden zakład/podbicie na ulicę; bez blindów, częściowego Call i pul bocznych. Strategia przeciwnika jest heurystyczna, nie ML. Przed flopem zawsze sprawdza dostępny zakład; od flopa pasuje wobec zakładu przy samej wysokiej karcie, a parę lub lepszy układ sprawdza. Nie pasuje samoczynnie po odkryciu kart.
- Equity jest osobną analizą widocznych kart przeciwko jednej losowej ręce, bez informacji o prawdziwej ręce przeciwnika i bez wpływu na rozdanie. Uruchamiane poza blokadą sesji.
- Zmiana widoku i odświeżenie strony odtwarzają stan z serwera. Reset pokera nie resetuje blackjacka. Restart procesu zachowuje oba stany; wygaśnięcie sesji je usuwa.
- Moduły reguł TypeScript pozostają jako implementacja referencyjna do testów; widok gry używa API. W przeglądarce pozostają prezentacyjne obliczenia EV i przedziału ufności z otrzymanego wyniku equity.

## SQLite — etap 5

Domyślny plik: `backend/data/simulator.sqlite3`, niezależnie od bieżącego katalogu uruchomienia. Baza tworzy się automatycznie przy pierwszej operacji sesji. Można wskazać inny plik zmienną `SIMULATOR_DB_PATH` (najlepiej ścieżka absolutna). Nie jest wymagany dodatkowy pakiet: używamy `sqlite3` z Pythona.

- `sessions`: hash SHA-256 losowego tokenu cookie, UUID, daty i wersjonowany JSON wewnętrznych stanów. Token cookie nie jest zapisywany jawnie.
- `results`: moduł, wersja stanu, czas ukończenia, łączny wynik netto i saldo. Bez talii ani zakrytych kart.
- `GET /api/v1/results`: do 100 ostatnich wyników bieżącej sesji; cookie wymagane. Historia dostępna na stronie głównej. Dla Split wynik oznacza sumę obu rąk.
- Reset gry zachowuje historię rozdań. Usunięcie lub wygaśnięcie anonimowej sesji usuwa jej stan i wyniki. Brak kont/logowania: po wygaśnięciu sesji nie można odzyskać jej historii. Kolekcja i eksperymenty skrzynek należą do osobnego profilu i nie wygasają z sesją gry.
- `BEGIN IMMEDIATE` obejmuje odczyt, sprawdzenie wersji, wykonanie akcji i zapis wyniku. Nieudany zapis cofa całą transakcję. Unikalność `(session_id,module,revision)` zapobiega podwójnemu zapisaniu wyniku.
- Limit 1000 aktywnych sesji. Wygasłe wpisy są usuwane podczas operacji magazynu. Schemat ma `PRAGMA user_version=2` (automatyczna, transakcyjna migracja z wersji 1); nowsza nieobsługiwana wersja powoduje błąd zamiast nadpisania danych.
- Błędy SQLite zwracają 503 bez szczegółów bazy. Klient po błędzie akcji wymaga ponownego odczytu stanu.
- Baza zawiera wewnętrzne karty gier i nie może być serwowana jako plik statyczny. `backend/data/` jest wykluczony z Git. Kopię pliku wykonuj po zatrzymaniu serwera albo przy użyciu SQLite Backup API.
- Testy korzystają z katalogów tymczasowych lub jawnie wstrzykniętego magazynu pamięciowego, nigdy z bazy użytkownika.

Pierwsze przełączenie z wersji pamięciowej rozpoczyna nowe sesje; wcześniejszy proces nie miał trwałego zapisu. Kolejne restarty już zachowują gry.

## Kolekcja i eksperymenty — etap 6

- Osobny anonimowy profil identyfikowany przez `simulator_case_profile` (HttpOnly, SameSite=Lax, Path=/api, Max-Age=31536000). Nie wygasa po godzinie. Cookie jest lokalne dla przeglądarki; usunięcie cookie lub zmiana urządzenia odłącza dostęp. To nie konto ani synchronizacja między urządzeniami. Publikacja wymaga HTTPS i Secure.
- `case_profiles`: hash tokenu, UUID, kolekcja jako JSON, numer generacji historii, data utworzenia. Limit 10 000 profili. Profile nie są automatycznie kasowane przy wygaśnięciu sesji gry.
- `case_experiments`: profile_id, run_id, kolejność zapisu i pełny wynik (liczniki, prawdopodobieństwa, model, pomiar czasu, data). Do 100 najnowszych zapisów profilu.
- `GET /api/v1/cases/library` odczytuje kolekcję i eksperymenty. `POST /api/v1/cases/library/import` tworzy profil i jednorazowo importuje zwalidowany zapis przeglądarki. Przy istniejącym cookie zwraca zapis bazy bez ponownego dodawania danych. Importowane wyniki są danymi użytkownika, nie dowodem wykonania eksperymentu na serwerze.
- Frontend przed pierwszym importem waliduje dotychczasowe klucze localStorage i zachowuje kopie `.before-database`, jeśli pamięć pozwala. Błąd importu nie usuwa oryginałów. Przy istniejącym profilu baza jest źródłem danych; localStorage to kopia. Usunięcie cookie może odtworzyć nowy profil z tej kopii, a nie odzyskać dawny profil.
- `DELETE /api/v1/cases/library/collection` resetuje wyłącznie kolekcję; `DELETE /api/v1/cases/library/experiments` usuwa wyłącznie eksperymenty. Reset nie uruchamia ponownego importu przy istniejącym profilu.
- Losowanie i zapis kolekcji odbywają się w jednej transakcji; równoległe otwarcia sumują się. Na błąd klient odczytuje stan zamiast automatycznie powtarzać losowanie.
- Symulacja liczy poza transakcją. Przyjęty eksperyment może zakończyć się i zapisać po anulowaniu oczekiwania w przeglądarce; anulowanie zatrzymuje dalsze elementy serii. Odświeżenie biblioteki pokaże zapisany wynik. Wyczyszczenie historii zwiększa generację, aby trwający wcześniej eksperyment nie odtworzył usuniętych danych.
- Raporty i CSV zachowują rozróżnienie modeli przeglądarki/Pythona oraz pierwotne ID i daty. Odświeżenie danych z bazy pobiera zmiany z innych kart przeglądarki.
- Migracja 1 → 2 dodaje tabele skrzynek bez modyfikowania sesji gier i historii rozdań.

Następny etap: konfiguracja PostgreSQL/SQLAlchemy i migracji bazy dla docelowego wdrożenia.

Źródła: [FastAPI — testy](https://fastapi.tiangolo.com/tutorial/testing/),
[cookie odpowiedzi](https://fastapi.tiangolo.com/advanced/response-cookies/),
[proxy Vite](https://vite.dev/config/server-options.html#server-proxy).


## Asystent Gemini (pierwsza integracja)

Panel czatu jest dostępny pod blackjackiem, pokerem i skrzynkami. Backend pobiera
publiczny DTO aktualnej gry: bez zakrytych kart, talii i identyfikatora sesji.
Historia rozmowy jest ograniczona do 8 ostatnich wiadomości wysyłanych do API;
frontend zachowuje 20 wiadomości w pamięci, do zmiany modułu. Odpowiedź jest tekstem,
nie HTML. Asystent nie zmienia stanu gry. Equity nie jest jeszcze obliczane dla czatu;
model ma instrukcję, by nie wymyślać takich wartości.

1. Utwórz klucz w https://aistudio.google.com/apikey dla projektu na darmowym poziomie.
   Nie włączaj rozliczeń, jeśli chcesz pozostać przy bezpłatnej opcji. Limity i dostępność
   zależą od projektu; aplikacja nie może sprawdzić ani wymusić poziomu rozliczeń Google.
2. W pliku `backend/.env` wpisz klucz po `GEMINI_API_KEY=`. Wzór konfiguracji
   znajduje się w `backend/.env.example`. Nie udostępniaj `.env` ani nie dołączaj go do pracy.
   Plik `.env` jest wykluczony z Gita.
3. Zatrzymaj poprzedni backend na porcie 8000 i w PowerShell uruchom
   `& C:/engineer-project/backend/start-gemini.ps1`. Klucz nie będzie już wymagany w monicie.
   Backend wczytuje `.env` również przy zwykłym uruchomieniu uvicorn, niezależnie od
   katalogu roboczego. Zmiany `.env` wymagają restartu backendu. Zmienne środowiskowe
   procesu mają pierwszeństwo przed plikiem. Brak klucza nie blokuje pozostałych modułów.
4. Model domyślny: gemini-3.5-flash-lite; zmiana przez GEMINI_MODEL w środowisku backendu.
5. GET /api/v1/ai/status pokazuje konfigurację bez klucza. POST /api/v1/ai/chat
   wymaga sesji i przyjmuje module, message, history (role user/model, text).

Brak klucza: 503; wygasła sesja: 401; limit Google lub zajęty asystent: 429;
błąd dostawcy: 502; brak połączenia: 504. Timeout 30 s, jedna równoczesna odpowiedź
na proces, bez automatycznych ponowień i bez przełączania na płatne modele.
To ograniczenie współbieżności, nie pełny limit zapytań dla wdrożenia publicznego.
Przy zmianie rozdania podczas generowania odpowiedź dotyczy wcześniejszej migawki.
Darmowy poziom podlega warunkom wykorzystania danych Google: nie przesyłaj danych
osobowych w pytaniach. Testy API używają atrap dostawcy i nie zużywają limitu.

Dokumentacja: https://aistudio.google.com/api-reference/generate-content
Cennik i darmowy poziom: https://aistudio.google.com/docs/pricing

## PostgreSQL i Vercel

Instrukcja wdrożenia: [../docs/VERCEL.md](../docs/VERCEL.md).

- `DATABASE_URL` wybiera `PostgresSessionStore`; brak tej zmiennej na Vercelu zgłasza błąd konfiguracji zamiast zapisu do nietrwałego pliku.
- `sql_sessions.py` zawiera wspólne operacje. SQLite zachowuje dotychczasową migrację i istniejące lokalne dane.
- PostgreSQL tworzy schemat z `app/postgres_schema.sql` przy pierwszej operacji. Połączenie musi mieć prawo tworzenia tabel w dedykowanej bazie/schemacie.
- Format JSON wewnętrznych stanów i daty UTC ISO 8601 są wspólne dla obu baz. Rangi i ukryte karty nadal pozostają na serwerze.
- Transakcyjna blokada doradcza PostgreSQL serializuje krótkie operacje magazynu pomiędzy procesami. To proste rozwiązanie dla demonstracji o małym ruchu; przed dużą skalą należy zastąpić je blokadami rekordów i osobną procedurą migracji.
- Połączenie jest otwierane i zamykane w każdej transakcji. Adres z poolerem Neon ogranicza liczbę połączeń po stronie serwera. Prepared statements są wyłączone. Wyliczanie symulacji i zapytania do Gemini nie utrzymują transakcji bazy.
- Cookie sesji i profilu mają `Secure` na Vercelu. Dozwolone źródła to dokładne domeny z VERCEL_URL, VERCEL_PROJECT_PRODUCTION_URL, VERCEL_BRANCH_URL i opcjonalnego ALLOWED_ORIGINS, bez wildcardów.
- Swagger UI jest dostępny przez `/api/docs`, schemat przez `/api/openapi.json`, ReDoc przez `/api/redoc`. Lokalne `/docs` przekierowuje do nowej ścieżki.
- `/api/v1/health` pokazuje wybraną konfigurację magazynu, ale nie testuje połączenia z bazą. Kliknięcie „Sprawdź połączenie” w aplikacji dodatkowo tworzy lub odczytuje sesję w bazie.
- Klucz Gemini jest odczytywany tylko w backendzie. Blokada asystenta jest lokalna dla procesu, nie jest rozproszonym limitem zapytań całego wdrożenia. Dla publicznej, szeroko dostępnej usługi należy osobno zaplanować kontrolę kosztów i limitowanie żądań.

Test rzeczywistego PostgreSQL (wyłącznie baza testowa):

```powershell
$env:TEST_POSTGRES_URL='postgresql://uzytkownik:haslo@localhost:5432/testowa_baza'
backend/.venv/Scripts/python.exe -m pytest backend/tests -q
```
