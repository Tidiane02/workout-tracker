import { useState } from 'react';
import { db, getMeta, setMeta } from '../db';
import type { Exercise, IntervalPlan, Rule, Template, TemplateItem } from '../types';
import { targetLabel } from '../logic/format';
import { intervalPlanLabel } from '../logic/progression';
import { mergeItem, planSpeeds, progressKey } from '../logic/targets';
import { saveTemplate } from '../logic/templates';
import { Field, NumInput } from '../components/ui';
import { fmtNum, parseNum, uid } from '../util';

const RULES: { value: Rule; label: string }[] = [
  { value: 'linear', label: 'Linear — hit top reps on all sets → add weight' },
  { value: 'double', label: 'Double — add reps up to max, then add weight' },
  { value: 'none', label: 'None — keep target as is' },
];

export function TemplateEditor({
  initial,
  exercises,
  templates,
  onBack,
}: {
  initial: Template;
  exercises: Exercise[];
  templates: Template[];
  onBack: () => void;
}) {
  const [t, setT] = useState<Template>(initial);
  const [open, setOpen] = useState<string | null>(null);
  const exMap = new Map(exercises.map((e) => [e.id, e]));
  const sortedEx = [...exercises].sort((a, b) => a.name.localeCompare(b.name));

  /** Saves the plan; `targetsOf` = rows whose shared target was edited here (V2 §2.2). */
  const save = (next: Template, targetsOf: TemplateItem[] = []) => {
    setT(next);
    void saveTemplate(next, targetsOf);
  };
  const setItem = (id: string, patch: Partial<TemplateItem>) => {
    const old = t.items.find((i) => i.id === id);
    if (!old) return;
    const item = { ...old, ...patch };
    const next = { ...t, items: t.items.map((i) => (i.id === id ? item : i)) };
    if (progressKey(item) === progressKey(old)) return save(next, [item]);
    // The row now has another exercise or rep range: it takes that shared target if there is one.
    setT(next);
    void db.progress.get(progressKey(item)).then(async (rec) => {
      await saveTemplate(next, rec ? [] : [item]);
      if (rec) setT((cur) => ({ ...cur, items: cur.items.map((i) => (i.id === id ? mergeItem(i, new Map([[rec.id, rec]])) : i)) }));
    });
  };
  const sharedWith = (item: TemplateItem) =>
    templates.filter((o) => o.id !== t.id && o.items.some((i) => progressKey(i) === progressKey(item))).map((o) => o.name);
  const move = (idx: number, d: number) => {
    const j = idx + d;
    if (j < 0 || j >= t.items.length) return;
    const items = [...t.items];
    [items[idx], items[j]] = [items[j], items[idx]];
    save({ ...t, items });
  };
  const addItem = () => {
    const ex = sortedEx[0];
    const item: TemplateItem = { id: uid(), exerciseId: ex?.id ?? '', block: 'X', sets: 3, repsMin: 10, repsMax: 10, restSeconds: 75, rule: 'linear' };
    save({ ...t, items: [...t.items, item] });
    setOpen(item.id);
  };
  const removeTemplate = async () => {
    if (!confirm(`Delete template "${t.name}"? Past sessions stay in History.`)) return;
    await db.templates.delete(t.id);
    const schedule = await getMeta('schedule');
    if (schedule) {
      const fixed = Object.fromEntries(Object.entries(schedule).map(([k, v]) => [k, v === t.id ? 'rest' : v]));
      await setMeta('schedule', fixed);
    }
    onBack();
  };
  const duplicate = async () => {
    const count = await db.templates.count();
    const copy: Template = { ...t, id: uid(), name: `${t.name} (copy)`, order: count, items: t.items.map((i) => ({ ...i, id: uid() })) };
    await saveTemplate(copy, []);
    onBack();
  };

  return (
    <div>
      <header className="page-head">
        <button className="btn ghost sm" style={{ paddingLeft: 0 }} onClick={onBack}>‹ Templates</button>
        <h1>{t.name || 'Untitled'}</h1>
        <div className="sub">Changes save automatically.</div>
      </header>

      <div className="card stack">
        <div className="grid2">
          <Field label="Name">
            <input className="text" value={t.name} onChange={(e) => save({ ...t, name: e.target.value })} />
          </Field>
          <Field label="Subtitle">
            <input className="text" value={t.subtitle ?? ''} onChange={(e) => save({ ...t, subtitle: e.target.value || undefined })} />
          </Field>
        </div>
        <Field label="Notes">
          <textarea className="text" value={t.notes ?? ''} onChange={(e) => save({ ...t, notes: e.target.value || undefined })} />
        </Field>
      </div>

      <IntervalPlanEditor plan={t.intervalPlan} onChange={(p) => save({ ...t, intervalPlan: p })} />

      <div className="card">
        <h2>Exercises</h2>
        <div style={{ marginTop: 6 }}>
          {t.items.map((item, idx) => {
            const ex = exMap.get(item.exerciseId);
            return (
              <div key={item.id}>
                <div className="item-row">
                  <span className="badge">{item.block || '—'}</span>
                  <div className="grow" onClick={() => setOpen(open === item.id ? null : item.id)} role="button" tabIndex={0}>
                    <div style={{ fontWeight: 600 }}>{ex?.name ?? 'Choose an exercise'}</div>
                    <div className="muted small num">{targetLabel(item, ex)} · {item.rule}</div>
                  </div>
                  <div className="reorder">
                    <button className="icon-btn" aria-label="Move up" disabled={idx === 0} onClick={() => move(idx, -1)}>▲</button>
                    <button className="icon-btn" aria-label="Move down" disabled={idx === t.items.length - 1} onClick={() => move(idx, 1)}>▼</button>
                  </div>
                </div>
                {open === item.id && (
                  <ItemForm
                    item={item}
                    ex={ex}
                    exercises={sortedEx}
                    sharedWith={sharedWith(item)}
                    onChange={(p) => setItem(item.id, p)}
                    onRemove={() => {
                      if (!confirm(`Remove ${ex?.name ?? 'this exercise'} from ${t.name}?`)) return;
                      save({ ...t, items: t.items.filter((i) => i.id !== item.id) });
                    }}
                    onClose={() => setOpen(null)}
                  />
                )}
              </div>
            );
          })}
        </div>
        <button className="btn block" style={{ marginTop: 10 }} onClick={addItem}>+ Add exercise</button>
      </div>

      <div className="row" style={{ marginTop: 14 }}>
        <button className="btn danger" onClick={removeTemplate}>Delete template</button>
        <span className="grow" />
        <button className="btn" onClick={duplicate}>Duplicate</button>
      </div>
    </div>
  );
}

