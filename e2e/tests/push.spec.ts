import { expect, test, type BrowserContext } from '@playwright/test';
import { createGroupWithCar, fakePushSubscription, joinByInvite, openSetting, PUSH_DIR, pushesTo, today } from './helpers';

const NO_PUSH_HERE = /Home-Bildschirm|keine Mitteilungen empfangen/;
const BASE = process.env.E2E_BASE_URL ?? 'http://localhost:8000';

/** Makes the browser of this person a device that gets notifications; what it would get lands in PUSH_DIR. */
async function subscribeDevice(context: BrowserContext, name: string) {
  const device = fakePushSubscription(name);
  const headers = { 'X-Carshare-CSRF': '1', Origin: BASE };
  const subscribed = await context.request.post(`${BASE}/api/v1/account/push-subscription`, { data: device, headers });
  expect(subscribed.status(), await subscribed.text()).toBe(200);
  return device;
}

test('choose which notifications to get', async ({ browser, request }) => {
  test.skip(!PUSH_DIR, 'needs an instance with PUSH_DIR (E2E_PUSH_DIR)');
  const { group } = await createGroupWithCar(request);
  const { context, page } = await joinByInvite(browser, request, group.id, 'Cleo');
  await page.goto('/profile');
  const section = await openSetting(page, /^Benachrichtigungen/);
  // Browsers with Web Push show the switch; iPhone outside the home-screen app explains how to get it
  await expect(section.getByLabel('Auf diesem Gerät').or(section.getByText(NO_PUSH_HERE))).toBeVisible();
  // Nothing to choose before there is a device to send to
  await expect(section.getByLabel('Bei einer neuen Abrechnung')).toHaveCount(0);

  await subscribeDevice(context, 'cleo');
  // The sheet has an address: it is open again after loading
  await page.reload();
  await section.getByLabel('Bei einer neuen Abrechnung').uncheck();
  await expect(page.getByRole('status').filter({ hasText: 'Gespeichert' })).toBeVisible();
  await section.getByLabel('Vorlauf').selectOption({ label: '15 Minuten' });
  await expect.poll(async () => (await (await context.request.get(`${BASE}/api/v1/account/notifications`)).json()).settings).toMatchObject({
    settlements: false,
    lead_minutes: 15,
  });
  await page.reload();
  await expect(section.getByLabel('Bei einer neuen Abrechnung')).not.toBeChecked();
  await expect(section.getByLabel('Vorlauf')).toHaveValue('15');
  await context.close();
});

test('a reservation for someone else reaches their device', async ({ browser, request }) => {
  test.skip(!PUSH_DIR, 'needs an instance with PUSH_DIR (E2E_PUSH_DIR)');
  const { group, car } = await createGroupWithCar(request);
  const bea = await joinByInvite(browser, request, group.id, 'Bea');
  const device = await subscribeDevice(bea.context, 'bea');
  const beaId = (await (await bea.context.request.get(`${BASE}/api/v1/auth/me`)).json()).id as number;

  const day = new Date(`${await today(request)}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 3);
  const date = day.toISOString().slice(0, 10);
  const reserved = await request.post(`/api/v1/groups/${group.id}/reservations`, {
    data: { car_id: car.id, user_id: beaId, starts_at: `${date}T09:00`, ends_at: `${date}T11:00` },
  });
  expect(reserved.status(), await reserved.text()).toBe(201);
  await expect.poll(() => pushesTo(device.endpoint).length, { timeout: 10_000 }).toBe(1);
  const [message] = pushesTo(device.endpoint);
  expect(message.title).toBe('Reservierung für dich');
  expect(message.body).toContain('Testauto für dich reserviert');
  expect(message.url).toMatch(new RegExp(`^/g/${group.id}/reservation/\\d+$`));

  // Bea sees this device switched on and can send a test
  await bea.page.goto('/profile');
  const section = await openSetting(bea.page, /^Benachrichtigungen/);
  const toggle = section.getByLabel('Auf diesem Gerät');
  await expect(toggle.or(bea.page.getByText(NO_PUSH_HERE))).toBeVisible();
  if (await toggle.isVisible()) await expect(toggle).toBeChecked();
  await bea.page.getByRole('button', { name: 'Test senden' }).click();
  await expect.poll(() => pushesTo(device.endpoint).length, { timeout: 10_000 }).toBe(2);
  expect(pushesTo(device.endpoint)[1].title).toBe('Benachrichtigungen funktionieren');
  await bea.context.close();
});
