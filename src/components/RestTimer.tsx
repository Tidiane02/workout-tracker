import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { fmtSec } from '../util';

interface TimerApi {
  start: (seconds: number, label?: string) => void;
  stop: () => void;
}

const Ctx = createContext<TimerApi>({ start: () => {}, stop: () => {} });
export const useRestTimer = () => useContext(Ctx);

let audio: AudioContext | undefined;
function unlockAudio() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!audio && AC) audio = new AC();
    void audio?.resume();
  } catch {
    /* ignore */
  }
}
function beep() {
  if (!audio) return;
  const t0 = audio.currentTime;
  for (let i = 0; i < 3; i++) {
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, t0 + i * 0.25);
    g.gain.exponentialRampToValueAtTime(0.3, t0 + i * 0.25 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + i * 0.25 + 0.18);
    o.connect(g).connect(audio.destination);
    o.start(t0 + i * 0.25);
    o.stop(t0 + i * 0.25 + 0.2);
  }
  navigator.vibrate?.([200, 100, 200]);
}

/** Rest timer based on an end timestamp, so it stays correct if the phone locks. */
export function RestTimerProvider({ children }: { children: ReactNode }) {
  const [endAt, setEndAt] = useState<number | null>(null);
  const [label, setLabel] = useState('');
  const [now, setNow] = useState(Date.now());
  const beeped = useRef(false);

  const start = useCallback((seconds: number, l = 'Rest') => {
    unlockAudio(); // called from a tap, which lets iOS play the end beep
    beeped.current = false;
    setLabel(l);
    setEndAt(Date.now() + seconds * 1000);
    setNow(Date.now());
  }, []);
  const stop = useCallback(() => setEndAt(null), []);

  useEffect(() => {
    if (endAt == null) return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [endAt]);

  const remaining = endAt == null ? 0 : (endAt - now) / 1000;
  useEffect(() => {
    if (endAt == null) return;
    if (remaining <= 0 && !beeped.current) {
      beeped.current = true;
      beep();
    }
    if (remaining <= -8) setEndAt(null); // hide a few seconds after it ends
  }, [remaining, endAt]);

  const api = useMemo(() => ({ start, stop }), [start, stop]);
  const over = remaining <= 0;

  return (
    <Ctx.Provider value={api}>
      {children}
      {endAt != null && (
        <div className={`rest-bar ${over ? 'over' : ''}`} role="timer" aria-live="polite">
          <div className="grow">
            <div className="lbl">{over ? 'Rest over — go!' : label}</div>
            <div className="time">{over ? '0:00' : fmtSec(Math.ceil(remaining))}</div>
          </div>
          <button className="btn sm" onClick={() => setEndAt((e) => (e ?? Date.now()) - 15_000)} disabled={over}>
            −15
          </button>
          <button className="btn sm" onClick={() => setEndAt((e) => Math.max(e ?? 0, Date.now()) + 15_000)}>
            +15
          </button>
          <button className="btn sm" onClick={stop}>
            {over ? 'OK' : 'Skip'}
          </button>
        </div>
      )}
    </Ctx.Provider>
  );
}
