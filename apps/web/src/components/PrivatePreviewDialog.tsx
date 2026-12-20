import { useEffect, useRef, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import { api, type Account } from '../cloud';
import { preference } from '../storage';
import {
  allowPrivatePreview,
  revokePrivatePreview,
  previewProjectKey,
  previewGrantKey,
  type PreviewGrant,
} from '../private-preview';
export function PrivatePreviewDialog({
  projectId,
  account,
  save,
  close,
}: {
  projectId: string;
  account?: Account;
  save: () => Promise<unknown>;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [grant, setGrant] = useState<PreviewGrant>(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  useEffect(() => {
    dialog.current?.showModal();
    setGrant(undefined);
    let active = true;
    if (account)
      void preference<string | undefined>(previewProjectKey(projectId), undefined)
        .then(async (id) => {
          if (!id || !(await preference(previewGrantKey(id), undefined))) return;
          const result = await api<PreviewGrant>(`/previews/${id}`);
          if (active) setGrant(result);
        })
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [projectId, account?.csrf]);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Preview could not be opened.');
    } finally {
      setBusy(false);
    }
  };
  const href = grant ? `/preview/${grant.id}` : '';
  return (
    <dialog
      ref={dialog}
      className="export-dialog private-preview-dialog"
      aria-labelledby="private-preview-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="row">
        <ExternalLink size={24} />
        <button
          className="icon-button"
          aria-label="Close private preview"
          disabled={busy}
          onClick={close}
        >
          <X size={18} />
        </button>
      </div>
      <h2 id="private-preview-title">Private browser preview</h2>
      <p>
        Open your website at its own URL, using the latest saved settings and files in this browser.
      </p>
      <p>
        Allow this signed-in account to read this local project for preview. The website and media
        stay in your browser. This link requires your account and this browser’s permission; sending
        it to someone else does not share the site.
      </p>
      {!account ? (
        <div className="inline-notice">
          <strong>Sign in to use a private preview.</strong>
          <p>Guest editing and exports remain available.</p>
          <button
            className="button outline"
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await save();
                location.assign('/signin');
              })
            }
          >
            Save & go to sign in
          </button>
        </div>
      ) : grant ? (
        <>
          <label className="field">
            Private preview URL
            <input
              aria-label="Private preview URL"
              readOnly
              value={`${location.origin}${href}`}
              onFocus={(e) => e.target.select()}
            />
          </label>
          <p className="fine-print">
            Permission expires {new Date(grant.expiresAt).toLocaleString()}. Sign-in and internet
            access are required.
          </p>
          <div className="actions">
            <button
              className="button outline"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await revokePrivatePreview(grant);
                  setGrant(undefined);
                })
              }
            >
              Revoke preview access
            </button>
            <a className="button dark" href={href} target="_blank" rel="noopener noreferrer">
              <ExternalLink size={16} />
              Open preview in new tab
            </a>
          </div>
        </>
      ) : (
        <button
          className="button dark"
          disabled={busy}
          onClick={() =>
            void run(async () => {
              await save();
              setGrant(await allowPrivatePreview(projectId));
            })
          }
        >
          {busy ? 'Preparing preview…' : 'Allow local preview'}
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </dialog>
  );
}
