import { useState } from 'react'
import Appheader from './Appheader'
import BlackjackGame from './BlackjackGame'
import TexasHoldemGame from './TexasHoldemGame'
import CasesGame from './CasesGame'
import CaseReports from './CaseReports'
import './App.css'

type View = 'home' | 'blackjack' | 'poker' | 'cases' | 'reports'

function App() {
  const [activeView, setActiveView] = useState<View>('home')

  return (
    <main>
      <Appheader
        title="Symulator gier"
        description="Poznaj prawdopodobieństwo"
      />

      <nav className="view-menu" aria-label="Wybór widoku">
        <button
          type="button"
          aria-pressed={activeView === 'home'}
          onClick={() => setActiveView('home')}
        >
          Strona główna
        </button>
        <button
          type="button"
          aria-pressed={activeView === 'blackjack'}
          onClick={() => setActiveView('blackjack')}
        >
          Blackjack
        </button>
        <button
          type="button"
          aria-pressed={activeView === 'poker'}
          onClick={() => setActiveView('poker')}
        >
          Texas Hold’em
        </button>
        <button
          type="button"
          aria-pressed={activeView === 'cases'}
          onClick={() => setActiveView('cases')}
        >
          Skrzynki
        </button>
        <button type="button" aria-pressed={activeView === 'reports'} onClick={() => setActiveView('reports')}>
          Raporty
        </button>
      </nav>

      {activeView === 'home' && (
        <section className="home-view">
          <h2>Witaj w symulatorze</h2>
          <p>Wybierz moduł w menu. Dostępne są blackjack, uproszczony Texas Hold’em i losowanie kart ze skrzynki.</p>
          <ul>
            <li>Blackjack — rozgrywka z krupierem, dobieranie kart i punktacja.</li>
            <li>Texas Hold’em — gra z przeciwnikiem komputerowym i analiza equity.</li>
            <li>Skrzynki — losowanie kart o różnej rzadkości i historia wyników.</li>
            <li>Raporty — wykresy błędu szacowania i porównanie zapisanych symulacji skrzynek.</li>
          </ul>
          <p>Zmiana widoku resetuje rozgrywkę w blackjacku i pokerze. Sesja skrzynek pozostaje zapisana w tej przeglądarce.</p>
        </section>
      )}

      {activeView === 'blackjack' && <BlackjackGame />}

      {activeView === 'poker' && <TexasHoldemGame />}

      {activeView === 'cases' && <CasesGame />}
      {activeView === 'reports' && <CaseReports />}
    </main>
  )
}

export default App
