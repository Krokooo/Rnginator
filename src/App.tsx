import { useState } from 'react'
import BlackjackGame from './BlackjackGame'
import TexasHoldemGame from './TexasHoldemGame'
import CasesGame from './CasesGame'
import CaseLibraryBoundary from './CaseLibraryBoundary'
import CaseReports from './CaseReports'
import BackendConnection from './BackendConnection'
import GameResults from './GameResults'
import './App.css'
import GameAdvisor from './GameAdvisor'

type View = 'home' | 'blackjack' | 'poker' | 'cases' | 'reports'
const views: { id: View; label: string; icon: string; description: string }[] = [
  { id: 'home', label: 'Przegląd', icon: '⌂', description: 'Twoje laboratorium prawdopodobieństwa' },
  { id: 'blackjack', label: 'Blackjack', icon: '♠', description: 'Podejmuj decyzje. Poznaj ich konsekwencje.' },
  { id: 'poker', label: 'Texas Hold’em', icon: '♦', description: 'Czytaj układy, porównuj szanse, wybieraj ruch.' },
  { id: 'cases', label: 'Skrzynki', icon: '♣', description: 'Sprawdź, jak teoria spotyka się z losowością.' },
  { id: 'reports', label: 'Raporty', icon: '▥', description: 'Od pojedynczego losowania do tysięcy obserwacji.' },
]

function App() {
  const [activeView, setActiveView] = useState<View>('home')
  const current = views.find(view => view.id === activeView)!
  function navigate(view: View) {
    setActiveView(view)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  return <div className="app-shell">
    <a className="skip-link" href="#workspace">Przejdź do treści</a>
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">♠</span><div>Symulator gier<small>LABORATORIUM SZANS</small></div></div>
      <p className="nav-caption">PRZESTRZEŃ ROBOCZA</p>
      <nav className="view-menu" aria-label="Wybór modułu">
        {views.map(view => <button key={view.id} type="button" aria-pressed={activeView === view.id} onClick={() => navigate(view.id)}>
          <span className="nav-icon" aria-hidden="true">{view.icon}</span>{view.label}<span className="nav-arrow" aria-hidden="true">↗</span>
        </button>)}
      </nav>
      <div className="sidebar-note"><span className="eyebrow">UCZ SIĘ PRZEZ GRĘ</span><p>Każdy ruch to decyzja.<br />Każda seria to nowe dane.</p><small>Symulacje edukacyjne<br />Bez prawdziwych pieniędzy</small></div>
    </aside>
    <main id="workspace" className="workspace" tabIndex={-1}>
      <header className="workspace-header"><div><p className="eyebrow">SYMULATOR / {current.label.toLocaleUpperCase('pl')}</p><h1>{current.label}</h1><p>{current.description}</p></div><span className="workspace-badge">Gry · Statystyka · AI</span></header>
      {activeView === 'home' && <div className="home-view">
        <section className="welcome-hero">
          <div className="hero-copy"><span className="eyebrow">OD INTUICJI DO ANALIZY</span><h2>Odkryj matematykę<br />ukrytą w grze.</h2><p>Rozegraj partię, zbadaj prawdopodobieństwo i sprawdź, co zmienia się po tysiącach prób.</p><button className="primary-button" onClick={() => navigate('blackjack')}>Usiądź do stołu <span aria-hidden="true">↗</span></button></div>
          <div className="hero-art" aria-hidden="true"><div className="hero-orbit" /><div className="hero-card hero-card-back">♦</div><div className="hero-card hero-card-front"><span>A<br />♠</span><b>♠</b><span>A</span></div><span className="hero-art-label">LOSOWOŚĆ. STRATEGIA. WNIOSKI.</span></div>
        </section>
        <div className="section-heading"><h2>Wybierz swój eksperyment</h2><span>Trzy sposoby na poznanie szans</span></div>
        <div className="module-grid">
          {views.slice(1,4).map((view, index) => <button className={`module-card module-card--${view.id}`} key={view.id} onClick={() => navigate(view.id)}>
            <div className="module-card-top"><span className="module-symbol" aria-hidden="true">{view.icon}</span><span className="eyebrow">0{index + 1}</span></div>
            <h3>{view.label}</h3><p>{view.description}</p><span className="module-link">{view.id === 'cases' ? 'Rozpocznij losowanie' : 'Rozpocznij rozgrywkę'} <span aria-hidden="true">→</span></span>
          </button>)}
        </div>
        <button className="reports-banner" onClick={() => navigate('reports')}><span className="report-symbol" aria-hidden="true">▥</span><span><strong>Spójrz na szerszy obraz</strong><small>Porównuj eksperymenty i analizuj wyniki w raportach.</small></span><span aria-hidden="true">→</span></button>
        <section className="dashboard-panel"><GameResults /></section>
        <details className="system-details"><summary>Połączenie i informacje o zapisie</summary><BackendConnection /></details>
      </div>}
      <div className="module-content" key={`module-${activeView}`}>
        {activeView === 'blackjack' && <BlackjackGame />}
        {activeView === 'poker' && <TexasHoldemGame />}
        {activeView === 'cases' && <CaseLibraryBoundary>{library => <CasesGame initialSession={library.collection} initialHistory={{ runs: library.runs, error: false }} />}</CaseLibraryBoundary>}
        {activeView === 'reports' && <CaseLibraryBoundary>{library => <CaseReports initialHistory={{ runs: library.runs, error: false }} />}</CaseLibraryBoundary>}
      </div>
      {(activeView === 'blackjack' || activeView === 'poker' || activeView === 'cases') && <details className="advisor-drawer" key={`advisor-${activeView}`}><summary><span>✦ Asystent AI</span><span>Zapytaj o zasady lub swój następny ruch</span></summary><GameAdvisor module={activeView} /></details>}
      <footer className="workspace-footer"><span>Symulator gier</span><span>Eksperymentuj. Porównuj. Wyciągaj wnioski.</span></footer>
    </main>
  </div>
}
export default App
