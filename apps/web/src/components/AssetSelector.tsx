import { useRef, useState } from 'react';
import { Upload, Image as ImageIcon, X } from 'lucide-react';
import { type AssetMeta } from '../../../../packages/shared/src/schema';
import { supported } from '../archive';
export function AssetSelector({
  label,
  value,
  kind,
  assets,
  urls,
  onChange,
  onUpload,
  status,
}: {
  label: string;
  value?: string;
  kind: string;
  assets: AssetMeta[];
  urls: Record<string, string>;
  onChange: (id: string | undefined) => void;
  onUpload: (file: File) => Promise<string | undefined>;
  status?: string;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const selected = assets.find((a) => a.id === value);
  const upload = async (file: File) => {
    setBusy(true);
    setError('');
    try {
      const id = await onUpload(file);
      if (id) onChange(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save this file.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="field asset-selector">
      <label>{label}</label>
      <div
        className={`asset-drop ${dragging ? 'dragging' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files[0];
          if (file) void upload(file);
        }}
      >
        <button
          type="button"
          className="asset-pick"
          onClick={() => input.current?.click()}
          disabled={busy}
        >
          {selected?.mime.startsWith('image/') && urls[value || ''] ? (
            <img src={urls[value || '']} alt={`${label} preview`} />
          ) : (
            <ImageIcon size={23} />
          )}
          <strong>
            {busy ? 'Saving file…' : selected ? 'Replace file' : 'Drop a file or browse'}
          </strong>
          <span>{selected?.name || 'Saved on this device first'}</span>
        </button>
        <input
          ref={input}
          aria-label={`Upload ${label}`}
          type="file"
          accept={
            kind === 'image/'
              ? 'image/png,image/jpeg,image/webp,image/gif,image/avif'
              : kind === 'video/'
                ? 'video/mp4,video/webm'
                : supported
          }
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void upload(file);
            e.target.value = '';
          }}
        />
        {busy && <progress aria-label={`${label} upload progress`} />}
      </div>
      <select
        aria-label={`Existing ${label}`}
        value={value || ''}
        onChange={(e) => onChange(e.target.value || undefined)}
      >
        <option value="">Choose an existing file…</option>
        {assets
          .filter((a) => !kind || a.mime.startsWith(kind))
          .map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
              {!urls[a.id] ? ' (unavailable)' : ''}
            </option>
          ))}
      </select>
      {value && (
        <div className="row">
          <small>{status || 'Stored on this device'}</small>
          <button type="button" className="tiny-button" onClick={() => onChange(undefined)}>
            <X size={12} /> Remove from component
          </button>
        </div>
      )}
      {error && (
        <small className="error" role="alert">
          {error}
        </small>
      )}
      <small>
        <Upload size={11} /> JPG, PNG, GIF, WebP, AVIF or supported media. Local files up to 100 MB.
      </small>
    </div>
  );
}
