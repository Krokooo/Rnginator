import { useEffect, useRef, useState } from 'react'
import { getCallExpectedValue } from './texasHoldem'
import type { PotOdds } from './texasHoldem'
import type { Card } from './blackjack'
import { getEquityInterval } from './pokerEquity'
import type { EquityEstimate, EquityInput } from './pokerEquity'
import type { EquityWorkerReply } from './pokerEquity.worker'

interface EquityPanelProps {
  playerHand: Card[]
  communityCards: Card[]
  potOdds?: PotOdds
}

type CalculationState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; result: EquityEstimate }
  | { status: 'error'; message: string }

const percent = (value: number) =>
  (value * 100).toLocaleString('pl-PL', { maximumFractionDigits: 1 }) + '%'

function EquityPanel({ playerHand, communityCards, potOdds }: EquityPanelProps) {
  const [calculation, setCalculation] = useState<CalculationState>({ status: 'idle' })
  const interval = calculation.status === 'success' ? getEquityInterval(calculation.result) : null
  const workerRef = useRef<Worker | null>(null)

  useEffect(() => {
    // Zmiana kart powoduje ponowne utworzenie panelu przez jego key.
    return () => {
      workerRef.current?.terminate()
      workerRef.current = null
    }
  }, [])

  function handleCalculate() {
    if (workerRef.current !== null) return
    setCalculation({ status: 'loading' })

    try {
      const worker = new Worker(new URL('./pokerEquity.worker.ts', import.meta.url), { type: 'module' })
      workerRef.current = worker

      function finish(nextState: CalculationState) {
        // Ignorujemy odpowiedzi z anulowanych lub zakończonych obliczeń.
        if (workerRef.current !== worker) return
        worker.terminate()
        workerRef.current = null
        setCalculation(nextState)
      }

      worker.onmessage = (event: MessageEvent<EquityWorkerReply>) => {
        const reply = event.data
        finish(reply.ok
          ? { status: 'success', result: reply.result }
          : { status: 'error', message: reply.error })
      }
      worker.onerror = (event) => {
        event.preventDefault()
        finish({ status: 'error', message: 'Nie udało się uruchomić obliczeń. Spróbuj ponownie.' })
      }
      worker.onmessageerror = () => {
        finish({ status: 'error', message: 'Nie udało się odczytać wyniku. Spróbuj ponownie.' })
      }

      // Wysyłamy wyłącznie własne karty gracza i odkryte karty wspólne.
      const input: EquityInput = { playerHand, communityCards, trials: 2000 }
      worker.postMessage(input)
    } catch {
      workerRef.current?.terminate()
      workerRef.current = null
      setCalculation({ status: 'error', message: 'Ta przeglądarka nie uruchomiła obliczeń w tle. Spróbuj ponownie.' })
    }
  }

  return (
    <section className="holdem-result" aria-labelledby="holdem-equity-title">
      <h3 id="holdem-equity-title">Szacowane equity — Monte Carlo</h3>
      <button type="button" onClick={handleCalculate} disabled={calculation.status === 'loading'}>
        {calculation.status === 'loading' ? 'Obliczanie…' : 'Oblicz equity'}
      </button>
      <div role="status" aria-live="polite">
        {calculation.status === 'loading' && <p>Serwer wykonuje 2000 symulacji. Możesz nadal korzystać z gry.</p>}
        {calculation.status === 'error' && <p>{calculation.message}</p>}
        {calculation.status === 'success' && (
          <>
            <p>Equity: <strong>{percent(calculation.result.equity)}</strong></p>
            <p>
              Wygrana: {percent(calculation.result.winProbability)}.
              {' '}Remis: {percent(calculation.result.tieProbability)}.
              {' '}Przegrana: {percent(calculation.result.lossProbability)}.
            </p>
            <p>Liczba prób: {calculation.result.trials}.</p>
            {interval !== null && <>
              <p>Przedział ufności equity 95%: <strong>{percent(interval.lower)}–{percent(interval.upper)}</strong>.</p>
              <p className="holdem-caption">Konserwatywny przedział błędu losowania (Hoeffding), przy niezależnych próbach. Nie uwzględnia błędu modelu przeciwnika. Więcej prób zmniejsza niepewność.</p>
              {potOdds !== undefined && <p className="holdem-caption">
                {interval.lower <= potOdds.minimumEquity && interval.upper >= potOdds.minimumEquity
                  ? 'Próg Call mieści się w przedziale — symulacja nie rozstrzyga znaku EV.'
                  : 'Cały przedział leży ' + (interval.lower > potOdds.minimumEquity ? 'powyżej' : 'poniżej') + ' progu Call w tym modelu.'}
              </p>}
            </>}
            {potOdds !== undefined && (
              <>
              <p>
                Próg z pot odds: <strong>{percent(potOdds.minimumEquity)}</strong>.
                {' '}Różnica equity względem progu: {((calculation.result.equity - potOdds.minimumEquity) * 100).toLocaleString('pl-PL', { maximumFractionDigits: 1 })} p.p.
              </p>
              <p>
                EV Call w modelu: <strong>{getCallExpectedValue(calculation.result.equity, potOdds).toLocaleString('pl-PL', { maximumFractionDigits: 1, signDisplay: 'exceptZero' })}</strong> żetonów.
              </p>
              <p className="holdem-caption">
                Średni wynik sprawdzenia względem spasowania (0), przy braku dalszych zakładów.
                Wcześniej wpłacone żetony są już w puli. To nie jest wynik pojedynczego rozdania.
              </p>
              </>
            )}
          </>
        )}
      </div>
      <p className="holdem-caption">
        Przybliżenie przeciwko jednej losowej ręce. Nie uwzględnia strategii przeciwnika
        ani informacji z jego zakładów. Wynik może różnić się między obliczeniami. Serwer wykorzystuje wyłącznie Twoje karty i odkryte karty wspólne. Zmiana kart lub opuszczenie widoku odrzuca oczekiwany wynik; serwer może dokończyć przyjęte obliczenia.
        Porównanie z pot odds pomija przyszłe zakłady i nie jest zaleceniem zagrania.
      </p>
    </section>
  )
}

export default EquityPanel
