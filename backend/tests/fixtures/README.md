# Referencyjne przypadki pokera

`poker_reference.json` zawiera 50 talii, sekwencje akcji i pełne oczekiwane stany oraz 50 ocen siedmiu kart. Wyniki zapisano z dotychczasowej implementacji TypeScript (`texasHoldem.ts`, `poker.ts`, `opponentStrategy.ts`) podczas migracji. Test Pythona porównuje każdy krok, łącznie z historią, rozliczeniem puli i wyborem równoważnych pięciu kart.

To stałe dane testowe, nie zapis sesji użytkownika. Nie regenerować na podstawie implementacji Pythona poddawanej testowi. Zmiana zasad wymaga świadomej aktualizacji oczekiwanych wyników.

Przypadki zaktualizowano z implementacji TypeScript po zmianie strategii: przeciwnik nie pasuje przed flopem przy dostępnym zakładzie.
