import { useEffect, useRef, useState } from 'react'
import { connectBackend } from './backendApi'
import './GameAdvisor.css'
import AdvisorAnswer from './AdvisorAnswer'

type Message = { role: 'user' | 'model'; text: string }
export default function GameAdvisor({ module }: { module: 'blackjack' | 'poker' | 'cases' }) {
  const [messages, setMessages] = useState<Message[]>([])
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef<AbortController | null>(null)
  useEffect(() => () => { pending.current?.abort(); pending.current = null }, [])

  async function send() {
    if (!question.trim() || pending.current) return
    const controller = new AbortController()
    pending.current = controller
    setBusy(true)
    setError('')
    const timer = window.setTimeout(() => controller.abort(), 45000)
    const text = question.trim()
    try {
      await connectBackend(controller.signal)
      const response = await fetch('/api/v1/ai/chat', {
        method: 'POST', credentials: 'same-origin', signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ module, message: text, history: messages.slice(-8) }),
      })
      const result = await response.json()
      if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Nie udało się wysłać pytania.')
      if (typeof result.answer !== 'string') throw new Error('Niepoprawna odpowiedź asystenta.')
      if (pending.current !== controller) return
      setMessages(previous => [...previous, { role: 'user', text }, { role: 'model', text: result.answer }].slice(-20) as Message[])
      setQuestion('')
    } catch (failure) {
      if (pending.current === controller) setError(controller.signal.aborted
        ? 'Przekroczono czas oczekiwania. Spróbuj później.'
        : failure instanceof Error && !(failure instanceof TypeError) && !(failure instanceof SyntaxError)
          ? failure.message : 'Nie można połączyć się z backendem.')
    } finally {
      window.clearTimeout(timer)
      if (pending.current === controller) { pending.current = null; setBusy(false) }
    }
  }
  return <section className="game-advisor" aria-labelledby="advisor-title">
    <h2 id="advisor-title">Asystent AI — Gemini</h2>
    <p>Zapytaj o decyzję lub zasady. Do Google trafi pytanie, ostatnie wiadomości i widoczny stan gry z chwili wysłania. Zakryte karty nie są przesyłane.</p>
    <p>Porady mogą zawierać błędy. Asystent nie wykonuje ruchów i nie gwarantuje wygranej.</p>
    <div role="log" aria-label="Rozmowa z asystentem" aria-live="polite">
      {messages.map((message, index) => <div key={index} className="advisor-message"><strong>{message.role === 'user' ? 'Ty' : 'Gemini'}: </strong>{message.role === 'model' ? <AdvisorAnswer text={message.text} /> : message.text}</div>)}
    </div>
    <form onSubmit={event => { event.preventDefault(); void send() }}>
      <label htmlFor="advisor-question">Twoje pytanie</label>
      <textarea id="advisor-question" value={question} maxLength={2000} rows={3} disabled={busy}
        onChange={event => setQuestion(event.target.value)} placeholder="Jaki ruch warto teraz rozważyć i dlaczego?" />
      <div className="advisor-actions">
        <button type="submit" disabled={busy || !question.trim()}>{busy ? 'Gemini odpowiada…' : 'Zapytaj asystenta'}</button>
        <button type="button" disabled={busy || messages.length === 0} onClick={() => { setMessages([]); setError('') }}>Wyczyść rozmowę</button>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
    <small>Rozmowa znika po zmianie modułu. Darmowe API ma limity dostępności.</small>
  </section>
}
