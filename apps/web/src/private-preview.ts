import { api, type Account, CloudError } from './cloud';
import { preference, setPreference, getProject } from './storage';
export type PreviewGrant = { id: string; projectId: string; expiresAt: string };
export const previewGrantKey = (id: string) => `private-preview-grant:${id}`;
export const previewProjectKey = (id: string) => `private-preview-project:${id}`;
export function announceAccountChange() {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel('openfolio-account');
  channel.postMessage('changed');
  channel.close();
}
export async function allowPrivatePreview(projectId: string): Promise<PreviewGrant> {
  const account = await api<Account>('/me');
  const project = await getProject(projectId);
  if (!project) throw new Error('This project is no longer saved in this browser.');
  if (project.cloud && project.cloud.generation !== account.generation)
    throw new CloudError(
      'WRONG_PREVIEW_ACCOUNT',
      'Sign in to this project’s cloud account before allowing a private preview. Local copies remain safe.',
      403,
    );
  const previous = await preference<string | undefined>(previewProjectKey(projectId), undefined);
  const grant = await api<PreviewGrant>(
    '/previews',
    {
      method: 'POST',
      body: JSON.stringify({ projectId, previewId: previous }),
    },
    account,
  );
  await setPreference(previewGrantKey(grant.id), { projectId });
  await setPreference(previewProjectKey(projectId), grant.id);
  return grant;
}
export async function revokePrivatePreview(grant: PreviewGrant) {
  const account = await api<Account>('/me');
  await api(`/previews/${grant.id}`, { method: 'DELETE' }, account);
  await setPreference(previewGrantKey(grant.id), undefined);
  await setPreference(previewProjectKey(grant.projectId), undefined);
  announceAccountChange();
}
