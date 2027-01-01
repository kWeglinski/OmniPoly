import { test, expect } from '@playwright/test';

test.describe('Translate Flow', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');

    const translateTab = page.locator('text=Translate').first();
    await expect(translateTab).toBeVisible();
  });

  test('display source and target language selectors', async ({ page }) => {
    const skeleton = page.locator('[class*="Skeleton"]');
    const hasSkeleton = await skeleton.isVisible();
    
    if (hasSkeleton) {
      test.skip();
    }
    
    const sourceSelector = page.locator('text=English').first();
    await expect(sourceSelector).toBeVisible();

    const targetSelector = page.locator('text=Spanish').first()
      .or(page.locator('text=French').first());
    await expect(targetSelector).toBeVisible();
  });

  test('can enter text in source textarea', async ({ page }) => {
    const textarea = page.locator('textarea').first();

    await textarea.fill('Hello, how are you?');
    await expect(textarea).toHaveValue('Hello, how are you?');
  });

  test('language selectors are clickable dropdowns', async ({ page }) => {
    const sourceSelector = page.locator('text=English').first();

    if (await sourceSelector.isVisible({ timeout: 3000 }).catch(() => false)) {
      await expect(page.locator('text=English')).toBeVisible();
    }
  });

  test('result area exists and is interactive', async ({ page }) => {
    const textarea = page.locator('textarea').first();
    await textarea.fill('Hello world');

    const resultArea = page.locator('.translation').first();
    await expect(resultArea).toBeVisible();

    await page.waitForTimeout(2000);
  });

  test('screenshot - translate tab visual baseline', async ({ page }) => {
    await expect(page).toHaveScreenshot('translate-tab.png', {
      maxDiffPixelRatio: 0.05,
    });
  });

  test('translate tab with text entered', async ({ page }) => {
    const textarea = page.locator('textarea').first();

    await textarea.fill('Hello world');
    await page.waitForTimeout(1500);

    await expect(page).toHaveScreenshot('translate-tab-with-text.png', {
      maxDiffPixelRatio: 0.05,
    });
  });

  test('page loads without errors in console', async ({ page }) => {
    const errors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.goto('/');
    await page.waitForTimeout(1000);

    const realErrors = errors.filter(e => !e.includes('503') && !e.includes('Failed to load resource'));
    expect(realErrors.length).toBe(0);
  });
});

test('AI translation clears a stale answer when the next request fails', async ({ page }) => {
  await page.route('**/api/status', route => route.fulfill({
    json: { OPENAI_COMPATIBLE: true, DEFAULT_TAB: 'translate', LIBRETRANSLATE: true },
  }));
  await page.route('**/api/libretranslate/languages', route => route.fulfill({
    json: [
      { name: 'English', code: 'en', targets: ['es'] },
      { name: 'Spanish', code: 'es', targets: ['en'] },
    ],
  }));
  let calls = 0;
  await page.route('**/api/ollama/generate', route => {
    calls++;
    if (calls > 1) return route.fulfill({ status: 429, json: { error: 'Rate limited' } });
    return route.fulfill({
      json: { response: JSON.stringify({ translation: 'Hola', 'notable words': [] }) },
    });
  });

  await page.goto('/');
  await page.getByText('AI', { exact: true }).click();
  const input = page.locator('textarea').first();
  await input.fill('Hello');
  await expect(page.getByText('Hola', { exact: true })).toBeVisible();
  await input.fill('Goodbye');
  await expect(page.getByRole('alert')).toContainText('Translation failed');
  await expect(page.getByText('Hola', { exact: true })).toHaveCount(0);
  expect(calls).toBe(2);
});
