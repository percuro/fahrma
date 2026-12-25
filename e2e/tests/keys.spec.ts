import { expect, request as newRequest, test } from '@playwright/test';
import { axeViolations, confirmDialog, createGroupWithCar, openSetting, today, uniqueName } from './helpers';

function tomorrow(iso: string): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

test('a key for another app reads the car of today and tomorrow and the own balance, nothing after it is revoked', async ({ page, request, baseURL }) => {
  const { group, car, me } = await createGroupWithCar(request);
  const day = tomorrow(await today(request));
  const reserved = await request.post(`/api/v1/groups/${group.id}/reservations`, {
    data: { car_id: car.id, user_id: me, starts_at: `${day}T08:00`, ends_at: `${day}T09:30` },
  });
  expect(reserved.status(), await reserved.text()).toBe(201);
  const label = uniqueName('Startseite');

  await page.goto('/profile');
  const section = await openSetting(page, /^Schlüssel für andere Apps/);
  await section.getByRole('button', { name: 'Neuen Schlüssel erstellen' }).click();
  await section.getByLabel('Wofür?').fill(label);
  if (await section.getByLabel('Gruppe').count()) await section.getByLabel('Gruppe').selectOption({ label: group.name });
  await section.getByRole('button', { name: 'Schlüssel erstellen' }).click();
  const field = section.getByLabel('Der neue Schlüssel');
  await expect(field).toHaveValue(/^ak_/);
  expect(await axeViolations(page, 'profile with a new key')).toEqual([]);
  const key = await field.inputValue();

  // Another app: no cookie, no CSRF header
  const otherApp = await newRequest.newContext({ baseURL, storageState: { cookies: [], origins: [] }, extraHTTPHeaders: {} });
  const auth = { Authorization: `Bearer ${key}` };
  const answer = await otherApp.get(`/api/v1/groups/${group.id}/today`, { headers: auth });
  expect(answer.status()).toBe(200);
  expect(await answer.json()).toMatchObject({
    reservations: [{ car: 'Testauto', starts_at: `${day}T08:00:00`, ends_at: `${day}T09:30:00`, mine: true }],
    open_trips: [],
    balance: { cents: 0, currency: 'EUR' },
  });
  expect((await otherApp.get(`/api/v1/groups/${group.id}/trips`, { headers: auth })).status()).toBe(403);

  await section.getByRole('button', { name: 'Fertig' }).click();
  await expect(field).toHaveCount(0);
  // The list learns of the use when it is loaded again
  await page.reload();
  const row = section.getByRole('listitem').filter({ hasText: label });
  await expect(row).toContainText('zuletzt benutzt am');
  await row.getByRole('button', { name: 'Widerrufen' }).click();
  await confirmDialog(page, 'Widerrufen');
  await expect(row).toHaveCount(0);
  expect((await otherApp.get(`/api/v1/groups/${group.id}/today`, { headers: auth })).status()).toBe(401);
  await otherApp.dispose();
});
