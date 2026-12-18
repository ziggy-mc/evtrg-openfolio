import { useEffect, useRef, useState } from 'react';
export function NumericInput({
  label,
  value,
  onCommit,
  min,
  max,
  step = 1,
}: {
  label: string;
  value: number;
  onCommit: (n: number) => void;
  min: number;
  max: number;
  step?: number;
}) {
  const [draft, setDraft] = useState(String(value));
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setDraft(String(value));
  }, [value]);
  const commit = () => {
    const parsed = draft.trim() ? Number(draft) : value;
    const normalized = Number.isFinite(parsed)
      ? Math.min(max, Math.max(min, Math.round(parsed / step) * step))
      : value;
    const next = Number(normalized.toFixed(4));
    setDraft(String(next));
    onCommit(next);
  };
  return (
    <input
      className="numeric-input"
      aria-label={label}
      inputMode={step < 1 ? 'decimal' : 'numeric'}
      value={draft}
      onFocus={() => {
        focused.current = true;
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        focused.current = false;
        commit();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit();
          e.currentTarget.blur();
        }
        if (e.key === 'Escape') {
          setDraft(String(value));
          focused.current = false;
          e.currentTarget.blur();
        }
      }}
    />
  );
}
