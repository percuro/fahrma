import { expect, test } from '@playwright/test';
import { confirmDialog, createGroupWithCar, joinByInvite, sheet, today } from './helpers';

const inDays = (iso: string, days: number) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
const german = (iso: string) => iso.split('-').reverse().join('.');

test('the inspection: anybody enters it, the overview names it when it is near, done moves it by a year', async ({ browser, page, request }) => {
  const { group, car } = await createGroupWithCar(request);
  const due = inDays(await today(request), 20);
  const sam = await joinByInvite(browser, request, group.id, 'Sam');
  await sam.page.goto(`/g/${group.id}/group?open=car-${car.id}`);
  await sheet(sam.page).getByRole('button', { name: /^Termin eintragen/ }).click();
  await sheet(sam.page).getByRole('button', { name: 'Speichern' }).click();
  await expect(sheet(sam.page).getByRole('alert')).toContainText('Trag ein Datum oder einen km-Stand ein.');
  await sheet(sam.page).getByLabel('Fällig am').fill(due);
  await expect(sheet(sam.page).getByText('Danach jedes Jahr')).toBeVisible();
  await sheet(sam.page).getByRole('button', { name: 'Speichern' }).click();
  await expect(sheet(sam.page).getByRole('button', { name: /^Pickerl\/HU/ })).toContainText(`bis ${german(due)}`);
  await sam.context.close();

  await page.goto(`/g/${group.id}`);
  await page.getByRole('link', { name: /^Pickerl\/HU/ }).click();
  await expect(sheet(page)).toContainText('Danach jedes Jahr');
  await sheet(page).getByRole('button', { name: 'Erledigt' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Erledigt, das nächste Mal bis' })).toBeVisible();
  // Next year's says nothing on the overview
  await page.goto(`/g/${group.id}`);
  await expect(page.getByRole('link', { name: /^Dein Stand/ })).toBeVisible();
  await expect(page.getByRole('link', { name: /^Pickerl\/HU/ })).toHaveCount(0);
});

test('something else by the odometer, changed and deleted', async ({ page, request }) => {
  const { group, car } = await createGroupWithCar(request);
  await page.goto(`/g/${group.id}/group?open=car-${car.id}-date`);
  await sheet(page).getByRole('combobox', { name: 'Was steht an?' }).selectOption({ label: 'Anderes' });
  await sheet(page).getByLabel('Bezeichnung').fill('Zahnriemen');
  await sheet(page).getByLabel('Oder bei km-Stand').fill('9900');
  await sheet(page).getByRole('button', { name: 'Speichern' }).click();
  await sheet(page).getByRole('button', { name: /^Zahnriemen/ }).click();
  await expect(sheet(page)).toContainText('bei 9.900 km');
  await sheet(page).getByRole('button', { name: 'Ändern' }).click();
  await sheet(page).getByLabel('Oder bei km-Stand').fill('60000');
  await sheet(page).getByRole('button', { name: 'Speichern' }).click();
  await sheet(page).getByRole('button', { name: /^Zahnriemen.*bei 60\.000 km/ }).click();
  await sheet(page).getByRole('button', { name: 'Löschen' }).click();
  await confirmDialog(page, 'Löschen');
  await expect(sheet(page).getByRole('button', { name: /^Zahnriemen/ })).toHaveCount(0);
});
