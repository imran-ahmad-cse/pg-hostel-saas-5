import { expect, Page, test } from '@playwright/test';

const uid = Math.random().toString(36).slice(2, 8);
const USERS = {
  admin: ['admin@pgsaas.test', 'Admin@12345'], owner: ['owner@pgsaas.test', 'Owner@12345'],
  manager: ['manager@pgsaas.test', 'Manager@12345'], tenant: ['tenant@pgsaas.test', 'Tenant@12345'],
} as const;

async function login(page: Page, who: keyof typeof USERS | [string, string]) {
  const [email, password] = Array.isArray(who) ? who : USERS[who];
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
}
const logout = (page: Page) => page.getByRole('button', { name: 'Sign out' }).click();

test.describe('public site', () => {
  test('visitor browses a listing and sends an enquiry', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: 'Find a PG' }).click();
    await page.getByText('Sunrise PG for Men').first().click();
    await expect(page.getByText('Rooms and pricing')).toBeVisible();
    await page.getByLabel('Your name').fill(`E2E Guest ${uid}`);
    await page.getByLabel('Mobile', { exact: true }).fill('9876500011');
    await page.getByLabel('Move-in date').fill(new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10));
    await page.getByRole('button', { name: 'Send enquiry' }).click();
    await expect(page.getByText('The property will contact you soon')).toBeVisible();
  });

  test('language can be switched to Hindi', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Language').selectOption('hi');
    await expect(page.getByRole('heading', { name: 'साइन इन' })).toBeVisible();
    await page.getByLabel('भाषा').or(page.getByLabel('Language')).selectOption('en');
    await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  });

  test('forgot password shows the same message for any email', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('link', { name: 'Forgot password?' }).click();
    await page.getByLabel('Email').fill(`nobody-${uid}@example.test`);
    await page.getByRole('button', { name: 'Send reset link' }).click();
    await expect(page.getByText(/If that email is registered/)).toBeVisible();
  });
});

test.describe('authentication', () => {
  test('wrong password is refused, right password signs in and out', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(USERS.owner[0]);
    await page.getByLabel('Password').fill('wrong-password');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('incorrect');
    await login(page, 'owner');
    await logout(page);
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  });

  test('protected pages send a signed-out visitor to the public site', async ({ page }) => {
    await page.goto('/tenants');
    await expect(page.getByRole('link', { name: 'Find a PG' })).toBeVisible();
  });

  test('each role lands on its own dashboard', async ({ page }) => {
    await login(page, 'admin'); await expect(page.getByText('Platform overview')).toBeVisible(); await logout(page);
    await login(page, 'owner'); await expect(page.getByText(/Welcome, Anita/)).toBeVisible(); await logout(page);
    await login(page, 'tenant'); await expect(page.getByText(/Hi Rahul/)).toBeVisible();
  });
});

test.describe('owner workflow', () => {
  test('adds a property, a room, a tenant, generates rent and records a payment', async ({ page }) => {
    await login(page, 'owner');
    // property
    await page.getByRole('link', { name: 'Properties' }).click();
    await page.getByRole('button', { name: 'Add property' }).click();
    await page.getByLabel('Property name').fill(`E2E PG ${uid}`);
    await page.getByLabel('Address').fill('12 Browser Test Road');
    await page.getByLabel('City', { exact: true }).fill('Delhi');
    await page.getByLabel('State').fill('Delhi');
    await page.getByLabel('PIN code').fill('110001');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(`E2E PG ${uid}`).first()).toBeVisible();
    // room in the new property
    await page.getByText(`E2E PG ${uid}`).first().click();
    await page.getByRole('button', { name: 'Add room' }).click();
    await page.getByLabel('Room number').fill(`E${uid}`);
    await page.getByRole('button', { name: 'Add room and create beds' }).click();
    await expect(page.getByText(`Room E${uid}`)).toBeVisible();
    // edit the room with the pencil icon
    await page.getByRole('button', { name: 'Edit' }).last().click();
    await page.getByLabel('Rent per bed (₹/month)').fill('7000');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('₹7,000/mo')).toBeVisible();
    // tenant
    await page.getByRole('link', { name: 'Tenants' }).click();
    await page.getByRole('button', { name: 'Add tenant' }).click();
    await page.getByLabel('Property', { exact: true }).selectOption({ label: `E2E PG ${uid}` });
    await page.getByLabel('Bed', { exact: true }).selectOption({ index: 1 });
    await page.getByLabel('Full name').fill(`E2E Tenant ${uid}`);
    await page.getByLabel('Mobile', { exact: true }).fill('9876500022');
    await page.getByRole('button', { name: 'Add tenant', exact: true }).last().click();
    await expect(page.getByText('Tenant added and bed allocated')).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText(`E2E Tenant ${uid}`)).toBeVisible();
    // rent
    await page.getByRole('link', { name: 'Rent' }).click();
    await page.getByRole('button', { name: /^Generate rent for/ }).click();
    await expect(page.getByText(/rent invoice\(s\) created/)).toBeVisible();
    const row = page.getByRole('row').filter({ hasText: `E2E Tenant ${uid}` });
    await row.getByRole('button', { name: 'Record payment' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Record payment' }).click();
    await expect(row.getByText('Paid', { exact: true })).toBeVisible();
  });

  test('creates a manager with limited permissions who cannot see Rent', async ({ page, browser }) => {
    await login(page, 'owner');
    await page.getByRole('link', { name: 'Managers' }).click();
    await page.getByRole('button', { name: 'Add manager' }).click();
    const email = `e2e-mgr-${uid}@pgsaas.test`;
    await page.getByLabel('Full name').fill(`E2E Manager ${uid}`);
    await page.getByLabel('Email').fill(email);
    await page.getByRole('dialog').getByText('Sunrise PG for Men').click();
    await page.getByRole('button', { name: 'Clear' }).click();
    await page.getByRole('dialog').getByText('Tenants', { exact: true }).click();
    await page.getByRole('button', { name: 'Create manager' }).click();
    const password = (await page.locator('p.font-mono').innerText()).trim();
    expect(password.length).toBeGreaterThan(8);
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(page.getByText(email)).toBeVisible();
    // sign in as that manager in a clean browser context
    const ctx = await browser.newContext({ baseURL: 'http://localhost:5173' });
    const mp = await ctx.newPage();
    await login(mp, [email, password]);
    await expect(mp.getByRole('link', { name: 'Tenants' })).toBeVisible();
    await expect(mp.getByRole('link', { name: 'Rent' })).toHaveCount(0);
    await mp.goto('/rent');
    await expect(mp.getByRole('alert')).toContainText('not given you access');
    await ctx.close();
  });
});

