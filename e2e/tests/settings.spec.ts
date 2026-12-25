import { expect, test } from '@playwright/test';
import { closeSheet, confirmDialog, createGroupWithCar, joinByInvite, openSetting, sheet } from './helpers';

test('switch the interface to English and back', async ({ page, request }) => {
  const { group } = await createGroupWithCar(request);
  const saved = async () => ((await (await request.get('/api/v1/auth/me')).json()) as { locale: string | null }).locale;
  await page.goto('/profile');
  const language = await openSetting(page, /^Sprache/);
  // Chosen is saved: no button to press
  await language.getByRole('radio', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect.poll(saved).toBe('en');
  await language.getByRole('button', { name: 'Close' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1, name: 'Profile' })).toBeVisible();

  await page.goto(`/g/${group.id}`);
  await expect(page.getByRole('link', { name: 'Trip', exact: true })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();

  await page.goto('/profile');
  await (await openSetting(page, /^Language/)).getByRole('radio', { name: 'Same as the browser' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'de');
  await closeSheet(page);
  await expect(page.getByRole('heading', { level: 1, name: 'Profil' })).toBeVisible();
  // Saved on the server, not only shown: the tests after this one read German
  await expect.poll(saved).toBeNull();
});

test('electric car: charging entry with kWh and price per kWh', async ({ page, request }) => {
  const { group } = await createGroupWithCar(request, 'kWh');
  await page.goto(`/g/${group.id}`);
  await page.getByRole('link', { name: 'Laden' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Geladen' })).toBeVisible();
  await page.getByLabel(/Betrag/).fill('15');
  await page.getByLabel(/kWh/).fill('30');
  await expect(page.getByText(/0,500.*\/kWh/)).toBeVisible();
  await page.getByRole('button', { name: 'Speichern' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Gespeichert' })).toBeVisible();

  await page.goto(`/g/${group.id}/history?tab=fuel`);
  await expect(page.getByRole('tabpanel')).toContainText('30 kWh');
});

test('group settings: currency and time zone', async ({ page, request }) => {
  const { group } = await createGroupWithCar(request);
  const toast = page.getByRole('status').filter({ hasText: 'Gespeichert' });
  await page.goto(`/g/${group.id}/group`);
  const currency = await openSetting(page, /^Währung/);
  await currency.getByRole('combobox', { name: /^Währung/ }).selectOption('CHF');
  await currency.getByRole('button', { name: 'Speichern' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast.first()).toBeVisible();

  const zone = await openSetting(page, /^Zeitzone/);
  await zone.getByRole('combobox', { name: /^Zeitzone/ }).selectOption('Europe/Zurich');
  await zone.getByRole('button', { name: 'Speichern' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(toast.first()).toBeVisible();

  await page.goto(`/g/${group.id}/fuel/new`);
  await expect(page.getByLabel(/Betrag CHF/)).toBeVisible();
});

test('history tabs work with the keyboard', async ({ page, request }) => {
  const { group } = await createGroupWithCar(request);
  await page.goto(`/g/${group.id}/history`);
  const trips = page.getByRole('tab', { name: 'Fahrten' });
  await trips.focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Tanken/Laden' })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Tanken/Laden' })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Kosten' })).toHaveAttribute('aria-selected', 'true');
});

test('removing a member asks for confirmation', async ({ page, request, browser }) => {
  const { group } = await createGroupWithCar(request);
  const sam = await joinByInvite(browser, request, group.id, 'Sam');
  await sam.context.close();
  await page.goto(`/g/${group.id}/group`);
  const row = page.getByRole('main').locator('li', { hasText: /Sam/ });
  const member = await openSetting(page, /^Sam/);
  await member.getByRole('button', { name: /^Austragen/ }).click();
  await confirmDialog(page, 'Abbrechen');
  await expect(row).not.toContainText('ausgetreten');
  await member.getByRole('button', { name: /^Austragen/ }).click();
  await confirmDialog(page, 'Austragen');
  await expect(row).toContainText('ausgetreten');
});
