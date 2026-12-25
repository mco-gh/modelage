const { test, expect } = require('@playwright/test');
const { fakeStudio, openApp, button, sculpt, stage, expectAllDone } = require('./helpers');

test.use({ serviceWorkers: 'allow' });

test('earlier works can be seen and exported without a network', async ({ page, context }) => {
  await fakeStudio(page);
  await openApp(page);
  await sculpt(page, 'An owl');
  await expectAllDone(page);
  await page.evaluate(() => navigator.serviceWorker.ready); // the offline copy is saved
  await page.unrouteAll();
  await context.setOffline(true);
  await page.reload();
  await button(page, 'An owl').click();
  await expectAllDone(page);
  const saving = page.waitForEvent('download');
  await button(page, 'Export as PDF').click();
  expect((await saving).suggestedFilename()).toMatch(/\.pdf$/);

  await sculpt(page, 'A cat');
  await expect(page.getByText('The work couldn\'t be made: couldn\'t reach the service.')).toBeVisible();
});
