// Check-in before a session (V2 spec §4.1–4.2): four quick questions, a suggestion with its reason,
// and always the choice of the full session. Skippable.
import { useMemo, useState } from 'react';
import { db } from '../db';
import type { Schedule, Session, Template } from '../types';
import {
  planSwap,
  soccerFromHistory,
  suggest,
  isLegDay,
  type Choice,
  type Legs,
  type Sleep,
  type SoccerLoad,
  type SwapPlan,
  type WeekOverrides,
} from '../logic/readiness';
import { fmtDate, uid } from '../util';

export interface CheckInResult {
  choice: Choice;
  /** Light because of the legs → no jumps or bounds. */
  legs: boolean;
  readinessId?: string;
  swap?: SwapPlan;
}

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value?: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div>
      <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>{label}</div>
      <div className="seg" role="radiogroup" aria-label={label} style={{ marginBottom: 0 }}>
        {options.map(([v, text]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function CheckIn({
  template,
  templates,
  schedule,
  overrides,
  sessions,
  today,
  hasJumps,
  onDone,
}: {
  template: Template;
  templates: Template[];
  schedule: Schedule;
  overrides: WeekOverrides;
  sessions: Session[];
  today: string;
  /** The session has jumps or bounds (left out of a light version when the legs are the reason). */
  hasJumps: boolean;
  onDone: (r: CheckInResult) => void;
}) {
  const fromHistory = useMemo(() => soccerFromHistory(sessions, today), [sessions, today]);
  const [legs, setLegs] = useState<Legs>();
  const [sleep, setSleep] = useState<Sleep>();
  // Follows History (e.g. soccer logged from this screen) until answered by hand.
  const [soccerPick, setSoccer] = useState<SoccerLoad>();
  const soccer = soccerPick ?? fromHistory;
  const [pain, setPain] = useState(false);

  const legDay = isLegDay(template);
  const swap = useMemo(
    () => (legDay ? planSwap(today, template.id, schedule, overrides, templates) : undefined),
    [legDay, today, template.id, schedule, overrides, templates],
  );
  const ready = legs != null && sleep != null;
  const s = ready ? suggest({ legs: legs!, sleep: sleep!, soccer, pain }, legDay, !!swap) : undefined;
  const name = (id: string) => templates.find((t) => t.id === id)?.name ?? id;
  const day = (d: string) => fmtDate(d).split(',')[0];

  const choose = async (chosen: Choice) => {
    const id = uid();
    await db.readiness.put({ id, date: today, legs: legs!, sleep: sleep!, soccer, pain, suggestion: s!.suggestion, chosen });
    onDone({ choice: chosen, legs: chosen === 'light' && s!.legsReason, readinessId: id, swap: chosen === 'swap' ? swap : undefined });
  };

  const primary: Record<Choice, string> = {
    full: 'Start full session',
    light: 'Start light version',
    swap: swap ? (swap.moveTo ? `Swap to ${name(swap.upper.templateId)}` : `Swap, and skip ${template.name} this week`) : '',
  };

  return (
    <div>
      <header className="page-head">
        <div className="eyebrow">{fmtDate(today)}</div>
        <h1>Quick check-in</h1>
        <div className="sub">Before {template.name}</div>
      </header>
      <div className="card stack">
        <Seg label="Legs" value={legs} onChange={setLegs} options={[['fresh', 'Fresh'], ['bit-sore', 'A bit sore'], ['very-sore', 'Very sore']]} />
        <Seg label="Sleep last night" value={sleep} onChange={setSleep} options={[['under6', 'Under 6 h'], ['6to7', '6–7 h'], ['7plus', '7+ h']]} />
        <div>
          <Seg label="Soccer in the last 2 days" value={soccer} onChange={setSoccer} options={[['none', 'None'], ['light', 'Light'], ['full', 'Full game']]} />
          {soccerPick == null && fromHistory !== 'none' && <div className="muted small" style={{ marginTop: 4 }}>Filled in from History.</div>}
        </div>
        <div>
          <Seg label="Any pain?" value={pain ? 'yes' : 'no'} onChange={(v) => setPain(v === 'yes')} options={[['no', 'No'], ['yes', 'Yes']]} />
          <div className="muted small" style={{ marginTop: 4 }}>Sharp, or in a joint — not normal soreness.</div>
        </div>
      </div>

      {s && (
        <div className="card stack" style={{ marginTop: 12 }}>
          {s.painNote && <div className="notice bad">{s.painNote}</div>}
          <div>
            <div style={{ fontWeight: 600 }}>
              {s.suggestion === 'full' ? 'Full session' : s.suggestion === 'light' ? 'Light version' : `Swap to ${name(swap!.upper.templateId)}`}
            </div>
            <div className="muted small">{s.reason}.</div>
            {s.suggestion === 'light' && (
              <div className="muted small" style={{ marginTop: 4 }}>
                About 10% lighter, one set fewer per exercise
                {s.legsReason && hasJumps ? ', no jumps or bounds' : ''}
                {template.intervalPlan ? ', 2 intervals at the slower speed, no sprints' : ''}. Targets won’t change.
              </div>
            )}
            {s.suggestion === 'swap' && swap && (
              <div className="small" style={{ marginTop: 4 }}>
                Today: {name(swap.upper.templateId)} (from {day(swap.upper.date)}).{' '}
                {swap.moveTo
                  ? `${template.name} moves to ${day(swap.moveTo)}. This week only — your weekly schedule doesn’t change.`
                  : `There’s no free day left this week for ${template.name}. Swap anyway and skip it this week?`}
              </div>
            )}
          </div>
          <button className="btn primary big block" onClick={() => choose(s.suggestion)}>{primary[s.suggestion]}</button>
          {s.suggestion !== 'full' && (
            <button className="btn block" onClick={() => choose('full')}>Full session anyway</button>
          )}
        </div>
      )}

      <button className="btn ghost block" style={{ marginTop: 12 }} onClick={() => onDone({ choice: 'full', legs: false })}>
        Skip check-in
      </button>
    </div>
  );
}
