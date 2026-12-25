const { test, expect } = require('@playwright/test');
const { fakeStudio, openApp, button, stage, sculpt, expectAllDone } = require('./helpers');

test('it starts in French, and the language can change with a work on show', async ({ page }) => {
  await fakeStudio(page);
  await openApp(page, { lang: '' });
  await expect(page.getByRole('heading', { name: 'Les quatre étapes' })).toBeVisible();
  await button(page, 'EN').click();
  await sculpt(page, 'An owl');
  await expectAllDone(page);
  await button(page, 'DE').click();
  await expect(stage(page, 'Grundmasse').getByRole('img')).toBeVisible();
  await page.reload();
  await expect(button(page, 'Einstellungen')).toBeVisible();
});
