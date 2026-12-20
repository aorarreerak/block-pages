import { test, expect, BrowserContext, Page } from '@playwright/test';

const API_BASE = process.env.E2E_API_URL || 'http://localhost:4000/api';
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'admin@blockpages.local';
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD || '';

const RUN_ID = Date.now().toString().slice(-6);
const U1_USERNAME = `e2e_u1_${RUN_ID}`;
const U1_EMAIL = `e2e_u1_${RUN_ID}@test.local`;
const U2_USERNAME = `e2e_u2_${RUN_ID}`;
const U2_EMAIL = `e2e_u2_${RUN_ID}@test.local`;
const TEST_USER_PASSWORD = `E2ePass_${RUN_ID}!`;

const PAGE_A_TITLE = `E2E Page A ${RUN_ID}`;
const PAGE_A_RENAMED = `E2E Page A Renamed ${RUN_ID}`;
const PAGE_B_TITLE = `E2E Page B ${RUN_ID}`;
const UNIQUE_SEARCH_TOKEN = `search_token_${RUN_ID}`;

async function loginViaUI(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel('Email address').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/$/);
}

test.describe.serial('Block Pages Full-Stack Automated E2E Suite', () => {
  let adminCtx: BrowserContext;
  let user1Ctx: BrowserContext;
  let user2Ctx: BrowserContext;
  let adminPage: Page;
  let user1Page: Page;
  let user2Page: Page;

  let pageAId = '';
  let pageBId = '';
  let publicSlug = '';

  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  function attachErrorListeners(page: Page, label: string) {
    page.on('pageerror', (err) => {
      pageErrors.push(`[${label}] pageerror: ${err.message}`);
    });
    page.on('response', (res) => {
      if (res.status() >= 500) {
        // Ignore expected 503 STORAGE_NOT_CONFIGURED if triggered on image upload probe
        if (res.status() === 503 && res.url().includes('/api/uploads/images')) return;
        serverErrors.push(`[${label}] HTTP ${res.status()} ${res.url()}`);
      }
    });
  }

  test.beforeAll(async ({ browser }) => {
    if (!ADMIN_PASSWORD) {
      throw new Error('E2E_ADMIN_PASSWORD env var is required to run E2E tests without hardcoding secrets.');
    }
    adminCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    user1Ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    user2Ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });

    adminPage = await adminCtx.newPage();
    user1Page = await user1Ctx.newPage();
    user2Page = await user2Ctx.newPage();

    attachErrorListeners(adminPage, 'admin');
    attachErrorListeners(user1Page, 'user1');
    attachErrorListeners(user2Page, 'user2');
  });

  test.afterAll(async ({ request }) => {
    // Cleanup test-owned pages and users via Admin API (never touches existing dev records)
    try {
      const loginRes = await request.post(`${API_BASE}/auth/login`, {
        data: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
      });
      if (loginRes.ok()) {
        const { data } = await loginRes.json();
        const token = data.token as string;
        const headers = { Authorization: `Bearer ${token}` };

        for (const pid of [pageAId, pageBId].filter(Boolean)) {
          await request.delete(`${API_BASE}/pages/${pid}`, { headers });
        }

        const usersRes = await request.get(`${API_BASE}/admin/users?search=e2e_&limit=50`, { headers });
        if (usersRes.ok()) {
          const usersJson = await usersRes.json();
          for (const u of usersJson.data ?? []) {
            if (u.email === U1_EMAIL || u.email === U2_EMAIL) {
              await request.delete(`${API_BASE}/admin/users/${u.id}`, { headers });
            }
          }
        }
      }
    } finally {
      await adminCtx?.close();
      await user1Ctx?.close();
      await user2Ctx?.close();
    }
  });

  test('1. Register -> Pending Activation -> Super Admin Activate -> Login & RBAC', async () => {
    // User 1 registers
    await user1Page.goto('/register');
    await user1Page.getByLabel('Username').fill(U1_USERNAME);
    await user1Page.getByLabel('Email address').fill(U1_EMAIL);
    await user1Page.getByLabel('Password').fill(TEST_USER_PASSWORD);
    await user1Page.getByRole('button', { name: 'Create account' }).click();
    await expect(user1Page).toHaveURL(/\/pending-activation/);
    await expect(user1Page.getByText('Registration Submitted')).toBeVisible();

    // User 1 cannot log in while inactive
    await user1Page.goto('/login');
    await user1Page.getByLabel('Email address').fill(U1_EMAIL);
    await user1Page.getByLabel('Password').fill(TEST_USER_PASSWORD);
    await user1Page.getByRole('button', { name: 'Sign in' }).click();
    await expect(user1Page).toHaveURL(/\/pending-activation/);

    // User 2 registers
    await user2Page.goto('/register');
    await user2Page.getByLabel('Username').fill(U2_USERNAME);
    await user2Page.getByLabel('Email address').fill(U2_EMAIL);
    await user2Page.getByLabel('Password').fill(TEST_USER_PASSWORD);
    await user2Page.getByRole('button', { name: 'Create account' }).click();
    await expect(user2Page).toHaveURL(/\/pending-activation/);

    // Super Admin logs in & activates both users in /admin/users
    await loginViaUI(adminPage, ADMIN_EMAIL, ADMIN_PASSWORD);
    await adminPage.getByRole('link', { name: 'User Management' }).click();
    await expect(adminPage).toHaveURL(/\/admin\/users/);

    const searchInput = adminPage.getByPlaceholder('Search by username or email...');
    for (const email of [U1_EMAIL, U2_EMAIL]) {
      await searchInput.fill(email);
      const row = adminPage.locator('tr', { hasText: email });
      await expect(row).toBeVisible();
      await row.getByRole('button', { name: 'Activate' }).click();
      await expect(row.getByText('Active')).toBeVisible();
    }

    // Both activated General Users log in
    await loginViaUI(user1Page, U1_EMAIL, TEST_USER_PASSWORD);
    await loginViaUI(user2Page, U2_EMAIL, TEST_USER_PASSWORD);

    // General User cannot access /admin/users
    await user1Page.goto('/admin/users');
    await expect(user1Page.getByText('Access Restricted')).toBeVisible();
    await user1Page.goto('/');
  });

  test('2. Page CRUD, Sharing & Role Permissions (Owner / Viewer / Editor / Unauthorized)', async () => {
    // User 1 creates Page A
    await user1Page.getByRole('button', { name: 'New Page' }).first().click();
    await user1Page.getByLabel('Page title').fill(PAGE_A_TITLE);
    await user1Page.getByRole('button', { name: 'Create Page' }).click();
    await expect(user1Page).toHaveURL(/\/pages\/[0-9a-f-]+/);
    pageAId = user1Page.url().split('/pages/')[1].split('?')[0];

    // Rename Page A
    await user1Page.getByRole('button', { name: 'Rename' }).click();
    await user1Page.getByLabel('Page title').fill(PAGE_A_RENAMED);
    await user1Page.getByRole('button', { name: 'Save changes' }).click();
    await expect(user1Page.getByRole('heading', { name: PAGE_A_RENAMED })).toBeVisible();

    // Create Page B for cross-page move later
    await user1Page.getByRole('button', { name: 'New Page' }).first().click();
    await user1Page.getByLabel('Page title').fill(PAGE_B_TITLE);
    await user1Page.getByRole('button', { name: 'Create Page' }).click();
    await expect(user1Page.getByRole('heading', { name: PAGE_B_TITLE })).toBeVisible();
    pageBId = user1Page.url().split('/pages/')[1].split('?')[0];
    expect(pageBId).not.toBe(pageAId);

    // User 2 (Unauthorized) cannot view Page A
    await user2Page.goto(`/pages/${pageAId}`);
    await expect(user2Page.getByText('Access Denied')).toBeVisible();

    // User 1 goes back to Page A and shares with User 2 as Viewer
    await user1Page.goto(`/pages/${pageAId}`);
    await user1Page.getByRole('button', { name: 'Share' }).click();
    await user1Page.getByPlaceholder('Invite by user email...').fill(U2_EMAIL);
    // Role select defaults or set to VIEWER
    await user1Page.locator('form select').selectOption('VIEWER');
    await user1Page.locator('form button[type="submit"]').click();
    await expect(user1Page.getByText(U2_EMAIL)).toBeVisible();

    // User 2 refreshes Page A -> Viewer read-only mode
    await user2Page.goto(`/pages/${pageAId}`);
    await expect(user2Page.getByText('You have read-only Viewer access on this page.')).toBeVisible();
    await expect(user2Page.getByRole('button', { name: 'Add block' })).toHaveCount(0);

    // User 1 upgrades User 2 to Editor
    const memberRow = user1Page.locator('div', { hasText: U2_EMAIL }).filter({ has: user1Page.locator('select') }).last();
    await memberRow.locator('select').selectOption('EDITOR');
    await user1Page.getByRole('button', { name: 'Close dialog' }).click();

    // User 2 reloads -> now Editor (can add blocks, cannot Share/Delete page)
    await user2Page.reload();
    await expect(user2Page.getByRole('button', { name: 'Add block' }).first()).toBeVisible();
    await expect(user2Page.getByRole('button', { name: 'Share' })).toHaveCount(0);
  });

  test('3. Block Editor (6 Types), Nested Toggle 3 Levels, Mouse Drag & Drop, Cross-Page Move', async () => {
    await user1Page.goto(`/pages/${pageAId}`);

    // 1) Heading block
    await user1Page.getByRole('button', { name: 'Add block' }).first().click();
    await user1Page.getByRole('menuitem', { name: /Heading/ }).click();
    const headingInput = user1Page.getByPlaceholder('Heading text...').first();
    await headingInput.fill(`Architecture Overview ${RUN_ID}`);
    await headingInput.blur();
    await expect(user1Page.getByText('Saved').first()).toBeVisible();

    // 2) Text block with unique search token
    await user1Page.getByRole('button', { name: 'Add block' }).last().click();
    await user1Page.getByRole('menuitem', { name: /Text/ }).click();
    const textArea = user1Page.getByPlaceholder('Write something...').first();
    await textArea.fill(`Initial body text with ${UNIQUE_SEARCH_TOKEN}`);
    await textArea.blur();
    await expect(user1Page.getByText('Saved').first()).toBeVisible();

    // 3) Post block
    await user1Page.getByRole('button', { name: 'Add block' }).last().click();
    await user1Page.getByRole('menuitem', { name: /Post/ }).click();
    const postTitle = user1Page.getByPlaceholder('Post title (required)').first();
    await postTitle.fill(`Release Notes ${RUN_ID}`);
    await user1Page.getByPlaceholder('Write post content...').first().fill('Shipped Phase 7 audit.');
    await user1Page.getByPlaceholder('Add tag and press Enter (max 5)').first().fill('release');
    await user1Page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(user1Page.getByText(`By ${U1_USERNAME}`)).toBeVisible();

    // 4) Checklist block
    await user1Page.getByRole('button', { name: 'Add block' }).last().click();
    await user1Page.getByRole('menuitem', { name: /Checklist/ }).click();
    await user1Page.getByPlaceholder('New checklist item...').first().fill('Verify E2E checklist');
    await user1Page.getByRole('button', { name: 'Add item' }).click();
    await expect(user1Page.locator('input[value="Verify E2E checklist"]')).toBeVisible();

    // 5) Image modal opens cleanly (6th type UI verified; live upload depends on Cloudinary env)
    await user1Page.getByRole('button', { name: 'Add block' }).last().click();
    await user1Page.getByRole('menuitem', { name: /Image/ }).click();
    await expect(user1Page.getByText('Choose image (JPG, PNG, WebP · max 5 MB)')).toBeVisible();
    await user1Page.getByRole('button', { name: 'Close dialog' }).click();

    // 6) Nested Toggle up to 3 levels
    await user1Page.getByRole('button', { name: 'Add block' }).last().click();
    await user1Page.getByRole('menuitem', { name: /Toggle/ }).click();
    const t1Input = user1Page.getByPlaceholder('Toggle section title...').first();
    await t1Input.fill(`Toggle L1 ${RUN_ID}`);
    await Promise.all([
      user1Page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/blocks/') && r.ok()),
      t1Input.blur(),
    ]);

    // Add child Toggle L2 inside L1
    await user1Page.getByRole('button', { name: 'Add block inside toggle' }).first().click();
    await user1Page.getByRole('menuitem', { name: /Toggle/ }).click();
    await expect(user1Page.getByPlaceholder('Toggle section title...')).toHaveCount(2);
    const t2Input = user1Page.getByPlaceholder('Toggle section title...').nth(1);
    await t2Input.fill(`Toggle L2 ${RUN_ID}`);
    await Promise.all([
      user1Page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/blocks/') && r.ok()),
      t2Input.blur(),
    ]);

    // Add child Text inside Toggle L2 (for cross-page subtree verification)
    await user1Page.getByRole('button', { name: 'Add block inside toggle' }).nth(1).click();
    await user1Page.getByRole('menuitem', { name: /Text/ }).click();
    await expect(user1Page.getByPlaceholder('Write something...')).toHaveCount(2);
    const childText = user1Page.getByPlaceholder('Write something...').last();
    await childText.fill(`Subtree Child ${RUN_ID}`);
    await Promise.all([
      user1Page.waitForResponse((r) => r.request().method() === 'PATCH' && r.url().includes('/api/blocks/') && r.ok()),
      childText.blur(),
    ]);

    // Real Mouse Drag & Drop: drag first block handle onto second block card and verify order changed
    const blockCards = user1Page.locator('[data-block-id]');
    const firstIdBefore = await blockCards.nth(0).getAttribute('data-block-id');
    const secondIdBefore = await blockCards.nth(1).getAttribute('data-block-id');
    expect(firstIdBefore).toBeTruthy();
    expect(secondIdBefore).toBeTruthy();
    const dragHandles = user1Page.locator('[title="Drag to reorder or drop into a toggle"]');
    await expect(dragHandles.first()).toBeVisible();
    await blockCards.nth(0).dragTo(blockCards.nth(1));
    await expect(blockCards.nth(0)).toHaveAttribute('data-block-id', secondIdBefore!);
    await expect(blockCards.nth(1)).toHaveAttribute('data-block-id', firstIdBefore!);

    // Cross-page Move: move Toggle L1 (with its subtree) to Page B
    const toggleCard = user1Page
      .locator('[data-block-id]')
      .filter({ has: user1Page.getByPlaceholder('Toggle section title...') })
      .first();
    await toggleCard.locator('[title="Move to..."]').first().click();
    await user1Page.getByLabel('Destination page').selectOption(pageBId);
    await user1Page.getByRole('button', { name: 'Move block' }).click();
    await expect(user1Page.getByText('Block moved')).toBeVisible();

    // Verify Toggle L1 + nested child arrived on Page B
    await user1Page.goto(`/pages/${pageBId}`);
    await expect(user1Page.getByPlaceholder('Toggle section title...').first()).toHaveValue(`Toggle L1 ${RUN_ID}`);
    await expect(user1Page.getByPlaceholder('Write something...').first()).toHaveValue(`Subtree Child ${RUN_ID}`);
  });

  test('4. Soft Delete, Trash & Restore + Revision History', async () => {
    await user1Page.goto(`/pages/${pageBId}`);

    // Delete Toggle L1 on Page B
    const toggleCard = user1Page.locator('[data-block-id]').first();
    await toggleCard.locator('[title="Delete block"]').first().click();
    await user1Page.getByRole('button', { name: 'Move to Trash' }).click();
    await expect(user1Page.getByText('This page is empty')).toBeVisible();

    // Restore from Page Trash
    await user1Page.getByRole('button', { name: 'Trash' }).first().click();
    await expect(user1Page.getByRole('button', { name: 'Restore' }).first()).toBeVisible();
    await user1Page.getByRole('button', { name: 'Restore' }).first().click();
    await expect(user1Page.getByText('Block restored')).toBeVisible();
    await user1Page.getByRole('button', { name: 'Close dialog' }).click();

    // Verify block & child returned
    await expect(user1Page.getByPlaceholder('Toggle section title...').first()).toHaveValue(`Toggle L1 ${RUN_ID}`);
    await expect(user1Page.getByPlaceholder('Write something...').first()).toHaveValue(`Subtree Child ${RUN_ID}`);

    // Open Revision History
    const restoredCard = user1Page.locator('[data-block-id]').first();
    await restoredCard.locator('[title="Revision history"]').first().click();
    await expect(user1Page.getByText('Revision History')).toBeVisible();
    await expect(user1Page.getByText('Restored', { exact: true }).first()).toBeVisible();
    await expect(user1Page.getByText('Deleted', { exact: true }).first()).toBeVisible();
    await user1Page.getByRole('button', { name: 'Close dialog' }).click();
  });

  test('5. Publish -> Unauthenticated Public Page Read-Only -> Unpublish', async ({ browser }) => {
    await user1Page.goto(`/pages/${pageAId}`);
    await user1Page.getByRole('button', { name: 'Share' }).click();
    await user1Page.getByRole('button', { name: 'Publish' }).click();
    await expect(user1Page.getByText('Page published')).toBeVisible();

    const openLink = user1Page.getByRole('link', { name: 'Open public page' });
    const href = await openLink.getAttribute('href');
    expect(href).toMatch(/\/p\/[^/]+$/);
    publicSlug = href!.split('/p/')[1];
    await user1Page.getByRole('button', { name: 'Close dialog' }).click();

    // Unauthenticated context visits Public Page
    const anonCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const anonPage = await anonCtx.newPage();
    attachErrorListeners(anonPage, 'anon');

    await anonPage.goto(`/p/${publicSlug}`);
    await expect(anonPage.getByText('Public Read-only')).toBeVisible();
    await expect(anonPage.getByRole('heading', { name: PAGE_A_RENAMED })).toBeVisible();
    await expect(anonPage.getByText(UNIQUE_SEARCH_TOKEN)).toBeVisible();
    // Ensure owner email is NOT leaked
    await expect(anonPage.getByText(U1_EMAIL)).toHaveCount(0);
    await expect(anonPage.getByRole('button', { name: 'Add block' })).toHaveCount(0);

    // Unpublish Page A
    await user1Page.getByRole('button', { name: 'Share' }).click();
    await user1Page.getByRole('button', { name: 'Unpublish' }).click();
    await expect(user1Page.getByText('Page unpublished')).toBeVisible();
    await user1Page.getByRole('button', { name: 'Close dialog' }).click();

    // Public URL now unavailable
    await anonPage.reload();
    await expect(anonPage.getByText('Page Not Available')).toBeVisible();
    await anonCtx.close();
  });

  test('6. Global Permission-Based Search & Scroll-to-Block', async () => {
    await user1Page.getByRole('link', { name: 'Search' }).click();
    await expect(user1Page).toHaveURL(/\/search/);
    await user1Page.getByPlaceholder('Type keywords to search blocks...').fill(UNIQUE_SEARCH_TOKEN);
    const resultCard = user1Page.locator('main a[href*="?block="]').first();
    await expect(resultCard).toBeVisible();
    await expect(resultCard).toContainText(UNIQUE_SEARCH_TOKEN);
    await resultCard.click();
    await expect(user1Page).toHaveURL(new RegExp(`/pages/${pageAId}\\?block=`));
  });

  test('7. Real-Time SSE, Draft Preservation, HTTP 409 Conflict & Access Revocation', async () => {
    // Both User 1 and User 2 (Editor) open Page A
    await user1Page.goto(`/pages/${pageAId}`);
    await user2Page.goto(`/pages/${pageAId}`);

    await expect(user1Page.getByText('Live', { exact: true }).first()).toBeVisible();
    await expect(user2Page.getByText('Live', { exact: true }).first()).toBeVisible();

    // User 2 starts typing an unsaved draft in the Text block (does NOT blur/save yet)
    const u2Text = user2Page.getByPlaceholder('Write something...').first();
    await u2Text.click();
    await u2Text.fill(`USER2_UNSAVED_DRAFT_${RUN_ID}`);

    // User 1 edits and saves the SAME Text block -> triggers SSE to User 2
    const u1Text = user1Page.getByPlaceholder('Write something...').first();
    await u1Text.click();
    await u1Text.fill(`USER1_COMMITTED_${RUN_ID}`);
    await u1Text.blur();
    await expect(user1Page.getByText('Saved').first()).toBeVisible();

    // Wait briefly for SSE delivery; User 2's unsaved draft MUST be preserved!
    await user2Page.waitForTimeout(800);
    await expect(u2Text).toHaveValue(`USER2_UNSAVED_DRAFT_${RUN_ID}`);

    // Now User 2 tries to save stale version -> triggers HTTP 409 Conflict Modal with preserved draft
    await u2Text.blur();
    await expect(user2Page.getByText('Edit Conflict Detected (HTTP 409)')).toBeVisible();
    await expect(user2Page.locator('pre', { hasText: `USER2_UNSAVED_DRAFT_${RUN_ID}` })).toBeVisible();
    await user2Page.getByRole('button', { name: 'Load latest version' }).click();
    await expect(u2Text).toHaveValue(`USER1_COMMITTED_${RUN_ID}`);

    // Access Revocation while User 2 has Page A open
    await user1Page.getByRole('button', { name: 'Share' }).click();
    await user1Page.getByRole('button', { name: 'Remove' }).first().click();
    await expect(user1Page.getByText('Access revoked').first()).toBeVisible();
    await user1Page.getByRole('button', { name: 'Close dialog' }).click();

    // User 2 should immediately be notified / redirected out of Page A
    await expect(user2Page.getByText('Access revoked').first()).toBeVisible();
  });

  test('8. TH/EN Language Switch, Mobile Responsive & Zero Console/5xx Errors', async () => {
    await user1Page.goto('/');

    // Switch to Thai via Language Dropdown
    await user1Page.getByRole('button', { name: 'Language switcher' }).first().click();
    await user1Page.getByRole('option', { name: /ภาษาไทย/ }).click();
    await expect(user1Page.getByText('สร้างหน้าใหม่').first()).toBeVisible();

    // Persists after reload
    await user1Page.reload();
    await expect(user1Page.getByText('สร้างหน้าใหม่').first()).toBeVisible();

    // Switch back to English
    await user1Page.getByRole('button', { name: 'Language switcher' }).first().click();
    await user1Page.getByRole('option', { name: /English/ }).click();
    await expect(user1Page.getByText('New Page').first()).toBeVisible();

    // Mobile viewport check (390x844)
    await user1Page.setViewportSize({ width: 390, height: 844 });
    await user1Page.goto(`/pages/${pageAId}`);
    await expect(user1Page.getByRole('button', { name: 'Open menu' })).toBeVisible();
    await user1Page.getByRole('button', { name: 'Open menu' }).click();
    await expect(user1Page.getByRole('button', { name: 'Close sidebar' })).toBeVisible();

    // Assert zero uncaught page errors and zero 5xx network errors across all sessions
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
