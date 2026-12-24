import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('signature verification explains the public key and the claimed signer', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 844 });
  await page.goto('.');
  const signing = page.locator('#sign');
  const message = signing.getByRole('textbox', { name: 'Message to sign' });

  await message.fill('Classroom receipt\nApproved');
  await expect(signing.getByRole('status')).toContainText('matches under this public key');
  await expect(signing).toContainText('a trusted link between that key and the claimed signer');
  await expect(signing.getByRole('link', { name: 'RSASSA-PSS' }))
    .toHaveAttribute('href', 'https://www.rfc-editor.org/rfc/rfc8017.html#section-8.1');

  const scan = await new AxeBuilder({ page }).include('#sign')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});
