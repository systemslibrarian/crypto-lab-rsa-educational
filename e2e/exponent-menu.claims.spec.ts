import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('a valid selected exponent survives a change in the suggested exponents', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('./#keygen');
  const keygen = page.locator('#keygen');
  const q = keygen.getByRole('spinbutton', { name: 'Prime q' });
  const exponent = keygen.getByRole('combobox', { name: 'Exponent e' });
  const generate = keygen.getByRole('button', { name: 'Generate', exact: true });

  await q.fill('271');
  await exponent.selectOption('47');
  await q.fill('263');
  await expect(exponent).toHaveValue('47');
  await expect(q).toBeFocused();
  await expect(keygen.getByRole('status')).toContainText('Other panels still use the generated key n = 67591, e = 17');

  await generate.press('Enter');
  await expect(generate).toBeFocused();
  await expect(keygen.locator('.steps')).toContainText('44239');
  await expect(page.locator('#encrypt .io-row').filter({ hasText: 'Ciphertext c' })).toContainText('58706');
  const scan = await new AxeBuilder({ page }).include('#keygen')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});
