import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import {
  anonymousPage, axeViolations, closeSheet, createGroupWithCar, joinByInvite, MAIL_DIR, openMore, openSetting, sheet, today, type Group,
} from './helpers';

// design.spec.ts scans every page of a group as it loads; this covers what appears after a click,
// every sheet of the settings, the administration, the pages without an account, the English interface
// and the change of page.

async function heading(page: Page) {
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.waitForLoadState('networkidle');
}

/** The sheets of the profile; those for mail and the provider only where the instance has them. */
const PROFILE_SHEETS = [
  'name', 'language', 'appearance', 'group', 'notifications', 'payout', 'keys', ...(MAIL_DIR ? ['email'] : []),
  ...(process.env.E2E_OIDC === '1' ? ['signin'] : []), 'password', 'devices', 'log', 'data', 'delete',
];

/** A group with somebody of each kind, and the addresses of all its sheets; the plan only where the instance has plans. */
async function groupWithSheets(browser: Browser, request: APIRequestContext) {
  const { group, car } = await createGroupWithCar(request);
  const other = await joinByInvite(browser, request, group.id, 'Mika');
  await other.context.close();
  const added = await request.post(`/api/v1/groups/${group.id}/members`, { data: { display_name: 'Emma' } });
  expect(added.ok(), await added.text()).toBe(true);
  const { members } = (await (await request.get(`/api/v1/groups/${group.id}`)).json()) as Group;
  const placeholder = members.find((m) => m.display_name === 'Emma')!.user_id;
  const { plans } = (await (await request.get('/api/v1/meta')).json()) as { plans: unknown[] | null };
  const sheets = [
    ...members.map((m) => `member-${m.user_id}`), `member-${placeholder}-link`, `member-${placeholder}-name`, 'invite', 'person',
    `car-${car.id}`, `car-${car.id}-edit`, `car-${car.id}-date`, 'car-new', 'name', 'currency', 'timezone', ...(plans ? ['plan'] : []), 'data', 'log', 'delete',
  ];
  const mika = members.find((m) => m.display_name === 'Mika')!.user_id;
  return { group: group.id, placeholder, mika, page: `/g/${group.id}/group`, paths: sheets.map((name) => `/g/${group.id}/group?open=${name}`) };
}

async function openedSheet(page: Page, path: string) {
  await page.goto(path);
  await expect(sheet(page)).toBeVisible();
  await page.waitForLoadState('networkidle');
}

