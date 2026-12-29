import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import { confirmDialog, createGroupWithCar, joinByInvite, openSetting, OTHER_PASSWORD, today, type Group } from './helpers';

// An IBAN from the examples of the standard: it belongs to nobody
const IBAN = 'AT611904300234573201';
const base = process.env.E2E_BASE_URL ?? 'http://localhost:8000';
const headers = { 'X-Carshare-CSRF': '1', Origin: base };

/** Mika paid for the fuel, the e2e account drove: after the settlement it owes Mika 25 euros. */
async function owingToMika(browser: Browser, request: APIRequestContext) {
  const { group, car, me } = await createGroupWithCar(request);
  const mika = await joinByInvite(browser, request, group.id, 'Mika');
  const path = `/api/v1/groups/${group.id}`;
  const { members } = (await (await request.get(path)).json()) as Group;
  const mikaId = members.find((m) => m.display_name === 'Mika')!.user_id;
  const day = await today(request);
  const trip = await request.post(`${path}/trips`, { data: { car_id: car.id, date: day, start_km: 10000, end_km: 10100, shares: [{ user_id: me, weight: 1 }] } });
  expect(trip.status(), await trip.text()).toBe(201);
  const fuel = await request.post(`${path}/fuel`, { data: { car_id: car.id, date: day, amount_cents: 2500, paid_by_user_id: mikaId, full_tank: true } });
  expect(fuel.status(), await fuel.text()).toBe(201);
  const settled = await request.post(`${path}/settlements`, { data: { period_end: day, accept_warnings: false } });
  expect(settled.status(), await settled.text()).toBe(201);
  const settlement = (await settled.json()) as { id: number; transfers: { id: number }[] };
  return { group, me, mika, path, settlement: settlement.id, transfer: settlement.transfers[0].id };
}

test('after the settlement: where the money goes, the code to scan, and ticking it off', async ({ browser, page, request }) => {
  const { group, mika, settlement } = await owingToMika(browser, request);

  // Whoever is owed money is asked where it should go, and says so with the password
  await mika.page.goto(`/g/${group.id}/settlement/${settlement}`);
  await expect(mika.page.getByText(/ zahlt dir .*25,00/)).toBeVisible();
  await mika.page.getByRole('link', { name: 'Zahlungsdaten hinterlegen' }).click();
  const payout = mika.page.locator('dialog.sheet');
  await payout.getByLabel('IBAN', { exact: true }).fill('AT61 1904 3002 3457 3202');
  await payout.getByLabel('Kontoinhaber').fill('Mika Muster');
  await payout.getByLabel('PayPal.me-Name').fill('mikamuster');
  await payout.getByLabel('Dein Passwort').fill(OTHER_PASSWORD);
  await payout.getByRole('button', { name: 'Speichern' }).click();
  await expect(payout.getByText(/^Diese IBAN stimmt nicht/)).toBeVisible();
  await payout.getByLabel('IBAN', { exact: true }).fill('AT61 1904 3002 3457 3201');
  await payout.getByRole('button', { name: 'Speichern' }).click();
  await expect(mika.page.getByRole('status').filter({ hasText: 'Zahlungsdaten gespeichert' })).toBeVisible();

  // The start page leads there
  await page.goto(`/g/${group.id}`);
  await page.getByRole('link', { name: /^Du zahlst Mika .*25,00/ }).click();
  await page.getByRole('button', { name: 'Jetzt zahlen' }).click();
  const pay = page.getByRole('dialog', { name: 'Zahlung an Mika' });
  await expect(pay.getByRole('img', { name: /^GiroCode über .*25,00.* an Mika$/ })).toBeVisible();
  await expect(pay).toContainText('AT61 1904 3002 3457 3201');
  await expect(pay).toContainText('Mika Muster');
  await expect(pay).toContainText('Zuletzt geändert am');
  await expect(pay.getByRole('link', { name: 'Mit PayPal zahlen' })).toHaveAttribute('href', 'https://paypal.me/mikamuster/25EUR');
  await expect(pay.getByRole('button', { name: 'IBAN kopieren' })).toBeVisible();
  // Nothing of it stays on this device
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(IBAN);

  await pay.getByRole('button', { name: 'Ist bezahlt' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Als bezahlt eingetragen' })).toBeVisible();
  await expect(page.locator('li', { hasText: 'Du zahlst Mika' })).toContainText('bezahlt am');
  await expect(page.getByRole('button', { name: 'Jetzt zahlen' })).toHaveCount(0);

  // And away with it
  await mika.page.goto('/profile');
  await (await openSetting(mika.page, /^Zahlungsdaten/)).getByRole('button', { name: 'Zahlungsdaten löschen' }).click();
  await confirmDialog(mika.page, 'Löschen');
  await expect(mika.page.getByRole('status').filter({ hasText: 'Zahlungsdaten gelöscht' })).toBeVisible();
  await mika.context.close();
});

test('only whoever owes the money sees where it goes', async ({ browser, page, request }) => {
  const { group, mika, path, settlement, transfer } = await owingToMika(browser, request);
  await page.goto(`/g/${group.id}/settlement/${settlement}?open=pay-${transfer}`);
  await expect(page.locator('dialog.sheet')).toContainText('Mika hat nicht hinterlegt, wohin das Geld soll.');

  const saved = await mika.context.request.put(`${base}/api/v1/account/payout`, { data: { iban: IBAN, holder: 'Mika Muster', password: OTHER_PASSWORD }, headers });
  expect(saved.status(), await saved.text()).toBe(200);
  const nora = await joinByInvite(browser, request, group.id, 'Nora');
  const payout = `${path}/transfers/${transfer}/payout`;
  expect((await nora.context.request.get(`${base}${payout}`)).status()).toBe(404);
  const mine = await request.get(payout);
  expect(mine.status()).toBe(200);
  expect(mine.headers()['cache-control']).toContain('no-store');
  // Not in what everyone in the group can read
  for (const other of ['', '/settlements', `/settlements/${settlement}`, '/transfers/open', '/audit', '/export.json']) {
    const answer = await request.get(`${path}${other}`);
    expect(answer.status(), other).toBe(200);
    expect(await answer.text(), other).not.toContain(IBAN);
  }
  await nora.context.close();
  await mika.context.close();
});

test('missing kilometres: the settlement leads to the trip that was forgotten', async ({ page, request }) => {
  const { group, car, me } = await createGroupWithCar(request);
  const day = await today(request);
  for (const [start, end] of [[10000, 10100], [10150, 10200]]) {
    const trip = await request.post(`/api/v1/groups/${group.id}/trips`, { data: { car_id: car.id, date: day, start_km: start, end_km: end, shares: [{ user_id: me, weight: 1 }] } });
    expect(trip.status(), await trip.text()).toBe(201);
  }
  await page.goto(`/g/${group.id}/settlement`);
  await expect(page.getByText(/Trag die fehlende Fahrt nach/)).toBeVisible();
  await page.getByRole('link', { name: 'Fahrt nachtragen' }).click();
  await expect(page.getByLabel('km-Stand Start')).toHaveValue('10100');
  await expect(page.getByLabel('km-Stand Ende')).toHaveValue('10150');
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Abrechnung' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Fahrt nachtragen' })).toHaveCount(0);
});
