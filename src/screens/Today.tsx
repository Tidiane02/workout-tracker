import { useMemo, useState } from 'react';
import { db, getMeta, setMeta } from '../db';
import { useLive } from '../hooks';
import { loadTemplates } from '../logic/templates';
import type { Session, Template } from '../types';
import { buildSession, DETRAIN_DAYS, lastTrainingDate } from '../logic/build';
import { finishSession } from '../logic/finish';
import { SessionEditor } from '../components/SessionEditor';
import { ChangeList, SessionStats } from '../components/Summary';
import { Field, NumInput, Sheet } from '../components/ui';
import { CheckIn, type CheckInResult } from '../components/CheckIn';
import { currentOverrides, planFor } from '../logic/readiness';
import { CreatineToday } from './Body';
import { daysBetween, fmtDate, toISODate, uid } from '../util';

export const REST_LABELS: Record<string, string> = {
  rest: 'Rest day',
  easy: 'Rest or a short session',
  ball: 'Rest or ball work',
};

/** Today's check-in answer for one template (V2 §4), kept across tab switches and app restarts. */
interface CheckInState {
  date: string;
  templateId: string;
  choice: 'full' | 'light';
  legs: boolean;
  readinessId?: string;
}
const CHECKIN_KEY = 'checkin';
function readCheckIn(): CheckInState | null {
  try {
    return JSON.parse(localStorage.getItem(CHECKIN_KEY) ?? 'null');
  } catch {
    return null;
  }
}

export function templateTitle(t?: Template, s?: Session): string {
  if (s?.name) return s.name;
  if (!t) return 'Session';
  return t.subtitle ? `${t.name} — ${t.subtitle}` : t.name;
}

