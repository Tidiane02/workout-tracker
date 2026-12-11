import { useEffect, useState, type ReactNode } from 'react';
import { ensureSeeded } from './db';
import { RestTimerProvider } from './components/RestTimer';
import Today from './screens/Today';
import Progress from './screens/Progress';
import History from './screens/History';
import Program from './screens/Program';

type Tab = 'today' | 'progress' | 'history' | 'program';

const ICONS: Record<Tab, ReactNode> = {
  today: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M6 7v10M18 7v10M3 10v4M21 10v4M6 12h12" />
    </svg>
  ),
  progress: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 19h16M5 15l4-4 3 3 6-7" />
    </svg>
  ),
  history: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </svg>
  ),
  program: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <path d="M5 6h14M5 12h14M5 18h9" />
    </svg>
  ),
};

const LABELS: Record<Tab, string> = { today: 'Today', progress: 'Progress', history: 'History', program: 'Program' };

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('today');

  useEffect(() => {
    ensureSeeded()
      .then(() => setReady(true))
      .catch((e) => setError(String(e)));
    void navigator.storage?.persist?.();
  }, []);

  const go = (t: Tab) => {
    setTab(t);
    window.scrollTo(0, 0);
  };

  return (
    <RestTimerProvider>
      <div className="status-band" aria-hidden="true" />
      <main className="app">
        {error && <div className="notice bad">Could not open the database: {error}</div>}
        {ready && (
          <>
            {tab === 'today' && <Today />}
            {tab === 'progress' && <Progress />}
            {tab === 'history' && <History />}
            {tab === 'program' && <Program />}
          </>
        )}
      </main>
      <nav className="tabbar" aria-label="Main">
        <div className="inner">
          {(Object.keys(LABELS) as Tab[]).map((t) => (
            <button key={t} className={tab === t ? 'on' : ''} onClick={() => go(t)} aria-current={tab === t ? 'page' : undefined}>
              {ICONS[t]}
              {LABELS[t]}
            </button>
          ))}
        </div>
      </nav>
    </RestTimerProvider>
  );
}