function ItemForm({
  item,
  ex,
  exercises,
  sharedWith,
  onChange,
  onRemove,
  onClose,
}: {
  item: TemplateItem;
  ex?: Exercise;
  exercises: Exercise[];
  sharedWith: string[];
  onChange: (p: Partial<TemplateItem>) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [weightsText, setWeightsText] = useState((item.setWeights ?? []).map(fmtNum).join(', '));
  const type = ex?.type ?? 'weight';
  return (
    <div className="edit-box">
      <Field label="Exercise">
        <select className="text" value={item.exerciseId} onChange={(e) => onChange({ exerciseId: e.target.value })}>
          {exercises.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </Field>
      <div className="grid3">
        <Field label="Block">
          <input className="text" value={item.block} onChange={(e) => onChange({ block: e.target.value })} placeholder="A1" />
        </Field>
        <Field label="Sets">
          <NumInput decimal={false} value={item.sets} onChange={(v) => onChange({ sets: Math.max(1, Math.round(v ?? 1)) })} />
        </Field>
        <Field label="Rest (s)">
          <NumInput decimal={false} value={item.restSeconds} onChange={(v) => onChange({ restSeconds: Math.max(0, Math.round(v ?? 0)) })} />
        </Field>
      </div>
      {type === 'time' ? (
        <Field label="Target seconds">
          <NumInput decimal={false} value={item.targetSeconds} onChange={(v) => onChange({ targetSeconds: v })} />
        </Field>
      ) : (
        <div className="grid3">
          <Field label="Reps min">
            <NumInput decimal={false} value={item.repsMin} onChange={(v) => onChange({ repsMin: Math.max(1, Math.round(v ?? 1)), repsMax: Math.max(item.repsMax, Math.round(v ?? 1)) })} />
          </Field>
          <Field label="Reps max">
            <NumInput decimal={false} value={item.repsMax} onChange={(v) => onChange({ repsMax: Math.max(1, Math.round(v ?? 1)) })} />
          </Field>
          <Field label="Aim now">
            <NumInput decimal={false} value={item.targetReps} placeholder="auto" onChange={(v) => onChange({ targetReps: v == null ? undefined : Math.round(v) })} />
          </Field>
        </div>
      )}
      {type !== 'time' && (
        <div className="grid2">
          <Field label={type === 'bodyweight' ? 'Added weight (lb)' : 'Target weight (lb)'}>
            <NumInput value={item.targetWeight} onChange={(v) => onChange({ targetWeight: v, setWeights: undefined })} />
          </Field>
          {type === 'interval' ? (
            <Field label="Distance (m)">
              <NumInput value={item.distance} onChange={(v) => onChange({ distance: v })} />
            </Field>
          ) : (
            <Field label="Per-set weights">
              <input
                className="text"
                inputMode="decimal"
                placeholder="e.g. 155, 155, 165, 165"
                value={weightsText}
                onChange={(e) => {
                  setWeightsText(e.target.value);
                  const ws = e.target.value.split(/[;\s/]+|,\s+|,(?=\d{2,})/).map(parseNum).filter((n): n is number => n != null);
                  onChange(ws.length ? { setWeights: ws, targetWeight: Math.max(...ws) } : { setWeights: undefined });
                }}
              />
            </Field>
          )}
        </div>
      )}
      {type !== 'time' && sharedWith.length > 0 && (
        <p className="muted small" style={{ margin: 0 }}>
          Target shared with {sharedWith.join(', ')} (same exercise and rep range) — changing it here changes it there too.
        </p>
      )}
      <Field label="Progression rule">
        <select className="text" value={item.rule} onChange={(e) => onChange({ rule: e.target.value as Rule })}>
          {RULES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </Field>
      <Field label="Notes">
        <input className="text" value={item.notes ?? ''} onChange={(e) => onChange({ notes: e.target.value || undefined })} />
      </Field>
      <div className="row">
        <button className="btn danger sm" onClick={onRemove}>Remove</button>
        <span className="grow" />
        <button className="btn primary sm" onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

function IntervalPlanEditor({ plan, onChange }: { plan?: IntervalPlan; onChange: (p?: IntervalPlan) => void }) {
  if (!plan) {
    return (
      <div className="card">
        <button
          className="btn block"
          onClick={() => onChange({ count: 4, workSeconds: 180, speedMph: 8.5, incline: 1.5, recoverySeconds: 180, recoverySpeedMph: 5.5, maxWorkSeconds: 240, speedStep: 0.5 })}
        >
          + Add treadmill intervals
        </button>
      </div>
    );
  }
  const set = (p: Partial<IntervalPlan>) => onChange({ ...plan, ...p });
  return <IntervalPlanFields plan={plan} set={set} onRemove={() => onChange(undefined)} />;
}

function IntervalPlanFields({ plan, set, onRemove }: { plan: IntervalPlan; set: (p: Partial<IntervalPlan>) => void; onRemove: () => void }) {
  const [speedsText, setSpeedsText] = useState(() => {
    const s = planSpeeds(plan);
    return s.every((x) => x === s[0]) ? fmtNum(s[0]) : s.map(fmtNum).join(', ');
  });
  const minutes = (s: number) => Math.round((s / 60) * 100) / 100;
  return (
    <div className="card stack">
      <div className="row spread">
        <h2>Treadmill intervals</h2>
        <span className="muted small num">{intervalPlanLabel(plan)}</span>
      </div>
      <div className="grid3">
        <Field label="Intervals">
          <NumInput decimal={false} value={plan.count} onChange={(v) => set({ count: Math.max(1, Math.round(v ?? 1)) })} />
        </Field>
        <Field label="Work (min)">
          <NumInput value={minutes(plan.workSeconds)} onChange={(v) => set({ workSeconds: Math.round((v ?? 0) * 60) })} />
        </Field>
        <Field label="Speeds (mph)">
          <input
            className="text num"
            inputMode="decimal"
            placeholder="9, 9, 8.5, 8.5"
            aria-label="Speed per interval"
            value={speedsText}
            onChange={(e) => {
              setSpeedsText(e.target.value);
              const sp = e.target.value.split(/[,;\s/]+/).map(parseNum).filter((n): n is number => n != null && n > 0);
              if (sp.length) set({ speedMph: Math.min(...sp), speedsMph: sp });
            }}
          />
        </Field>
        <Field label="Incline (%)">
          <NumInput value={plan.incline} onChange={(v) => set({ incline: v })} />
        </Field>
        <Field label="Recovery (min)">
          <NumInput value={minutes(plan.recoverySeconds)} onChange={(v) => set({ recoverySeconds: Math.round((v ?? 0) * 60) })} />
        </Field>
        <Field label="Recov. mph">
          <NumInput value={plan.recoverySpeedMph} onChange={(v) => set({ recoverySpeedMph: v })} />
        </Field>
      </div>
      <div className="grid2">
        <Field label="Max work (min) before speed goes up">
          <NumInput value={minutes(plan.maxWorkSeconds)} onChange={(v) => set({ maxWorkSeconds: Math.round((v ?? 0) * 60) })} />
        </Field>
        <Field label="Speed step (mph)">
          <NumInput value={plan.speedStep} onChange={(v) => set({ speedStep: v ?? 0.5 })} />
        </Field>
      </div>
      <button className="btn danger sm" onClick={() => confirm('Remove treadmill intervals from this template?') && onRemove()}>
        Remove intervals
      </button>
    </div>
  );
}
