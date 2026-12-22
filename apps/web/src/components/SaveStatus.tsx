import { supportsCloud } from '../../../../packages/shared/src/projects';
import type { Account } from '../cloud';
import { flushProject } from '../flush';
import { useEffect, useState } from 'react';
import {
  getProject,
  getSyncJob,
  getAssets,
  retrySync,
  detachCloud,
  type SyncJob,
  hasAssetBytes,
} from '../storage';
import { appBuild } from '../build';
import type { LocalProject } from '../../../../packages/shared/src/schema';
export function SaveStatus({
  id,
  local = 'Saved locally',
  account,
  compact = false,
  expanded = false,
}: {
  id: string;
  local?: string;
  account?: Account;
  compact?: boolean;
  expanded?: boolean;
}) {
  const [state, setState] = useState<{
    project?: LocalProject;
    job?: SyncJob;
    missing: number;
    localFiles: number;
  }>({ missing: 0, localFiles: 0 });
  const [online, setOnline] = useState(navigator.onLine);
  const [actionError, setActionError] = useState<string>();
  const act = (action: () => void | Promise<unknown>) => {
    setActionError(undefined);
    void flushProject()
      .then(action)
      .catch((error) => {
        setActionError(
          error instanceof Error ? error.message : 'Could not save local changes. Please retry.',
        );
      });
  };
  useEffect(() => {
    let active = true;
    const update = () => {
      setOnline(navigator.onLine);
      void Promise.all([getProject(id), getSyncJob(id), getAssets(id)])
        .then(([project, job, assets]) => {
          if (active)
            setState({
              project,
              job,
              missing: (project?.assets || []).filter(
                (m) => !assets.some((a) => hasAssetBytes(a, m)),
              ).length,
              localFiles: assets.filter(
                (a) =>
                  a.blob &&
                  project?.assets.some((m) => m.id === a.meta.id) &&
                  (account && project?.cloud?.generation === account.generation
                    ? !account.assets.some(
                        (r) => r.id === a.meta.id && r.ready && r.hash === a.hash,
                      )
                    : a.status !== 'synced'),
              ).length,
            });
        })
        .catch(() => undefined);
    };
    update();
    const timer = setInterval(update, 2500);
    window.addEventListener('project-storage', update);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener('project-storage', update);
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [id, account]);
  const { project, job } = state;
  const allowed = !project || supportsCloud(project);
  const cloud = !allowed
    ? 'Local-only · Showcase'
    : !project?.cloud
      ? 'Local project'
      : !online
        ? job || local !== 'Saved locally'
          ? 'Offline · cloud changes waiting'
          : 'Offline · last cloud save confirmed'
        : !account
          ? 'Sign in to resume cloud saving · local copy safe'
          : project.cloud.generation !== account.generation
            ? 'Cloud account unavailable · local copy safe'
            : local !== 'Saved locally'
              ? 'Changes waiting for local save'
              : job?.status === 'conflict'
                ? 'Cloud conflict · local work safe'
                : job?.status === 'blocked'
                  ? 'Cloud save failed'
                  : job?.status === 'retry'
                    ? 'Cloud retry scheduled'
                    : job
                      ? 'Saving to cloud…'
                      : 'Saved to cloud';
  if (compact)
    return (
      <span className="compact-save-status" role="status" title={`${local} · ${cloud}`}>
        <span className="live-dot" />
        {local === 'Saved locally' ? (project?.cloud ? cloud : 'Saved locally') : local}
        {state.missing ? ' · Missing files' : ''}
      </span>
    );
  return (
    <details className={`save-status ${expanded ? 'expanded' : ''}`} open={expanded || undefined}>
      <summary>
        <span className="live-dot" />
        <span>{local}</span>
        <span>
          {' '}
          · {cloud}
          {state.missing ? ` · ${state.missing} missing files` : ''}
          {project?.cloud && state.localFiles ? ` · ${state.localFiles} files local` : ''}
        </span>
      </summary>
      <div className="save-status-details">
        <p>
          Build {appBuild} · Local revision {project?.localRevision || 0} · Cloud revision{' '}
          {project?.cloud?.revision || 0}
        </p>
        <p>
          {state.localFiles} local files · {state.missing} missing files
          {job ? ' · Changes pending' : ''}
        </p>
        {account && allowed && (
          <p>
            Cloud files: {(account.usedBytes / 1048576).toFixed(1)} /{' '}
            {(account.limits.assetBytes / 1048576).toFixed(1)} MiB · {account.projects.length}/
            {account.limits.projects} projects
          </p>
        )}
        {job?.error && <p role="status">{job.error}</p>}
        {actionError && <p role="alert">{actionError}</p>}
        {allowed && project?.cloud && !account && (
          <a
            className="button small outline"
            href="/api/auth/discord"
            onClick={(event) => {
              event.preventDefault();
              act(() => location.assign('/api/auth/discord'));
            }}
          >
            Sign in to resume cloud saving
          </a>
        )}
        {(job?.status === 'blocked' ||
          (account && project?.cloud && project.cloud.generation !== account.generation)) && (
          <button
            className="button small outline"
            onClick={() => act(() => detachCloud(id).then(() => location.reload()))}
          >
            Keep this project local
          </button>
        )}
        {allowed && job && job.status !== 'syncing' && (
          <button className="button small outline" onClick={() => act(() => retrySync(id))}>
            Retry cloud save
          </button>
        )}
      </div>
    </details>
  );
}