export default function Today() {
  const exercises = useLive(() => db.exercises.toArray());
  const templates = useLive(loadTemplates);
  const schedule = useLive(() => getMeta('schedule'));
  const sessions = useLive(() => db.sessions.toArray());
  const overridesRaw = useLive(() => getMeta('weekOverrides'));
  const [checkIn, setCheckInState] = useState<CheckInState | null>(readCheckIn);
  const setCheckIn = (c: CheckInState) => {
    localStorage.setItem(CHECKIN_KEY, JSON.stringify(c));
    setCheckInState(c);
  };
  const [soccer, setSoccer] = useState(false);

  const [draft, setDraft] = useState<Session | null>(null);
  const [override, setOverride] = useState<string | null>(null);
  const [justFinished, setJustFinished] = useState<Session | null>(null);
  const [picker, setPicker] = useState(false);
  const [activity, setActivity] = useState(false);
  const [busy, setBusy] = useState(false);

  const today = toISODate();
  const exMap = useMemo(() => new Map((exercises ?? []).map((e) => [e.id, e])), [exercises]);
  const overrides = useMemo(() => currentOverrides(overridesRaw, today), [overridesRaw, today]);
  const plannedId = schedule ? planFor(today, schedule, overrides) : undefined;
  const chosen = templates?.find((t) => t.id === (override ?? plannedId));
  const ck = checkIn && chosen && checkIn.date === today && checkIn.templateId === chosen.id ? checkIn : null;

  // Today's planned session, pre-filled (light version if chosen at check-in).
  // Kept in memory until the first tap, then saved as "active".
  const built = useMemo(() => {
    if (!chosen || !exercises || !sessions) return null;
    return buildSession(chosen, exMap, today, sessions, {
      light: ck?.choice === 'light' ? { legs: ck.legs } : undefined,
      readinessId: ck?.readinessId,
    });
    // Rebuild only when the plan or the history changes — not on every save of the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, exMap, today, sessions?.filter((s) => s.status === 'done').length, ck?.choice, ck?.legs, ck?.readinessId]);

  if (!exercises || !templates || !sessions || !schedule) return <p className="muted">Loading…</p>;

  const active = sessions.find((s) => s.status === 'active');
  const working: Session | null = draft ?? active ?? null;
  const doneToday = sessions.filter((s) => s.status === 'done' && s.date === today);
  // Soccer or another activity doesn't replace today's training.
  const trainedToday = doneToday.some((s) => s.templateId);

  const onCheckIn = async (r: CheckInResult) => {
    if (!chosen) return;
    if (r.swap) {
      await setMeta('weekOverrides', r.swap.overrides);
      setOverride(r.swap.upper.templateId);
      setCheckIn({ date: today, templateId: r.swap.upper.templateId, choice: 'full', legs: false, readinessId: r.readinessId });
    } else {
      setCheckIn({ date: today, templateId: chosen.id, choice: r.choice === 'light' ? 'light' : 'full', legs: r.legs, readinessId: r.readinessId });
    }
    window.scrollTo(0, 0);
  };

  const save = (s: Session) => {
    setDraft(s);
    void db.sessions.put(s);
  };

  const startTemplate = (id: string) => {
    setJustFinished(null);
    setDraft(null);
    setOverride(id);
    setPicker(false);
  };

  const discard = async (s: Session) => {
    if (!confirm('Discard this session? Nothing from it will be saved.')) return;
    await db.sessions.delete(s.id);
    setDraft(null);
    setOverride(null);
  };

  const finish = async (s: Session) => {
    const open = s.exercises.reduce((n, e) => n + e.sets.filter((x) => !x.done).length, 0);
    const msg = open
      ? `Finish session? ${open} set${open === 1 ? ' is' : 's are'} not logged and will count as missed.`
      : 'Finish session and update next targets?';
    if (!confirm(msg)) return;
    setBusy(true);
    try {
      const saved = await finishSession(s);
      setJustFinished(saved);
      setDraft(null);
      setOverride(null);
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  };

  // ---------------------------------------------------------------- just finished
  if (justFinished) {
    const t = templates.find((x) => x.id === justFinished.templateId);
    return (
      <div>
        <header className="page-head">
          <div className="eyebrow">{fmtDate(justFinished.date)}</div>
          <h1>Session complete 💪</h1>
          <div className="sub">{templateTitle(t, justFinished)}</div>
        </header>
        <div className="card">
          <SessionStats session={justFinished} />
          <h2 style={{ marginTop: 6 }}>Next time</h2>
          <ChangeList session={justFinished} actions />
        </div>
        <button className="btn primary block big" style={{ marginTop: 14 }} onClick={() => setJustFinished(null)}>
          Done
        </button>
      </div>
    );
  }

  const pickerSheet = picker && (
    <Sheet title="Start a session" onClose={() => setPicker(false)}>
      <div className="list">
        {templates.map((t) => (
          <button key={t.id} className="list-item" onClick={() => startTemplate(t.id)}>
            <span className="grow">
              <strong>{t.name}</strong>
              {t.subtitle && <span className="muted"> — {t.subtitle}</span>}
            </span>
            <span className="chev">›</span>
          </button>
        ))}
        <button className="list-item" onClick={() => { setPicker(false); setSoccer(true); }}>
          <span className="grow"><strong>Log soccer</strong><span className="muted"> — indoor, pickup, ball work</span></span>
          <span className="chev">›</span>
        </button>
        <button className="list-item" onClick={() => { setPicker(false); setActivity(true); }}>
          <span className="grow"><strong>Other activity</strong><span className="muted"> — indoor soccer, run…</span></span>
          <span className="chev">›</span>
        </button>
      </div>
    </Sheet>
  );
  const activitySheet = (
    <>
      {activity && <ActivitySheet onClose={() => setActivity(false)} />}
      {soccer && <SoccerSheet onClose={() => setSoccer(false)} />}
    </>
  );

  // ---------------------------------------------------------------- session in progress / planned
  const session = working ?? (trainedToday && !override ? null : built?.session ?? null);
  if (session && !working && chosen && !ck) {
    return (
      <>
        <CheckIn
          key={chosen.id}
          template={chosen}
          templates={templates}
          schedule={schedule}
          overrides={overrides}
          sessions={sessions}
          today={today}
          hasJumps={chosen.items.some((i) => /^power$/i.test(i.block.trim()) && /jump|bound|hop/i.test(exMap.get(i.exerciseId)?.name ?? ''))}
          onDone={onCheckIn}
        />
        <button className="btn ghost block" onClick={() => setPicker(true)}>Do another session instead</button>
        {pickerSheet}
        {activitySheet}
      </>
    );
  }
  if (session) {
    const t = templates.find((x) => x.id === session.templateId);
    const last = lastTrainingDate(sessions, session.date);
    const gap = last ? daysBetween(last, session.date) : 0;
    const anyDone = session.exercises.some((e) => e.sets.some((s) => s.done)) || session.intervals?.some((i) => i.completed);
    return (
      <div>
        <header className="page-head">
          <div className="row spread">
            <div className="eyebrow">
              {session.date === today ? fmtDate(today) : `Unfinished · ${fmtDate(session.date)}`}
            </div>
            <button
              className="btn ghost sm"
              onClick={() => {
                if (anyDone && !confirm('Switch session? Sets logged in this one will be discarded.')) return;
                if (working) void db.sessions.delete(working.id);
                setDraft(null);
                setPicker(true);
              }}
            >
              Switch
            </button>
          </div>
          <h1>{templateTitle(t, session)}</h1>
          {session.date === today && overrides[today] && session.templateId === plannedId && <div className="sub">{overrides[today].note}</div>}
          {t?.notes && <div className="sub">{t.notes}</div>}
        </header>
        <CreatineToday />
        {session.mode === 'light' && (
          <div className="notice info" style={{ marginBottom: 12 }}>
            <strong>Light version</strong> — about 10% lighter, one set fewer per exercise
            {session.intervals ? ', 2 intervals at the slower speed, no sprints' : ''}. Targets won’t change.
            {!anyDone && ck && (
              <div style={{ marginTop: 8 }}>
                <button
                  className="btn sm"
                  onClick={() => {
                    if (working) void db.sessions.delete(working.id);
                    setDraft(null);
                    setCheckIn({ ...ck, choice: 'full', legs: false });
                  }}
                >
                  Use the full session instead
                </button>
              </div>
            )}
          </div>
        )}
        {gap >= DETRAIN_DAYS && t?.items.some((i) => exMap.get(i.exerciseId)?.mainLift) && (
          <div className="notice" style={{ marginBottom: 12 }}>
            {gap} days since your last session — main lifts are pre-filled ~10% lighter to ease back in. This counts as a light
            session: targets won’t change.
          </div>
        )}
        <SessionEditor key={session.id} session={session} exercises={exercises} template={t} templates={templates} sessions={sessions} live onChange={save} />
        <div className="row" style={{ marginTop: 16 }}>
          <button className="btn danger" onClick={() => discard(session)}>Discard</button>
          <button className="btn primary big grow" disabled={busy} onClick={() => finish(session)}>
            Finish session
          </button>
        </div>
        {pickerSheet}
        {activitySheet}
      </div>
    );
  }

  // ---------------------------------------------------------------- done today
  if (doneToday.length) {
    return (
      <div>
        <header className="page-head">
          <div className="eyebrow">{fmtDate(today)}</div>
          <h1>Done for today ✓</h1>
        </header>
        <CreatineToday />
        {doneToday.map((s) => (
          <div className="card" key={s.id}>
            <h2>{templateTitle(templates.find((t) => t.id === s.templateId), s)}</h2>
            {s.changes?.length ? <ChangeList session={s} /> : s.note && <p className="muted small">{s.note}</p>}
          </div>
        ))}
        <button className="btn block" style={{ marginTop: 14 }} onClick={() => setPicker(true)}>
          Start another session
        </button>
        <button className="btn block" style={{ marginTop: 8 }} onClick={() => setSoccer(true)}>Log soccer</button>
        {pickerSheet}
        {activitySheet}
      </div>
    );
  }

  // ---------------------------------------------------------------- rest day
  const label = (plannedId && REST_LABELS[plannedId]) ?? 'Rest day';
  return (
    <div>
      <header className="page-head">
        <div className="eyebrow">{fmtDate(today)}</div>
        <h1>{label}</h1>
        <div className="sub">{overrides[today]?.note ? `${overrides[today].note}. ` : ''}Nothing planned today. Recover well — or start a session anyway.</div>
      </header>
      <CreatineToday />
      <div className="card stack">
        <button className="btn primary block" onClick={() => setSoccer(true)}>Log soccer</button>
        {templates.map((t) => (
          <button key={t.id} className="btn block" onClick={() => startTemplate(t.id)}>
            Start {t.name}
          </button>
        ))}
        <button className="btn block" onClick={() => setActivity(true)}>Log other activity (e.g. indoor soccer)</button>
      </div>
      {pickerSheet}
      {activitySheet}
    </div>
  );
}

function ActivitySheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('Indoor soccer');
  const [date, setDate] = useState(toISODate());
  const [note, setNote] = useState('');
  return (
    <Sheet title="Log an activity" onClose={onClose}>
      <div className="stack">
        <Field label="Activity">
          <input className="text" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Date">
          <input className="text" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Note">
          <textarea className="text" value={note} placeholder="How long, how intense, how the legs felt…" onChange={(e) => setNote(e.target.value)} />
        </Field>
        <button
          className="btn primary block big"
          disabled={!name.trim() || !date}
          onClick={async () => {
            await db.sessions.put({ id: uid(), date, name: name.trim(), status: 'done', exercises: [], note: note.trim() || undefined });
            onClose();
          }}
        >
          Save activity
        </button>
      </div>
    </Sheet>
  );
}

const SOCCER_TYPES: { value: 'indoor' | 'pickup' | 'ball'; label: string; name: string }[] = [
  { value: 'indoor', label: 'Indoor', name: 'Indoor soccer' },
  { value: 'pickup', label: 'Pickup', name: 'Pickup soccer' },
  { value: 'ball', label: 'Ball work', name: 'Ball work' },
];

/** Quick soccer log (V2 §4.4). It feeds the check-in's "soccer in the last 2 days". */
function SoccerSheet({ onClose }: { onClose: () => void }) {
  const [type, setType] = useState<'indoor' | 'pickup' | 'ball'>('indoor');
  const [minutes, setMinutes] = useState<number | undefined>();
  const [effort, setEffort] = useState<'light' | 'full'>('full');
  const [date, setDate] = useState(toISODate());
  return (
    <Sheet title="Log soccer" onClose={onClose}>
      <div className="stack">
        <div className="seg" role="radiogroup" aria-label="Type" style={{ marginBottom: 0 }}>
          {SOCCER_TYPES.map((t) => (
            <button key={t.value} role="radio" aria-checked={type === t.value} className={type === t.value ? 'on' : ''} onClick={() => { setType(t.value); setEffort(t.value === 'ball' ? 'light' : 'full'); }}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="grid2">
          <Field label="Minutes">
            <NumInput decimal={false} value={minutes} onChange={setMinutes} placeholder="optional" />
          </Field>
          <Field label="Date">
            <input className="text" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
        </div>
        <div className="seg" role="radiogroup" aria-label="Effort" style={{ marginBottom: 0 }}>
          <button role="radio" aria-checked={effort === 'light'} className={effort === 'light' ? 'on' : ''} onClick={() => setEffort('light')}>Light</button>
          <button role="radio" aria-checked={effort === 'full'} className={effort === 'full' ? 'on' : ''} onClick={() => setEffort('full')}>Full game</button>
        </div>
        <button
          className="btn primary block big"
          disabled={!date}
          onClick={async () => {
            const name = SOCCER_TYPES.find((t) => t.value === type)!.name;
            await db.sessions.put({ id: uid(), date, name, status: 'done', exercises: [], soccer: { type, minutes: minutes || undefined, effort } });
            onClose();
          }}
        >
          Save
        </button>
      </div>
    </Sheet>
  );
}
