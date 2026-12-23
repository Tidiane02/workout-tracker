import { useState } from 'react';
import type { Change, Session } from '../types';
import { applyAlt } from '../logic/finish';
import { hardMinutes } from '../logic/progression';
import { fmtNum } from '../util';

const ICON: Record<Change['kind'], string> = { up: '↑', same: '=', suggest: '!', down: '↓' };

/** `actions`: offer the one-tap choices ("Add 5 lb" / "Not yet") — only right after finishing. */
export function ChangeList({ session, actions = false }: { session: Session; actions?: boolean }) {
  const [applied, setApplied] = useState<Record<string, boolean>>({});
  const [chosen, setChosen] = useState<Record<number, string>>({});
  const changes = session.changes ?? [];
  if (!changes.length) return <p className="muted small">No targets changed.</p>;
  const order: Change['kind'][] = ['up', 'suggest', 'down', 'same'];
  const isSkipped = (c: Change) => c.reason.startsWith('Not logged');
  const skipped = changes.filter(isSkipped);
  const sorted = changes.filter((c) => !isSkipped(c)).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
  return (
    <div>
      {sorted.map((c, i) => (
        <div className="change" key={i}>
          <span className={`ic ${c.kind}`} aria-label={c.kind}>{ICON[c.kind]}</span>
          <div className="grow">
            <div style={{ fontWeight: 600 }}>{c.name}</div>
            <div className="num" style={{ fontSize: 14 }}>
              {c.from === c.to ? <>Next: {c.to}</> : <>{c.from} → <strong>{c.to}</strong></>}
            </div>
            <div className="muted small">{c.reason}</div>
            {c.alt && session.templateId && c.itemId && (
              <button
                className="btn sm"
                style={{ marginTop: 6 }}
                disabled={applied[i]}
                onClick={async () => {
                  await applyAlt(session.templateId!, c.itemId!, c.alt!.patch);
                  setApplied({ ...applied, [i]: true });
                }}
              >
                {applied[i] ? 'Applied ✓' : c.alt.label}
              </button>
            )}
            {actions && c.actions && session.templateId && c.itemId && (
              chosen[i] ? (
                <div className="small" style={{ marginTop: 6, fontWeight: 600 }}>{chosen[i]}</div>
              ) : (
                <div className="row" style={{ marginTop: 6 }}>
                  {c.actions.map((a, k) => (
                    <button
                      key={a.label}
                      className={`btn sm ${k === 0 ? 'primary' : ''}`}
                      onClick={async () => {
                        await applyAlt(session.templateId!, c.itemId!, a.patch);
                        setChosen({ ...chosen, [i]: a.done });
                      }}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      ))}
      {skipped.length > 0 && (
        <p className="muted small" style={{ paddingTop: 10 }}>
          Not logged, targets unchanged: {skipped.map((c) => c.name).join(', ')}.
        </p>
      )}
    </div>
  );
}

export function SessionStats({ session }: { session: Session }) {
  const sets = session.exercises.reduce((n, e) => n + e.sets.filter((s) => s.done).length, 0);
  const ups = (session.changes ?? []).filter((c) => c.kind === 'up').length;
  const hm = hardMinutes(session);
  return (
    <div className="row" style={{ gap: 20, margin: '4px 0 8px' }}>
      <div><div className="stat num">{sets}</div><div className="muted small">sets logged</div></div>
      {hm > 0 && <div><div className="stat num">{fmtNum(Math.round(hm * 10) / 10)}</div><div className="muted small">hard minutes</div></div>}
      <div><div className="stat num">{ups}</div><div className="muted small">targets up</div></div>
    </div>
  );
}
