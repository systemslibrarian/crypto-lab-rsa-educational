import { expect, test } from '@playwright/test';
import { boot } from './gate';

const expected = [
  ['doi:10.21236/ada606588', 'https://doi.org/10.21236/ada606588'],
  ['Official source (no DOI)', 'https://eprint.iacr.org/2012/369'],
  ['doi:10.48550/arxiv.1802.03367', 'https://doi.org/10.48550/arxiv.1802.03367'],
  ['doi:10.17487/rfc8017', 'https://doi.org/10.17487/rfc8017'],
  ['doi:10.1007/11894063_27', 'https://doi.org/10.1007/11894063_27'],
] as const;

test('Further reading is visible on initial load outside main in pinned order', async ({ page }) => {
  await boot(page, 'dark');
  const section = page.locator('#lecture-reading');
  await expect(section).toBeVisible();
  await expect(section.getByRole('heading', { name: 'Further reading' })).toBeVisible();
  await expect(page.locator('main #lecture-reading')).toHaveCount(0);
  const links = section.locator('a');
  await expect(links).toHaveCount(expected.length);
  for (let index = 0; index < expected.length; index += 1) {
    await expect(links.nth(index)).toHaveText(expected[index]![0]);
    await expect(links.nth(index)).toHaveAttribute('href', expected[index]![1]);
  }
});
