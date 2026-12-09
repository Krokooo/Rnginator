import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { loadCaseLibrary } from './caseLibraryApi'
import type { CaseLibrary } from './caseLibraryApi'

export default function CaseLibraryBoundary({ children }: { children: (library: CaseLibrary) => ReactNode }) {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ data: CaseLibrary | null; error: string }>({ data: null, error: '' })
  useEffect(() => {
    let active = true
    void loadCaseLibrary().then(data => { if (active) setState({ data, error: '' }) }, error => {
      if (active) setState({ data: null, error: error instanceof Error ? error.message : 'Błąd odczytu bazy.' })
    })
    return () => { active = false }
  }, [attempt])
  return <>
    <details className="library-info"><summary>Informacje o zapisie kolekcji</summary><p>Kolekcja i eksperymenty są zapisane w bazie. Profil jest przypisany do tej przeglądarki przez cookie ważne rok i nie wygasa wraz z godzinną sesją gry. Usunięcie cookie lub zmiana przeglądarki odłącza profil; lokalna kopia może posłużyć do utworzenia nowego. Eksportuj ważne wyniki do CSV.</p></details>
    <button type="button" onClick={() => { setState({ data: null, error: '' }); setAttempt(n => n + 1) }}>Odśwież dane z bazy</button>
    {state.error ? <p role="alert">{state.error}</p> : state.data ? children(state.data) : <p role="status">Wczytywanie danych i przenoszenie lokalnego zapisu…</p>}
  </>
}
