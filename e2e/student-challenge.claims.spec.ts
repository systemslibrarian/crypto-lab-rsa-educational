import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { boot, NARROW, scan } from './gate';

// The worked attack is the kit's solution file, word for word (src/python-kit.test.ts checks that).
const SOLUTION = readFileSync('python/solutions/reencrypt.py', 'utf8');

async function enter(page: Page): Promise<void> {
  await boot(page, 'dark');
  await expect(page.locator('#challenge')).toBeVisible();
  await expect(page.locator('#student-code')).toBeVisible();
}

async function select(page: Page, id: string): Promise<void> {
  await page.locator('#student-exercise').selectOption(id);
}

async function loadWorked(page: Page): Promise<void> {
  const disclosure = page.locator('#student-worked');
  if ((await disclosure.getAttribute('open')) === null) await disclosure.locator('summary').click();
  await page.locator('#student-load-worked').click();
}

async function runBatch(page: Page, trials: number): Promise<number> {
  await page.locator('#student-trials').fill(String(trials));
  await page.locator('#student-run').click();
  await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
  await expect(page.locator('#student-completed')).toHaveText(String(trials));
  return Number(await page.locator('#student-wins').textContent());
}

test.describe('Python Challenge', () => {
  test.setTimeout(300_000);

  test('standard identity, order, lazy runtime and legacy links remain exact', async ({ page }) => {
    const pythonRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/pyodide/')) pythonRequests.push(request.url());
    });
    await boot(page, 'dark');
    await expect(page.locator('.cl-hero + .challenge-callout a')).toHaveText(
      '🎯 Challenge — write your own attack in Python and measure it →',
    );
    for (const anchor of ['student-adversary', 'attack-challenge', 'challenge']) {
      await page.goto(`#${anchor}`);
      await expect(page).toHaveURL(/#challenge$/);
      await expect(page.locator('#student-code')).toBeVisible();
    }
    await expect(page.locator('#challenge h2')).toHaveText('Challenge');
    await expect(page.locator('.challenge-kind')).toHaveText('Distinguish');
    await expect(page.locator('.challenge-level')).toHaveText('Intermediate');
    await expect(page.locator('#challenge')).toHaveAttribute('data-language', 'python');
    await expect(page.locator('input[name="student-language"]')).toHaveCount(0);
    await expect(page.locator('#student-code')).toHaveValue(/^def adversary\(oracle\) -> int:/);
    expect(
      await page.locator('[data-challenge-part]').evaluateAll((nodes) =>
        nodes.map((node) => (node as HTMLElement).dataset.challengePart),
      ),
    ).toEqual([
      'title',
      'goal',
      'intro',
      'reference',
      'editor',
      'execution',
      'results',
      'solution',
      'share',
      'kit',
    ]);
    await expect(page.locator('#student-python-kit a')).toHaveAttribute(
      'href',
      'rsa-educational-python-kit.zip',
    );
    expect(pythonRequests).toEqual([]);
  });

  test('worked Python attack reaches the independently derived predictions', async ({ page }) => {
    await enter(page);
    await select(page, 'rsa-textbook');
    await loadWorked(page);
    await expect(page.locator('#student-code')).toHaveValue(SOLUTION);
    expect(await runBatch(page, 10)).toBe(10);
    await expect(page.locator('#student-success')).toHaveAttribute('data-value', '1');
    await expect(page.locator('#student-advantage')).toHaveAttribute('data-value', '1');

    await select(page, 'rsa-oaep');
    await page.locator('#student-code').fill(SOLUTION);
    const wins = await runBatch(page, 40);
    expect(wins, 'the named OAEP equality program must remain consistent with chance').toBeGreaterThan(5);
    expect(wins, 'the named OAEP equality program must remain consistent with chance').toBeLessThan(35);
    await expect(page.locator('#student-errors')).toHaveText('0');
  });

  test('edits retire results, no-op events preserve them, reruns are fresh, and duplicates are ignored', async ({ page }) => {
    await enter(page);
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 0\n');
    await page.locator('#student-trials').fill('10');
    await page.locator('#student-run').click();
    const first = await page.locator('#student-state').getAttribute('data-run-id');
    await page.locator('#student-run').dispatchEvent('click');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
    await expect(page.locator('#student-batches-attempted')).toHaveText('1');
    await page.locator('#student-code').dispatchEvent('input');
    await page.locator('#student-trials').dispatchEvent('input');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete');
    await expect(page.locator('#student-state')).toHaveAttribute('data-run-id', first!);
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'complete', { timeout: 180_000 });
    const second = await page.locator('#student-state').getAttribute('data-run-id');
    expect(second).not.toBe(first);
    await expect(page.locator('#student-batches-attempted')).toHaveText('2');
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 1\n');
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'retired');
    await expect(page.locator('#student-state')).toContainText('Run again');
    await expect(page.locator('#student-success')).toHaveText('—');
  });

  test('fail-closed errors identify wrong types, oracle refusal, exception, timeout and oversized sharing', async ({ page }) => {
    await enter(page);
    for (const [source, message] of [
      ['def adversary(oracle) -> int:\n    return 2\n', 'must return the number 0 or 1'],
      [
        'def adversary(oracle) -> int:\n    oracle.challenge((b"A", b"A"))\n    return 0\n',
        'm0 and m1 must differ',
      ],
      ["def adversary(oracle) -> int:\n    raise ValueError('student boom')\n", 'student boom'],
      ['def adversary(oracle) -> int:\n    oracle.public_key(1)\n    return 0\n', 'public_key takes no argument: call oracle.public_key().'],
      [
        'def adversary(oracle) -> int:\n    for _ in range(17):\n        oracle.encrypt(b"A")\n    return 0\n',
        'This game allows at most 16 encrypt calls.',
      ],
      [
        'def adversary(oracle) -> int:\n    oracle.challenge((b"YES", b"NO"))\n    try:\n        oracle.challenge((b"YES", b"NO"))\n    except Exception:\n        pass\n    return 0\n',
        'This game encrypts one challenge.',
      ],
      ['def adversary(oracle) -> int:\n    oracle.challenge((b"A", b"TOOLONG"))\n    return 0\n', 'm1 must be 1 to 3 printable ASCII bytes.'],
    ] as const) {
      await page.locator('#student-code').fill(source);
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
      await expect(page.locator('#student-state')).toContainText(message);
      await expect(page.locator('#student-completed')).toHaveText('0');
    }

    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    while True:\n        pass\n');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
    await expect(page.locator('#student-state')).toContainText('time limit');
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 0\n');
    await runBatch(page, 10);

    await page.locator('#student-code').fill(
      `# ${'x'.repeat(9000)}\ndef adversary(oracle) -> int:\n    return 0\n`,
    );
    await page.locator('#student-share').click();
    await expect(page.locator('#student-share-status')).toContainText('too long to share as a link');
  });

  test('the page accepts what the kit accepts: True, two arguments, bytearray and public_key()', async ({ page }) => {
    // python/tests/test_kit.py (PageConversion) checks the same programs in the kit.
    await enter(page);
    await select(page, 'rsa-textbook');
    await page.locator('#student-code').fill(
      [
        'def adversary(oracle) -> int:',
        '    assert oracle.public_key() == oracle.public_key(None)',
        '    c = oracle.challenge(bytearray(b"YES"), b"NO")["ciphertext"]',
        '    return c != oracle.encrypt(bytearray(b"YES"))',
        '',
      ].join('\n'),
    );
    expect(await runBatch(page, 10)).toBe(10);
    await expect(page.locator('#student-errors')).toHaveText('0');
  });

  test('the card asks for a prediction and keeps the answer in the solution', async ({ page }) => {
    await enter(page);
    for (const id of ['rsa-textbook', 'rsa-oaep']) {
      await select(page, id);
      const predict = page.locator('.student-card-facts div').filter({ hasText: 'Predict before you run' }).locator('dd');
      await expect(predict).toHaveText(/\?$/);
      const card = (await page.locator('#challenge').innerText()).split('Your Python adversary')[0]!;
      expect(card).not.toContain('100%');
      expect(card).not.toContain('About 50%');
    }
  });

  test('runtime-load failure names the cause, links the kit, and recovers', async ({ page }) => {
    await page.route('**/pyodide/**', (route) => route.fulfill({ status: 404, body: 'gone' }));
    await enter(page);
    await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 0\n');
    await page.locator('#student-run').click();
    await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 60_000 });
    await expect(page.locator('#student-state')).toContainText('Python could not be loaded');
    await expect(page.locator('#student-python-fallback a')).toHaveAttribute(
      'href',
      'rsa-educational-python-kit.zip',
    );
    await page.unroute('**/pyodide/**');
    await runBatch(page, 10);
  });

  test('Share my solution puts only code in the fragment and never auto-runs it', async ({ page, context }) => {
    await enter(page);
    await select(page, 'rsa-oaep');
    const source = 'def adversary(oracle) -> int:\n    return 1  # shared\n';
    await page.locator('#student-code').fill(source);
    await page.locator('#student-share').click();
    const link = await page.locator('#student-share-link').inputValue();
    const url = new URL(link);
    expect(url.search).toBe('');
    expect(url.hash.startsWith('#share=')).toBe(true);

    const second = await context.newPage();
    const requests: string[] = [];
    second.on('request', (request) => requests.push(request.url()));
    await second.goto(link);
    await expect(second.locator('#student-code')).toHaveValue(source);
    await expect(second.locator('#student-exercise')).toHaveValue('rsa-oaep');
    await expect(second.locator('#student-share-status')).toContainText('It has not been run');
    await expect(second.locator('#student-attempted')).toHaveText('0');
    expect(requests.some((request) => request.includes('share='))).toBe(false);
    expect(requests.some((request) => request.includes('/pyodide/'))).toBe(false);
  });

  for (const viewport of [{ width: 1280, height: 900 }, NARROW]) {
    test(`Challenge result and error pass accessibility at ${viewport.width}px`, async ({ page }) => {
      await page.setViewportSize(viewport);
      await enter(page);
      await select(page, 'rsa-textbook');
      await page.locator('#student-code').fill(SOLUTION);
      await runBatch(page, 10);
      await page.evaluate(() => window.scrollTo(0, 0));
      await scan(page, 'Challenge complete');
      await page.locator('#student-code').fill('def adversary(oracle) -> int:\n    return 2\n');
      await page.locator('#student-run').click();
      await expect(page.locator('#student-state')).toHaveAttribute('data-state', 'error', { timeout: 180_000 });
      await page.evaluate(() => window.scrollTo(0, 0));
      await scan(page, 'Challenge error');
    });
  }
});
