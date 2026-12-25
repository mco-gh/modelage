const { test, expect } = require('@playwright/test');
const { fakeStudio, openApp, button, sculpt, expectAllDone } = require('./helpers');

test('it asks for an API key, and uses the engine you choose', async ({ page }) => {
  const asked = await fakeStudio(page);
  await openApp(page, { key: '' });
  await sculpt(page, 'A cat');
  const settings = page.getByRole('dialog', { name: 'Settings' });
  await expect(settings.getByText('To sculpt, Modelage needs an API key.')).toBeVisible();
  await settings.getByLabel('OpenAI API key').fill('sk-mine');
  await settings.getByRole('button', { name: 'Done' }).click();
  await button(page, 'Sculpt').click();
  await expectAllDone(page);
  expect(asked.every((a) => a.key === 'Bearer sk-mine' && !a.google)).toBe(true);

  await button(page, 'Settings').click();
  await settings.locator('label').filter({ hasText: 'Google · Gemini' }).click();
  await settings.getByLabel('Gemini API key').fill('AIza-mine');
  await settings.locator('label').filter({ hasText: 'High definition' }).click();
  await settings.getByRole('button', { name: 'Done' }).click();
  await page.reload(); // the choice is kept
  await sculpt(page, 'A dog');
  await expect(page.getByText('Done. Click a stage to see it larger.')).toBeVisible();
  expect(asked.length).toBe(8);
  expect(asked.slice(4).every((a) => a.key === 'AIza-mine' && a.google && a.body.includes('"2K"'))).toBe(true);
});
