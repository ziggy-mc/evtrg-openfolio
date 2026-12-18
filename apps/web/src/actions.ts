import { type LocalProject } from '../../../packages/shared/src/schema';
export function readableBytes(n: number) {
  return `${(n / 1048576).toFixed(1)} MB`;
}
export async function safeExport(p: LocalProject) {
  const { showExportDialog } = await import('./components/ExportDialog');
  await showExportDialog(p);
}
