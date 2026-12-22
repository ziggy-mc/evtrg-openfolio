import { supportsCloud } from '../../../packages/shared/src/projects';
import {
  api,
  syncAsset,
  syncProject,
  hydrateAssets,
  CloudError,
  transferTimeout,
  type Account,
} from './cloud';
import {
  claimSync,
  finishSync,
  getAssets,
  getProject,
  listSyncJobs,
  retrySync,
  renewSync,
  releaseSyncOwner,
  listProjects,
  queueProject,
  updateAssetStatus,
  type SyncJob,
  hasAssetBytes,
} from './storage';

type Run = { owner: string; controller: AbortController; deadlineAt: number };
const sessionMessage =
  'Your cloud session has expired. Sign in again to resume saving. Your changes are saved locally.';

// The queue lives in IndexedDB; credentials stay in the signed-in session. Each
// cancellable run has its own lease identity so abandoned work cannot acknowledge
// a newer attempt after a mobile suspension or a desktop sleep.
export function startAutoSync(
  generation: string,
  onSynced: (account?: Account) => void,
  onIssue: (message: string) => void = () => {},
  onAuthRequired: () => void = () => {},
) {
  let stopped = false,
    paused = document.visibilityState === 'hidden',
    authRequired = false;
  let active: Run | undefined;
  let nextAssets = 0;
  const expired = (error: unknown) => {
    if (!(error instanceof CloudError) || error.status !== 401) return false;
    authRequired = true;
    onIssue(sessionMessage);
    onAuthRequired();
    return true;
  };
  const cancel = async () => {
    const previous = active;
    active = undefined;
    if (previous) {
      previous.controller.abort();
      await releaseSyncOwner(previous.owner).catch(() => undefined);
    }
  };
  const tick = async () => {
    if (stopped || paused || authRequired || active || !navigator.onLine) return;
    const run: Run = {
      owner: crypto.randomUUID(),
      controller: new AbortController(),
      deadlineAt: Date.now() + 35000,
    };
    active = run;
    const signal = run.controller.signal;
    const check = () => {
      signal.throwIfAborted();
      if (stopped || active !== run) throw new DOMException('Save interrupted', 'AbortError');
    };
    const renew = async (job: SyncJob) => {
      check();
      if (!(await renewSync(job)))
        throw new Error('Cloud save lease expired. Saving will retry automatically.');
      check();
      run.deadlineAt = Date.now() + 35000;
    };
    try {
      for (const pending of await listSyncJobs()) {
        check();
        if ((await getProject(pending.projectId))?.cloud?.generation !== generation) continue;
        check();
        const job = await claimSync(pending.projectId, run.owner);
        check();
        if (!job) continue;
        try {
          const project = await getProject(job.projectId);
          check();
          if (!project?.cloud || !supportsCloud(project)) {
            await finishSync(job);
            continue;
          }
          await renew(job);
          const account = await api<Account>('/me', { signal });
          if (account.generation !== generation || project.cloud.generation !== account.generation)
            throw new CloudError(
              'WORKSPACE_EXPIRED',
              'This cloud workspace changed or expired. Keep this local copy and enable cloud saving again after reviewing your account.',
              410,
            );
          await renew(job);
          await syncProject(project, account, job.mutationId, signal);
          for (const id of job.deleteAssetIds || []) {
            await renew(job);
            try {
              await api(
                `/assets/${id}?projectId=${project.id}`,
                { method: 'DELETE', signal },
                account,
              );
            } catch (error) {
              check();
              if (error instanceof CloudError && error.status === 404) continue;
              if (error instanceof CloudError && error.code === 'ASSET_SHARED') {
                onIssue('Cloud copy retained because another cloud project uses this file.');
                continue;
              }
              throw error;
            }
          }
          for (const file of await getAssets(project.id)) {
            await renew(job);
            if (
              !file.blob ||
              file.syncEnabled === false ||
              !project.assets.some((a) => a.id === file.meta.id)
            )
              continue;
            if (
              account.assets.some(
                (a) =>
                  a.id === file.meta.id &&
                  a.ready &&
                  a.hash === file.hash &&
                  a.size === file.blob!.size,
              )
            ) {
              // A verified manifest also recovers an upload whose response was lost.
              await updateAssetStatus(project.id, file.meta.id, file.hash!, 'synced');
              continue;
            }
            // Absent, previously acknowledged bytes were deliberately removed from cloud.
            if (
              !account.assets.some((a) => a.id === file.meta.id) &&
              ((file.cloudHash && file.cloudHash === file.hash) || file.status === 'synced')
            )
              continue;
            try {
              // A large GIF may take longer than the normal request/lease window.
              // Keep only this attempt's lease alive until its bounded deadline.
              run.deadlineAt = Date.now() + transferTimeout(file.blob.size) + 5000;
              let renewing = false;
              const leaseTimer = window.setInterval(() => {
                if (renewing || signal.aborted) return;
                renewing = true;
                void renewSync(job)
                  .then((owned) => {
                    if (!owned) run.controller.abort();
                  })
                  .catch(() => run.controller.abort())
                  .finally(() => {
                    renewing = false;
                  });
              }, 15000);
              const stopLeaseTimer = () => clearInterval(leaseTimer);
              signal.addEventListener('abort', stopLeaseTimer, { once: true });
              try {
                await syncAsset(project.id, file.meta.id, account, signal);
              } finally {
                stopLeaseTimer();
                signal.removeEventListener('abort', stopLeaseTimer);
                run.deadlineAt = Date.now() + 35000;
              }
              // Refresh authoritative quota between uploads.
              await renew(job);
              Object.assign(account, await api<Account>('/me', { signal }));
            } catch (error) {
              check();
              if (error instanceof CloudError && error.code === 'ASSET_QUOTA')
                onIssue(error.message);
              if (!(error instanceof CloudError) && String(error).includes('storage is full'))
                onIssue(error instanceof Error ? error.message : String(error));
              if (error instanceof CloudError && error.code !== 'ASSET_QUOTA') throw error;
              if (!(error instanceof CloudError) && !String(error).includes('storage is full'))
                throw error;
            }
          }
          await renew(job);
          await finishSync(job);
          check();
          onSynced();
        } catch (error) {
          check();
          const conflict = error instanceof CloudError && error.code === 'REVISION_CONFLICT';
          const blocked =
            error instanceof CloudError && [400, 409, 410, 413, 415].includes(error.status);
          await finishSync(job, {
            message:
              error instanceof CloudError && error.status === 401
                ? sessionMessage
                : error instanceof Error
                  ? error.message
                  : 'Cloud saving failed',
            status: conflict ? 'conflict' : blocked ? 'blocked' : 'retry',
          });
          check();
          if (expired(error)) return;
        }
      }
      check();
      if (Date.now() >= nextAssets) {
        nextAssets = Date.now() + 5000;
        const projects = (await listProjects()).filter(
          (p) => p.cloud?.generation === generation && supportsCloud(p),
        );
        if (projects.length) {
          const account = await api<Account>('/me', { signal });
          if (account.generation !== generation) {
            check();
            onSynced(account);
            return;
          }
          for (const project of projects) {
            check();
            const files = await getAssets(project.id);
            if (project.assets.some((m) => !files.some((f) => hasAssetBytes(f, m)))) {
              try {
                await hydrateAssets(project, account, undefined, signal, (bytes) => {
                  run.deadlineAt = Date.now() + transferTimeout(bytes) + 5000;
                });
              } catch (error) {
                check();
                if (expired(error)) return;
                /* Retry without starving other projects. */
              }
            }
            check();
            if (
              !(await listSyncJobs()).some((j) => j.projectId === project.id) &&
              files.some((f) => {
                if (
                  !f.blob ||
                  f.syncEnabled === false ||
                  !project.assets.some((m) => m.id === f.meta.id)
                )
                  return false;
                const remote = account.assets.find((r) => r.id === f.meta.id);
                return remote
                  ? !remote.ready && remote.hash === f.hash
                  : f.status !== 'synced' &&
                      (!f.cloudHash || f.cloudHash !== f.hash) &&
                      f.blob.size <= account.limits.assetBytes - account.usedBytes;
              })
            ) {
              check();
              await queueProject(project.id);
            }
            run.deadlineAt = Date.now() + 35000;
          }
          check();
          onSynced(account);
        }
      }
    } catch (error) {
      if (!signal.aborted && !stopped && active === run) expired(error);
      // Transient network/storage failures retry on the next tick or resume.
    } finally {
      await releaseSyncOwner(run.owner).catch(() => undefined);
      if (active === run) active = undefined;
    }
  };
  const wake = () => {
    void tick();
  };
  const resume = async (restart = false) => {
    if (stopped || document.visibilityState === 'hidden') return;
    paused = false;
    if (restart || (active && Date.now() >= active.deadlineAt)) await cancel();
    nextAssets = 0;
    try {
      for (const job of await listSyncJobs()) {
        if (stopped || paused) return;
        if (
          job.status === 'retry' &&
          (await getProject(job.projectId))?.cloud?.generation === generation
        )
          await retrySync(job.projectId);
      }
    } catch {
      /* A reopened database is retried by the timer. */
    }
    wake();
  };
  const suspend = () => {
    paused = true;
    void cancel();
  };
  const returned = () => {
    void resume(true);
  };
  const focus = () => {
    void resume();
  };
  const visibility = () => {
    if (document.visibilityState === 'hidden') suspend();
    else returned();
  };
  const offline = () => {
    void cancel();
  };
  const channel =
    typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('openfolio-sync') : undefined;
  if (channel) channel.onmessage = wake;
  const changed = () => {
    channel?.postMessage('changed');
    wake();
  };
  window.addEventListener('pagehide', suspend);
  window.addEventListener('pageshow', returned);
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('project-storage', changed);
  window.addEventListener('online', returned);
  window.addEventListener('offline', offline);
  window.addEventListener('focus', focus);
  const timer = window.setInterval(() => {
    // Wall-clock detection also covers sleep where no lifecycle event was delivered.
    if (active && Date.now() >= active.deadlineAt) returned();
    else wake();
  }, 2000);
  void resume();
  return () => {
    stopped = true;
    void cancel();
    clearInterval(timer);
    channel?.close();
    window.removeEventListener('pagehide', suspend);
    window.removeEventListener('pageshow', returned);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('project-storage', changed);
    window.removeEventListener('online', returned);
    window.removeEventListener('offline', offline);
    window.removeEventListener('focus', focus);
  };
}
