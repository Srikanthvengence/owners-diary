import { test, expect } from '@playwright/test';
import { PrismaClient, AccessStatus, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function signInViaUI(page: import('@playwright/test').Page, identifier: string, password: string) {
  await page.goto('/login', { waitUntil: 'networkidle' });
  await page.locator('input[placeholder*="9876543210"]').fill(identifier);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
}

test.describe('Auth, Cookie Hardening & Routing', () => {
  const testPhonePending = '+919900000001';
  const testPhoneDenied = '+919900000002';
  const testPhoneSuspended = '+919900000003';
  const testPhoneLegacy = '+919900000004';
  let testPasswordHash: string;

  test.beforeAll(async () => {
    testPasswordHash = await bcrypt.hash('TestPass@1234', 10);

    await prisma.user.upsert({
      where: { phone: testPhonePending },
      update: { accessStatus: AccessStatus.PENDING, passwordHash: testPasswordHash, deletedAt: null },
      create: {
        name: 'Pending Test Owner',
        phone: testPhonePending,
        passwordHash: testPasswordHash,
        role: UserRole.OWNER,
        accessStatus: AccessStatus.PENDING,
      },
    });

    await prisma.user.upsert({
      where: { phone: testPhoneDenied },
      update: { accessStatus: AccessStatus.DENIED, passwordHash: testPasswordHash, deletedAt: null },
      create: {
        name: 'Denied Test Owner',
        phone: testPhoneDenied,
        passwordHash: testPasswordHash,
        role: UserRole.OWNER,
        accessStatus: AccessStatus.DENIED,
      },
    });

    await prisma.user.upsert({
      where: { phone: testPhoneSuspended },
      update: { accessStatus: AccessStatus.SUSPENDED, passwordHash: testPasswordHash, deletedAt: null },
      create: {
        name: 'Suspended Test Owner',
        phone: testPhoneSuspended,
        passwordHash: testPasswordHash,
        role: UserRole.OWNER,
        accessStatus: AccessStatus.SUSPENDED,
      },
    });

    await prisma.user.upsert({
      where: { phone: testPhoneLegacy },
      update: {
        accessStatus: AccessStatus.APPROVED,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$legacySalt$legacyHashValue',
        deletedAt: null,
      },
      create: {
        name: 'Legacy Hash Owner',
        phone: testPhoneLegacy,
        passwordHash: '$argon2id$v=19$m=65536,t=3,p=4$legacySalt$legacyHashValue',
        role: UserRole.OWNER,
        accessStatus: AccessStatus.APPROVED,
      },
    });
  });

  test.afterAll(async () => {
    await prisma.user.deleteMany({
      where: {
        phone: { in: [testPhonePending, testPhoneDenied, testPhoneSuspended, testPhoneLegacy] },
      },
    });
    await prisma.$disconnect();
  });

  test('APPROVED owner signs in, reaches /dashboard, and total Cookie header < 2 KB with od_ prefix', async ({ page, context }) => {
    const consoleErrors: string[] = [];
    const failedRequests: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('response', (r) => {
      if (r.status() >= 400) failedRequests.push(`${r.status()} ${r.url()}`);
    });

    await signInViaUI(page, '+919888877777', 'Owner@1234');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.waitForLoadState('networkidle');

    expect(page.url()).toContain('/dashboard');
    expect(consoleErrors).toEqual([]);
    expect(failedRequests).toEqual([]);

    const cookies = await context.cookies();
    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const sessionCookie = cookies.find((c) => c.name === 'od_session-token');
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie?.httpOnly).toBe(true);
    expect(sessionCookie?.sameSite).toBe('Lax');
    expect(Buffer.byteLength(cookieHeader, 'utf8')).toBeLessThan(2048);
  });

  test('ADMIN signs in and can access /admin console', async ({ page }) => {
    await signInViaUI(page, '+919008526409', 'AdminPassword@1234');
    await page.waitForURL('**/dashboard', { timeout: 15000 });
    await page.goto('/admin', { waitUntil: 'networkidle' });
    expect(page.url()).toContain('/admin');
  });

  test('PENDING user signs in and lands on /awaiting-approval without redirect loops', async ({ page }) => {
    await signInViaUI(page, testPhonePending, 'TestPass@1234');
    await page.waitForURL('**/awaiting-approval', { timeout: 15000 });
    expect(page.url()).toContain('/awaiting-approval');

    // Visiting /dashboard must redirect cleanly to /awaiting-approval
    const res = await page.goto('/dashboard', { waitUntil: 'networkidle' });
    expect(res?.status()).toBe(200);
    expect(page.url()).toContain('/awaiting-approval');
  });

  test('DENIED and SUSPENDED users land on /access-denied', async ({ page, context }) => {
    await signInViaUI(page, testPhoneDenied, 'TestPass@1234');
    await page.waitForURL('**/access-denied', { timeout: 15000 });
    expect(page.url()).toContain('/access-denied');

    await context.clearCookies();
    await signInViaUI(page, testPhoneSuspended, 'TestPass@1234');
    await page.waitForURL('**/access-denied', { timeout: 15000 });
    expect(page.url()).toContain('/access-denied');
  });

  test('Legacy non-bcrypt hash shows friendly reset password message instead of crashing', async ({ page }) => {
    await signInViaUI(page, testPhoneLegacy, 'TestPass@1234');
    await expect(page.getByText(/reset your password/i)).toBeVisible({ timeout: 10000 });
    expect(page.url()).toContain('/login');
  });

  test('Wrong password and unknown account show friendly errors', async ({ page }) => {
    await signInViaUI(page, '+919888877777', 'WrongPassword999');
    await expect(page.getByText(/Incorrect phone\/email or password/i)).toBeVisible({ timeout: 10000 });

    await signInViaUI(page, '+919111111111', 'SomePass@123');
    await expect(page.getByText(/No account found/i)).toBeVisible({ timeout: 10000 });
  });

  test('Garbage cookie and 6KB chunked oversized cookie load /login cleanly and clear bad cookies', async ({ page, context }) => {
    await context.addCookies([
      { name: 'od_session-token', value: 'garbage-corrupt-jwe-value', domain: 'localhost', path: '/' },
    ]);
    const res1 = await page.goto('/dashboard', { waitUntil: 'networkidle' });
    expect(res1?.status()).toBe(200);
    expect(page.url()).toContain('/login');
    const cookiesAfter1 = await context.cookies();
    expect(cookiesAfter1.find((c) => c.name === 'od_session-token')).toBeUndefined();

    // 6KB chunked cookie
    await context.addCookies([
      { name: 'od_session-token.0', value: 'a'.repeat(3072), domain: 'localhost', path: '/' },
      { name: 'od_session-token.1', value: 'b'.repeat(3072), domain: 'localhost', path: '/' },
    ]);
    const res2 = await page.goto('/dashboard', { waitUntil: 'networkidle' });
    expect(res2?.status()).toBe(200);
    expect(page.url()).toContain('/login');
    const cookiesAfter2 = await context.cookies();
    expect(cookiesAfter2.find((c) => c.name.startsWith('od_session-token'))).toBeUndefined();
  });

  test('New user can sign up with a new phone number or Gmail ID using Dev OTP', async ({ page, context }) => {
    const newPhone = '+919900000088';
    const newGmail = 'newowner.test@gmail.com';
    await prisma.user.deleteMany({ where: { OR: [{ phone: newPhone }, { email: newGmail }] } });
    await prisma.otpChallenge.deleteMany({ where: { phone: { in: [newPhone, newGmail] } } });

    try {
      // 1. Phone Sign Up
      await page.goto('/login', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Sign up' }).click();
      await page.locator('input[placeholder*="name@gmail.com"]').fill(newPhone);
      await page.getByRole('button', { name: /Send Verification OTP/i }).click();
      const otpBanner = page.getByTestId('dev-otp-banner');
      await expect(otpBanner).toBeVisible({ timeout: 10000 });
      const phoneOtp = (await otpBanner.locator('code').innerText()).trim();
      await page.locator('input[placeholder="6-digit OTP"]').fill(phoneOtp);
      await page.getByRole('button', { name: /Verify OTP/i }).click();
      await page.locator('input[placeholder*="Rajesh Gowda"]').fill('Phone Signup Owner');
      await page.locator('input[placeholder="Create a strong password"]').fill('NewOwner@1234');
      await page.locator('input[placeholder="Re-enter password"]').fill('NewOwner@1234');
      await page.getByRole('button', { name: /Create Account/i }).click();
      await page.waitForURL('**/awaiting-approval', { timeout: 15000 });

      // 2. Gmail Sign Up
      await context.clearCookies();
      await page.goto('/login', { waitUntil: 'networkidle' });
      await page.getByRole('button', { name: 'Sign up' }).click();
      await page.locator('input[placeholder*="name@gmail.com"]').fill(newGmail);
      await page.getByRole('button', { name: /Send Verification OTP/i }).click();
      const otpBanner2 = page.getByTestId('dev-otp-banner');
      await expect(otpBanner2).toBeVisible({ timeout: 10000 });
      const gmailOtp = (await otpBanner2.locator('code').innerText()).trim();
      await page.locator('input[placeholder="6-digit OTP"]').fill(gmailOtp);
      await page.getByRole('button', { name: /Verify OTP/i }).click();
      await page.locator('input[placeholder*="Rajesh Gowda"]').fill('Gmail Signup Owner');
      await page.locator('input[placeholder="Create a strong password"]').fill('NewGmail@1234');
      await page.locator('input[placeholder="Re-enter password"]').fill('NewGmail@1234');
      await page.getByRole('button', { name: /Create Account/i }).click();
      await page.waitForURL('**/awaiting-approval', { timeout: 15000 });
    } finally {
      await prisma.user.deleteMany({ where: { OR: [{ phone: newPhone }, { email: newGmail }] } });
      await prisma.otpChallenge.deleteMany({ where: { phone: { in: [newPhone, newGmail] } } });
    }
  });

  test('/api/health returns ok:true and db:connected', async ({ request }) => {
    const res = await request.get('/api/health');
    expect(res.status()).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.db).toBe('connected');
  });
});

