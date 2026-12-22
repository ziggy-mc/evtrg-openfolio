import {
  deploymentTargetIds,
  deploymentTarget,
  exportContents,
  type DeploymentTargetId,
} from '../../../../packages/shared/src/deployment';
import { flushProject } from '../flush';
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Download, X, FileArchive } from 'lucide-react';
import { type LocalProject } from '../../../../packages/shared/src/schema';
import { exportFilename } from '../../../../packages/shared/src/filenames';
import { getAssets, getProject, getSyncJob, hasAssetBytes } from '../storage';
import { exportProject, exportManifest } from '../archive';
export async function showExportDialog(project: LocalProject, backup = false) {
  const assets = await getAssets(project.id);
  const missing = exportManifest(project, backup).filter(
    (meta) => !assets.some((a) => hasAssetBytes(a, meta)),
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
  const [filename, setFilename] = useState(
      exportFilename(backup ? `${project.title}-project-backup` : project.title),
    ),
    [accepted, setAccepted] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [pending, setPending] = useState(false),
    [target, setTarget] = useState<DeploymentTargetId>('none');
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
      <h2 id="export-title">{backup ? 'Download Project Backup' : 'Export Website'}</h2>
      <p>
        {backup
          ? 'Project settings, custom code, and available original files. Import this ZIP to edit again.'
          : 'Deployable website files with your latest local edits. Download a separate Project Backup to edit the site again.'}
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
      {!backup && (
        <label className="field">
          Deployment platform
          <select
            aria-label="Deployment platform"
            value={target}
            onChange={(e) => setTarget(e.target.value as DeploymentTargetId)}
          >
            {deploymentTargetIds.map((id) => (
              <option value={id} key={id}>
                {deploymentTarget(id).label}
              </option>
            ))}
          </select>
          <small>{deploymentTarget(target).description}</small>
        </label>
      )}
      <div className="export-contents">
        <strong>Included in this ZIP</strong>
        <ul>
          {(backup
            ? ['project.json', 'assets/', 'backup.json', 'README.md']
            : exportContents(
                target,
                project.config.pages?.map((p) => `${p.slug}.html`),
              )
          ).map((name) => (
            <li key={name}>
              <code>{name}</code>
            </li>
          ))}
        </ul>
      </div>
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
            {backup
              ? 'Download backup without these files, keeping their references'
              : 'Export without these unavailable files'}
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
              .then((latest) =>
                exportProject(
                  latest || project,
                  accepted,
                  filename,
                  backup ? { kind: 'backup' } : { kind: 'website', target },
                ),
              )
              .then(onClose)
              .catch((e) => {
                setError(e.message);
                setBusy(false);
              });
          }}
        >
          <Download size={16} />
          {busy ? 'Preparing files…' : backup ? 'Download Project Backup' : 'Export Website'}
        </button>
      </div>
    </dialog>
  );
}
