import { api, pullProject, type Account } from '../cloud';
import { cloneProject, getProject, saveProject, detachCloud } from '../storage';
import { safeExport } from '../actions';
import { SaveStatus } from './SaveStatus';
export function CloudProjects({
  account,
  run,
  refresh,
  open,
}: {
  account: Account;
  run: (fn: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
  open: (id: string) => void;
}) {
  const latest = (id: string) => pullProject(id, account);
  return (
    <div className="cloud-projects">
      {account.projects.map((p) => (
        <article key={p.id} className="cloud-project">
          <div>
            <strong>{p.title}</strong>
            <small>
              Cloud revision {p.revision} · {new Date(p.updatedAt).toLocaleString()}
            </small>
          </div>
          <div className="cloud-project-actions">
            <button
              className="button outline small"
              onClick={() =>
                void run(async () => {
                  const local = await latest(p.id);
                  await refresh();
                  open(local.id);
                })
              }
            >
              Open project
            </button>
            <button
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
              className="tiny-button"
              onClick={() =>
                void run(async () => {
                  const local = await latest(p.id);
                  const copy = await cloneProject(local);
                  if (account.projects.length < account.limits.projects)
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
              className="tiny-button danger-text"
              onClick={() => {
                if (
                  confirm(`Delete cloud project “${p.title}”? Local copies remain on this device.`)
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
          </div>
          <SaveStatus id={p.id} account={account} />
        </article>
      ))}
    </div>
  );
}
