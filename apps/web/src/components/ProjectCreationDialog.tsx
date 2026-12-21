import { useEffect, useRef, useState } from 'react';
import { UserRound, PanelsTopLeft, FilePlus2, X } from 'lucide-react';
import { type ProjectType } from '../../../../packages/shared/src/schema';
import { showcaseDisclaimer, typeLabels } from '../../../../packages/shared/src/projects';
export function ProjectCreationDialog({
  create,
  close,
}: {
  create: (name: string, type: ProjectType) => Promise<void>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [type, setType] = useState<ProjectType>('portfolio'),
    [name, setName] = useState('My new space'),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  const options = [
    {
      id: 'portfolio' as const,
      Icon: UserRound,
      description: 'A personal home for your story, social links, skills and work.',
      storage: 'Local or optional cloud storage',
    },
    {
      id: 'showcase' as const,
      Icon: PanelsTopLeft,
      description: 'Present a project, product, community or collection across pages.',
      storage: 'Local storage · export and self-host freely',
    },
    {
      id: 'scratch' as const,
      Icon: FilePlus2,
      description: 'A blank canvas with every component and multi-page tools.',
      storage: 'Local or optional cloud storage',
    },
  ];
  return (
    <dialog
      ref={dialog}
      className="project-creation-dialog"
      aria-labelledby="create-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void create(name.trim(), type)
            .then(close)
            .catch((e) => {
              setError(e.message);
              setBusy(false);
            });
        }}
      >
        <div className="row">
          <div>
            <p className="eyebrow">A NEW BEGINNING</p>
            <h2 id="create-title">What would you like to build?</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Cancel project creation"
            onClick={close}
            disabled={busy}
          >
            <X size={20} />
          </button>
        </div>
        <p>Choose a starting point. Every builder is free, with no account required.</p>
        <fieldset className="project-type-options">
          <legend>Website type</legend>
          {options.map((o) => (
            <label key={o.id} className={type === o.id ? 'selected' : ''}>
              <input
                type="radio"
                name="project-type"
                value={o.id}
                checked={type === o.id}
                onChange={() => setType(o.id)}
              />
              <span className={`type-preview preview-${o.id}`} aria-hidden="true">
                <o.Icon size={28} />
                <i />
                <i />
                <i />
              </span>
              <strong>{typeLabels[o.id]}</strong>
              <span>{o.description}</span>
              <small>{o.storage}</small>
            </label>
          ))}
        </fieldset>
        {type === 'showcase' && (
          <p className="inline-notice showcase-disclaimer">{showcaseDisclaimer}</p>
        )}
        <label className="creation-name">
          Project name
          <input
            autoFocus
            required
            minLength={1}
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="button outline" onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="button dark" disabled={busy || !name.trim()}>
            {busy ? 'Creating…' : 'Create project'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
