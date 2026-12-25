const { test, expect } = require('@playwright/test');
const fs = require('fs');
const { STAGES, fakeStudio, openApp, button, sculpt, stage, expectAllDone } = require('./helpers');

test('watch the progression, then take it home as a PDF', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-01-15T12:00:00Z'));
  await fakeStudio(page);
  await openApp(page);
  await sculpt(page, 'A sleeping owl');
  await expectAllDone(page);

  await button(page, 'Play the progression').click();
  const viewer = page.getByRole('dialog');
  for (const [i, title] of STAGES.entries()) { // it moves on by itself
    await expect(viewer.getByRole('heading', { name: `${['I', 'II', 'III', 'IV'][i]}. ${title}` })).toBeVisible();
  }
  await expect(viewer.getByRole('button', { name: 'Next stage' })).toBeDisabled();
  await viewer.getByRole('button', { name: 'Previous stage' }).click();
  await expect(viewer.getByText('Stage 3 of 4')).toBeVisible();
  const picture = page.waitForEvent('download');
  await viewer.getByRole('link', { name: 'Download image' }).click();
  expect((await picture).suggestedFilename()).toBe('modelage-3.png');
  await viewer.getByRole('button', { name: 'Close' }).click();
  await stage(page, 'Structure').getByRole('button').first().click(); // click a stage to see it larger
  await expect(viewer.getByText('Stage 2 of 4')).toBeVisible();
  await viewer.getByRole('button', { name: 'Close' }).click();

  const saving = page.waitForEvent('download');
  await button(page, 'Export as PDF').click();
  const file = await saving;
  expect(file.suggestedFilename()).toBe('modelage-2026-01-15.pdf');
  const pdf = fs.readFileSync(await file.path(), 'latin1');
  expect(pdf.startsWith('%PDF')).toBe(true);
  expect(pdf.match(/\/Subtype \/Image/g).length).toBe(4);
  for (const text of ['A sleeping owl', '15 January 2026', ...STAGES]) expect(pdf).toContain(text);
});
