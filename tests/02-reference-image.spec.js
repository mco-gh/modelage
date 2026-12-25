const { test, expect } = require('@playwright/test');
const { picture, fakeStudio, openApp, button, expectAllDone } = require('./helpers');

test('start from a picture instead of a description', async ({ page }) => {
  const asked = await fakeStudio(page);
  await openApp(page);
  await page.getByRole('tab', { name: 'Reference image' }).click();
  await button(page, 'Sculpt').click();
  await expect(page.getByText('Add a reference image first.')).toBeVisible();
  const photo = { name: 'cat.png', mimeType: 'image/png', buffer: picture(10, 20, 200) };
  const choosing = page.waitForEvent('filechooser');
  await page.getByText('Drop an image here').click();
  await (await choosing).setFiles(photo);
  await button(page, 'Remove image').click(); // changed my mind
  await expect(page.getByText('Drop an image here')).toBeVisible();
  await page.locator('input[type="file"]').setInputFiles(photo);
  await expect(button(page, 'Remove image')).toBeVisible();
  await page.getByLabel('Notes (optional)').fill('as a bust');
  await button(page, 'Sculpt').click();
  await expectAllDone(page);
  expect(asked[0].edit).toBe(true); // the picture went along
  expect(asked[0].body).toContain('based on this reference image');
  expect(asked[0].body).toContain('as a bust');
});
