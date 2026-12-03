import { test, expect } from '@playwright/test';

// Rendered views for LLM output: chat Markdown, flashcards, quiz, mind map.
// Uses the deterministic fake Ollama of the isolated E2E stack, so it is skipped
// when E2E_REAL_OLLAMA=1 (real model output is not predictable enough to assert).
test.skip(!!process.env.E2E_REAL_OLLAMA, 'needs the deterministic fake Ollama');

async function setup(page) {
  const email = `e2e_views_${Date.now()}_${Math.floor(Math.random() * 1e6)}@example.com`;
  const password = 'ValidPassword123';
  await page.goto('/');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByPlaceholder('Jane Doe').fill('Views Tester');
  await page.getByPlaceholder('name@example.com').fill(email);
  await page.getByPlaceholder('At least 8 characters').fill(password);
  await page.getByPlaceholder('Re-enter your password').fill(password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.getByRole('button', { name: /Create notebook/i }).click();
  await page.getByPlaceholder('e.g., Biology Chapter 4, Product Specs...').fill('Views NB');
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'views_doc.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('Photosynthesis is the process by which green plants convert sunlight, water, and carbon dioxide into glucose and oxygen inside chloroplasts.'),
  });
  await expect(page.getByText('Indexed').first()).toBeVisible();
}

async function generate(page, tool, label) {
  await page.locator('.studio-card', { hasText: tool }).click();
  await page.getByRole('button', { name: `Generate ${label}` }).click();
  await expect(page.getByRole('button', { name: `Regenerate ${label}` })).toBeVisible();
}

test.describe('Rendered LLM output', () => {
  test('chat answers render as Markdown, not raw text', async ({ page }) => {
    await setup(page);
    await page.getByPlaceholder(/Ask a question about/i).fill('What does photosynthesis convert sunlight into?');
    await page.getByTitle('Send message').click();
    await expect(page.getByText('Grounded Answer')).toBeVisible();
    const md = page.locator('.md-viewer').last();
    await expect(md.locator('h2', { hasText: 'Summary' })).toBeVisible();
    await expect(md.locator('li strong')).toHaveCount(2);
    await expect(md).not.toContainText('**');
    await expect(md).not.toContainText('## ');
  });

  test('flashcards render as flip cards', async ({ page }) => {
    await setup(page);
    await generate(page, 'Flashcards', 'Flashcards');
    const view = page.getByTestId('flashcards-view');
    await expect(view).toContainText('Card 1 of 2');
    await expect(view).not.toContainText('"cards"');
    await expect(view.locator('.fc-card.is-flipped')).toHaveCount(0);
    await view.locator('.fc-card').click();
    await expect(view.locator('.fc-card.is-flipped')).toHaveCount(1);
    await view.getByRole('button', { name: /Next/ }).click();
    await expect(view).toContainText('Card 2 of 2');
    await view.getByRole('button', { name: 'Mark as known' }).click();
    await expect(view).toContainText('1 known');
    await view.getByRole('button', { name: 'View all' }).click();
    await expect(view.locator('.fc-card')).toHaveCount(2);
  });

  test('quiz: select options, submit, see correct/wrong answers with explanations', async ({ page }) => {
    await setup(page);
    await generate(page, 'Quiz', 'Quiz');
    const quiz = page.getByTestId('quiz-view');
    await expect(quiz).toContainText('Question 1 of 2');
    await expect(quiz.getByRole('button', { name: /Next/ })).toBeDisabled();
    // Q1: correct option (index 0)
    await quiz.getByRole('radio', { name: /Glucose and oxygen/ }).click();
    await quiz.getByRole('button', { name: /Next/ }).click();
    // Q2: wrong on purpose (correct is Chloroplasts)
    await expect(quiz.getByRole('button', { name: 'Submit quiz' })).toBeDisabled();
    await quiz.getByRole('radio', { name: /Nucleus/ }).click();
    await quiz.getByRole('button', { name: 'Submit quiz' }).click();

    const results = page.getByTestId('quiz-results');
    await expect(results).toContainText('1 / 2');
    await expect(results).toContainText('50% correct');
    await expect(results).toContainText('Your answer: A. Nucleus');
    await expect(results).toContainText('Correct answer: B. Chloroplasts');
    await expect(results).toContainText('Chloroplasts hold the chlorophyll.');
    await expect(results).toContainText('Photosynthesis makes glucose and oxygen.');

    await results.getByRole('button', { name: 'Retake quiz' }).click();
    await expect(page.getByTestId('quiz-view')).toContainText('Question 1 of 2');
  });

  test('mind map renders as a node diagram with collapsible branches', async ({ page }) => {
    await setup(page);
    await generate(page, 'Mind Map', 'Mind Map');
    const map = page.getByTestId('mindmap-view');
    await expect(map.locator('svg')).toBeVisible();
    await expect(map.getByTestId('mindmap-node')).toHaveCount(7);
    await expect(map).not.toContainText('"children"');
    await map.getByTestId('mindmap-node').filter({ hasText: 'Inputs' }).click();
    await expect(map.getByTestId('mindmap-node')).toHaveCount(5);
    await map.getByRole('button', { name: 'Expand all' }).click();
    await expect(map.getByTestId('mindmap-node')).toHaveCount(7);
  });
  test('data table renders as a sortable, filterable table', async ({ page }) => {
    await setup(page);
    await generate(page, 'Data Table', 'Data Table');
    const view = page.getByTestId('datatable-view');
    await expect(view.locator('table')).toBeVisible();
    await expect(view).not.toContainText('"tables"');
    await expect(view.locator('tbody tr')).toHaveCount(4);
    await view.getByRole('button', { name: /^Amount/ }).click();
    await expect(view.locator('tbody tr').first()).toContainText('Glucose');
    await view.getByRole('button', { name: /^Amount/ }).click();
    await expect(view.locator('tbody tr').first()).toContainText('Sunlight');
    await view.getByLabel('Filter rows').fill('output');
    await expect(view.locator('tbody tr')).toHaveCount(2);
    await expect(view).toContainText('2 of 4 rows');
    await expect(view.getByRole('button', { name: 'Download CSV' })).toBeVisible();
  });
});
