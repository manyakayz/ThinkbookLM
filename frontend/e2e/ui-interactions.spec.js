import { test, expect } from '@playwright/test';

// Covers: Analytics, Settings, Share + Copy, document deletion, document
// re-indexing, notebook deletion. Every test registers its own unique user
// against the isolated E2E backend (see playwright.config.js).

const FAKE_OLLAMA = !process.env.E2E_REAL_OLLAMA;
const FAKE_OLLAMA_URL = 'http://127.0.0.1:11435';

async function registerAndCreateNotebook(page, notebookName) {
  const email = `e2e_ui_${Date.now()}_${Math.floor(Math.random() * 1e6)}@example.com`;
  const password = 'ValidPassword123';
  await page.goto('/');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByPlaceholder('Jane Doe').fill('UI Tester');
  await page.getByPlaceholder('name@example.com').fill(email);
  await page.getByPlaceholder('At least 8 characters').fill(password);
  await page.getByPlaceholder('Re-enter your password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('button', { name: /Create notebook/i })).toBeVisible();
  await createNotebook(page, notebookName);
  return { email, password };
}

async function createNotebook(page, name) {
  await page.getByRole('button', { name: /Create notebook/i }).click();
  await page.getByPlaceholder('e.g., Biology Chapter 4, Product Specs...').fill(name);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('button', { name: new RegExp(name) })).toBeVisible();
}

async function uploadTxt(page, filename, text) {
  await page.locator('input[type="file"]').setInputFiles({
    name: filename,
    mimeType: 'text/plain',
    buffer: Buffer.from(text),
  });
  await expect(page.getByText(filename)).toBeVisible();
}

const BIO = 'Photosynthesis is the process by which green plants convert sunlight, water, and carbon dioxide into glucose and oxygen inside chloroplasts.';

async function notebooksFromApi(page) {
  const res = await page.request.get('/api/notebooks');
  expect(res.ok()).toBeTruthy();
  const body = await res.json();
  return Array.isArray(body) ? body : body.notebooks || body.items || [];
}

