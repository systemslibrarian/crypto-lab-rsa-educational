import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('the native Python download exposes its local permissions notice', async ({ page }) => {
  await page.goto('./#challenge');

  const notice = page.locator('#student-native-kit-notice');
  const download = page.getByRole('link', { name: 'Download the Python kit' });
  await expect(notice).toBeVisible();
  await expect(notice).toContainText('Run only your own or trusted Python files');
  await expect(page.locator('#student-native-kit-notice + #student-python-kit')).toBeVisible();
  await expect(download).toHaveAccessibleDescription(/local account’s permissions/);
  await expect(page.locator('#student-python-fallback a')).toHaveAttribute(
    'aria-describedby', /\bstudent-native-kit-notice\b/,
  );

  const scan = await new AxeBuilder({ page }).include('#student-native-kit-notice').include('#student-python-kit')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});
