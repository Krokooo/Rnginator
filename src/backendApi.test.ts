import { afterEach, expect, test, vi } from 'vitest'
import { connectBackend } from './backendApi'

const session = { id: 'db09cac6-dbec-4535-8483-58b6abfe8e83', created_at: '2026-11-23T12:00:00Z', expires_at: '2026-11-23T13:00:00Z' }
afterEach(() => vi.unstubAllGlobals())

test('sprawdza wersję API i tworzy sesję z cookie przez proxy', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ status: 'ok', api_version: 'v1' })))
    .mockResolvedValueOnce(new Response(JSON.stringify(session), { status: 201 }))
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal
  expect(await connectBackend(signal)).toEqual(session)
  expect(fetch).toHaveBeenNthCalledWith(1, '/api/v1/health', { signal, credentials: 'same-origin', cache: 'no-store' })
  expect(fetch).toHaveBeenNthCalledWith(2, '/api/v1/sessions', { signal, method: 'POST', credentials: 'same-origin', cache: 'no-store' })
})

test('nie tworzy sesji po niezgodnej odpowiedzi health', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'ok', api_version: 'v2' })))
  vi.stubGlobal('fetch', fetch)
  await expect(connectBackend(new AbortController().signal)).rejects.toThrow('Nieobsługiwana')
  expect(fetch).toHaveBeenCalledOnce()
})

test.each([503, 500])('obsługuje HTTP %s podczas tworzenia sesji', async status => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{"status":"ok","api_version":"v1"}'))
    .mockResolvedValueOnce(new Response('{}', { status })))
  await expect(connectBackend(new AbortController().signal)).rejects.toThrow(status === 503 ? 'limit' : 'utworzyć')
})

test('odrzuca nieprawidłowe dane sesji', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{"status":"ok","api_version":"v1"}'))
    .mockResolvedValueOnce(new Response(JSON.stringify({ ...session, expires_at: 'bad' }))))
  await expect(connectBackend(new AbortController().signal)).rejects.toThrow('Nieprawidłowa')
})
