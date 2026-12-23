import { useEffect, useState, type ReactNode } from 'react';
import { ensureSeeded } from './db';
import { runUpgrade } from './logic/upgrade';
import { ensureBodyDefaults } from './logic/bodyData';
import Body from './screens/Body';
import { RestTimerProvider } from './components/RestTimer';
import Today from './screens/Today';
import Progress from './screens/Progress';
import History from './screens/History';
import Program from './screens/Program';

type Tab = 'today' | 'progress' | 'body' | 'history' | 'program';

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
  body: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4" y="5" width="16" height="15" rx="3" />
      <path d="M9 9.5a3 3 0 0 1 6 0M12 9.5l1.5-1.5" />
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

const LABELS: Record<Tab, string> = { today: 'Today', progress: 'Progress', body: 'Body', history: 'History', program: 'Program' };

export default function App() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('today');

  useEffect(() => {
    ensureSeeded()
      .then(async () => {
        // V2 §6.1: on failure the old data is untouched and the app keeps working on it.
        try {
          await runUpgrade();
        } catch (e) {
          setUpgradeError((e as Error)?.message ?? String(e));
        }
        await ensureBodyDefaults().catch((e) => console.error(e));
        setReady(true);
      })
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
        {upgradeError && (
          <div className="notice bad" role="alert" style={{ marginBottom: 12 }}>
            <strong>The upgrade to Version 2 did not run.</strong> Your data was not changed — everything is
            still there and the app works as before. It will try again next time you open it. Export a backup
            from Program → Settings to be safe. <span className="small">({upgradeError})</span>
            <div style={{ marginTop: 8 }}>
              <button className="btn sm" onClick={() => setUpgradeError(null)}>OK</button>
            </div>
          </div>
        )}
        {ready && (
          <>
            {tab === 'today' && <Today />}
            {tab === 'progress' && <Progress />}
            {tab === 'body' && <Body />}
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
