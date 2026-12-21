import { supportsCloud } from '../../../../packages/shared/src/projects';
import type { LocalProject } from '../../../../packages/shared/src/schema';
import { api, pullProject, CloudError, type Account } from '../cloud';
import { cloneProject, getProject, saveProject, detachCloud } from '../storage';
import { safeExport } from '../actions';
import { RemoteProjectThumbnail, ProjectThumbnail } from './ProjectThumbnail';
import { ActionMenu } from './ActionMenu';
import { MoreHorizontal, Cloud } from 'lucide-react';
export function CloudProjects({
  account,
  run,
  refresh,
  open,
  cachedProjects = [],
}: {
  account: Account;
  run: (fn: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
  open: (id: string) => void;
  cachedProjects?: LocalProject[];
}) {
  const latest = async (id: string) => {
    const local = await getProject(id);
    if (!navigator.onLine && local?.cloud?.generation === account.generation) return local;
    try {
      return await pullProject(id, account);
    } catch (error) {
      if (
        local?.cloud?.generation === account.generation &&
        (!(error instanceof CloudError) || error.status >= 500)
      )
        return local;
      throw error;
    }
  };
  return (
    <div className="cloud-projects">
      {account.projects.map((p) => (
        <article key={p.id} className="cloud-project">
          {cachedProjects.some((local) => local.id === p.id) ? (
            <ProjectThumbnail project={cachedProjects.find((local) => local.id === p.id)!} />
          ) : (
            <RemoteProjectThumbnail id={p.id} account={account} revision={p.revision} />
          )}
          <div className="cloud-project-heading">
            <Cloud size={20} />
            <strong>{p.title}</strong>
            <small>
              {cachedProjects.some((local) => local.id === p.id)
                ? 'Cloud · available on this device'
                : 'Cloud · download on open'}{' '}
              · Edited {new Date(p.updatedAt).toLocaleDateString()}
            </small>
          </div>
          <div className="cloud-project-actions">
            <button
              className="button outline small"
              aria-label={`Open Editor · cloud project ${p.title}`}
              onClick={() =>
                void run(async () => {
                  const local = await latest(p.id);
                  await refresh();
                  open(local.id);
                })
              }
            >
              Open Editor
            </button>
            <ActionMenu
              label={`Cloud project actions for ${p.title}`}
              trigger={<MoreHorizontal size={20} />}
            >
              <button
                role="menuitem"
                className="tiny-button"
                onClick={() =>
                  void run(async () => {
                    const local = await latest(p.id);
                    const title = prompt('Project name', local.title)?.trim();
                    if (title)
                      await saveProject({
                        ...local,
                        title: title.slice(0, 100),
                        updatedAt: new Date().toISOString(),
                      });
                    await refresh();
                  })
                }
              >
                Rename
              </button>
              <button
                role="menuitem"
                className="tiny-button"
                onClick={() =>
                  void run(async () => {
                    const local = await latest(p.id);
                    const copy = await cloneProject(local);
                    if (supportsCloud(copy) && account.projects.length < account.limits.projects)
                      await saveProject({
                        ...copy,
                        cloud: { revision: 0, hash: '', generation: account.generation },
                      });
                    await refresh();
                    open(copy.id);
                  })
                }
              >
                Duplicate
              </button>
              <button
                role="menuitem"
                className="tiny-button"
                onClick={() =>
                  void run(async () => {
                    await safeExport(await latest(p.id));
                  })
                }
              >
                Export Website
              </button>
              <button
                role="menuitem"
                className="tiny-button"
                onClick={() =>
                  void run(async () => {
                    await safeExport(await latest(p.id), true);
                  })
                }
              >
                Download Project Backup
              </button>
              <button
                role="menuitem"
                className="tiny-button"
                onClick={() =>
                  void run(async () => {
                    await latest(p.id);
                    await refresh();
                    sessionStorage.setItem('openfolio-workspace', 'assets');
                    open(p.id);
                  })
                }
              >
                Manage assets
              </button>
              <button
                role="menuitem"
                className="tiny-button danger-text"
                onClick={() => {
                  if (
                    confirm(
                      `Delete cloud project “${p.title}”? Local copies remain on this device.`,
                    )
                  )
                    void run(async () => {
                      await api(
                        `/projects/${p.id}`,
                        {
                          method: 'DELETE',
                          headers: {
                            'x-workspace-generation': account.generation,
                            'x-project-revision': String(p.revision),
                          },
                        },
                        account,
                      );
                      if (await getProject(p.id)) await detachCloud(p.id);
                      await refresh();
                    });
                }}
              >
                Delete cloud copy
              </button>
            </ActionMenu>
          </div>
        </article>
      ))}
    </div>
  );
}
