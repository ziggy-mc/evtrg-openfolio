import { useEffect, useRef, useState } from 'react';
import { renderProject } from '../../../../packages/shared/src/render';
import { projectSchema, type LocalProject } from '../../../../packages/shared/src/schema';
import { assetReferences } from '../../../../packages/shared/src/assets';
import { api, type Account } from '../cloud';
import { loadPreviewAssets, fingerprint, blobDataUrl, type PreviewAssetCache } from '../storage';
export function ProjectThumbnail({ project }: { project: LocalProject }) {
  const root = useRef<HTMLDivElement>(null),
    cache = useRef<PreviewAssetCache>(new Map());
  const [html, setHtml] = useState(''),
    [width, setWidth] = useState(320);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      try {
        const media = await loadPreviewAssets(project, {
          signal: controller.signal,
          cache: cache.current,
        });
        if (controller.signal.aborted) return;
        setHtml(renderProject(project, media.urls, true).html);
        if (media.unreadable.length) timer = setTimeout(() => void read(), 1000);
      } catch {
        /* Keep the named placeholder when local media is unavailable. */
      }
    };
    void read();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [project.id, project.localHash, project.updatedAt]);
  useEffect(() => {
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  return (
    <div className="project-thumbnail" ref={root} aria-hidden="true">
      {html ? (
        <iframe
          title={`${project.title} saved preview`}
          tabIndex={-1}
          sandbox=""
          referrerPolicy="no-referrer"
          srcDoc={html}
          style={{ width: 1000, height: 700, transform: `scale(${width / 1000})` }}
        />
      ) : (
        <span>{project.config.profile.name}</span>
      )}
    </div>
  );
}

export function RemoteProjectThumbnail({
  id,
  account,
  revision,
}: {
  id: string;
  account: Account;
  revision: number;
}) {
  const [html, setHtml] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(320);
  useEffect(() => {
    const observer = new ResizeObserver((entries) => setWidth(entries[0].contentRect.width));
    if (root.current) observer.observe(root.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let started = false;
    const load = async () => {
      if (started) return;
      started = true;
      try {
        const data = await api<{
          document: LocalProject;
          assets: Account['assets'];
        }>(`/projects/${id}`, { signal: controller.signal }, account);
        const project = projectSchema.parse(data.document),
          urls: Record<string, string> = {};
        await Promise.all(
          project.assets
            .filter((m) => assetReferences(project, m.id).length)
            .map(async (meta) => {
              const remote = data.assets.find(
                (a) => a.id === meta.id && a.ready && (!meta.hash || meta.hash === a.hash),
              );
              if (!remote) return;
              try {
                const response = await fetch(`/api/assets/${meta.id}`, {
                  signal: controller.signal,
                  credentials: 'same-origin',
                  headers: {
                    'x-workspace-generation': account.generation,
                    'x-openfolio-thumbnail': '1',
                  },
                });
                if (!response.ok) return;
                const blob = await response.blob();
                if (blob.size !== remote.size || (await fingerprint(blob)) !== remote.hash) return;
                urls[meta.id] = await blobDataUrl(blob, controller.signal);
              } catch {
                /* A missing thumbnail file stays an honest placeholder. */
              }
            }),
        );
        if (!controller.signal.aborted) setHtml(renderProject(project, urls, true).html);
      } catch {
        /* A cloud preview never blocks opening the project. */
      }
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) void load();
      },
      { rootMargin: '100px' },
    );
    if (root.current) observer.observe(root.current);
    return () => {
      controller.abort();
      observer.disconnect();
    };
  }, [id, account.generation, revision]);
  return (
    <div className="project-thumbnail remote-thumbnail" ref={root} aria-hidden="true">
      {html ? (
        <iframe
          title="Saved cloud preview"
          tabIndex={-1}
          sandbox=""
          referrerPolicy="no-referrer"
          srcDoc={html}
          style={{ width: 1000, height: 700, transform: `scale(${width / 1000})` }}
        />
      ) : (
        <span>Cloud project</span>
      )}
    </div>
  );
}
