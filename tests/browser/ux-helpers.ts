import { type Page, type Locator } from '@playwright/test';
export async function selectCategory(page: Page, requested: string) {
  await page.locator('.studio').waitFor({ state: 'visible' });
  const name = requested === 'Advanced code' ? 'Source code' : requested;
  const nav = page.getByRole('navigation', { name: 'Editor categories' });
  if (!(await nav.isVisible()))
    await page.getByRole('button', { name: 'Categories', exact: true }).click();
  const target = nav.getByRole('button', { name, exact: true, includeHidden: true });
  if (!(await target.isVisible()))
    await target
      .locator('xpath=ancestor::details[contains(@class,"navigation-group")]')
      .locator(':scope > summary')
      .click();
  await target.click();
}
export async function createGuest(page: Page, url = '/') {
  const destination = url === '/' ? '/signin' : new URL('/signin', url).toString();
  await page.goto(destination);
  // A remembered guest can briefly see the sign-in options before the route
  // effect redirects. Do not chase a button that is about to be removed.
  const remembered = await page.evaluate(() => localStorage.getItem('openfolio-guest') === 'true');
  if (remembered) await page.locator('.dashboard').waitFor();
  else {
    await page.locator('.signin-options,.dashboard').first().waitFor();
    if (await page.locator('.signin-options').isVisible())
      await page.getByRole('button', { name: 'Continue as Guest', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Create a website', exact: true }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Create project', exact: true })
    .click();
  await selectCategory(page, 'Profile');
}
export async function reveal(locator: Locator) {
  const details = locator.locator('xpath=ancestor::details');
  for (const detail of await details.all())
    if ((await detail.getAttribute('open')) === null)
      await detail.locator(':scope > summary').click();
  return locator;
}
export async function openProjectMenu(page: Page) {
  await page.locator('.project-tile .action-menu').first().locator('summary').click();
}
