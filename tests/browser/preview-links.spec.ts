import { test, expect, type Page, type Locator } from '@playwright/test';
import { cloudFixture } from './cloud-fixture';
import { selectCategory } from './ux-helpers';

test.use({
  trace: 'off',
  hasTouch: true,
  launchOptions: {
    executablePath: process.env.CHROMIUM_PATH,
    args: ['--no-sandbox'],
    ignoreDefaultArgs: ['--disable-popup-blocking'],
  },
});
let fixture: Awaited<ReturnType<typeof cloudFixture>>;
test.beforeAll(async () => {
  fixture = await cloudFixture(3430);
});
test.afterAll(async () => {
  await fixture?.close();
});

async function activate(
  page: Page,
  iframe: Locator,
  selector: string,
  touch: boolean,
  button: 'left' | 'middle' = 'left',
) {
  // Map a real click/tap through the canvas transform; locator.click does not
  // consistently account for CSS-scaled iframe coordinates in Chromium.
  const frame = await (await iframe.elementHandle())!.contentFrame();
  await frame!.locator(selector).scrollIntoViewIfNeeded();
  const box = (await iframe.boundingBox())!;
  const point = await frame!.locator(selector).evaluate((node) => {
    const rect = node.getBoundingClientRect();
    return {
      x: (rect.x + rect.width / 2) / innerWidth,
      y: (rect.y + rect.height / 2) / innerHeight,
    };
  });
  const x = box.x + point.x * box.width,
    y = box.y + point.y * box.height;
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y, { button });
}
async function projectAction(page: Page, name: string) {
  const menu = page.locator('.project-actions-menu > summary');
  if (await menu.isVisible()) {
    await menu.click();
    await page.getByRole('menuitem', { name, exact: true }).click();
  } else await page.getByRole('button', { name, exact: true }).click();
}
for (const type of ['Portfolio', 'Showcase', 'From Scratch'])
  for (const width of [1440, 390]) {
    test(`${type} preview links open new tabs in the builder and private preview at ${width}px`, async ({
      page,
      context,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await context.addCookies([await fixture.session(`preview-links-${type}-${width}`)]);
      const destination = `https://preview-link.example.test/${type.toLowerCase().replace(/ /g, '-')}`;
      const requests: Record<string, string>[] = [];
      await context.route('https://preview-link.example.test/**', async (route) => {
        if (route.request().isNavigationRequest()) requests.push(route.request().headers());
        await route.fulfill({
          contentType: 'text/html',
          body: '<title>Link destination</title><h1>Opened destination</h1>',
        });
      });
      await page.goto(`${fixture.origin}/signin`);
      await page.locator('.dashboard').waitFor();
      await page.getByRole('button', { name: 'Create a website', exact: true }).click();
      const creation = page.locator('.project-creation-dialog');
      await creation.getByRole('radio', { name: new RegExp('^' + type) }).check();
      await creation.getByRole('button', { name: 'Create project', exact: true }).click();
      await expect(creation).toBeHidden();
      if (type !== 'Portfolio') {
        await selectCategory(page, 'Pages');
        await page.getByLabel('New page name', { exact: true }).fill('Resources');
        await page.getByRole('button', { name: 'Add page', exact: true }).click();
        await expect(page.getByLabel('Page name', { exact: true })).toHaveValue('Resources');
      }
      await selectCategory(page, 'Components');
      await page.getByRole('button', { name: 'Add component', exact: true }).click();
      await page.getByLabel('Search components', { exact: true }).fill('Button');
      await page
        .locator('.component-options')
        .getByRole('button', { name: /^Link button / })
        .click();
      await page.getByLabel('Component heading', { exact: true }).fill('Open destination');
      await page.getByLabel('Component destination URL', { exact: true }).fill(destination);
      const inspector = page.locator('.component-inspector');
      await inspector.getByText('Button appearance', { exact: true }).click();
      await inspector.getByText('Button style & behavior', { exact: true }).click();
      const newTab = inspector.getByLabel('Open in a new tab', { exact: true });
      await newTab.uncheck(); // Local preview must stay in its tab regardless of export settings.
      const tabs = page.getByRole('group', { name: 'Editor view' });
      if (await tabs.isVisible())
        await tabs.getByRole('button', { name: 'Preview', exact: true }).click();
      const builder = page.locator('iframe[title="Your website live preview"]');
      await expect(
        page.frameLocator('iframe[title="Your website live preview"]').locator('html'),
      ).not.toHaveClass(/editor-interactive/);
      const original = page.url();
      const opened = context.waitForEvent('page');
      await activate(page, builder, 'a[aria-label="Open destination"]', width === 390);
      const external = await opened;
      await expect(external).toHaveURL(destination);
      await expect(external.getByRole('heading', { name: 'Opened destination' })).toBeVisible();
      expect(await external.evaluate(() => window.opener)).toBeNull();
      expect(page.url()).toBe(original);
      await expect(builder).toHaveAttribute('sandbox', 'allow-scripts');
      await external.close();
      if (type === 'Portfolio' && width === 1440) {
        const link = page
          .frameLocator('iframe[title="Your website live preview"]')
          .getByRole('link', { name: 'Open destination', exact: true });
        const keyboardOpened = context.waitForEvent('page');
        await link.focus();
        await link.press('Enter');
        const keyboardTab = await keyboardOpened;
        await expect(keyboardTab).toHaveURL(destination);
        expect(await keyboardTab.evaluate(() => window.opener)).toBeNull();
        await keyboardTab.close();
        const middleOpened = context.waitForEvent('page');
        await activate(page, builder, 'a[aria-label="Open destination"]', false, 'middle');
        const middleTab = await middleOpened;
        await expect(middleTab).toHaveURL(destination);
        expect(await middleTab.evaluate(() => window.opener)).toBeNull();
        await middleTab.close();
      }
      await projectAction(page, 'Open private preview');
      await page.getByRole('button', { name: 'Allow local preview', exact: true }).click();
      const privateOpened = context.waitForEvent('page');
      await page.getByRole('link', { name: 'Open preview in new tab' }).click();
      const preview = await privateOpened;
      const privateFrame = preview.locator('iframe[title="Your private website preview"]');
      await expect(privateFrame).toBeVisible();
      if (type !== 'Portfolio')
        await preview
          .getByLabel('Private preview page', { exact: true })
          .selectOption({ label: 'Resources' });
      const privateUrl = preview.url();
      const linked = context.waitForEvent('page');
      await activate(preview, privateFrame, 'a[aria-label="Open destination"]', width === 390);
      const privateExternal = await linked;
      await expect(privateExternal).toHaveURL(destination);
      expect(await privateExternal.evaluate(() => window.opener)).toBeNull();
      expect(preview.url()).toBe(privateUrl);
      await expect(privateFrame).toHaveAttribute('sandbox', 'allow-scripts');
      expect(requests).toHaveLength(type === 'Portfolio' && width === 1440 ? 4 : 2);
      for (const headers of requests) expect(headers.referer).toBeUndefined();
      await privateExternal.close();
      await preview.close();
    });
  }
