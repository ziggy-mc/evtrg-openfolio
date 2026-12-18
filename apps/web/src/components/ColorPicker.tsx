import { createContext, useContext, useEffect, useState } from 'react';
import { parseColor, normalizeColor } from '../../../../packages/shared/src/colors';
import { preference, setPreference } from '../storage';
import { NumericInput } from './NumericInput';
export const PaletteContext = createContext<string[]>([]);
export function ColorPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value),
    [recent, setRecent] = useState<string[]>([]),
    [error, setError] = useState('');
  const palette = useContext(PaletteContext);
  const color = parseColor(value) || parseColor('#ffffff')!;
  useEffect(() => {
    setDraft(value);
  }, [value]);
  useEffect(() => {
    void preference<string[]>('recent-colors', []).then(setRecent);
  }, []);
  const apply = (next: string) => {
    const normalized = normalizeColor(next);
    if (!normalized) {
      setError('Enter HEX, rgb(r,g,b), or rgba(r,g,b,a).');
      return;
    }
    setError('');
    setDraft(normalized);
    onChange(normalized);
    const list = [normalized, ...recent.filter((c) => c !== normalized)].slice(0, 12);
    setRecent(list);
    void setPreference('recent-colors', list);
  };
  return (
    <div className="field color-picker">
      <label>{label}</label>
      <div className="color-input">
        <input
          type="color"
          aria-label={`${label} color wheel`}
          value={color.hex}
          onChange={(e) => {
            const c = parseColor(e.target.value)!;
            apply(color.alpha === 1 ? c.hex : `rgba(${c.r},${c.g},${c.b},${color.alpha})`);
          }}
        />
        <input
          aria-label={label}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={() => apply(draft)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') apply(draft);
          }}
        />
      </div>
      <div className="color-opacity">
        <span>Opacity</span>
        <input
          aria-label={`${label} opacity`}
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={color.alpha}
          onChange={(e) => apply(`rgba(${color.r},${color.g},${color.b},${e.target.value})`)}
        />
        <NumericInput
          label={`${label} alpha`}
          value={color.alpha}
          min={0}
          max={1}
          step={0.01}
          onCommit={(n) => apply(`rgba(${color.r},${color.g},${color.b},${n})`)}
        />
      </div>
      {error && <small role="alert">{error}</small>}
      <div className="color-swatches" aria-label={`${label} palette`}>
        {[...new Set([...palette, ...recent])].slice(0, 18).map((c) => (
          <button
            type="button"
            key={c}
            aria-label={`Use ${c}`}
            title={c}
            style={{ background: c }}
            onClick={() => apply(c)}
          />
        ))}
      </div>
    </div>
  );
}
