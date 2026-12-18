import { type Config } from '../../../../packages/shared/src/schema';
import { animationKinds, effectPresets } from '../../../../packages/shared/src/customization';
import { ColorPicker } from './ColorPicker';
import { ControlRange } from './ButtonDesigner';
export function GradientControls({
  value,
  onChange,
}: {
  value: Config['background'];
  onChange: (b: Config['background']) => void;
}) {
  const stops = value.stops || [
    { color: value.color, position: 0 },
    { color: value.color2, position: 100 },
  ];
  return (
    <details>
      <summary>Gradient stops & direction</summary>
      <ControlRange
        label="Gradient angle"
        value={value.angle ?? 135}
        min={0}
        max={360}
        onChange={(angle) => onChange({ ...value, angle })}
      />
      {stops.map((s, i) => (
        <div className="gradient-stop" key={i}>
          <ColorPicker
            label={`Stop ${i + 1}`}
            value={s.color}
            onChange={(color) =>
              onChange({ ...value, stops: stops.map((s, j) => (j === i ? { ...s, color } : s)) })
            }
          />
          <ControlRange
            label={`Stop ${i + 1} position`}
            value={s.position}
            min={0}
            max={100}
            onChange={(position) =>
              onChange({ ...value, stops: stops.map((s, j) => (j === i ? { ...s, position } : s)) })
            }
          />
          {stops.length > 2 && (
            <button
              className="tiny-button"
              onClick={() => onChange({ ...value, stops: stops.filter((_, j) => j !== i) })}
            >
              Remove stop
            </button>
          )}
        </div>
      ))}
      <button
        className="tiny-button"
        disabled={stops.length >= 32}
        onClick={() =>
          onChange({
            ...value,
            stops: [...stops, { color: '#a78bfa', position: 50 }].sort(
              (a, b) => a.position - b.position,
            ),
          })
        }
      >
        Add gradient stop
      </button>
      <button className="tiny-button" onClick={() => onChange({ ...value, stops: undefined })}>
        Reset gradient
      </button>
    </details>
  );
}
export function TypographyControls({
  value,
  onChange,
}: {
  value: Config['typography'];
  onChange: (v: Config['typography']) => void;
}) {
  return (
    <details>
      <summary>Advanced typography</summary>
      <ControlRange
        label="Font weight"
        value={value.weight ?? 400}
        min={100}
        max={900}
        step={100}
        onChange={(weight) => onChange({ ...value, weight })}
      />
      <ControlRange
        label="Letter spacing"
        value={value.letterSpacing ?? 0}
        min={-3}
        max={12}
        step={0.1}
        onChange={(letterSpacing) => onChange({ ...value, letterSpacing })}
      />
      <ControlRange
        label="Line height"
        value={value.lineHeight ?? 1.65}
        min={1}
        max={3}
        step={0.05}
        onChange={(lineHeight) => onChange({ ...value, lineHeight })}
      />
      <ControlRange
        label="Text shadow"
        value={value.shadow ?? 0}
        min={0}
        max={50}
        onChange={(shadow) => onChange({ ...value, shadow })}
      />
      <label className="toggle">
        Gradient name
        <input
          type="checkbox"
          checked={value.gradient || false}
          onChange={(e) => onChange({ ...value, gradient: e.target.checked })}
        />
      </label>
      <ColorPicker
        label="Text gradient second color"
        value={value.gradientColor || value.color}
        onChange={(gradientColor) => onChange({ ...value, gradientColor })}
      />
    </details>
  );
}
export function EffectsControls({
  mode = 'animations',
  config,
  onAnimation,
  onEffects,
}: {
  mode?: 'animations' | 'effects';
  config: Config;
  onAnimation: (v: Config['animation']) => void;
  onEffects: (v: NonNullable<Config['effects']>) => void;
}) {
  const a = config.animation,
    e = config.effects || {
      particles: config.animation.particles ? 'float' : 'none',
      count: 18,
      speed: 1,
      cursor: false,
      parallax: false,
      tilt: false,
    };
  return (
    <div data-mode={mode}>
      <div className="animation-options">
        <div className="animation-presets">
          {animationKinds.map((kind) => (
            <button
              key={kind}
              aria-pressed={a.type === kind}
              className={a.type === kind ? 'active' : ''}
              onClick={() => onAnimation({ ...a, type: kind })}
            >
              <span aria-hidden="true" className={`demo-${kind}`}>
                Aa
              </span>
              {kind}
            </button>
          ))}
        </div>
        <ControlRange
          label="Animation speed"
          value={a.speed ?? 1}
          min={0.1}
          max={5}
          step={0.1}
          onChange={(speed) => onAnimation({ ...a, speed })}
        />
        <label className="field">
          Animation direction
          <select
            aria-label="Animation direction"
            value={a.direction || 'normal'}
            onChange={(event) =>
              onAnimation({ ...a, direction: event.target.value as typeof a.direction })
            }
          >
            {['normal', 'reverse', 'alternate'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
      </div>
      <details open className="effects-options">
        <summary>Interactive effects</summary>
        <label className="field">
          Particle preset
          <select
            aria-label="Particle preset"
            value={e.particles}
            onChange={(event) =>
              onEffects({ ...e, particles: event.target.value as typeof e.particles })
            }
          >
            {effectPresets.map((v) => (
              <option value={v.id} key={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <ControlRange
          label="Particle count"
          value={e.count}
          min={0}
          max={80}
          onChange={(count) => onEffects({ ...e, count })}
        />
        <ControlRange
          label="Particle speed"
          value={e.speed}
          min={0.1}
          max={5}
          step={0.1}
          onChange={(speed) => onEffects({ ...e, speed })}
        />
        {(['cursor', 'parallax', 'tilt'] as const).map((key) => (
          <label className="toggle" key={key}>
            {
              {
                cursor: 'Cursor-following glow',
                parallax: 'Subtle parallax',
                tilt: 'Interactive 3D card tilt',
              }[key]
            }
            <input
              type="checkbox"
              checked={e[key]}
              onChange={(event) => onEffects({ ...e, [key]: event.target.checked })}
            />
          </label>
        ))}
        <small>
          Pointer effects pause for reduced-motion preferences. Particle counts are bounded for
          performance.
        </small>
      </details>
    </div>
  );
}
