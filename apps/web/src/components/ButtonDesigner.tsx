import { useEffect, useState } from 'react';
import {
  type ButtonStyle,
  defaultButtonStyle,
  buttonPresets,
  animationKinds,
} from '../../../../packages/shared/src/customization';
import { preference, setPreference } from '../storage';
import { ColorPicker } from './ColorPicker';
import { NumericInput } from './NumericInput';
export function ControlRange({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (n: number) => void;
}) {
  return (
    <div className="field">
      <label>{label}</label>
      <div className="range-row">
        <input
          aria-label={`${label} slider`}
          type="range"
          value={value}
          min={min}
          max={max}
          step={step}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <NumericInput
          label={label}
          value={value}
          min={min}
          max={max}
          step={step}
          onCommit={onChange}
        />
      </div>
    </div>
  );
}
export function ButtonDesigner({
  inherited,
  value,
  onChange,
}: {
  inherited?: ButtonStyle;
  value?: ButtonStyle;
  onChange: (s: ButtonStyle) => void;
}) {
  const s = { ...defaultButtonStyle, ...inherited, ...value };
  const [saved, setSaved] = useState<Record<string, ButtonStyle>>({});
  useEffect(() => {
    void preference<Record<string, ButtonStyle>>('button-style-library', {}).then(setSaved);
  }, []);
  const update = <K extends keyof ButtonStyle>(key: K, value: ButtonStyle[K]) =>
    onChange({ ...valueOf(), [key]: value });
  const valueOf = () => value || {};
  return (
    <details className="button-designer">
      <summary>Button style & behavior</summary>
      <div className="preset-buttons">
        {Object.entries({ ...buttonPresets, ...saved }).map(([name, style]) => (
          <button key={name} onClick={() => onChange({ ...style })}>
            {name}
          </button>
        ))}
      </div>
      <label className="toggle">
        Icon-only link
        <input
          type="checkbox"
          checked={s.iconOnly}
          onChange={(e) => update('iconOnly', e.target.checked)}
        />
      </label>
      <label className="toggle">
        Open in a new tab
        <input
          type="checkbox"
          checked={s.newTab}
          onChange={(e) => update('newTab', e.target.checked)}
        />
      </label>
      <label className="field">
        Button icon
        <input
          aria-label="Button icon"
          maxLength={20}
          value={s.icon}
          onChange={(e) => update('icon', e.target.value)}
        />
      </label>
      <ColorPicker
        label="Button background"
        value={s.background}
        onChange={(v) => update('background', v)}
      />
      <ColorPicker label="Button text color" value={s.color} onChange={(v) => update('color', v)} />
      <ColorPicker
        label="Button border color"
        value={s.borderColor}
        onChange={(v) => update('borderColor', v)}
      />
      {(
        [
          'borderWidth',
          'opacity',
          'radius',
          'width',
          'height',
          'paddingX',
          'paddingY',
          'glow',
          'shadow',
        ] as const
      ).map((key) => (
        <ControlRange
          key={key}
          label={
            {
              borderWidth: 'Button border thickness',
              opacity: 'Button opacity',
              radius: 'Button radius',
              width: 'Button width (%)',
              height: 'Button minimum height',
              paddingX: 'Horizontal padding',
              paddingY: 'Vertical padding',
              glow: 'Button glow',
              shadow: 'Button shadow',
            }[key]
          }
          value={s[key]}
          min={key === 'width' ? 10 : 0}
          max={
            {
              borderWidth: 12,
              opacity: 1,
              radius: 100,
              width: 100,
              height: 300,
              paddingX: 80,
              paddingY: 80,
              glow: 80,
              shadow: 100,
            }[key]
          }
          step={key === 'opacity' ? 0.01 : 1}
          onChange={(v) => update(key, v)}
        />
      ))}
      <label className="field">
        Button alignment
        <select
          aria-label="Button alignment"
          value={s.align}
          onChange={(e) => update('align', e.target.value as typeof s.align)}
        >
          {['left', 'center', 'right'].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Hover effect
        <select
          aria-label="Button hover effect"
          value={s.hover}
          onChange={(e) => update('hover', e.target.value as typeof s.hover)}
        >
          {['none', 'lift', 'scale', 'glow', 'shimmer'].map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <label className="field">
        Entrance effect
        <select
          aria-label="Button entrance effect"
          value={s.entrance}
          onChange={(e) => update('entrance', e.target.value as typeof s.entrance)}
        >
          {animationKinds.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
      </label>
      <div className="actions">
        <button
          className="tiny-button"
          onClick={() => {
            const name = prompt('Reusable style name', 'My style');
            if (!name?.trim()) return;
            const next = { ...saved, [name.trim().slice(0, 40)]: { ...s } };
            setSaved(next);
            void setPreference('button-style-library', next);
          }}
        >
          Save reusable style
        </button>
        <button className="tiny-button" onClick={() => onChange({})}>
          Reset style
        </button>
      </div>
    </details>
  );
}
const platforms: Record<string, string> = {
  Discord: 'https://discord.com/users/',
  GitHub: 'https://github.com/',
  YouTube: 'https://youtube.com/@',
  Twitch: 'https://twitch.tv/',
  Instagram: 'https://instagram.com/',
  TikTok: 'https://tiktok.com/@',
  Spotify: 'https://open.spotify.com/',
  X: 'https://x.com/',
  Steam: 'https://steamcommunity.com/id/',
  Bluesky: 'https://bsky.app/profile/',
  Mastodon: 'https://mastodon.social/@',
  Website: 'https://example.com',
  Custom: 'https://',
};
export function SocialPresets({ onSelect }: { onSelect: (name: string, url: string) => void }) {
  const [search, setSearch] = useState('');
  return (
    <div className="field">
      <label>Social platform</label>
      <input
        aria-label="Search social platforms"
        placeholder="Search platforms…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <select
        aria-label="Social preset"
        value=""
        onChange={(e) => onSelect(e.target.value, platforms[e.target.value])}
      >
        <option value="">Choose a platform…</option>
        {Object.keys(platforms)
          .filter((p) => p.toLowerCase().includes(search.toLowerCase()))
          .map((p) => (
            <option key={p}>{p}</option>
          ))}
      </select>
    </div>
  );
}
