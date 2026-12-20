import { useEffect, useState } from 'react';
import { api } from '../cloud';
import { getProject, preference, previewAssets } from '../storage';
import { previewGrantKey, type PreviewGrant } from '../private-preview';
import { renderProject } from '../../../../packages/shared/src/render';
export default function PrivatePreviewPage({ id }: { id: string }) {
  const [html, setHtml] = useState(''),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true,
      version = 0,
      verifiedAt = 0,
      grant: PreviewGrant | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const load = async (authenticate = false, hide = false) => {
      const request = ++version;
      if (hide) {
        setHtml('');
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
        const urls = await previewAssets(project);
        const nonce = document.querySelector<HTMLMetaElement>('meta[name=preview-nonce]')?.content;
        const result = renderProject(project, urls, true, nonce);
        if (active && request === version) {
          setHtml(result.html);
          setError('');
          document.title = `${project.title} — Private preview`;
        }
      } catch (e) {
        if (active && request === version) {
          grant = undefined;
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
      clearInterval(interval);
      accounts?.close();
      projects?.close();
      window.removeEventListener('focus', recheck);
      window.removeEventListener('online', recheck);
      window.removeEventListener('offline', offline);
      window.removeEventListener('project-storage', changed);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [id]);
  return (
    <main className="private-preview-page">
      <nav aria-label="Private preview navigation">
        <a className="button outline small" href="/dashboard">
          Dashboard
        </a>
        <span>Private preview · this account & browser only</span>
        <button className="button outline small" onClick={() => location.reload()}>
          Refresh preview
        </button>
      </nav>
      {html ? (
        <iframe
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
