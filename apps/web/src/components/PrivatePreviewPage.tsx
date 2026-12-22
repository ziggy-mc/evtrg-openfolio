import type { SitePage } from '../../../../packages/shared/src/schema';
import { useEffect, useState, useRef } from 'react';
import { api } from '../cloud';
import { getProject, preference, loadPreviewAssets, type PreviewAssetCache } from '../storage';
import { previewGrantKey, type PreviewGrant } from '../private-preview';
import { renderProject } from '../../../../packages/shared/src/render';
import { openPreviewLink } from '../preview-links';
export default function PrivatePreviewPage({ id }: { id: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const channel = useRef(crypto.randomUUID()).current;
  const [anchor, setAnchor] = useState('');
  const [pageId, setPageId] = useState<string>();
  const [pages, setPages] = useState<SitePage[]>([]);
  useEffect(() => {
    const navigate = (event: MessageEvent) => {
      if (
        event.source !== frame.current?.contentWindow ||
        event.origin !== 'null' ||
        event.data?.channel !== channel
      )
        return;
      if (event.data.type === 'openfolio-preview-link') {
        openPreviewLink(event, frame.current, channel);
        return;
      }
      if (event.data.type !== 'openfolio-preview-page') return;
      const page = pages.find(
        (p) => p.id === event.data.pageId || `${p.slug}.html` === event.data.filename,
      );
      if (page) {
        setPageId(page.id);
        setAnchor(
          typeof event.data.anchor === 'string' && event.data.anchor.length < 100
            ? event.data.anchor
            : '',
        );
      }
    };
    window.addEventListener('message', navigate);
    return () => window.removeEventListener('message', navigate);
  }, [pages, channel]);
  const [html, setHtml] = useState(''),
    [error, setError] = useState(''),
    [unreadableMedia, setUnreadableMedia] = useState<string[]>([]);
  useEffect(() => {
    let active = true,
      version = 0,
      verifiedAt = 0,
      grant: PreviewGrant | undefined;
    let timer: ReturnType<typeof setTimeout>;
    let mediaRetry: ReturnType<typeof setTimeout>,
      mediaController: AbortController | undefined,
      attempts = 0;
    const mediaCache: PreviewAssetCache = new Map();
    const load = async (authenticate = false, hide = false) => {
      const request = ++version;
      clearTimeout(mediaRetry);
      mediaController?.abort();
      const controller = new AbortController();
      mediaController = controller;
      if (hide) {
        setHtml('');
        setUnreadableMedia([]);
        grant = undefined;
      }
      try {
        if (
          authenticate ||
          !grant ||
          Date.now() - verifiedAt >= 15000 ||
          Date.parse(grant.expiresAt) <= Date.now()
        ) {
          const next = await api<PreviewGrant>(`/previews/${id}`);
          if (!active || request !== version) return;
          grant = next;
          verifiedAt = Date.now();
        }
        const permission = await preference<{ projectId: string } | undefined>(
          previewGrantKey(id),
          undefined,
        );
        if (!permission || permission.projectId !== grant.projectId)
          throw new Error(
            'This browser has not allowed this private preview. Open the project in the builder and allow a preview here.',
          );
        const project = await getProject(grant.projectId);
        if (!project) throw new Error('The local project is unavailable in this browser.');
        const media = await loadPreviewAssets(project, {
          signal: controller.signal,
          cache: mediaCache,
        });
        const nonce = document.querySelector<HTMLMetaElement>('meta[name=preview-nonce]')?.content;
        const result = renderProject(
          project,
          media.urls,
          true,
          nonce,
          undefined,
          pageId,
          anchor,
          channel,
        );
        if (active && request === version) {
          setHtml(result.html);
          setPages(project.config.pages || []);
          setError('');
          setUnreadableMedia(media.unreadable.map((meta) => meta.name));
          document.title = `${project.title} — Private preview`;
          if (media.unreadable.length)
            mediaRetry = setTimeout(
              () => void load(),
              Math.min(4000, 250 * 2 ** Math.min(attempts++, 4)),
            );
          else attempts = 0;
        }
      } catch (e) {
        if (active && request === version) {
          grant = undefined;
          mediaCache.clear();
          setUnreadableMedia([]);
          setHtml('');
          setError(e instanceof Error ? e.message : 'Private preview unavailable.');
          document.title = 'Private preview unavailable';
        }
      }
    };
    const recheck = () => {
      void load(true, true);
    };
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => void load(), 300);
    };
    const visibility = () => {
      if (!document.hidden) recheck();
    };
    const offline = () => {
      ++version;
      grant = undefined;
      mediaController?.abort();
      clearTimeout(mediaRetry);
      mediaCache.clear();
      setUnreadableMedia([]);
      setHtml('');
      setError('Reconnect to verify your account before viewing this private preview.');
    };
    const accounts =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel('openfolio-account')
        : undefined;
    const projects =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel('openfolio-local-projects')
        : undefined;
    if (accounts) accounts.onmessage = recheck;
    if (projects) projects.onmessage = changed;
    window.addEventListener('focus', recheck);
    window.addEventListener('online', recheck);
    window.addEventListener('offline', offline);
    window.addEventListener('project-storage', changed);
    document.addEventListener('visibilitychange', visibility);
    const interval = setInterval(() => void load(true), 15000);
    void load(true);
    return () => {
      active = false;
      ++version;
      clearTimeout(timer);
      clearTimeout(mediaRetry);
      mediaController?.abort();
      clearInterval(interval);
      accounts?.close();
      projects?.close();
      window.removeEventListener('focus', recheck);
      window.removeEventListener('online', recheck);
      window.removeEventListener('offline', offline);
      window.removeEventListener('project-storage', changed);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [id, pageId, anchor, channel]);
  return (
    <main className="private-preview-page">
      <nav aria-label="Private preview navigation">
        <a className="button outline small" href="/dashboard">
          Dashboard
        </a>
        {pages.length > 0 && (
          <label>
            Page{' '}
            <select
              aria-label="Private preview page"
              value={pageId || pages.find((p) => p.slug === 'index')?.id}
              onChange={(e) => setPageId(e.target.value)}
            >
              {pages.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <span>Private preview · this account & browser only</span>
        <button className="button outline small" onClick={() => location.reload()}>
          Refresh preview
        </button>
      </nav>
      {!!unreadableMedia.length && (
        <p role="status" className="inline-notice">
          Reading local media; retrying automatically: {unreadableMedia.join(', ')}.
        </p>
      )}
      {html ? (
        <iframe
          ref={frame}
          title="Your private website preview"
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          srcDoc={html}
        />
      ) : (
        <section className="document" role={error ? 'alert' : 'status'}>
          <h1>{error ? 'Private preview unavailable' : 'Verifying private preview…'}</h1>
          <p>{error || 'Checking your account and this browser’s permission.'}</p>
          {error && (
            <a href="/signin" className="button dark">
              Sign in
            </a>
          )}
        </section>
      )}
    </main>
  );
}