test.describe('tenant portal', () => {
  test('tenant sees their rent and can sign out', async ({ page }) => {
    await login(page, 'tenant');
    await page.getByRole('link', { name: 'My rent' }).click();
    await expect(page.getByRole('heading', { name: 'My rent' })).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: 'INV-' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: 'Tenants' })).toHaveCount(0);
    await logout(page);
  });

  test('visitor pass: tenant requests, manager approves, QR shows, gate scan checks in', async ({ page, browser }) => {
    const name = `QR Guest ${uid}`;
    await login(page, 'tenant');
    await page.getByRole('link', { name: 'Visitors' }).click();
    await page.getByRole('button', { name: 'Expect a visitor' }).click();
    await page.getByLabel('Visitor name').fill(name);
    await page.getByLabel('Visitor phone').fill('9876500033');
    await page.getByLabel('Purpose').fill('Family visit');
    await page.getByRole('button', { name: 'Send request' }).click();
    await expect(page.getByText(name)).toBeVisible();

    const ctx = await browser.newContext({ baseURL: 'http://localhost:5173' });
    const mp = await ctx.newPage();
    await login(mp, 'manager');
    await mp.getByRole('link', { name: 'Visitors' }).click();
    await mp.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Approve' }).click();
    await expect(mp.getByRole('row').filter({ hasText: name }).getByText('Approved')).toBeVisible();

    await page.reload();
    await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: 'Show QR pass' }).click();
    await expect(page.getByAltText(`QR pass for ${name}`)).toBeVisible();
    const code = (await page.locator('p.font-mono').innerText()).trim();

    await mp.getByRole('button', { name: 'Scan visitor pass' }).click();
    await mp.getByLabel('Enter pass code').fill(code);
    await mp.getByRole('button', { name: 'Check in or out' }).click();
    await expect(mp.getByText(/checked in/)).toBeVisible();
    await ctx.close();
  });

  test('tenant files a complaint, edits it, then withdraws it', async ({ page }) => {
    await login(page, 'tenant');
    await page.getByRole('link', { name: 'Complaints' }).click();
    await page.getByRole('button', { name: 'New complaint' }).click();
    await page.getByLabel('Title').fill(`Leaky tap ${uid}`);
    await page.getByLabel('What is the problem?').fill('The tap in the bathroom keeps dripping');
    await page.getByRole('button', { name: 'Submit complaint' }).click();
    const card = page.locator('div.card').filter({ hasText: `Leaky tap ${uid}` });
    await expect(card).toBeVisible();
    await card.getByRole('button', { name: 'Edit' }).click();
    await page.getByLabel('Title').fill(`Leaky tap fixed ${uid}`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText(`Leaky tap fixed ${uid}`)).toBeVisible();
    page.once('dialog', (d) => d.accept());
    await page.locator('div.card').filter({ hasText: `Leaky tap fixed ${uid}` }).getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByText(`Leaky tap fixed ${uid}`)).toHaveCount(0);
  });
});
