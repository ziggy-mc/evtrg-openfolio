import { flushProject } from '../flush';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Download, X, FileArchive } from 'lucide-react';
import { type LocalProject } from '../../../../packages/shared/src/schema';
import { exportFilename } from '../../../../packages/shared/src/filenames';
import { getAssets, getProject, getSyncJob } from '../storage';
import { exportProject } from '../archive';
export async function showExportDialog(project: LocalProject, backup = false) {
  const assets = await getAssets(project.id);
  const missing = project.assets.filter(
    (meta) => !assets.some((a) => a.meta.id === meta.id && a.blob),
  );
  return new Promise<void>((resolve) => {
    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    const close = () => {
      queueMicrotask(() => {
        root.unmount();
        container.remove();
        resolve();
      });
    };
    root.render(
      <Dialog
        backup={backup}
        project={project}
        missing={missing.map((m) => m.name)}
        onClose={close}
      />,
    );
  });
}
function Dialog({
  project,
  backup,
  missing,
  onClose,
}: {
  project: LocalProject;
  backup: boolean;
  missing: string[];
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [filename, setFilename] = useState(exportFilename(project.title)),
    [accepted, setAccepted] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
    void getSyncJob(project.id).then((job) => setPending(!!job));
  }, []);
  return (
    <dialog
      ref={dialog}
      className="export-dialog"
      aria-labelledby="export-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="row">
        <FileArchive size={24} />
        <button className="icon-button" aria-label="Close export" disabled={busy} onClick={onClose}>
          <X size={18} />
        </button>
      </div>
      <h2 id="export-title">{backup ? 'Editable project backup' : 'Your website. All yours.'}</h2>
      <p>
        {backup
          ? 'Project settings, custom code, and available original files. Import this ZIP to edit again.'
          : 'HTML, CSS, JavaScript, available files, and an editable backup. Ready for any static host.'}
      </p>
      <label className="field">
        ZIP filename
        <input
          autoFocus
          aria-label="ZIP filename"
          value={filename}
          onChange={(e) => setFilename(e.target.value)}
        />
        <small>Downloads as {exportFilename(filename)}</small>
      </label>
      {pending && (
        <p className="inline-notice">
          This export includes your latest local changes, including changes waiting for cloud
          saving. Cloud success is not required.
        </p>
      )}
      {!!missing.length && (
        <div className="inline-notice">
          <strong>Unavailable on this device</strong>
          <ul>
            {missing.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
          <label>
            <input
              type="checkbox"
              checked={accepted}
              onChange={(e) => setAccepted(e.target.checked)}
            />{' '}
            Export without these files, keeping their references
          </label>
        </div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {busy && <progress aria-label="Preparing ZIP" />}
      <div className="actions">
        <button className="button outline" disabled={busy} onClick={onClose}>
          Cancel
        </button>
        <button
          className="button dark"
          disabled={busy || (!!missing.length && !accepted)}
          onClick={() => {
            setBusy(true);
            setError('');
            void flushProject()
              .then(() => getProject(project.id))
              .then((latest) => exportProject(latest || project, accepted, filename, backup))
              .then(onClose)
              .catch((e) => {
                setError(e.message);
                setBusy(false);
              });
          }}
        >
          <Download size={16} />
          {busy ? 'Preparing files…' : 'Download ZIP'}
        </button>
      </div>
    </dialog>
  );
}
