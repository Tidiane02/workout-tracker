import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtNum, parseNum } from '../util';

/** Numeric text input that tolerates partial typing ("27.", "1,5") and decimal keypads. */
export function NumInput({
  value,
  onChange,
  decimal = true,
  className = 'text',
  placeholder,
  ariaLabel,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  decimal?: boolean;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const [text, setText] = useState(fmtNum(value));
  useEffect(() => {
    if (parseNum(text) !== value) setText(fmtNum(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  const size = text.length >= 6 ? ' xlong' : text.length >= 5 ? ' long' : '';
  return (
    <input
      className={className + size}
      type="text"
      inputMode={decimal ? 'decimal' : 'numeric'}
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseNum(e.target.value));
      }}
    />
  );
}

/** − value + with configurable step buttons, e.g. steps=[5, 2.5] → −5 −2.5 [v] +2.5 +5 */
export function Stepper({
  value,
  onChange,
  steps,
  unit,
  min = 0,
  label,
}: {
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  steps: number[];
  unit?: string;
  min?: number;
  label: string;
}) {
  const bump = (d: number) => onChange(Math.max(min, Math.round(((value ?? 0) + d) * 100) / 100));
  const down = [...steps];
  const up = [...steps].reverse();
  const showNum = steps.length > 1;
  return (
    <div className="stepper">
      {down.map((s) => (
        <button key={'-' + s} type="button" className="icon-btn" aria-label={`${label} minus ${s}`} onClick={() => bump(-s)}>
          −{showNum ? fmtNum(s) : ''}
        </button>
      ))}
      <NumInput value={value} onChange={onChange} className="" ariaLabel={label} decimal={steps.some((s) => s % 1 !== 0)} />
      {up.map((s) => (
        <button key={'+' + s} type="button" className="icon-btn" aria-label={`${label} plus ${s}`} onClick={() => bump(s)}>
          +{showNum ? fmtNum(s) : ''}
        </button>
      ))}
      {unit && <span className="unit">{unit}</span>}
    </div>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  return (
    <div className="sheet-backdrop" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" ref={ref} role="dialog" aria-label={title}>
        <div className="row spread" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>{title}</h2>
          <button className="btn ghost sm" onClick={onClose}>
            Close
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
