import { test, expect } from '@playwright/test';

test.describe('ThinkbookLM End-to-End Flows', () => {
  test('registration, notebook, upload, RAG chat, persistence, notes, studio, web search, logout & login', async ({ page }) => {
    const uniqueEmail = `e2e_${Date.now()}@example.com`;
    const password = 'ValidPassword123';

    // 1. Registration
    await page.goto('/');
    await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByPlaceholder('Jane Doe').fill('E2E Tester');
    await page.getByPlaceholder('name@example.com').fill(uniqueEmail);
    await page.getByPlaceholder('At least 8 characters').fill(password);
    await page.getByPlaceholder('Re-enter your password').fill(password);
    await page.getByRole('button', { name: 'Create account' }).click();

    // Should land in Workspace
    await expect(page.getByRole('button', { name: /Create notebook/i })).toBeVisible();

    // 2. Notebook creation
    await page.getByRole('button', { name: /Create notebook/i }).click();
    await page.getByPlaceholder('e.g., Biology Chapter 4, Product Specs...').fill('E2E Research Notebook');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page.getByRole('button', { name: /E2E Research Notebook/i })).toBeVisible();

    // 3. Document upload
    const fileInput = page.locator('input[type="file"]');
    await fileInput.setInputFiles({
      name: 'e2e_biology.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(
        'Photosynthesis is the process by which green plants convert sunlight, water, and carbon dioxide into glucose and oxygen inside chloroplasts.'
      ),
    });
    await expect(page.getByText('e2e_biology.txt')).toBeVisible();
    await expect(page.getByText('Indexed').first()).toBeVisible();

    // 4. RAG chat
    const chatInput = page.getByPlaceholder(/Ask a question about/i);
    await chatInput.fill('What does photosynthesis convert sunlight into?');
    await page.getByTitle('Send message').click();
    await expect(page.getByText('Grounded Answer')).toBeVisible();
    await expect(page.getByText(/Verified Source References/i)).toBeVisible();

    // 5. Persistent chat history across reload
    await page.reload();
    await expect(page.getByText('What does photosynthesis convert sunlight into?')).toBeVisible();
    await expect(page.getByText('Grounded Answer')).toBeVisible();

    // 6. Notes (create + persistence across reload)
    await page.getByRole('button', { name: 'Add note' }).click();
    await page.getByPlaceholder('Note title (optional)...').fill('E2E Note');
    await page.getByPlaceholder('Write your note or thoughts here...').fill('Chloroplasts capture light energy.');
    await page.getByRole('button', { name: 'Save Note' }).click();
    await expect(page.getByText('E2E Note')).toBeVisible();

    await page.reload();
    await expect(page.getByText('E2E Note')).toBeVisible();
    await expect(page.getByText('Chloroplasts capture light energy.')).toBeVisible();

    // 7. Studio generation (Flashcards)
    await page.locator('.studio-card', { hasText: 'Flashcards' }).click();
    await page.getByRole('button', { name: 'Generate Flashcards' }).click();
    await expect(page.getByRole('button', { name: 'Regenerate Flashcards' })).toBeVisible();
    await page.getByRole('button', { name: 'Close' }).click();
    await expect(page.getByText(/Studio Creations \(1\)/i)).toBeVisible();

    // 8. Web Search (external URL ingestion) & Fast Research (Wikipedia topic)
    await page.getByRole('button', { name: '🌐 Web' }).click();
    await page.getByPlaceholder('Enter URL or search topic...').fill('https://example.com');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText(/example\.com/i)).toBeVisible();

    await page.getByRole('button', { name: '🔍 Fast Research' }).click();
    await page.getByPlaceholder('Research topic (multi-article)...').fill('Photosynthesis');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    await expect(page.getByText(/web_Photosynthesis/i)).toBeVisible();

    // 9. Logout & Login
    await page.getByTitle(/E2E Tester/i).click();
    await page.getByRole('button', { name: /Sign out/i }).click();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();

    await page.getByPlaceholder('name@example.com').fill(uniqueEmail);
    await page.getByPlaceholder('••••••••').fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByRole('button', { name: /E2E Research Notebook/i })).toBeVisible();
  });
});
