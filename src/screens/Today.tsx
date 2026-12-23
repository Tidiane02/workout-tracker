import { useMemo, useState } from 'react';
import { db, getMeta } from '../db';
import { useLive } from '../hooks';
import { loadTemplates } from '../logic/templates';
import type { Session, Template } from '../types';
import { buildSession, DETRAIN_DAYS, lastTrainingDate } from '../logic/build';
import { finishSession } from '../logic/finish';
import { SessionEditor } from '../components/SessionEditor';
import { ChangeList, SessionStats } from '../components/Summary';
import { Field, Sheet } from '../components/ui';
import { daysBetween, fmtDate, toISODate, uid } from '../util';

export const REST_LABELS: Record<string, string> = {
  rest: 'Rest day',
  easy: 'Rest or a short session',
  ball: 'Rest or ball work',
};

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

  const [draft, setDraft] = useState<Session | null>(null);
  const [override, setOverride] = useState<string | null>(null);
  const [justFinished, setJustFinished] = useState<Session | null>(null);
  const [picker, setPicker] = useState(false);
  const [activity, setActivity] = useState(false);
  const [busy, setBusy] = useState(false);

  const today = toISODate();
  const weekday = new Date().getDay();
  const exMap = useMemo(() => new Map((exercises ?? []).map((e) => [e.id, e])), [exercises]);
  const plannedId = schedule?.[weekday];
  const chosen = templates?.find((t) => t.id === (override ?? plannedId));

  // Today's planned session, pre-filled. Kept in memory until the first tap, then saved as "active".
  const built = useMemo(() => {
    if (!chosen || !exercises || !sessions) return null;
    return buildSession(chosen, exMap, today, sessions);
    // Rebuild only when the plan or the history changes — not on every save of the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chosen, exMap, today, sessions?.filter((s) => s.status === 'done').length]);

  if (!exercises || !templates || !sessions || !schedule) return <p className="muted">Loading…</p>;

  const active = sessions.find((s) => s.status === 'active');
  const working: Session | null = draft ?? active ?? null;
  const doneToday = sessions.filter((s) => s.status === 'done' && s.date === today);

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
        <button className="list-item" onClick={() => { setPicker(false); setActivity(true); }}>
          <span className="grow"><strong>Other activity</strong><span className="muted"> — indoor soccer, run…</span></span>
          <span className="chev">›</span>
        </button>
      </div>
    </Sheet>
  );
  const activitySheet = activity && <ActivitySheet onClose={() => setActivity(false)} />;

  // ---------------------------------------------------------------- session in progress / planned
  const session = working ?? (doneToday.length && !override ? null : built?.session ?? null);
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
          {t?.notes && <div className="sub">{t.notes}</div>}
        </header>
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
        {doneToday.map((s) => (
          <div className="card" key={s.id}>
            <h2>{templateTitle(templates.find((t) => t.id === s.templateId), s)}</h2>
            {s.changes?.length ? <ChangeList session={s} /> : s.note && <p className="muted small">{s.note}</p>}
          </div>
        ))}
        <button className="btn block" style={{ marginTop: 14 }} onClick={() => setPicker(true)}>
          Start another session
        </button>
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
        <div className="sub">Nothing planned today. Recover well — or start a session anyway.</div>
      </header>
      <div className="card stack">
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
