const { test, expect } = require('@playwright/test');
const { fakeStudio, openApp, button, sculpt, expectAllDone } = require('./helpers');

test('earlier works are kept, to reopen or delete', async ({ page }) => {
  const asked = await fakeStudio(page);
  await openApp(page);
  await expect(page.getByRole('heading', { name: 'Your recent works' })).toBeHidden();
  for (const subject of ['An owl', 'A horse']) {
    await sculpt(page, subject);
    await expect(button(page, subject)).toBeVisible();
  }
  await page.reload();
  await button(page, 'An owl').click();
  await expectAllDone(page);
  await expect(page.getByLabel('Your sculpture')).toHaveValue('An owl');
  expect(asked.length).toBe(8); // nothing was made again

  const works = page.getByRole('region', { name: 'Your recent works' }).getByRole('listitem');
  await works.filter({ hasText: 'A horse' }).getByRole('button', { name: 'Delete' }).click();
  await expect(works).toHaveCount(1);
  await page.reload();
  await expect(works).toHaveText(['An owl']);
});
