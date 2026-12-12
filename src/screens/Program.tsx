import { useRef, useState } from 'react';
import { db, getMeta, setMeta } from '../db';
import { useLive } from '../hooks';
import type { Exercise, ExerciseType, Schedule, Template } from '../types';
import { downloadBackup, parseBackup, restoreBackup } from '../logic/backup';
import { Field, NumInput } from '../components/ui';
import { WEEKDAYS, uid } from '../util';
import { useTheme, type ThemePref } from '../theme';
import { setPref, usePrefs } from '../prefs';
import { REST_LABELS } from './Today';
import { TemplateEditor } from './TemplateEditor';

type Section = 'schedule' | 'templates' | 'exercises' | 'settings';

export default function Program() {
  const [section, setSection] = useState<Section>('schedule');
  const [editing, setEditing] = useState<string | null>(null);
  const templates = useLive(() => db.templates.orderBy('order').toArray());
  const exercises = useLive(() => db.exercises.toArray());
  const schedule = useLive(() => getMeta('schedule'));

  if (!templates || !exercises) return <p className="muted">Loading…</p>;

  const editingT = templates.find((t) => t.id === editing);
  if (editingT) {
    return <TemplateEditor key={editingT.id} initial={editingT} exercises={exercises} onBack={() => setEditing(null)} />;
  }

  return (
    <div>
      <header className="page-head">
        <h1>Program</h1>
      </header>
      <div className="seg">
        {(['schedule', 'templates', 'exercises', 'settings'] as Section[]).map((s) => (
          <button key={s} className={section === s ? 'on' : ''} onClick={() => setSection(s)}>
            {s[0].toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>
      {section === 'schedule' && schedule && <ScheduleEditor schedule={schedule} templates={templates} />}
      {section === 'templates' && <TemplateList templates={templates} onOpen={setEditing} />}
      {section === 'exercises' && <ExerciseLibrary exercises={exercises} templates={templates} />}
      {section === 'settings' && (
        <>
          <AppearanceCard />
          <LoggingCard />
          <DataPanel />
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ schedule
function ScheduleEditor({ schedule, templates }: { schedule: Schedule; templates: Template[] }) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <div className="card">
      <h2>Weekly schedule</h2>
      <p className="muted small" style={{ margin: '4px 0 8px' }}>What Today shows on each weekday.</p>
      {order.map((d) => (
        <div className="item-row" key={d}>
          <span style={{ width: 96, fontWeight: 600 }}>{WEEKDAYS[d]}</span>
          <select
            className="text grow"
            value={schedule[d] ?? 'rest'}
            onChange={(e) => void setMeta('schedule', { ...schedule, [d]: e.target.value })}
            aria-label={WEEKDAYS[d]}
          >
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            {Object.entries(REST_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ templates
function TemplateList({ templates, onOpen }: { templates: Template[]; onOpen: (id: string) => void }) {
  const create = async () => {
    const t: Template = { id: uid(), name: 'New template', order: templates.length, items: [] };
    await db.templates.put(t);
    onOpen(t.id);
  };
  const move = async (idx: number, d: number) => {
    const j = idx + d;
    if (j < 0 || j >= templates.length) return;
    const list = [...templates];
    [list[idx], list[j]] = [list[j], list[idx]];
    await db.templates.bulkPut(list.map((t, i) => ({ ...t, order: i })));
  };
  return (
    <div className="card">
      {templates.map((t, i) => (
        <div className="item-row" key={t.id}>
          <div className="grow" role="button" tabIndex={0} onClick={() => onOpen(t.id)}>
            <div style={{ fontWeight: 600 }}>{t.name}{t.subtitle ? <span className="muted"> — {t.subtitle}</span> : null}</div>
            <div className="muted small">
              {t.items.length} exercises{t.intervalPlan ? ' + treadmill intervals' : ''}
            </div>
          </div>
          <div className="reorder">
            <button className="icon-btn" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}>▲</button>
            <button className="icon-btn" aria-label="Move down" disabled={i === templates.length - 1} onClick={() => move(i, 1)}>▼</button>
          </div>
          <button className="btn sm" onClick={() => onOpen(t.id)}>Edit</button>
        </div>
      ))}
      <button className="btn block" style={{ marginTop: 10 }} onClick={create}>+ New template</button>
    </div>
  );
}

// ------------------------------------------------------------------ exercise library
const TYPES: { value: ExerciseType; label: string }[] = [
  { value: 'weight', label: 'Weight' },
  { value: 'bodyweight', label: 'Bodyweight' },
  { value: 'time', label: 'Time (hold)' },
  { value: 'interval', label: 'Interval / sprints' },
];

function ExerciseLibrary({ exercises, templates }: { exercises: Exercise[]; templates: Template[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const sorted = [...exercises]
    .filter((e) => e.name.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));

  const create = async () => {
    const e: Exercise = { id: uid(), name: 'New exercise', type: 'weight', increment: 5 };
    await db.exercises.put(e);
    setQuery('');
    setOpen(e.id);
  };

  const remove = async (e: Exercise) => {
    const inTemplate = templates.filter((t) => t.items.some((i) => i.exerciseId === e.id)).map((t) => t.name);
    if (inTemplate.length) {
      alert(`${e.name} is used in: ${inTemplate.join(', ')}. Remove it from those templates first.`);
      return;
    }
    const used = await db.sessions.filter((s) => s.exercises.some((x) => x.exerciseId === e.id)).count();
    if (used) {
      alert(`${e.name} appears in ${used} logged session(s), so it can't be deleted (your history would lose it).`);
      return;
    }
    if (confirm(`Delete ${e.name}?`)) await db.exercises.delete(e.id);
  };

  return (
    <div className="card">
      <div className="row">
        <input className="text grow" placeholder="Search exercises" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button className="btn" onClick={create}>+ New</button>
      </div>
      <div style={{ marginTop: 6 }}>
        {sorted.map((e) => (
          <div key={e.id}>
            <button className="list-item" onClick={() => setOpen(open === e.id ? null : e.id)}>
              <div className="grow">
                <div style={{ fontWeight: 600 }}>{e.name}</div>
                <div className="muted small">
                  {TYPES.find((x) => x.value === e.type)?.label}
                  {e.type === 'weight' || e.type === 'bodyweight' ? ` · +${e.increment} lb` : ''}
                  {e.perSide ? ' · per side' : ''}
                  {e.mainLift ? ' · main lift' : ''}
                </div>
              </div>
              <span className="chev">{open === e.id ? '▾' : '›'}</span>
            </button>
            {open === e.id && <ExerciseForm initial={e} onDelete={() => remove(e)} onClose={() => setOpen(null)} />}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Keeps its own state so typing never waits on the database round-trip. */
function ExerciseForm({ initial, onDelete, onClose }: { initial: Exercise; onDelete: () => void; onClose: () => void }) {
  const [e, setE] = useState(initial);
  const save = (next: Exercise) => {
    setE(next);
    void db.exercises.put(next);
  };
  return (
              <div className="edit-box">
                <Field label="Name">
                  <input className="text" value={e.name} onChange={(ev) => save({ ...e, name: ev.target.value })} />
                </Field>
                <div className="grid2">
                  <Field label="Type">
                    <select className="text" value={e.type} onChange={(ev) => save({ ...e, type: ev.target.value as ExerciseType })}>
                      {TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
                    </select>
                  </Field>
                  <Field label="Increment (lb)">
                    <NumInput value={e.increment} onChange={(v) => save({ ...e, increment: v ?? 0 })} />
                  </Field>
                </div>
                <label className="check">
                  <input type="checkbox" checked={!!e.perSide} onChange={(ev) => save({ ...e, perSide: ev.target.checked || undefined })} />
                  Per side (reps counted each side)
                </label>
                <label className="check">
                  <input type="checkbox" checked={!!e.mainLift} onChange={(ev) => save({ ...e, mainLift: ev.target.checked || undefined })} />
                  Main lift (eased ~10% after 7+ days off)
                </label>
                {e.type === 'bodyweight' && (
                  <label className="check">
                    <input type="checkbox" checked={!!e.tracksUnbroken} onChange={(ev) => save({ ...e, tracksUnbroken: ev.target.checked || undefined })} />
                    Track "unbroken" sets (pull-ups, chin-ups)
                  </label>
                )}
                <Field label="Notes">
                  <input className="text" value={e.notes ?? ''} onChange={(ev) => save({ ...e, notes: ev.target.value || undefined })} />
                </Field>
                <div className="row">
                  <button className="btn danger sm" onClick={onDelete}>Delete</button>
                  <span className="grow" />
                  <button className="btn primary sm" onClick={onClose}>Done</button>
                </div>
              </div>
  );
}

// ------------------------------------------------------------------ appearance
const THEME_OPTIONS: { value: ThemePref; label: string }[] = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'Match phone' },
];

function AppearanceCard() {
  const { pref, theme, setPref } = useTheme();
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <h2>Appearance</h2>
      <div className="seg" role="radiogroup" aria-label="Theme" style={{ marginTop: 10, marginBottom: 6 }}>
        {THEME_OPTIONS.map((o) => (
          <button key={o.value} role="radio" aria-checked={pref === o.value} className={pref === o.value ? 'on' : ''} onClick={() => setPref(o.value)}>
            {o.label}
          </button>
        ))}
      </div>
      {pref === 'system' && <p className="muted small">Following your phone — currently {theme}.</p>}
    </div>
  );
}

function LoggingCard() {
  const { supersetAlternate } = usePrefs();
  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <h2>Supersets</h2>
      <p className="muted small" style={{ marginTop: 4 }}>What opens after you log a set of a paired exercise (A1/A2, B1/B2…).</p>
      <div className="seg" role="radiogroup" aria-label="Supersets" style={{ marginTop: 10, marginBottom: 0 }}>
        <button role="radio" aria-checked={!supersetAlternate} className={!supersetAlternate ? 'on' : ''} onClick={() => setPref('supersetAlternate', false)}>
          Same exercise
        </button>
        <button role="radio" aria-checked={supersetAlternate} className={supersetAlternate ? 'on' : ''} onClick={() => setPref('supersetAlternate', true)}>
          Alternate A1 ↔ A2
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ backup
function DataPanel() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const counts = useLive(async () => ({
    sessions: await db.sessions.count(),
    templates: await db.templates.count(),
    exercises: await db.exercises.count(),
  }));
  const persisted = useLive(async () => (await navigator.storage?.persisted?.()) ?? false);

  const onImport = async (file: File) => {
    try {
      const backup = parseBackup(await file.text());
      const n = backup.tables.sessions.length;
      if (!confirm(`Replace ALL current data with this backup (${n} sessions, exported ${new Date(backup.exportedAt).toLocaleString()})?`)) return;
      await restoreBackup(backup);
      setMsg({ text: `Imported ${n} sessions.` });
    } catch (e) {
      setMsg({ text: (e as Error).message, bad: true });
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <div>
      <div className="card stack">
        <h2>Backup</h2>
        <p className="muted small">
          Everything is stored only on this device. Export a backup now and then (and before switching phones).
        </p>
        {counts && (
          <p className="small">
            {counts.sessions} sessions · {counts.templates} templates · {counts.exercises} exercises
          </p>
        )}
        <button className="btn primary block" onClick={() => downloadBackup().catch((e) => setMsg({ text: String(e), bad: true }))}>
          Export JSON backup
        </button>
        <button className="btn block" onClick={() => fileRef.current?.click()}>Import JSON backup…</button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          style={{ display: 'none' }}
          onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])}
        />
        {msg && <div className={`notice ${msg.bad ? 'bad' : 'info'}`}>{msg.text}</div>}
      </div>
      <div className="card">
        <h2>Storage</h2>
        <p className="muted small" style={{ marginTop: 4 }}>
          {persisted
            ? 'Persistent storage is on — the browser won’t clear your data on its own.'
            : 'Tip: add the app to your home screen so iOS keeps its data. Exporting backups is still a good idea.'}
        </p>
      </div>
    </div>
  );
}
