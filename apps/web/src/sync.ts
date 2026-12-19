import { api, syncAsset, syncProject, CloudError, type Account } from './cloud';
import {
  claimSync,
  finishSync,
  getAssets,
  getProject,
  listSyncJobs,
  retrySync,
  renewSync,
  releaseSyncOwner,
} from './storage';

// The queue lives in IndexedDB, while credentials stay only in the signed-in session.
// Leases serialize tabs; each request times out before its lease can expire.
export function startAutoSync(
  generation: string,
  onSynced: () => void,
  onIssue: (message: string) => void = () => {},
) {
  const owner = crypto.randomUUID();
  let stopped = false,
    running = false;
  const tick = async () => {
    if (stopped || running || !navigator.onLine) return;
    running = true;
    try {
      for (const pending of await listSyncJobs()) {
        if (stopped) break;
        const job = await claimSync(pending.projectId, owner);
        if (!job) continue;
        try {
          const project = await getProject(job.projectId);
          if (!project?.cloud) {
            await finishSync(job);
            continue;
          }
          await renewSync(job);
          const account = await api<Account>('/me');
          if (account.generation !== generation || project.cloud.generation !== account.generation)
            throw new CloudError(
              'WORKSPACE_EXPIRED',
              'This cloud workspace changed or expired. Keep this local copy and enable cloud saving again after reviewing your account.',
              410,
            );
          await renewSync(job);
          await syncProject(project, account, job.mutationId);
          for (const id of job.deleteAssetIds || []) {
            if (stopped) return;
            await renewSync(job);
            try {
              await api(
                `/assets/${id}?projectId=${project.id}`,
                { method: 'DELETE', headers: { 'x-workspace-generation': account.generation } },
                account,
              );
            } catch (error) {
              if (error instanceof CloudError && error.status === 404) continue;
              if (error instanceof CloudError && error.code === 'ASSET_SHARED') {
                onIssue('Cloud copy retained because another cloud project uses this file.');
                continue;
              }
              throw error;
            }
          }
          for (const file of await getAssets(project.id)) {
            if (stopped) {
              await finishSync(job, {
                message: 'Signed out. Local files are safe; sign in to resume cloud saving.',
                status: 'blocked',
              });
              return;
            }
            await renewSync(job);
            if (
              !file.blob ||
              file.syncEnabled === false ||
              !project.assets.some((a) => a.id === file.meta.id)
            )
              continue;
            if (
              account.assets.some((a) => a.id === file.meta.id && a.ready && a.hash === file.hash)
            )
              continue;
            try {
              await syncAsset(project.id, file.meta.id, account);
              // Refresh authoritative quota between uploads.
              await renewSync(job);
              Object.assign(account, await api<Account>('/me'));
            } catch (error) {
              if (error instanceof CloudError && error.code === 'ASSET_QUOTA')
                onIssue(error.message);
              if (!(error instanceof CloudError) && String(error).includes('storage is full'))
                onIssue(error instanceof Error ? error.message : String(error));
              if (error instanceof CloudError && error.code !== 'ASSET_QUOTA') throw error;
              if (!(error instanceof CloudError) && !String(error).includes('storage is full'))
                throw error;
            }
          }
          await finishSync(job);
          onSynced();
        } catch (error) {
          const conflict = error instanceof CloudError && error.code === 'REVISION_CONFLICT';
          const blocked =
            error instanceof CloudError && [400, 401, 403, 409, 410, 413].includes(error.status);
          await finishSync(job, {
            message: error instanceof Error ? error.message : 'Cloud saving failed',
            status: conflict ? 'conflict' : blocked ? 'blocked' : 'retry',
          });
        }
      }
    } finally {
      running = false;
    }
  };
  const wake = () => {
    void tick();
  };
  const online = () => {
    void listSyncJobs().then(async (jobs) => {
      for (const j of jobs) if (j.status === 'retry') await retrySync(j.projectId);
      wake();
    });
  };
  const channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('openfolio-sync') : undefined;
  if (channel) channel.onmessage = wake;
  const changed = () => {
    channel?.postMessage('changed');
    wake();
  };
  const release = () => {
    void releaseSyncOwner(owner);
  };
  window.addEventListener('pagehide', release);
  window.addEventListener('project-storage', changed);
  window.addEventListener('online', online);
  window.addEventListener('focus', wake);
  const timer = window.setInterval(wake, 2000);
  wake();
  return () => {
    stopped = true;
    clearInterval(timer);
    channel?.close();
    window.removeEventListener('pagehide', release);
    window.removeEventListener('project-storage', changed);
    window.removeEventListener('online', online);
    window.removeEventListener('focus', wake);
  };
}
