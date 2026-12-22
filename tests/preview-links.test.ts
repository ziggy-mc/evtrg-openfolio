import { afterEach, describe, expect, it, vi } from 'vitest';
import { openPreviewLink, previewLinkUrl } from '../apps/web/src/preview-links';
import { renderProject } from '../packages/shared/src/render';
import { newProject } from '../packages/shared/src/schema';
import { createComponent } from '../packages/shared/src/components';
import { defaultButtonStyle } from '../packages/shared/src/customization';

afterEach(() => vi.unstubAllGlobals());
describe('local preview link navigation', () => {
  it('allows web/contact destinations and rejects executable or relative destinations', () => {
    for (const href of [
      'https://example.org/path?q=1#section',
      'http://example.org/',
      'mailto:hello@example.org',
      'tel:+15555550123',
    ])
      expect(previewLinkUrl(href)).toBe(href);
    for (const href of [
      'javascript:alert(1)',
      'data:text/html,hello',
      'blob:https://example.org/id',
      'file:///etc/passwd',
      '//example.org',
      'about.html',
      '#section',
      {},
      null,
      'https://example.org/' + 'a'.repeat(4096),
    ])
      expect(previewLinkUrl(href)).toBeUndefined();
  });
  function setup() {
    const open = vi.fn();
    vi.stubGlobal('window', { open });
    vi.stubGlobal('navigator', { userActivation: { isActive: true } });
    const source = {};
    const frame = { contentWindow: source } as HTMLIFrameElement;
    const event = {
      source,
      origin: 'null',
      data: {
        type: 'openfolio-preview-link',
        channel: 'current-preview',
        href: 'https://example.org/',
      },
    } as unknown as MessageEvent;
    return { open, frame, event };
  }
  it('opens an activated link in an isolated new tab', () => {
    const { open, frame, event } = setup();
    openPreviewLink(event, frame, 'current-preview');
    expect(open).toHaveBeenCalledExactlyOnceWith(
      'https://example.org/',
      '_blank',
      'noopener,noreferrer',
    );
  });
  for (const problem of [
    'wrong frame',
    'wrong origin',
    'wrong channel',
    'no gesture',
    'unsafe URL',
  ])
    it(`ignores ${problem}`, () => {
      const { open, frame, event } = setup();
      if (problem === 'wrong frame') Object.assign(event, { source: {} });
      if (problem === 'wrong origin') Object.assign(event, { origin: 'https://example.org' });
      if (problem === 'wrong channel') event.data.channel = 'old-preview';
      if (problem === 'no gesture')
        vi.stubGlobal('navigator', { userActivation: { isActive: false } });
      if (problem === 'unsafe URL') event.data.href = 'javascript:alert(1)';
      openPreviewLink(event, frame, 'current-preview');
      expect(open).not.toHaveBeenCalled();
    });
  it('keeps preview navigation out of exports and preserves their new-tab setting', () => {
    const project = newProject();
    const button = createComponent('button');
    button.url = 'https://example.org/';
    button.style = { ...defaultButtonStyle, newTab: false };
    project.config.sections = [button];
    project.config.footer.visible = false;
    expect(renderProject(project, {}, true).html).toContain('openfolio-preview-link');
    const exported = renderProject(project, {});
    expect(exported.html + exported.js).not.toContain('openfolio-preview-link');
    expect(exported.html).not.toContain('target="_blank"');
  });
});
