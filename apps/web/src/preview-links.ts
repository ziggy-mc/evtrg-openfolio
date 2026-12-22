export function previewLinkUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 4096) return;
  try {
    const url = new URL(value);
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(url.protocol)) return url.href;
  } catch {
    // Relative page and section links are handled within the preview itself.
  }
}

export function openPreviewLink(
  event: MessageEvent,
  frame: HTMLIFrameElement | null,
  channel: string,
) {
  if (
    !frame?.contentWindow ||
    event.source !== frame.contentWindow ||
    event.origin !== 'null' ||
    event.data?.channel !== channel ||
    event.data?.type !== 'openfolio-preview-link' ||
    (navigator.userActivation && !navigator.userActivation.isActive)
  )
    return;
  const href = previewLinkUrl(event.data.href);
  if (href) window.open(href, '_blank', 'noopener,noreferrer');
}
