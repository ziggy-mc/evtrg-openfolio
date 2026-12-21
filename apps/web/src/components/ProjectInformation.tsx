import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import type { LocalProject } from '../../../../packages/shared/src/schema';
import { projectType, typeLabels } from '../../../../packages/shared/src/projects';
import type { Account } from '../cloud';
import { SaveStatus } from './SaveStatus';

export function ProjectInformation({
  project,
  account,
  local,
  close,
}: {
  project: LocalProject;
  account?: Account;
  local: string;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="export-dialog project-information"
      aria-labelledby="project-information-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="row">
        <h2 id="project-information-title">Project information</h2>
        <button className="icon-button" aria-label="Close project information" onClick={close}>
          <X size={20} />
        </button>
      </div>
      <p>
        {project.title} · {typeLabels[projectType(project)]}
      </p>
      <SaveStatus id={project.id} account={account} local={local} expanded />
    </dialog>
  );
}