test.describe('ThinkbookLM UI interactions', () => {
  test('Analytics modal shows notebook and source counts', async ({ page }) => {
    await registerAndCreateNotebook(page, 'Analytics NB');
    if (FAKE_OLLAMA) {
      await uploadTxt(page, 'analytics_doc.txt', BIO);
      await expect(page.getByText('Indexed').first()).toBeVisible();
    } else {
      await uploadTxt(page, 'analytics_doc.txt', BIO);
    }

    await page.getByTitle('Notebook Analytics').click();
    await expect(page.getByText('📊 Notebook Analytics')).toBeVisible();
    await expect(page.getByText('Active Notebook')).toBeVisible();
    await expect(page.getByText('Analytics NB').last()).toBeVisible();
    // Counter cards: label followed by its value.
    const card = (label) => page.getByText(label, { exact: true }).locator('xpath=following-sibling::div[1]');
    await expect(card('Total Notebooks')).toHaveText('1');
    await expect(card('Notebook Sources')).toHaveText('1');
    if (FAKE_OLLAMA) await expect(card('Indexed Sources')).toHaveText('1');
    await expect(card('Total Size')).toContainText('MB');

    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByText('📊 Notebook Analytics')).toBeHidden();
  });

  test('Settings modal shows account and local service health', async ({ page }) => {
    const { email } = await registerAndCreateNotebook(page, 'Settings NB');

    await page.getByTitle('System Settings & Service Health').click();
    await expect(page.getByText('⚙️ System Settings & Health')).toBeVisible();
    await expect(page.getByText('UI Tester', { exact: true }).last()).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();
    await expect(page.getByText('Local Services Health')).toBeVisible();
    const row = (svc) => page.getByText(svc, { exact: true }).locator('xpath=..');
    await expect(row('postgres')).toContainText('Reachable');
    await expect(row('chroma')).toContainText('Reachable');
    if (FAKE_OLLAMA) await expect(row('ollama')).toContainText('Reachable');

    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.getByText('⚙️ System Settings & Health')).toBeHidden();
  });

  test('Share and Copy put the notebook summary + link on the clipboard', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: 'http://localhost:5174' });
    await registerAndCreateNotebook(page, 'Share NB');
    await uploadTxt(page, 'share_doc.txt', BIO);

    // Copy button
    await page.getByTitle('Copy Link').click();
    await expect(page.getByTitle('Copy Link')).toContainText('Copied!');
    let clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain('ThinkbookLM Notebook: Share NB (1 sources)');
    expect(clip).toContain('http://localhost:5174');
    await expect(page.getByTitle('Copy Link')).toContainText('Copy', { timeout: 10000 });
    await expect(page.getByTitle('Copy Link')).not.toContainText('Copied!');

    // Share button copies the same summary
    await page.evaluate(() => navigator.clipboard.writeText('reset'));
    await page.getByTitle('Share Notebook Summary').click();
    await expect(page.getByTitle('Copy Link')).toContainText('Copied!');
    clip = await page.evaluate(() => navigator.clipboard.readText());
    expect(clip).toContain('ThinkbookLM Notebook: Share NB (1 sources)');
  });

  test('Document deletion removes the source (confirm dialog, UI and API)', async ({ page }) => {
    await registerAndCreateNotebook(page, 'Delete Doc NB');
    await uploadTxt(page, 'to_delete.txt', BIO);
    await uploadTxt(page, 'to_keep.txt', 'Mitochondria are the powerhouse of the cell and produce ATP.');

    // Dismissing the confirm dialog must NOT delete.
    page.once('dialog', (d) => d.dismiss());
    await page.getByText('to_delete.txt').locator('xpath=ancestor::div[.//button[@title="Delete document"]][1]').getByTitle('Delete document').click();
    await expect(page.getByText('to_delete.txt')).toBeVisible();

    // Accepting it deletes only that document.
    page.once('dialog', (d) => {
      expect(d.message()).toContain('to_delete.txt');
      d.accept();
    });
    await page.getByText('to_delete.txt').locator('xpath=ancestor::div[.//button[@title="Delete document"]][1]').getByTitle('Delete document').click();
    await expect(page.getByText('to_delete.txt')).toBeHidden();
    await expect(page.getByText('to_keep.txt')).toBeVisible();

    // Stays deleted after reload.
    await page.reload();
    await expect(page.getByText('to_keep.txt')).toBeVisible();
    await expect(page.getByText('to_delete.txt')).toBeHidden();
  });

  test('Document re-indexing recovers a failed index', async ({ page, request }) => {
    test.skip(!FAKE_OLLAMA, 'Needs the fake Ollama to force an embedding failure.');
    await registerAndCreateNotebook(page, 'Reindex NB');

    // Force embedding to fail so the upload ends up "Failed" (not indexed).
    await request.post(`${FAKE_OLLAMA_URL}/__mode`, { data: { embed_fail: true } });
    try {
      await uploadTxt(page, 'reindex_me.txt', BIO);
      await expect(page.getByText('Failed').first()).toBeVisible();
      await expect(page.getByTitle('Re-index document')).toBeVisible();
    } finally {
      await request.post(`${FAKE_OLLAMA_URL}/__mode`, { data: { embed_fail: false } });
    }

    await page.getByTitle('Re-index document').click();
    await expect(page.getByText('Indexed').first()).toBeVisible();
    await expect(page.getByText('Failed')).toBeHidden();
    await expect(page.getByTitle('Re-index document')).toBeHidden();
  });

  test('Notebook deletion removes only the chosen notebook', async ({ page }) => {
    await registerAndCreateNotebook(page, 'Keep Notebook');
    await createNotebook(page, 'Doomed Notebook');
    expect((await notebooksFromApi(page)).length).toBe(2);

    const deleteInRow = (name) =>
      page
        .getByText(/^Your Notebooks \(\d+\)$/)
        .locator('xpath=..')
        .getByText(name, { exact: true })
        .locator('xpath=ancestor::div[.//button[@title="Delete notebook"]][1]')
        .getByTitle('Delete notebook');

    // Open the switcher (header button shows the active notebook).
    await page.getByRole('button', { name: /Doomed Notebook/ }).click();

    // Dismiss confirm -> nothing deleted.
    page.once('dialog', (d) => d.dismiss());
    await deleteInRow('Doomed Notebook').click();
    expect((await notebooksFromApi(page)).length).toBe(2);

    // Accept confirm -> only that notebook is deleted.
    page.once('dialog', (d) => {
      expect(d.message()).toContain('Doomed Notebook');
      d.accept();
    });
    await deleteInRow('Doomed Notebook').click();
    await expect(page.getByRole('button', { name: /Keep Notebook/ })).toBeVisible();
    await expect.poll(async () => (await notebooksFromApi(page)).map((n) => n.name)).toEqual(['Keep Notebook']);

    await page.reload();
    await expect(page.getByRole('button', { name: /Keep Notebook/ })).toBeVisible();
    await expect(page.getByText('Doomed Notebook')).toBeHidden();
  });
});
