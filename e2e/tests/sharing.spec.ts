import { expect, test, type APIRequestContext } from '@playwright/test';
import {
  anonymousPage, axeViolations, confirmDialog, createGroupWithCar, fillAccount, joinByInvite, openSetting, sheet, today, uniqueUsername, type Group,
} from './helpers';

type People = { members: { user_id: number; display_name: string; placeholder: boolean }[] };

const membersOf = async (request: APIRequestContext, group: number) =>
  ((await (await request.get(`/api/v1/groups/${group}`)).json()) as People).members;

async function addPerson(request: APIRequestContext, group: number, name: string): Promise<number> {
  const added = await request.post(`/api/v1/groups/${group}/members`, { data: { display_name: name } });
  expect(added.ok(), await added.text()).toBe(true);
  return (await membersOf(request, group)).find((m) => m.display_name === name)!.user_id;
}

test('one link for the whole group, and everyone finds their own name', async ({ browser, page, request }) => {
  const { group, car } = await createGroupWithCar(request);
  const jonas = await addPerson(request, group.id, 'Jonas');
  await addPerson(request, group.id, 'Lea');
  const trip = await request.post(`/api/v1/groups/${group.id}/trips`, {
    data: { car_id: car.id, date: await today(request), start_km: 10000, end_km: 10080, shares: [{ user_id: jonas, weight: 1 }] },
  });
  expect(trip.status(), await trip.text()).toBe(201);

  await page.goto(`/g/${group.id}/group`);
  const invite = await openSetting(page, /^Jemanden einladen/);
  await expect(invite.getByText(/^Wer schon ohne Zugang eingetragen ist, wählt den eigenen Namen/)).toBeVisible();
  await invite.getByRole('button', { name: 'Link für die Gruppe erstellen' }).click();
  await expect(invite.getByText(/^Gilt bis .*, noch für 50 Personen\.$/)).toBeVisible();
  const url = await invite.getByLabel('Link für die Gruppe', { exact: true }).inputValue();
  // On no device but in the memory of this page
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(url.split('#')[1]);

  // Jonas takes over what was entered for them
  const first = await anonymousPage(browser);
  await first.page.goto(url);
  await expect(first.page.getByRole('heading', { level: 1, name: `Wer bist du in „${group.name}“?` })).toBeVisible();
  expect(await axeViolations(first.page, 'who are you')).toEqual([]);
  await first.page.getByRole('button', { name: 'Lea' }).click();
  await first.page.getByRole('button', { name: 'Ich bin jemand anderes' }).click();
  await first.page.getByRole('button', { name: 'Jonas' }).click();
  await expect(first.page.getByLabel('Dein Name')).toHaveValue('Jonas');
  await fillAccount(first.page, 'Jonas', uniqueUsername());
  await first.page.getByRole('button', { name: 'Zugang anlegen und Platz übernehmen' }).click();
  await expect(first.page.getByRole('heading', { level: 1, name: group.name, exact: true })).toBeVisible();
  const taken = (await membersOf(request, group.id)).find((m) => m.display_name === 'Jonas')!;
  expect([taken.user_id, taken.placeholder]).toEqual([jonas, false]);
  // The link opened once more leads straight into the group
  await first.page.goto('/profile');
  await first.page.goto(url);
  await expect(first.page).toHaveURL(new RegExp(`/g/${group.id}$`));
  await first.context.close();

  // Somebody new only sees who is still without an account
  const second = await anonymousPage(browser);
  await second.page.goto(url);
  await expect(second.page.getByRole('button', { name: 'Lea' })).toBeVisible();
  await expect(second.page.getByRole('button', { name: 'Jonas' })).toHaveCount(0);
  await second.page.getByRole('button', { name: 'Ich bin neu dabei' }).click();
  await fillAccount(second.page, 'Noa', uniqueUsername());
  await second.page.getByRole('button', { name: 'Zugang anlegen und beitreten' }).click();
  await expect(second.page.getByRole('navigation', { name: 'Seiten' })).toBeVisible();
  await second.context.close();
  expect((await membersOf(request, group.id)).map((m) => [m.display_name, m.placeholder]).slice(1).sort())
    .toEqual([['Jonas', false], ['Lea', true], ['Noa', false]]);

  // Withdrawn, it is worth nothing
  await page.reload();
  await expect(sheet(page).getByText(/noch für 48 Personen/)).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Zurückziehen' }).click();
  await confirmDialog(page, 'Zurückziehen');
  await expect(sheet(page).getByRole('button', { name: 'Link für die Gruppe erstellen' })).toBeVisible();
  const late = await anonymousPage(browser);
  await late.page.goto(url);
  await expect(late.page.getByRole('alert')).toContainText(/ungültig|abgelaufen/);
  await late.context.close();
});

test('a link for the group also works for whoever has an account', async ({ browser, request }) => {
  const { group: elsewhere } = await createGroupWithCar(request);
  const mika = await joinByInvite(browser, request, elsewhere.id, 'Mika');
  const { group } = await createGroupWithCar(request);
  await addPerson(request, group.id, 'Mika');
  const link = await request.post(`/api/v1/groups/${group.id}/link`);
  expect(link.status(), await link.text()).toBe(201);
  await mika.page.goto(((await link.json()) as { url: string }).url);
  await mika.page.getByRole('button', { name: 'Mika' }).click();
  await mika.page.getByRole('button', { name: 'Platz übernehmen' }).click();
  await expect(mika.page).toHaveURL(new RegExp(`/g/${group.id}$`));
  expect(((await (await request.get(`/api/v1/groups/${group.id}`)).json()) as Group).members).toHaveLength(2);
  await mika.context.close();
});
