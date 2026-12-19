import { flushProject } from './flush';
import { getProject } from './storage';
import { type LocalProject } from '../../../packages/shared/src/schema';
export function readableBytes(n: number) {
  return `${(n / 1048576).toFixed(1)} MB`;
}
export async function safeExport(p: LocalProject, backup = false) {
  const { showExportDialog } = await import('./components/ExportDialog');
  await flushProject();
  if (p.cloud && navigator.onLine) {
    const { api, hydrateAssets } = await import('./cloud');
    try {
      const account = await api<import('./cloud').Account>('/me');
      await hydrateAssets((await getProject(p.id)) || p, account);
    } catch {
      // The dialog lists any unavailable files and requires explicit acknowledgement.
    }
  }
  await showExportDialog((await getProject(p.id)) || p, backup);
}
