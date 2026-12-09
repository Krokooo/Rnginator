export interface GameResult {
  id: number; module: 'blackjack' | 'poker'; revision: number; finished_at: string;
  outcome: 'win' | 'loss' | 'draw'; net_profit: number; balance: number
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export async function loadGameResults(signal: AbortSignal): Promise<GameResult[]> {
  const response = await fetch('/api/v1/results', { signal, credentials: 'same-origin', cache: 'no-store' })
  if (!response.ok) throw new Error(response.status === 401 ? 'Brak aktywnej sesji. Uruchom grę lub sprawdź połączenie.' : 'Nie udało się odczytać historii z serwera.')
  const rows: unknown = await response.json()
  if (!Array.isArray(rows) || rows.length > 100 || !rows.every(r => object(r) && Number.isSafeInteger(r.id) && Number(r.id) > 0
    && ['blackjack','poker'].includes(String(r.module)) && Number.isSafeInteger(r.revision) && Number(r.revision) > 0
    && typeof r.finished_at === 'string' && Number.isFinite(Date.parse(r.finished_at))
    && ['win','loss','draw'].includes(String(r.outcome)) && Number.isSafeInteger(r.net_profit)
    && Number.isSafeInteger(r.balance) && Number(r.balance) >= 0)) throw new Error('Nieprawidłowa historia rozdań.')
  return rows as GameResult[]
}