for (const scheme of ['light', 'dark'] as const) {
  test(`administration, forms and dialogs without violations in the ${scheme} scheme`, async ({ browser, page, request }) => {
    // Some twenty scans
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const found: string[] = [];
    const { group, car, me } = await createGroupWithCar(request);
    const day = await today(request);
    const base = `/api/v1/groups/${group.id}`;
    expect(
      (await request.post(`${base}/trips`, {
        data: { car_id: car.id, date: day, start_km: 10000, end_km: 10050, shares: [{ user_id: me, weight: 1 }] },
      })).status(),
    ).toBe(201);

    // The administration and its sheets: a person with a new link, that invitation, a group, a new one, the log
    const other = await joinByInvite(browser, request, group.id, 'Mika');
    await other.context.close();
    await page.goto('/admin');
    await heading(page);
    found.push(...(await axeViolations(page, '/admin')));
    const person = await openSetting(page, new RegExp(`@${other.username} `));
    await person.getByRole('button', { name: 'Link zum Zurücksetzen' }).click();
    await expect(person.getByLabel('Link', { exact: true })).toBeVisible();
    found.push(...(await axeViolations(page, '/admin person')));
    await closeSheet(page);
    await openSetting(page, `Neues Passwort für @${other.username}`);
    found.push(...(await axeViolations(page, '/admin invitation')));
    for (const name of [`group-${group.id}`, 'invite', 'log']) {
      await openedSheet(page, `/admin?open=${name}`);
      found.push(...(await axeViolations(page, `/admin ${name}`)));
    }

    // Forms not scanned by design.spec.ts, and a form showing an error
    for (const path of [`/g/${group.id}/expense/new`, `/g/${group.id}/reservation/new`, '/import']) {
      await page.goto(path);
      await heading(page);
      found.push(...(await axeViolations(page, path)));
    }
    await page.goto(`/g/${group.id}/expense/new`);
    await heading(page);
    await page.getByRole('button', { name: 'Speichern' }).click();
    found.push(...(await axeViolations(page, 'expense form with an error')));

    // The confirmation dialog, e.g. before settling
    await page.goto(`/g/${group.id}/settlement`);
    await heading(page);
    await page.getByRole('button', { name: 'Jetzt abrechnen' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    found.push(...(await axeViolations(page, 'confirmation dialog')));
    await dialog.getByRole('button', { name: 'Abbrechen' }).click();
    await expect(dialog).toBeHidden();

    // Every setting of the profile, the own security log among them, and the profile itself
    for (const name of PROFILE_SHEETS) {
      await openedSheet(page, `/profile?open=${name}`);
      if (name === 'keys') await sheet(page).getByRole('button', { name: 'Neuen Schlüssel erstellen' }).click();
      if (name === 'log') await expect(sheet(page).getByText('Letzte Sicherheitsereignisse')).toBeVisible();
      found.push(...(await axeViolations(page, `/profile ${name}`)));
    }
    await page.goto('/profile');
    await heading(page);
    found.push(...(await axeViolations(page, '/profile')));
    expect(found).toEqual([]);
  });

  test(`every sheet of the group without violations in the ${scheme} scheme`, async ({ browser, page, request }) => {
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const found: string[] = [];
    const { placeholder, paths } = await groupWithSheets(browser, request);
    for (const path of paths) {
      await openedSheet(page, path);
      // With the link made as well
      if (path.endsWith(`open=member-${placeholder}-link`)) {
        await sheet(page).getByRole('button', { name: 'Einladungslink erstellen' }).click();
        await expect(sheet(page).locator('input[readonly]')).toBeVisible();
      }
      if (path.endsWith('open=invite')) {
        await openMore(sheet(page));
        await sheet(page).getByRole('button', { name: 'Link für die Gruppe erstellen' }).click();
        await sheet(page).getByRole('button', { name: 'Einladungslink erstellen' }).click();
        await expect(sheet(page).locator('input[readonly]')).toHaveCount(2);
      }
      found.push(...(await axeViolations(page, path)));
    }
    expect(found).toEqual([]);
  });

  test(`pages without an account without violations in the ${scheme} scheme`, async ({ browser }) => {
    const { context, page } = await anonymousPage(browser);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    const found: string[] = [];
    for (const path of ['/register', '/forgot-password', '/invite']) {
      await page.goto(path);
      await heading(page);
      found.push(...(await axeViolations(page, path)));
    }
    await context.close();
    expect(found).toEqual([]);
  });
}

test('the settings, the administration and the pages without an account fit 320 px', async ({ page, browser, request }) => {
  // Every sheet once
  test.setTimeout(150_000);
  const group = await groupWithSheets(browser, request);
  const invited = await request.post('/api/v1/admin/invitations', { data: { role: 'user', note: 'Nachbarin aus dem dritten Stock' } });
  expect(invited.status(), await invited.text()).toBe(201);
  const invitation = ((await invited.json()) as { id: number }).id;
  await page.setViewportSize({ width: 320, height: 640 });
  const overflow = (target: Page) =>
    target.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // The sheet scrolls by itself: its own width counts too
  const sheetOverflow = () => sheet(page).locator('.panel').evaluate((panel) => panel.scrollWidth - panel.clientWidth);
  for (const path of ['/admin', '/profile', group.page]) {
    await page.goto(path);
    await heading(page);
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
  }
  const admin = [`person-${group.mika}`, `group-${group.group}`, `invitation-${invitation}`, 'invite', 'log'].map((name) => `/admin?open=${name}`);
  for (const path of [...admin, ...PROFILE_SHEETS.map((name) => `/profile?open=${name}`), ...group.paths]) {
    await openedSheet(page, path);
    expect(await sheetOverflow(), path).toBeLessThanOrEqual(0);
  }

  const { context, page: anonymous } = await anonymousPage(browser);
  await anonymous.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/register', '/forgot-password', '/invite']) {
    await anonymous.goto(path);
    await heading(anonymous);
    expect(await overflow(anonymous), path).toBeLessThanOrEqual(0);
  }
  await context.close();
});

test('the English interface without violations', async ({ page, request }) => {
  const { group } = await createGroupWithCar(request);
  expect((await request.patch('/api/v1/auth/me', { data: { locale: 'en' } })).status()).toBe(200);
  try {
    const found: string[] = [];
    for (const path of [`/g/${group.id}`, `/g/${group.id}/trip/new`, `/g/${group.id}/settlement`, '/profile', '/admin']) {
      await page.goto(path);
      await heading(page);
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      found.push(...(await axeViolations(page, `en ${path}`)));
    }
    expect(found).toEqual([]);
  } finally {
    await request.patch('/api/v1/auth/me', { data: { locale: null } });
  }
});

test('after a change of page the focus is at the content and the page is announced', async ({ page, request }) => {
  const { group } = await createGroupWithCar(request);
  await page.goto(`/g/${group.id}`);
  await heading(page);
  // Not on the first load: the browser announces the page itself
  await expect(page.locator('#page-announcer')).toHaveText('');

  await page.getByRole('navigation', { name: 'Seiten' }).getByRole('link', { name: 'Verlauf' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Verlauf' })).toBeVisible();
  await expect(page.locator('main#content')).toBeFocused();
  await expect(page.locator('#page-announcer')).toHaveText('Verlauf');
  // The next Tab goes to the first control of the page (once the list is loaded), not back to the navigation
  await expect(page.getByRole('tabpanel')).toContainText('Noch keine Fahrten.');
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.getElementById('content')?.contains(document.activeElement))).toBe(true);

  // A page loaded on first use (its own chunk) is announced too
  await page.goto('/profile');
  await heading(page);
  await page.getByRole('link', { name: 'Verwaltung der Instanz' }).click();
  await expect(page.locator('#page-announcer')).toHaveText('Verwaltung der Instanz');
  await expect(page.locator('main#content')).toBeFocused();
});