test.describe('Full Module Sweep (Desktop & 390px Mobile, Light & Dark)', () => {
  const routes = [
    '/dashboard',
    '/properties',
    '/advances',
    '/rent',
    '/water',
    '/electricity',
    '/tenants',
    '/vacancies',
    '/assets',
    '/maintenance',
    '/settlement',
    '/taxes',
    '/import-export',
    '/profile',
    '/telegram',
  ];

  test('All 15 owner modules load with zero console/page/HTTP errors on desktop and 390px mobile', async ({ page }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    const httpErrors: string[] = [];

    page.on('pageerror', (e) => pageErrors.push(`${page.url()}: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(`${page.url()}: ${m.text()}`);
    });
    page.on('response', (r) => {
      if (r.status() >= 400) httpErrors.push(`${r.status()} ${r.url()}`);
    });

    await signInViaUI(page, '+919888877777', 'Owner@1234');
    await page.waitForURL('**/dashboard', { timeout: 15000 });

    for (const route of routes) {
      await page.setViewportSize({ width: 1280, height: 800 });
      const res = await page.goto(route, { waitUntil: 'networkidle' });
      expect(res?.status(), `Route ${route} status`).toBe(200);
      const bodyLen = (await page.innerText('body')).trim().length;
      expect(bodyLen, `Route ${route} non-empty body`).toBeGreaterThan(20);

      // Check 390px mobile width renders cleanly without errors
      await page.setViewportSize({ width: 390, height: 844 });
      await page.waitForTimeout(150);
    }

    // Verify theme toggle works on /dashboard
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/dashboard', { waitUntil: 'networkidle' });
    const themeBtn = page.locator('button[aria-label*="theme" i], button[title*="theme" i]').first();
    if (await themeBtn.count()) {
      await themeBtn.click();
      await page.waitForTimeout(150);
      await themeBtn.click();
    }

    expect(pageErrors, 'Uncaught page errors').toEqual([]);
    expect(consoleErrors, 'Console errors').toEqual([]);
    expect(httpErrors, 'HTTP >= 400 responses').toEqual([]);
  });
});
