import { useMemo, useState } from 'react';
import { db } from '../db';
import { useLive } from '../hooks';
import { loadTemplates } from '../logic/templates';
import type { Exercise, Session, Template } from '../types';
import { buildSession } from '../logic/build';
import { hardMinutes } from '../logic/progression';
import { SessionEditor } from '../components/SessionEditor';
import { ChangeList } from '../components/Summary';
import { Field, Sheet } from '../components/ui';
import { fmtDate, fmtNum, parseISODate, toISODate, uid } from '../util';
import { templateTitle } from './Today';

function sessionLine(s: Session, exMap: Map<string, Exercise>): string {
  const parts: string[] = [];
  if (s.soccer) {
    if (s.soccer.minutes) parts.push(`${s.soccer.minutes} min`);
    parts.push(s.soccer.effort === 'full' ? 'full game' : 'light');
  }
  const hm = hardMinutes(s);
  if (hm > 0) parts.push(`${fmtNum(Math.round(hm * 10) / 10)} hard min`);
  const sets = s.exercises.reduce((n, e) => n + e.sets.filter((x) => x.done).length, 0);
  if (s.exercises.length) parts.push(`${s.exercises.length} exercises · ${sets} sets`);
  const firstMain = s.exercises.find((e) => exMap.get(e.exerciseId)?.mainLift);
  if (firstMain) {
    const top = Math.max(0, ...firstMain.sets.filter((x) => x.done).map((x) => x.weight ?? 0));
    if (top) parts.push(`${exMap.get(firstMain.exerciseId)!.name.replace('Barbell ', '')} ${fmtNum(top)} lb`);
  }
  if (!parts.length && s.note) parts.push(s.note);
  return parts.join(' · ');
}

