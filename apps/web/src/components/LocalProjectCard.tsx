import {
  MoreHorizontal,
  ArrowUpRight,
  Download,
  Copy,
  Pencil,
  Trash2,
  HardDrive,
  Cloud,
} from 'lucide-react';
import { type LocalProject } from '../../../../packages/shared/src/schema';
import { cloneProject, saveProject, deleteProject } from '../storage';
import { safeExport } from '../actions';
import { ActionMenu } from './ActionMenu';
import { ProjectThumbnail } from './ProjectThumbnail';
export function LocalProjectCard({
  project: p,
  open,
  run,
  refresh,
}: {
  project: LocalProject;
  open: () => void;
  run: (action: () => Promise<void>) => Promise<void>;
  refresh: () => Promise<void>;
}) {
  return (
    <article className="project-tile">
      <button
        className="project-image"
        aria-label={`Open Editor ${p.title} preview`}
        onClick={open}
      >
        <ProjectThumbnail project={p} />
        <span className="edit-overlay">
          Open Editor <ArrowUpRight size={16} />
        </span>
      </button>
      <div className="project-info">
        <div className="row">
          <h3>{p.title}</h3>
          <ActionMenu
            label={`Project actions for ${p.title}`}
            trigger={<MoreHorizontal size={20} />}
          >
            <button
              role="menuitem"
              aria-label={`Export Website ${p.title}`}
              onClick={() => void run(() => safeExport(p))}
            >
              <Download size={16} />
              Export Website
            </button>
            <button
              role="menuitem"
              aria-label={`Download Project Backup ${p.title}`}
              onClick={() => void run(() => safeExport(p, true))}
            >
              <Download size={16} />
              Download Project Backup
            </button>
            <button
              role="menuitem"
              aria-label={`Rename ${p.title}`}
              onClick={() =>
                void run(async () => {
                  const title = prompt('Project name', p.title)?.trim();
                  if (title) {
                    await saveProject({
                      ...p,
                      title: title.slice(0, 100),
                      updatedAt: new Date().toISOString(),
                    });
                    await refresh();
                  }
                })
              }
            >
              <Pencil size={16} />
              Rename
            </button>
            <button
              role="menuitem"
              aria-label={`Duplicate ${p.title}`}
              onClick={() =>
                void run(async () => {
                  await cloneProject(p);
                  await refresh();
                })
              }
            >
              <Copy size={16} />
              Duplicate
            </button>
            <button
              role="menuitem"
              className="danger-text"
              aria-label={`Delete local project ${p.title}`}
              onClick={() => {
                if (
                  confirm(
                    'Delete this project and its files from this browser? Cloud copies and downloaded backups are separate.',
                  )
                )
                  void run(async () => {
                    await deleteProject(p.id);
                    await refresh();
                  });
              }}
            >
              <Trash2 size={16} />
              Delete local project
            </button>
          </ActionMenu>
        </div>
        <p className="project-storage">
          {p.cloud ? <Cloud size={14} /> : <HardDrive size={14} />}
          {p.cloud ? 'Local copy · cloud account unavailable' : 'Local · this browser'}
          <span>
            Edited{' '}
            {new Date(p.updatedAt).toLocaleDateString(undefined, {
              month: 'short',
              day: 'numeric',
              year: 'numeric',
            })}
          </span>
        </p>
        <button className="button outline small open-editor" onClick={open}>
          Open Editor <ArrowUpRight size={15} />
        </button>
      </div>
    </article>
  );
}
