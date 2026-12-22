import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { createGroupWithCar, joinByInvite, today } from './helpers';

// The start page: what the car is doing now, the quick actions and the tiles.

const carNow = (page: Page) => page.getByRole('region', { name: 'Das Auto jetzt' });
const HOUR = 3_600_000;

async function reserve(request: APIRequestContext, group: number, car: number, user: number, from: number, to: number) {
  const response = await request.post(`/api/v1/groups/${group}/reservations`, {
    data: { car_id: car, user_id: user, starts_at: new Date(Date.now() + from * HOUR).toISOString(), ends_at: new Date(Date.now() + to * HOUR).toISOString() },
  });
  expect(response.status(), await response.text()).toBe(201);
}

async function startTrip(request: APIRequestContext, group: number, car: number, user: number) {
  const response = await request.post(`/api/v1/groups/${group}/trips`, {
    data: { car_id: car, date: await today(request), start_km: 10000, end_km: null, shares: [{ user_id: user, weight: 1 }] },
  });
  expect(response.status(), await response.text()).toBe(201);
}

test('the car is free, then reserved, and an open trip beats both', async ({ page, request }) => {
  const { group, car, me } = await createGroupWithCar(request);
  await page.goto(`/g/${group.id}`);
  await expect(carNow(page)).toContainText('Frei');
  await expect(carNow(page)).toContainText('nichts reserviert');

  await reserve(request, group.id, car.id, me, -1, 1);
  await page.reload();
  await expect(carNow(page)).toContainText('Für dich reserviert bis');
  await expect(carNow(page)).not.toContainText('Frei');

  await startTrip(request, group.id, car.id, me);
  await page.reload();
  await expect(carNow(page)).toContainText('Testauto ist unterwegs');
  await expect(carNow(page)).toContainText('10.000 km');
  await expect(carNow(page)).not.toContainText('Frei');
  // The own trip ends here, without another tap
  await expect(carNow(page).getByLabel('km-Stand jetzt')).toBeVisible();
});

test('a trip started without a connection counts before it is sent', async ({ page, request, context }) => {
  const { group } = await createGroupWithCar(request);
  await page.goto(`/g/${group.id}`);
  await expect(carNow(page)).toContainText('Frei');
  await context.setOffline(true);
  await page.getByRole('link', { name: 'Fahrt', exact: true }).click();
  await page.getByRole('button', { name: 'Fahrt starten' }).click();
  await expect(carNow(page)).toContainText('gestartet, noch nicht gesendet');
  await expect(carNow(page)).not.toContainText('Frei');
  await context.setOffline(false);
  await expect(carNow(page).getByLabel('km-Stand jetzt')).toBeVisible();
});

test("someone else's trip asks for a tap before the field that ends it", async ({ page, request, browser }) => {
  const { group, car, me } = await createGroupWithCar(request);
  const sam = await joinByInvite(browser, request, group.id, 'Sam');
  await startTrip(request, group.id, car.id, me);
  await sam.page.goto(`/g/${group.id}`);
  await expect(carNow(sam.page)).toContainText('Erika, seit');
  await expect(carNow(sam.page).getByLabel('km-Stand jetzt')).toHaveCount(0);
  await carNow(sam.page).getByRole('button', { name: 'Fahrt beenden' }).click();
  await expect(carNow(sam.page).getByLabel('km-Stand jetzt')).toBeFocused();
  await carNow(sam.page).getByLabel('km-Stand jetzt').fill('10020');
  await carNow(sam.page).getByRole('button', { name: 'Fahrt beenden (20 km)' }).click();
  await expect(carNow(sam.page)).toContainText('Frei');
  await sam.context.close();
  await page.goto(`/g/${group.id}`);
  await expect(page.getByRole('region', { name: /^Im / })).toContainText('20 km');
});

test('the tiles: the kilometres of the month and only the own balance', async ({ page, request, browser }) => {
  const { group, car, me } = await createGroupWithCar(request);
  const sam = await joinByInvite(browser, request, group.id, 'Sam');
  const base = `/api/v1/groups/${group.id}`;
  const day = await today(request);
  expect((await request.post(`${base}/trips`, { data: { car_id: car.id, date: day, start_km: 10000, end_km: 10200, shares: [{ user_id: me, weight: 1 }] } })).status()).toBe(201);
  const people = ((await (await request.get(base)).json()) as typeof group).members;
  const samId = people.find((m) => m.display_name === 'Sam')!.user_id;
  expect((await request.post(`${base}/fuel`, { data: { car_id: car.id, date: day, amount_cents: 6000, paid_by_user_id: samId, full_tank: true } })).status()).toBe(201);

  await page.goto(`/g/${group.id}`);
  await expect(page.getByRole('region', { name: /^Im / })).toContainText('200 km');
  const balance = page.getByRole('region', { name: 'Dein Stand' });
  await expect(balance).toContainText(/−.*60,00/);
  await expect(balance).toContainText('du zahlst noch');
  await expect(balance).not.toContainText('Sam');
  await sam.page.goto(`/g/${group.id}`);
  await expect(sam.page.getByRole('region', { name: 'Dein Stand' })).toContainText('du bekommst noch');
  await sam.context.close();

  // The whole tile opens the page with everyone's
  await balance.getByRole('link', { name: 'Zur Abrechnung' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Abrechnung' })).toBeVisible();
});
