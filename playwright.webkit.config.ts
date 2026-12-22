import { defineConfig, devices } from '@playwright/test';
import base from './playwright.config';

// Optional Safari-engine regression checks; the default suite needs Chromium only.
export default defineConfig({
  ...base,
  testMatch: ['**/action-menu.spec.ts', '**/cloud-resume.spec.ts', '**/asset-storage.spec.ts'],
  use: {
    ...base.use,
    ...devices['iPhone 13'],
    launchOptions: {},
  },
  projects: [{ name: 'webkit-mobile', use: { browserName: 'webkit' } }],
});
