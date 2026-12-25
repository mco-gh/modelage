const { test, expect } = require('@playwright/test');
const { fakeStudio, openApp, button, sculpt, stage, expectAllDone } = require('./helpers');

test('a stage that failed can be tried again by itself', async ({ page }) => {
  let broken = true;
  const asked = await fakeStudio(page, (n) => (n === 2 && broken ? { status: 500 } : null));
  await openApp(page);
  await sculpt(page, 'A cat');
  await expect(page.getByText('Some stages failed. You can try them again.')).toBeVisible();
  await expect(stage(page, 'Structure').getByText('Failed')).toBeVisible();
  broken = false;
  await stage(page, 'Structure').getByRole('button', { name: 'Try again' }).click();
  await expectAllDone(page);
  expect(asked.length).toBe(5); // only that stage was made again
  expect(asked.at(-1).stage).toBe(2);
});

test('when nothing could be made, it says why', async ({ page }) => {
  await fakeStudio(page, () => ({ status: 401 }));
  await openApp(page);
  await sculpt(page, 'A cat');
  await expect(page.getByText('The work couldn\'t be made: the API key was refused. Check it in Settings.')).toBeVisible();
  await expect(button(page, 'Export as PDF')).toBeHidden();
  await expect(button(page, 'Sculpt')).toBeEnabled();
});
