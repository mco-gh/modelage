const { test, expect } = require('@playwright/test');
const { PICTURES, fakeStudio, openApp, button, sculpt, expectAllDone } = require('./helpers');

test('describe a sculpture, and see the four stages of its making', async ({ page }) => {
  const asked = await fakeStudio(page);
  await openApp(page);
  await button(page, 'Sculpt').click();
  await expect(page.getByText('Describe your sculpture first.')).toBeVisible();
  await button(page, 'A sleeping owl').click(); // one of the ideas
  await expect(page.getByLabel('Your sculpture')).toHaveValue('A sleeping owl');
  await page.locator('label').filter({ hasText: 'Terracotta' }).click();
  await sculpt(page, 'A sleeping owl on a branch');
  await expect(page.getByText('Done. Click a stage to see it larger.')).toBeVisible();
  await expectAllDone(page);

  // The finished work comes first; the others are made from it.
  expect(asked.map((a) => a.stage)[0]).toBe(4);
  expect(asked.map((a) => a.stage).sort()).toEqual([1, 2, 3, 4]);
  expect(asked[0].body).toMatch(/warm terracotta clay of A sleeping owl on a branch/);
  expect(asked[0].edit).toBe(false);
  const finished = Buffer.from(PICTURES[3], 'base64').toString('latin1');
  for (const { edit, body } of asked.slice(1)) {
    expect(edit).toBe(true);
    expect(body.includes(finished)).toBe(true);
  }
});