export default function History() {
  const sessions = useLive(() => db.sessions.orderBy('date').reverse().toArray());
  const exercises = useLive(() => db.exercises.toArray());
  const templates = useLive(loadTemplates);
  const [openId, setOpenId] = useState<string | null>(null);
  const [newSession, setNewSession] = useState<Session | null>(null);
  const [adding, setAdding] = useState(false);
  const exMap = useMemo(() => new Map((exercises ?? []).map((e) => [e.id, e])), [exercises]);

  if (!sessions || !exercises || !templates) return <p className="muted">Loading…</p>;

  const open = newSession ?? sessions.find((s) => s.id === openId);
  if (open) {
    return (
      <SessionDetail
        key={open.id}
        initial={open}
        isNew={!!newSession}
        exercises={exercises}
        templates={templates}
        sessions={sessions}
        onClose={() => {
          setOpenId(null);
          setNewSession(null);
        }}
      />
    );
  }

  const done = sessions.filter((s) => s.status === 'done');
  const byMonth = new Map<string, Session[]>();
  for (const s of done) {
    const key = parseISODate(s.date).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    byMonth.set(key, [...(byMonth.get(key) ?? []), s]);
  }

  return (
    <div>
      <header className="page-head row spread">
        <div>
          <h1>History</h1>
          <div className="sub">{done.length} sessions</div>
        </div>
        <button className="btn sm" onClick={() => setAdding(true)}>+ Log past session</button>
      </header>
      {sessions.some((s) => s.status === 'active') && (
        <div className="notice info" style={{ marginBottom: 12 }}>A session is in progress — finish it from the Today tab.</div>
      )}
      {[...byMonth].map(([month, list]) => (
        <div key={month}>
          <div className="month">{month}</div>
          <div className="card" style={{ padding: '0 12px' }}>
            <div className="list">
              {list.map((s) => (
                <button key={s.id} className="list-item" onClick={() => setOpenId(s.id)}>
                  <div className="grow">
                    <div style={{ fontWeight: 600 }}>
                      {templateTitle(templates.find((t) => t.id === s.templateId), s)}
                      {s.mode === 'light' && <span className="chip light-chip">Light</span>}
                    </div>
                    <div className="muted small">{fmtDate(s.date)} · {sessionLine(s, exMap)}</div>
                  </div>
                  <span className="chev">›</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      ))}
      {!done.length && <p className="muted center" style={{ marginTop: 40 }}>No sessions yet.</p>}

      {adding && (
        <NewPastSession
          templates={templates}
          exMap={exMap}
          sessions={sessions}
          onCancel={() => setAdding(false)}
          onCreate={(s) => {
            setAdding(false);
            setNewSession(s);
          }}
        />
      )}
    </div>
  );
}

function NewPastSession({
  templates,
  exMap,
  sessions,
  onCancel,
  onCreate,
}: {
  templates: Template[];
  exMap: Map<string, Exercise>;
  sessions: Session[];
  onCancel: () => void;
  onCreate: (s: Session) => void;
}) {
  const [date, setDate] = useState(toISODate());
  const [which, setWhich] = useState(templates[0]?.id ?? 'other');
  return (
    <Sheet title="Log a past session" onClose={onCancel}>
      <div className="stack">
        <Field label="Date">
          <input className="text" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label="Session">
          <select className="text" value={which} onChange={(e) => setWhich(e.target.value)}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            <option value="other">Other activity (no template)</option>
          </select>
        </Field>
        <p className="muted small">Sets are pre-filled from the current targets and marked done — adjust them to what you did. Logging a past session doesn't change your targets.</p>
        <button
          className="btn primary block big"
          disabled={!date}
          onClick={() => {
            const t = templates.find((x) => x.id === which);
            if (t) {
              const { session } = buildSession(t, exMap, date, sessions);
              onCreate({
                ...session,
                status: 'done',
                exercises: session.exercises.map((e) => ({ ...e, sets: e.sets.map((s) => ({ ...s, done: true })) })),
                intervals: session.intervals?.map((i) => ({ ...i, completed: true })),
              });
            } else {
              onCreate({ id: uid(), date, name: 'Indoor soccer', status: 'done', exercises: [] });
            }
          }}
        >
          Continue
        </button>
      </div>
    </Sheet>
  );
}

function SessionDetail({
  initial,
  isNew,
  exercises,
  templates,
  sessions,
  onClose,
}: {
  initial: Session;
  isNew: boolean;
  exercises: Exercise[];
  templates: Template[];
  sessions: Session[];
  onClose: () => void;
}) {
  const [s, setS] = useState<Session>(initial);
  const [dirty, setDirty] = useState(isNew);
  const t = templates.find((x) => x.id === s.templateId);
  const update = (x: Session) => {
    setS(x);
    setDirty(true);
  };

  const back = () => {
    if (dirty && !confirm('Discard your changes?')) return;
    onClose();
  };

  return (
    <div>
      <header className="page-head">
        <button className="btn ghost sm" style={{ paddingLeft: 0 }} onClick={back}>‹ History</button>
        <h1>{templateTitle(t, s)}</h1>
        <div className="sub">{fmtDate(s.date, true)}{s.mode === 'light' ? ' · Light session' : ''}</div>
      </header>

      <div className="card stack">
        <Field label="Date">
          <input className="text" type="date" value={s.date} onChange={(e) => e.target.value && update({ ...s, date: e.target.value })} />
        </Field>
        <Field label="Name (optional)">
          <input className="text" value={s.name ?? ''} placeholder={t?.name ?? 'Activity'} onChange={(e) => update({ ...s, name: e.target.value || undefined })} />
        </Field>
      </div>

      {s.changes?.length ? (
        <details className="card" style={{ marginTop: 12 }}>
          <summary>Target changes made when this session was finished</summary>
          <ChangeList session={s} />
        </details>
      ) : null}

      <div style={{ marginTop: 12 }}>
        <SessionEditor session={s} exercises={exercises} template={t} sessions={sessions} live={false} onChange={update} />
      </div>

      <p className="muted small" style={{ margin: '12px 4px' }}>
        Editing a past session updates your charts and history; it doesn't re-run the progression rules.
      </p>
      <div className="row">
        {!isNew && (
          <button
            className="btn danger"
            onClick={async () => {
              if (!confirm('Delete this session permanently?')) return;
              await db.sessions.delete(s.id);
              onClose();
            }}
          >
            Delete
          </button>
        )}
        <button
          className="btn primary big grow"
          disabled={!dirty}
          onClick={async () => {
            await db.sessions.put(s);
            onClose();
          }}
        >
          Save
        </button>
      </div>
    </div>
  );
}
