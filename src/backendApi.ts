export interface BackendSession { id: string; created_at: string; expires_at: string }
const object = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

export async function connectBackend(signal: AbortSignal): Promise<BackendSession> {
  const healthResponse = await fetch('/api/v1/health', { signal, credentials: 'same-origin', cache: 'no-store' })
  if (!healthResponse.ok) throw new Error('Backend nie odpowiada poprawnie. Sprawdź, czy serwer działa.')
  const health: unknown = await healthResponse.json()
  if (!object(health) || health.status !== 'ok' || health.api_version !== 'v1') throw new Error('Nieobsługiwana odpowiedź API.')
  const response = await fetch('/api/v1/sessions', { method: 'POST', signal, credentials: 'same-origin', cache: 'no-store' })
  if (!response.ok) throw new Error(response.status === 503 ? 'Serwer osiągnął limit sesji. Spróbuj później.' : 'Nie udało się utworzyć sesji backendu.')
  const session: unknown = await response.json()
  if (!object(session) || typeof session.id !== 'string' || !/^[0-9a-f-]{36}$/i.test(session.id)
    || typeof session.created_at !== 'string' || !Number.isFinite(Date.parse(session.created_at))
    || typeof session.expires_at !== 'string' || !Number.isFinite(Date.parse(session.expires_at))) throw new Error('Nieprawidłowa odpowiedź sesji.')
  return { id: session.id, created_at: session.created_at, expires_at: session.expires_at }
}
