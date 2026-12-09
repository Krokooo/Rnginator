import { useEffect, useRef, useState } from 'react'
import { connectBackend } from './backendApi'
import type { BackendSession } from './backendApi'

type Connection = { status: 'idle' | 'loading' } | { status: 'ready'; session: BackendSession } | { status: 'error'; message: string }

function BackendConnection() {
  const [connection, setConnection] = useState<Connection>({ status: 'idle' })
  const requestRef = useRef<AbortController | null>(null)
  useEffect(() => () => { requestRef.current?.abort(); requestRef.current = null }, [])

  async function checkConnection() {
    if (requestRef.current) return
    const controller = new AbortController()
    requestRef.current = controller
    setConnection({ status: 'loading' })
    const timer = window.setTimeout(() => controller.abort(), 12000)
    try {
      const session = await connectBackend(controller.signal)
      if (requestRef.current === controller) setConnection({ status: 'ready', session })
    } catch (error) {
      if (requestRef.current === controller) setConnection({ status: 'error', message: controller.signal.aborted
        ? 'Przekroczono czas oczekiwania. Sprawdź backend i spróbuj ponownie.'
        : error instanceof Error && !(error instanceof TypeError) && !(error instanceof SyntaxError)
          ? error.message : 'Nie można połączyć się z backendem. Sprawdź uruchomienie serwera.' })
    } finally {
      window.clearTimeout(timer)
      if (requestRef.current === controller) requestRef.current = null
    }
  }

  return <section aria-labelledby="backend-connection-title">
    <h3 id="backend-connection-title">Połączenie z backendem</h3>
    <p>Etap 6: blackjack, poker, losowanie skrzynek i symulacje obsługuje serwer. Kolekcja i eksperymenty skrzynek są zapisane w bazie; raporty wyświetla przeglądarka. Sesje gier i wyniki rozdań są zapisane w bazie i przetrwają restart backendu. Sesja wygasa po godzinie od utworzenia.</p>
    <button type="button" disabled={connection.status === 'loading'} onClick={() => void checkConnection()}>Sprawdź połączenie</button>
    <div role="status" aria-live="polite">
      {connection.status === 'loading' && <p>Łączenie z serwerem…</p>}
      {connection.status === 'ready' && <p>Połączenie potwierdzone. Sesja ważna do {new Date(connection.session.expires_at).toLocaleString('pl-PL')}. Ponowne sprawdzenie odczyta tę samą aktywną sesję.</p>}
      {connection.status === 'error' && <p>{connection.message}</p>}
    </div>
  </section>
}
export default BackendConnection
