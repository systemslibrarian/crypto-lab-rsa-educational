import { expect, test, type Locator, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/**
 * Claims gate — asserts the load-bearing states the page actually claims, not
 * merely that it rendered. Every number checked here is read back out of the DOM
 * and re-derived independently in the test, so a verdict that disagrees with its
 * own arithmetic fails the suite instead of shipping.
 *
 * The a11y spec proves the page is reachable. This spec proves it is right.
 */

/** modexp, recomputed in the test so page output is checked against an independent source. */
function modexp(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n;
  let b = base % mod;
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod;
    b = (b * b) % mod;
    e >>= 1n;
  }
  return result;
}

/** Pull the first BigInt out of a string (page values are decimal integers). */
function bigOf(text: string | null): bigint {
  const m = (text ?? '').replace(/[\s,]/g, '').match(/-?\d+/);
  if (!m) throw new Error(`no integer found in ${JSON.stringify(text)}`);
  return BigInt(m[0]);
}

/** Read a keygen trace row by its label prefix. */
async function step(page: Page, labelStartsWith: string): Promise<string> {
  const value = await page.locator('#keygen .steps').evaluate((host, prefix) => {
    for (const row of host.querySelectorAll('.step')) {
      const label = row.querySelector('.step__label')?.textContent ?? '';
      if (label.startsWith(prefix)) return row.querySelector('.step__value')?.textContent ?? '';
    }
    return null;
  }, labelStartsWith);
  if (value === null) throw new Error(`no keygen step labelled ${JSON.stringify(labelStartsWith)}`);
  return value.trim();
}

/** The whole shared key, as the page currently displays it. */
async function pageKey(page: Page): Promise<{ p: bigint; q: bigint; n: bigint; phi: bigint; e: bigint; d: bigint }> {
  return {
    p: bigOf(await step(page, 'p ')),
    q: bigOf(await step(page, 'q ')),
    n: bigOf(await step(page, 'n =')),
    phi: bigOf(await step(page, 'φ')),
    e: bigOf(await step(page, 'e ')),
    d: bigOf(await step(page, 'd =')),
  };
}

/** The `.io-row` whose label starts with the given text, scoped to a section. */
function ioRow(scope: Locator, labelContains: string): Locator {
  return scope.locator('.io-row').filter({ has: scope.page().locator('.io-row__label', { hasText: labelContains }) }).first();
}

async function rowValue(scope: Locator, labelContains: string): Promise<string> {
  return (await ioRow(scope, labelContains).locator('.codebox__value').innerText()).trim();
}

test.beforeEach(async ({ page }, testInfo) => {
  if (process.env.RSA_ORDINARY_INPUT_CHECK === '1' && testInfo.title.startsWith('a pasted RSA line break')) {
    await page.route('**/crypto-lab-rsa-educational/', route => route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><html lang="en"><title>Ordinary RSA input check</title><main></main>
        <script type="module">
          import './src/style.css';
          import { encryptDecryptPanel } from './src/ui/encrypt-decrypt.ts';
          import { roundTripPanel } from './src/ui/round-trip.ts';
          import { generateKeypair } from './src/rsa/keygen.ts';
          import { setKey } from './src/ui/store.ts';
          const trip = roundTripPanel();
          document.querySelector('main').append(encryptDecryptPanel(trip.show), trip.element);
          setKey(generateKeypair(257n, 263n, 17n));
        </script></html>`,
    }));
    await page.goto('.');
    return;
  }
  await page.goto('.');
  await expect(page.locator('#keygen .status')).toHaveClass(/ok/);
});

test('the OAEP control separates its expected rate from a finite batch score', async ({ page }) => {
  const challenge = page.locator('#challenge');
  await expect(challenge).toContainText('Your score is the percentage of games in which your program named the right message.');
  await expect(challenge).toContainText('a short batch can end a little above or below 50%');
  await challenge.locator('#student-exercise').selectOption('rsa-oaep');
  const note = challenge.getByText('Show solution: worked attack and its prediction', { exact: true });
  await note.press('Enter');
  await expect(note).toBeFocused();
  await expect(challenge.locator('#student-reference-values')).toBeVisible();
  await expect(challenge.locator('#student-reference-values')).toContainText('About 50% (signed advantage about 0).');
  await expect(challenge.locator('#student-reference-values')).toContainText('A batch of 20 games usually ends between 30% and 70%.');
  const scan = await new AxeBuilder({ page }).include('#student-reference')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

// ---------------------------------------------------------------- Section 2

test('generated key is internally consistent: n = p·q, φ = (p−1)(q−1), e·d ≡ 1 mod φ', async ({ page }) => {
  const k = await pageKey(page);

  // The inputs the user actually sees drive the derivation.
  expect(await page.locator('#kg-p').inputValue()).toBe(k.p.toString());
  expect(await page.locator('#kg-q').inputValue()).toBe(k.q.toString());
  expect(await page.locator('#kg-e').inputValue()).toBe(k.e.toString());

  expect(k.n).toBe(k.p * k.q);
  expect(k.phi).toBe((k.p - 1n) * (k.q - 1n));
  expect((k.e * k.d) % k.phi).toBe(1n);

  // The page prints that same check itself; it must agree with ours.
  expect(await step(page, 'check')).toBe('1');
  await expect(page.locator('#keygen .status')).toContainText('valid keypair generated');
});

test('the key diagram distinguishes the public modulus from the private exponent', async ({ page }) => {
  const overview = page.locator('#overview');
  await expect(overview.getByRole('heading', { name: /Public key \(n, e\)/ })).toBeVisible();
  await expect(overview.getByRole('heading', { name: /Private key \(n, d\)/ })).toBeVisible();
  await expect(overview.locator('.keycard.priv')).toContainText('The modulus n is shared with the public key. The private exponent d is secret.');
  const scan = await new AxeBuilder({ page }).include('#overview')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('the key survives an actual round trip: 42^e^d ≡ 42 (mod n)', async ({ page }) => {
  const k = await pageKey(page);
  const probe = 42n % k.n;
  expect(modexp(modexp(probe, k.e, k.n), k.d, k.n)).toBe(probe);
});

test('prime 2 is labelled as classroom arithmetic and an unavailable exponent is explained', async ({ page }) => {
  const original = await pageKey(page);
  const panel = page.locator('#keygen');
  const generate = panel.getByRole('button', { name: 'Generate', exact: true });
  await panel.getByLabel('Prime p', { exact: true }).fill('2');
  await panel.getByLabel('Prime q', { exact: true }).fill('3');
  await expect(panel.locator('#kg-e option')).toHaveCount(0);
  await generate.click();
  await expect(panel.getByRole('status')).toContainText('No exponent fits 1 < e < φ(n) = 2');
  await expect(panel.getByRole('status')).toContainText(`still use the generated key n = ${original.n}`);
  await expect(panel.locator('.steps')).toHaveCount(0);

  await panel.getByLabel('Prime q', { exact: true }).fill('5');
  await generate.click();
  const key = await pageKey(page);
  expect(key).toEqual({ p: 2n, q: 5n, n: 10n, phi: 4n, e: 3n, d: 3n });
  expect(modexp(modexp(2n, key.e, key.n), key.d, key.n)).toBe(2n);
  await expect(panel.getByRole('status')).toContainText('RFC 8017 requires distinct odd primes.');
  await page.setViewportSize({ width: 380, height: 850 });
  const audit = await new AxeBuilder({ page }).include('#keygen')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(audit.violations).toEqual([]);
});

test('rolling random primes produces a different but still-consistent key', async ({ page }) => {
  const before = await pageKey(page);
  await page.getByRole('button', { name: /Roll random primes/i }).click();
  await expect(page.locator('#keygen .status')).toHaveClass(/ok/);

  const after = await pageKey(page);
  expect(after.n).not.toBe(before.n);
  expect(after.n).toBe(after.p * after.q);
  expect(after.phi).toBe((after.p - 1n) * (after.q - 1n));
  expect((after.e * after.d) % after.phi).toBe(1n);
  expect(await step(page, 'check')).toBe('1');
});

// ------------------------------------------------- Section 2, failure paths

test('repeated prime is rejected, says why, and links forward to the break panel', async ({ page }) => {
  await page.getByRole('button', { name: /too-small \/ repeated prime/i }).click();

  const status = page.locator('#keygen .status');
  await expect(status).toHaveClass(/bad/);
  await expect(status).toContainText('p and q must be distinct');
  // The teaching link is the whole point of the failure path.
  await expect(status.locator('a.status-link')).toHaveAttribute('href', '#breaks');
  // A rejected parameter set must not leave a trace behind — no key was produced.
  await expect(page.locator('#keygen .steps')).toHaveCount(0);
});

test('a composite p is rejected before any key exists', async ({ page }) => {
  await page.locator('#kg-p').fill('9');
  await page.getByRole('button', { name: /^Generate$/ }).click();

  const status = page.locator('#keygen .status');
  await expect(status).toHaveClass(/bad/);
  await expect(status).toContainText('is not prime');
  await expect(page.locator('#keygen .steps')).toHaveCount(0);
});

test('oversized and non-integer prime inputs fail closed before expensive work', async ({ page }) => {
  const p = page.locator('#kg-p');
  await expect(p).toHaveAttribute('max', '65537');

  await p.fill('65539');
  await expect(page.locator('#kg-e option')).toHaveCount(0);
  await page.getByRole('button', { name: /^Generate$/ }).click();
  await expect(page.locator('#keygen .status')).toHaveClass(/bad/);
  await expect(page.locator('#keygen .status')).toContainText('p must be at most 65,537');
  await expect(page.locator('#keygen .steps')).toHaveCount(0);

  await p.fill('1e3');
  await expect(page.locator('#kg-e option')).toHaveCount(0);
  await page.getByRole('button', { name: /^Generate$/ }).click();
  await expect(page.locator('#keygen .status')).toContainText('p must be a whole decimal integer');
  await expect(page.locator('#keygen .steps')).toHaveCount(0);
});

// ---------------------------------------------------------------- Section 3

test('encrypt/decrypt round trip agrees with independently recomputed modexp', async ({ page }) => {
  const k = await pageKey(page);
  const enc = page.locator('#encrypt');

  const m = bigOf(await rowValue(enc, 'Message → integer m'));
  const c = bigOf(await rowValue(enc, 'Ciphertext'));
  const back = bigOf(await rowValue(enc, 'Decrypted'));

  // "Hi" packed base-256 — the encoding the page explains chip by chip.
  expect(m).toBe(BigInt('H'.charCodeAt(0)) * 256n + BigInt('i'.charCodeAt(0)));
  await expect(enc.locator('.enc-explain__result')).toContainText(`m = ${m}`);
  await expect(enc.locator('.enc-chip__code')).toHaveText(['72', '105']);

  expect(c).toBe(modexp(m, k.e, k.n));
  expect(back).toBe(m);
  await expect(ioRow(enc, 'Decrypted')).toHaveClass(/good/);
  await expect(ioRow(enc, 'Decrypted').locator('.codebox__value')).toContainText('"Hi"');
});

test('unsupported text is visibly rejected, clears stale output, and recovers', async ({ page }) => {
  const enc = page.locator('#encrypt');
  await expect(enc.locator('.lede')).toContainText('ASCII');
  for (const text of ['Ā', 'é', '😀']) {
    await page.locator('#ed-msg').fill(text);
    await expect(enc.locator('.status')).toHaveClass(/bad/);
    await expect(enc.locator('.status')).toContainText('ASCII only');
    await expect(enc.locator('.io-row')).toHaveCount(0);
  }
  await page.locator('#ed-msg').evaluate((input: HTMLInputElement) => {
    input.value = '\0Hi';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await expect(enc.locator('.status')).toContainText('leading NUL');
  await expect(enc.locator('.io-row')).toHaveCount(0);
  await page.locator('#ed-msg').fill('Hi');
  await expect(enc.locator('.status')).toHaveClass(/warn/);
  await expect(ioRow(enc, 'Decrypted').locator('.codebox__value')).toContainText('"Hi"');
});

test('RSA recovered text and round-trip previews preserve significant whitespace', async ({ page }) => {
  const key = await pageKey(page);
  const encrypt = page.locator('#encrypt');
  const recovered = encrypt.getByRole('group', { name: 'Decrypted c^d mod n' });
  const labels = page.locator('#roundtrip .flow-node--text .flow-node__main');
  for (const [input, packed] of [['  ', 8224n], ['\tA', 2369n]] as const) {
    await encrypt.getByRole('textbox', { name: 'Message (short ASCII)' }).fill(input);
    expect(bigOf(await rowValue(encrypt, 'Message → integer m'))).toBe(packed);
    expect(bigOf(await rowValue(encrypt, 'Ciphertext'))).toBe(modexp(packed, key.e, key.n));
    expect(await recovered.innerText()).toBe(`${packed} → ${JSON.stringify(input)}`);
    expect(await labels.first().innerText()).toBe(JSON.stringify(input));
    expect(await labels.last().innerText()).toBe(JSON.stringify(input));
  }
  const scan = await new AxeBuilder({ page }).include('#encrypt').include('#roundtrip')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('long pasted RSA messages remain visible and clear stale evidence', async ({ page }) => {
  const enc = page.locator('#encrypt');
  const input = enc.getByRole('textbox', { name: 'Message (short ASCII)' });
  const example = 'classroom12345';
  await expect(ioRow(enc, 'Decrypted')).toContainText('"Hi"');

  await input.focus();
  await input.selectText();
  await page.keyboard.insertText(example);
  await expect(input).toHaveValue(example);
  await expect(enc.locator('.status')).toContainText('at most 8 characters');
  await expect(enc.locator('.io-row')).toHaveCount(0);
  await expect(page.locator('#roundtrip .flow')).toHaveCount(0);

  await input.fill('A');
  await expect(ioRow(enc, 'Decrypted')).toContainText('"A"');
  const scan = await new AxeBuilder({ page }).include('#encrypt')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('a pasted RSA line break stays visible and never encrypts joined text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const enc = page.locator('#encrypt');
  const message = enc.getByRole('textbox', { name: 'Message (short ASCII)' });
  await expect(ioRow(enc, 'Decrypted')).toContainText('"Hi"');

  await message.focus();
  await message.selectText();
  await page.keyboard.insertText('A\n');
  await expect(message).toHaveValue('A\n');
  await expect(message).toBeFocused();
  await expect(message).toHaveAttribute('aria-invalid', 'true');
  await expect(enc.getByRole('status')).toContainText('Use a single line');
  await expect(message).toHaveAccessibleDescription(/Use a single line/);
  await expect(enc.locator('.io-row')).toHaveCount(0);
  await expect(page.locator('#roundtrip .flow')).toHaveCount(0);

  await message.fill('AB');
  await expect(message).not.toHaveAttribute('aria-invalid', 'true');
  await expect(ioRow(enc, 'Decrypted')).toContainText('"AB"');
  await expect(message).toHaveAccessibleDescription(/Type a single line of up to 8 ASCII characters/);
  await expect(message).not.toHaveAccessibleDescription(/The pasted line break was kept/);
  const scan = await new AxeBuilder({ page }).include('#encrypt')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('changing the message changes the ciphertext and still round-trips', async ({ page }) => {
  const k = await pageKey(page);
  const enc = page.locator('#encrypt');
  const before = bigOf(await rowValue(enc, 'Ciphertext'));

  await page.locator('#ed-msg').fill('Zz');
  await expect(ioRow(enc, 'Ciphertext').locator('.codebox__value')).not.toHaveText(before.toString());

  const m = bigOf(await rowValue(enc, 'Message → integer m'));
  expect(m).toBe(BigInt('Z'.charCodeAt(0)) * 256n + BigInt('z'.charCodeAt(0)));
  expect(bigOf(await rowValue(enc, 'Ciphertext'))).toBe(modexp(m, k.e, k.n));
  expect(bigOf(await rowValue(enc, 'Decrypted'))).toBe(m);
});

test('a message that will not fit under n is refused with the range reason', async ({ page }) => {
  const k = await pageKey(page);
  await page.locator('#ed-msg').fill('Hii'); // 0x486969 > n for the default key
  expect(BigInt(0x486969)).toBeGreaterThan(k.n);

  const status = page.locator('#encrypt .status');
  await expect(status).toHaveClass(/bad/);
  await expect(status).toContainText('is not in range');
  await expect(page.locator('#encrypt .io-out .io-row')).toHaveCount(0);
});

test('square-and-multiply operation counts add up to the total the page advertises', async ({ page }) => {
  const enc = page.locator('#encrypt');
  await enc.locator('details.trace summary').click();

  const lesson = (await enc.locator('.sam-lesson').innerText()).replace(/\s+/g, ' ');
  const parsed = lesson.match(/(\d+) squarings \+ (\d+) multiplies = (\d+) operations in this trace\. The simple loop from 1 uses (\d+) multiplies/);
  expect(parsed, `unparsed lesson line: ${lesson}`).not.toBeNull();
  const [, squarings, multiplies, total, naive] = parsed!.map((v) => Number(v));

  // The advertised total is the sum of its own parts.
  expect(squarings + multiplies).toBe(total);
  // The comparison operand is the exponent itself. (At e = 3 the naive count is
  // smaller than the fast one — square-and-multiply only wins as the exponent
  // grows, which is what the real-exponent half of this test pins down.)
  expect(naive).toBe(3);

  // Default trace is the tiny exponent e = 3 (binary 11): 2 bits, 2 one-bits.
  expect(squarings).toBe(2);
  expect(multiplies).toBe(2);
  await expect(enc.locator('.sam-bit')).toHaveCount(2);
  await expect(enc.locator('.sam-bit.one')).toHaveCount(2);

  // Switching to the real key exponent must re-derive, not reuse, the counts.
  const k = await pageKey(page);
  await enc.getByRole('button', { name: new RegExp(`Real key exponent \\(e = ${k.e}\\)`) }).click();
  const realLesson = (await enc.locator('.sam-lesson').innerText()).replace(/\s+/g, ' ');
  const real = realLesson.match(/(\d+) squarings \+ (\d+) multiplies = (\d+) operations in this trace\. The simple loop from 1 uses (\d+) multiplies/)!.map((v) => Number(v));
  expect(real[1]).toBe(k.e.toString(2).length);            // one squaring per exponent bit
  expect(real[2]).toBe([...k.e.toString(2)].filter((b) => b === '1').length); // one multiply per set bit
  expect(real[1] + real[2]).toBe(real[3]);
  expect(real[4]).toBe(Number(k.e));
  // At the real exponent the advertised saving is genuine.
  expect(real[3]).toBeLessThan(real[4]);
  await expect(enc.locator('.sam-bit')).toHaveCount(k.e.toString(2).length);
});

test('the square-and-multiply trace identifies which result uses the active key', async ({ page }) => {
  await page.setViewportSize({ width: 380, height: 844 });
  const enc = page.locator('#encrypt');
  const k = await pageKey(page);
  expect(k.e).not.toBe(3n);
  const m = 0x4869n;
  const ciphertext = modexp(m, k.e, k.n);
  const shortExample = modexp(m, 3n, k.n);
  expect(shortExample).not.toBe(ciphertext);

  await enc.locator('details.trace summary').press('Enter');
  const scope = enc.locator('.sam-scope');
  await expect(scope).toHaveText(`This example uses e = 3 and gives ${shortExample}. Choose e = ${k.e} to trace the ciphertext above.`);
  expect(await rowValue(enc, 'Ciphertext c')).toBe(ciphertext.toString());

  const active = enc.getByRole('button', { name: /Real key exponent/ });
  await active.press('Space');
  await expect(active).toBeFocused();
  await expect(active).toHaveAttribute('aria-pressed', 'true');
  await expect(scope).toHaveText(`This trace uses the active key and gives the ciphertext above: ${ciphertext}.`);
  expect((await new AxeBuilder({ page }).include('#encrypt').withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze()).violations).toEqual([]);
});

// -------------------------------------------------------------- Section 3½

test('the introduction separates RSA encryption from signatures', async ({ page }) => {
  await page.goto('/');
  const summary = page.getByRole('complementary', { name: 'Why it matters' });
  await expect(summary).toContainText(/encrypt short secrets with a scheme such as RSA-OAEP/);
  await expect(summary).toContainText(/sign data with a scheme such as RSASSA-PSS/);
  await expect(summary).toContainText(/TLS 1.3 uses RSA for signatures/);
});

test('the round-trip picture shows real values that close the loop', async ({ page }) => {
  const k = await pageKey(page);
  const nodes = page.locator('#roundtrip .flow-node__main');
  await expect(nodes).toHaveCount(5);

  const m = bigOf(await nodes.nth(1).innerText());
  const c = bigOf(await nodes.nth(2).innerText());
  const back = bigOf(await nodes.nth(3).innerText());

  expect(c).toBe(modexp(m, k.e, k.n));
  expect(back).toBe(m);
  // The picture only claims success when it actually got the message back.
  await expect(page.locator('#roundtrip .flow-node').nth(3)).toHaveClass(/ok/);
  await expect(page.locator('#roundtrip .flow-node').nth(4)).toHaveClass(/ok/);
  await expect(nodes.nth(4)).toHaveText('"Hi"');

  const message = page.locator('#ed-msg');
  const diagram = page.locator('#roundtrip');
  const notice = diagram.locator('[role="status"]');
  for (const invalid of ['é', 'Hii']) {
    await message.fill(invalid);
    await expect(notice).toContainText('The current message has no round-trip result');
    await expect(diagram.locator('.flow, .clock-svg, #rt-replay')).toHaveCount(0);
    await message.fill('A');
    await expect(message).toBeFocused();
    await expect(notice).toBeEmpty();
    await expect(nodes.nth(1)).toHaveText('m = 65');
    await expect(nodes.nth(2)).toHaveText(`c = ${modexp(65n, k.e, k.n)}`);
    await expect(nodes.nth(4)).toHaveText('"A"');
    await expect(diagram.locator('.clock-svg')).toHaveAccessibleName(/message m = 65/);
  }
});

test('the mod-n clock identity e·d = k·φ + 1 is arithmetically true, not decorative', async ({ page }) => {
  const k = await pageKey(page);
  const eqs = page.locator('#roundtrip .clock-identity__eq');

  const product = bigOf((await eqs.nth(0).innerText()).split('=').pop()!);
  expect(product).toBe(k.e * k.d);

  // "<ed> = <kMul> · φ + <remainder>   (φ = <phi>)"
  const hl = (await eqs.nth(1).innerText()).replace(/\s+/g, ' ');
  const parts = hl.match(/(\d+) = (\d+) · φ \+ (\d+)\s*\(φ = (\d+)\)/);
  expect(parts, `unparsed identity line: ${hl}`).not.toBeNull();
  const [ed, kMul, remainder, phi] = parts!.slice(1).map((v) => BigInt(v));

  expect(ed).toBe(product);
  expect(phi).toBe(k.phi);
  expect(remainder).toBe(1n);
  expect(kMul * phi + remainder).toBe(ed); // the identity, checked as arithmetic
});

// ---------------------------------------------------------------- Section 4

test('the clock explains a non-coprime RSA representative without applying Euler directly', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.locator('#kg-p').fill('3');
  await page.locator('#kg-q').fill('31');
  await page.locator('#kg-e').selectOption('7');
  await page.getByRole('button', { name: 'Generate', exact: true }).click();
  await page.locator('#ed-msg').fill('H');
  const clock = page.locator('#roundtrip');
  await expect(clock).toContainText('gcd(72, 93) = 3');
  await expect(clock).toContainText('Euler’s theorem modulo n does not apply');
  await expect(clock).toContainText('modulo 3 are 0 and 0; modulo 31 they are 10 and 10');
  await expect(clock.locator('.flow')).toContainText('c = 51');
  await expect(clock.locator('.flow').getByText('m = 72', { exact: true })).toHaveCount(2);
  const scan = await new AxeBuilder({ page }).include('#roundtrip')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(scan.violations).toEqual([]);
});

test('an untampered signature verifies, and the page shows the two values that matched', async ({ page }) => {
  const sign = page.locator('#sign');
  const check = await rowValue(sign, 'Recovered');
  const [recovered, expected] = check.split('vs').map((s) => bigOf(s));

  expect(recovered).toBe(expected);
  await expect(sign.locator('.verdict')).toHaveClass(/good/);
  await expect(sign.locator('.verdict')).toContainText('Signature VALID');

  // The signature really is H(m)^d, verifiable with the public key alone.
  const k = await pageKey(page);
  const signature = bigOf(await rowValue(sign, 'Signature s'));
  const digest = bigOf(await rowValue(sign, 'H(message) signed'));
  expect(modexp(signature, k.e, k.n)).toBe(digest);
  expect(recovered).toBe(digest);
});

test('tampering after signing fails verification and says why', async ({ page }) => {
  const sign = page.locator('#sign');
  const signatureBefore = bigOf(await rowValue(sign, 'Signature s'));
  const verdict = sign.getByRole('status');
  await expect(verdict).toContainText('Signature VALID');
  await expect(verdict).toHaveAttribute('aria-atomic', 'true');
  const originalRegion = await verdict.elementHandle();
  const tamper = sign.getByRole('checkbox', { name: /Tamper with the message/ });

  await tamper.press('Space');

  await expect(verdict).toHaveClass(/bad/);
  await expect(verdict).toContainText('the delivered text’s digest differs');
  await expect(tamper).toBeFocused();
  expect(await originalRegion!.evaluate(element => element.isConnected)).toBe(true);
  await expect(sign.getByText(/This small toy digest can collide/)).toBeVisible();
  // The delivered message is what changed — the signature is untouched.
  expect(bigOf(await rowValue(sign, 'Signature s'))).toBe(signatureBefore);
  await expect(ioRow(sign, 'Delivered message').locator('.codebox__value')).toContainText('(altered)');

  const [recovered, expected] = (await rowValue(sign, 'Recovered')).split('vs').map((s) => bigOf(s));
  expect(recovered).not.toBe(expected);

  // Unchecking restores the valid verdict — the failure path is reversible, not a dead end.
  await tamper.press('Space');
  await expect(verdict).toHaveClass(/good/);
  await expect(verdict).toContainText('Signature VALID');
  const { violations } = await new AxeBuilder({ page }).include('#sign')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});

test('editing the signed message re-signs rather than reusing a stale signature', async ({ page }) => {
  const sign = page.locator('#sign');
  const before = bigOf(await rowValue(sign, 'Signature s'));
  await page.locator('#sv-msg').fill('transfer $1000000');
  await expect(ioRow(sign, 'Signature s').locator('.codebox__value')).not.toHaveText(before.toString());
  await expect(sign.locator('.verdict')).toHaveClass(/good/);
});

// ---------------------------------------------------------------- Section 5

test('factoring the weak key really recovers p, q and d — checked against n', async ({ page }) => {
  const k = await pageKey(page);
  await page.getByRole('button', { name: /Factor it!/i }).click();

  const breaks = page.locator('#breaks');
  const alarm = breaks.locator('.verdict.alarm');
  await expect(alarm).toContainText('KEY BROKEN');

  // The recovered factors must multiply back to the modulus on screen.
  const [fp, fq] = (await rowValue(breaks, 'Recovered primes')).split('×').map((s) => bigOf(s));
  expect(fp * fq).toBe(k.n);
  expect(new Set([fp, fq])).toEqual(new Set([k.p, k.q]));

  // The reconstructed d must be a working private exponent, not just a number.
  const d = bigOf(await rowValue(breaks, 'Reconstructed private d'));
  expect((k.e * d) % ((fp - 1n) * (fq - 1n))).toBe(1n);

  // And the page's own "anyone can now decrypt" line must actually decrypt.
  const [ct, recovered] = (await rowValue(breaks, 'Anyone can now decrypt')).split('→').map((s) => bigOf(s));
  expect(ct).toBe(modexp(42n % k.n, k.e, k.n));
  expect(recovered).toBe(42n % k.n);
  expect(modexp(ct, d, k.n)).toBe(recovered);

  // Timing and effort are reported, and the strategy named is one that ran.
  expect(Number((await alarm.innerText()).match(/in ([\d.]+) ms/)![1])).toBeGreaterThanOrEqual(0);
  const fine = await breaks.locator('.break-out .fine').innerText();
  expect(fine).toMatch(/Strategy: (trial-division|pollard-rho), \d+ iterations/);
});

test('the 2048-bit card distinguishes model estimates from observed factoring', async ({ page }) => {
  const strong = page.locator('#breaks .scale-card.strong');
  await expect(strong.getByRole('heading')).toHaveText('2048-bit modulus model');
  await expect(strong.locator('.verdict')).toContainText('MODEL ESTIMATE — factoring was not run');
  await expect(strong.locator('.verdict')).not.toHaveClass(/good/);
  await expect(strong.getByRole('button')).toBeDisabled();
  await expect(strong).toContainText('without measuring an implementation, hardware or parallelism');
  await expect(strong.getByRole('link', { name: 'RSA-704 team' })).toBeVisible();
  await expect(strong).toContainText('500 CPU-years for sieving alone');
  await expect(page.getByRole('link', { name: 'QQ Browser case study' })).toBeVisible();
  const { violations } = await new AxeBuilder({ page })
    .include('#breaks')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
});

// ---------------------------------------------------------------- Section 6

test('textbook RSA is shown to be deterministic — the same two ciphertexts, byte for byte', async ({ page }) => {
  const det = page.locator('#realworld .io-out').first();
  const c1 = bigOf(await rowValue(det, 'once'));
  const c2 = bigOf(await rowValue(det, 'again'));
  expect(c1).toBe(c2);

  const k = await pageKey(page);
  const m = BigInt('H'.charCodeAt(0)) * 256n + BigInt('i'.charCodeAt(0));
  expect(c1).toBe(modexp(m, k.e, k.n));

  const verdict = det.locator('.verdict');
  await expect(verdict).toHaveClass(/bad/);
  await expect(verdict).toContainText('Identical ciphertexts under the same key reveal equal message representatives.');
  await expect(verdict).not.toContainText('unexpected');
});

test('RSA scheme guidance distinguishes OAEP support from profile requirements', async ({ page }) => {
  await page.goto('./');
  const lesson = page.locator('#realworld');
  await expect(lesson).toContainText('With the public modulus n');
  await expect(lesson).toContainText('Enc(a)·Enc(b) mod n = Enc(a·b mod n)');
  await expect(lesson).toContainText('The lesson uses the private key to decrypt and check the result.');
  await expect(lesson).toContainText('Use the RSA scheme specified by your protocol');
  await expect(lesson).toContainText('requires OAEP support for new RSA encryption applications');
  await expect(lesson).toContainText('2048-bit WebCrypto key with SHA-256');
  await expect(lesson).toContainText('256 − 2 × 32 − 2 = 190 bytes');
  await expect(lesson).toContainText('The limit counts encoded bytes');
  await expect(lesson.getByRole('link', { name: 'RFC 8017 §7.1.1' })).toHaveAttribute('href',
    'https://www.rfc-editor.org/rfc/rfc8017.html#section-7.1.1');
  await expect(lesson).toContainText('retains RSAES-PKCS1-v1_5 for compatibility');
  await expect(lesson.getByRole('link', { name: 'PKCS #1 v2.2' })).toHaveAttribute('href',
    'https://www.rfc-editor.org/rfc/rfc8017.html#section-7');
  const { violations } = await new AxeBuilder({ page }).setLegacyMode(true).include('#realworld')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});

test('real RSA-OAEP is shown to be randomized — two runs, two ciphertexts', async ({ page }) => {
  const verdict = page.locator('#realworld [role=status]');
  await expect(verdict).toHaveCSS('display', 'block');
  const region = await verdict.elementHandle();
  await page.getByRole('button', { name: /Run the real OAEP comparison/i }).click();
  const block = page.locator('#realworld .oaep-block');
  await expect(block).toBeVisible({ timeout: 30_000 });

  const a = (await block.locator('.codebox__value').nth(0).innerText()).trim();
  const b = (await block.locator('.codebox__value').nth(1).innerText()).trim();
  expect(a).not.toBe(b);
  expect(a).toMatch(/^[0-9a-f]{64}…$/);
  expect(b).toMatch(/^[0-9a-f]{64}…$/);

  expect(await region!.evaluate(node => node.isConnected)).toBe(true);
  await expect(verdict).toHaveClass(/ok/);
  await expect(verdict).toContainText('The two ciphertexts differ in this run.');
  await expect(block.locator('.fine')).toContainText('fresh, unpredictable randomness');
  await expect(block.locator('.fine')).toContainText('Comparing two outputs cannot establish security.');
  await expect(page.locator('#realworld .lede').first()).toContainText('A random seed can repeat.');
  await expect(verdict).not.toContainText('unexpected');

  const { violations } = await new AxeBuilder({ page })
    .include('#realworld [role=status]').include('#realworld .oaep-block')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
});

test('equal OAEP outputs report a match throughout the result', async ({ page }) => {
  await page.evaluate(() => {
    const encrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    let response: ArrayBuffer | undefined;
    crypto.subtle.encrypt = async (algorithm, key, bytes) => {
      response ??= await encrypt(algorithm, key, bytes);
      return response.slice(0);
    };
  });
  await page.getByRole('button', { name: /Run the real OAEP comparison/i }).click();
  const lesson = page.locator('#realworld');
  await expect(lesson.getByRole('status')).toContainText('The two ciphertexts matched in this run.');
  await expect(lesson.getByRole('status')).not.toHaveClass(/ok/);
  await expect(lesson.getByRole('heading', { name: /RSA-OAEP.*matching ciphertexts/ })).toBeVisible();
  await expect(lesson.locator('.oaep-block .fine')).toContainText('The cause of the match remains undetermined.');
  await expect(lesson.locator('.oaep-block .fine')).toContainText('Comparing two outputs cannot establish security.');
});

test('OAEP copy returns each complete ciphertext rather than its displayed prefix', async ({ page }) => {
  await page.evaluate(() => {
    const encrypt = SubtleCrypto.prototype.encrypt;
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => { sessionStorage.setItem('copied-ciphertext', text); } },
    });
    SubtleCrypto.prototype.encrypt = async function (...args: Parameters<SubtleCrypto['encrypt']>) {
      const ciphertext = await encrypt.apply(this, args);
      const hex = Array.from(new Uint8Array(ciphertext), byte => byte.toString(16).padStart(2, '0')).join('');
      const count = Number(sessionStorage.getItem('ciphertext-count') ?? '0') + 1;
      sessionStorage.setItem('ciphertext-count', String(count));
      sessionStorage.setItem(`full-ciphertext-${count}`, hex);
      return ciphertext;
    };
  });
  await page.getByRole('button', { name: /Run the real OAEP comparison/i }).click();
  const block = page.locator('#realworld .oaep-block');
  await expect(block).toBeVisible({ timeout: 30_000 });
  const stored = (name: string) => page.evaluate(key => sessionStorage.getItem(key), name);
  for (const i of [1, 2]) {
    const full = await stored(`full-ciphertext-${i}`);
    expect(full).toMatch(/^[0-9a-f]{512}$/);
    await expect(block.locator('.codebox__value').nth(i - 1)).toHaveText(full!.slice(0, 64) + '…');
    const copy = block.locator('.codebox__copy').nth(i - 1);
    await copy.press('Enter');
    expect(await stored('copied-ciphertext')).toBe(full);
    await expect(copy).toHaveAccessibleName(`Copy full OAEP ciphertext ${i}`);
    await expect(block.getByText(`Copied full OAEP ciphertext ${i}.`, { exact: true })).toBeVisible();
  }
});

test('RSA challenge outcome labels identify which message was encrypted', async ({ page }) => {
  const panel = page.getByRole('region', { name: 'Challenge' });
  const construction = panel.getByLabel('Construction to investigate');
  const results = panel.getByRole('table', { name: /Completed games in this run/ });
  await expect(panel.getByRole('heading', { name: 'Encrypt m0' })).toBeVisible();
  await expect(panel.getByRole('heading', { name: 'Encrypt m1' })).toBeVisible();
  for (const mode of ['rsa-textbook', 'rsa-oaep']) {
    await construction.selectOption(mode);
    await expect(results.getByRole('rowheader', { name: 'Bit 0' })).toBeVisible();
    await expect(results.getByRole('rowheader', { name: 'Bit 1' })).toBeVisible();
    await expect(results.getByText('Random strings', { exact: false })).toHaveCount(0);
  }
});

test('clipboard refusal leaves the full OAEP value available for manual copying', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async () => { throw new DOMException('Clipboard blocked', 'NotAllowedError'); } },
    });
  });
  await page.getByRole('button', { name: /Run the real OAEP comparison/i }).click();
  const block = page.locator('#realworld .oaep-block');
  const value = block.getByRole('group', { name: 'OAEP ciphertext 1 prefix' });
  await expect(value).toBeVisible({ timeout: 30_000 });
  const prefix = (await value.innerText()).slice(0, 64);
  const copy = block.getByRole('button', { name: 'Copy full OAEP ciphertext 1' });
  await copy.press('Enter');
  await expect(copy).toBeFocused();
  const fullValue = block.getByRole('group', { name: 'full OAEP ciphertext 1' });
  await expect(fullValue).toHaveText(new RegExp(`^${prefix}[0-9a-f]{448}$`));
  await expect(block.locator('[aria-live="polite"]').filter({ hasText: 'Clipboard unavailable' }))
    .toHaveText('Clipboard unavailable. Select the value to copy it manually.');
  const { violations } = await new AxeBuilder({ page }).include('#realworld .oaep-block').analyze();
  expect(violations).toEqual([]);
});

test('an OAEP rerun clears old evidence and is independent of the textbook key', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const button = page.getByRole('button', { name: /Run the real OAEP comparison/i });
  const block = page.locator('#realworld .oaep-block');
  const status = page.locator('#realworld .status');
  await button.click();
  await expect(block).toBeVisible({ timeout: 30_000 });
  const priorCiphertexts = await block.locator('.codebox__value').allTextContents();

  await page.locator('#kg-p').fill('251');
  await page.locator('#kg-q').fill('241');
  await page.locator('#kg-generate').click();
  await expect(page.locator('#keygen .status')).toHaveClass(/ok/);
  expect(await block.locator('.codebox__value').allTextContents()).toEqual(priorCiphertexts);

  await page.evaluate(() => {
    const encrypt = SubtleCrypto.prototype.encrypt;
    let pause = true;
    SubtleCrypto.prototype.encrypt = async function (...args: Parameters<SubtleCrypto['encrypt']>) {
      if (pause) {
        pause = false;
        await new Promise<void>((resolve) => {
          window.addEventListener('release-oaep', () => resolve(), { once: true });
          document.documentElement.dataset.oaepWaiting = 'true';
        });
      }
      return encrypt.apply(this, args);
    };
  });
  await button.click();
  await expect(page.locator('html')).toHaveAttribute('data-oaep-waiting', 'true');
  await expect(button).toHaveAttribute('aria-disabled', 'true');
  await expect(button).toBeFocused();
  await expect(block).toHaveCount(0);
  await expect(status).toContainText('existing 2048-bit');
  await button.evaluate((element: HTMLButtonElement) => element.click());
  await expect(block).toHaveCount(0);
  const { violations } = await new AxeBuilder({ page })
    .include('#realworld')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  expect(violations).toEqual([]);
  await page.evaluate(() => window.dispatchEvent(new Event('release-oaep')));
  await expect(block).toBeVisible({ timeout: 30_000 });
  await expect(button).toBeEnabled();
  await expect(status).toContainText('The two ciphertexts differ in this run.');
  expect(await block.locator('.codebox__value').allTextContents()).not.toEqual(priorCiphertexts);
});

test('the malleability forgery is real: Enc(a)·Enc(b) decrypts to a·b', async ({ page }) => {
  const k = await pageKey(page);
  const mal = page.locator('#realworld .io-out').nth(1);

  const labels = await mal.locator('.io-row__label').allInnerTexts();
  const a = bigOf(labels[0].match(/a = (\d+)/)![1]);
  const b = bigOf(labels[1].match(/b = (\d+)/)![1]);

  const ca = bigOf(await mal.locator('.codebox__value').nth(0).innerText());
  const cb = bigOf(await mal.locator('.codebox__value').nth(1).innerText());
  const product = bigOf(await mal.locator('.codebox__value').nth(2).innerText());
  const recovered = bigOf(await mal.locator('.codebox__value').nth(3).innerText());

  // Each ciphertext is genuine, the product is the attacker's cheap multiplication,
  // and the decryption of that product is exactly the product of the plaintexts.
  expect(ca).toBe(modexp(a, k.e, k.n));
  expect(cb).toBe(modexp(b, k.e, k.n));
  expect(product).toBe((ca * cb) % k.n);
  expect(recovered).toBe((a * b) % k.n);
  expect(modexp(product, k.d, k.n)).toBe(recovered);

  const verdict = mal.locator('.verdict');
  await expect(verdict).toHaveClass(/bad/);
  await expect(verdict).toContainText(`Decryption gives a·b mod n = ${a}·${b} mod ${k.n} = ${(a * b) % k.n}`);
  await expect(verdict).not.toContainText('unexpected');
});

// ------------------------------------------------------- README-visible claims

test('every numbered section the README promises is present and reachable', async ({ page }) => {
  for (const id of ['keygen', 'encrypt', 'roundtrip', 'sign', 'breaks', 'realworld']) {
    await expect(page.locator(`#${id}`)).toBeVisible();
  }
  // The insecurity warning the README leans on is on the page, not just in the docs.
  await expect(page.locator('#encrypt .status.warn')).toContainText('never use raw RSA');
  await expect(page.locator('#sign .status.warn')).toContainText('FNV-1a toy hash');
});

test('a new key propagates to every downstream panel', async ({ page }) => {
  const encBefore = bigOf(await rowValue(page.locator('#encrypt'), 'Ciphertext'));
  const signBefore = bigOf(await rowValue(page.locator('#sign'), 'Signature s'));

  await page.locator('#kg-p').fill('251');
  await page.locator('#kg-q').fill('241');
  await page.getByRole('button', { name: /^Generate$/ }).click();
  await expect(page.locator('#keygen .status')).toHaveClass(/ok/);

  const k = await pageKey(page);
  expect(k.n).toBe(251n * 241n);

  const m = bigOf(await rowValue(page.locator('#encrypt'), 'Message → integer m'));
  expect(bigOf(await rowValue(page.locator('#encrypt'), 'Ciphertext'))).toBe(modexp(m, k.e, k.n));
  expect(bigOf(await rowValue(page.locator('#encrypt'), 'Ciphertext'))).not.toBe(encBefore);
  expect(bigOf(await rowValue(page.locator('#sign'), 'Signature s'))).not.toBe(signBefore);

  // Section 5 re-renders against the new modulus too.
  await expect(page.locator('#breaks .scale-card.weak h3')).toContainText(`n = ${k.n}`);
});

test('neither the hero nor the first panel pins RSA entirely on factoring', async ({ page }) => {
  // The hero was corrected to "factoring n breaks it, but breaking it is not
  // known to require factoring", and the first panel kept saying "RSA is built
  // entirely on that gap" — which asserts the equivalence the hero denies.
  // Factoring n suffices (it yields d), but no reduction the other way is
  // known: the RSA problem is not known to be as hard as factoring.
  const overview = (await page.locator('#overview .lede').innerText()).replace(/\s+/g, ' ');
  expect(overview).not.toContain('built entirely on that gap');
  expect(overview).toContain('RSA is built on that gap');
  expect(overview).toContain('factoring n breaks RSA, but breaking RSA is not known to require factoring');

  const body = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
  expect(body).not.toContain('entirely on that gap');
  expect(body).toContain('breaking it is not known to require factoring');
});

test('key parameters become a draft until Generate succeeds', async ({ page }) => {
  await page.goto('./');
  const status = page.locator('#keygen .status');
  await page.locator('#kg-p').fill('5');
  await expect(status).toContainText('Inputs changed');
  await expect(status).toContainText('n = 67591');
  await expect(page.locator('#keygen .trace-host')).toBeEmpty();
  await page.locator('#kg-q').fill('11');
  await page.locator('#kg-e').selectOption('3');
  await page.locator('#kg-generate').click();
  await expect(status).toContainText('valid keypair generated');
  await page.locator('#kg-e').selectOption('7');
  await expect(status).toContainText('n = 55, e = 3');
});

test('changing a prime retains the chosen RSA exponent or announces its replacement', async ({ page }) => {
  await page.goto('./');
  const panel = page.locator('#keygen');
  const q = panel.getByRole('spinbutton', { name: 'Prime q' });
  const exponent = panel.getByRole('combobox', { name: 'Exponent e' });
  const status = panel.getByRole('status');
  const generate = panel.getByRole('button', { name: 'Generate', exact: true });
  await expect(exponent).toHaveValue('17');
  await q.fill('');
  await q.fill('269');
  await expect(q).toBeFocused();
  await expect(exponent).toHaveValue('17');
  await expect(status).toContainText('n = 67591, e = 17');
  await generate.press('Enter');
  expect(await pageKey(page)).toMatchObject({ n: 69133n, e: 17n, d: 52465n });
  expect(await rowValue(page.locator('#encrypt'), 'Ciphertext')).toBe('10135');

  await q.fill('307');
  await expect(exponent).toHaveValue('5');
  await expect(status).toContainText('Exponent 17 is unavailable for these primes. The form selected 5.');
  await expect(status).toContainText('n = 69133, e = 17');
  await expect(panel.locator('.trace-host')).toBeEmpty();
  expect(await rowValue(page.locator('#encrypt'), 'Ciphertext')).toBe('10135');
  await generate.press('Enter');
  await expect(generate).toBeFocused();
  expect(await pageKey(page)).toMatchObject({ n: 78899n, e: 5n, d: 62669n });
  expect(await rowValue(page.locator('#encrypt'), 'Ciphertext')).toBe('54174');
  const { violations } = await new AxeBuilder({ page }).include('#keygen')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});

test('the signing digest reflects the UTF-8 bytes students enter', async ({ page }) => {
  await page.goto('./');
  const digest = page.locator('#sign .io-row').first().locator('code').first();
  for (const [text, expected] of [['a', '6747'], ['é', '37502'], ['🔐', '61424']]) {
    await page.locator('#sv-msg').fill(text);
    await expect(digest).toHaveText(expected);
  }
});

test('the signing input and delivered message preserve an entered line break', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sign = page.locator('#sign');
  const message = sign.getByRole('textbox', { name: 'Message to sign' });
  const delivered = ioRow(sign, 'Delivered message').locator('.codebox__value');
  const digest = ioRow(sign, 'H(message) signed').locator('.codebox__value');
  await message.fill('A\nB');
  await expect(message).toHaveValue('A\nB');
  expect(await delivered.innerText()).toBe('A\nB');
  await expect(digest).toHaveText('18351');
  await expect(message).toBeFocused();
  const key = await pageKey(page);
  const signature = bigOf(await rowValue(sign, 'Signature s'));
  expect(modexp(signature, key.e, key.n)).toBe(18351n);
  const { violations } = await new AxeBuilder({ page }).include('#sign')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);

  await message.fill('AB');
  await expect(digest).toHaveText('13439');
  await expect(delivered).toHaveText('AB');
});

test('the clock labels an unchanged RSA mark and retires the animation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('.');
  const p = page.locator('#kg-p');
  const q = page.locator('#kg-q');
  const e = page.locator('#kg-e');
  const generate = page.getByRole('button', { name: 'Generate', exact: true });
  const clock = page.locator('#roundtrip');
  await p.fill('5');
  await q.fill('17');
  await e.selectOption('5');
  await generate.click();
  await page.locator('#ed-msg').fill('H');
  await expect(clock.locator('.flow')).toContainText('c = 72');
  await expect(clock.locator('.clock-svg')).toHaveAccessibleName(/m and c both equal 72/);
  await expect(clock).toContainText('Encryption and decryption stay on the same mark');
  await expect(clock.locator('.clock-svg .clock-label')).toHaveText('m=c');
  await expect(clock.getByRole('button', { name: /Replay the round trip/ })).toHaveCount(0);
  await e.selectOption('3');
  await generate.click();
  await expect(clock.locator('.flow')).toContainText('c = 13');
  await expect(clock).not.toContainText('stay on the same mark');
  await expect(clock.getByRole('button', { name: /Replay the round trip/ })).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include('#roundtrip')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(violations).toEqual([]);
});

test('a failed random prime draw identifies the active key and permits a keyboard retry', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const panel = page.locator('#keygen');
  const roll = panel.getByRole('button', { name: /Roll random primes/ });
  const status = panel.getByRole('status');
  const before = await pageKey(page);
  const ciphertextBefore = await rowValue(page.locator('#encrypt'), 'Ciphertext c');
  await page.evaluate(() => {
    const original = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = () => {
      crypto.getRandomValues = original;
      throw new DOMException('Classroom randomness unavailable', 'OperationError');
    };
  });

  await roll.press('Enter');
  await expect(status).toContainText('No new random key was generated. Roll again to retry.');
  await expect(status).toContainText(`Other panels still use the generated key n = ${before.n}, e = ${before.e}.`);
  await expect(status).not.toHaveClass(/ok/);
  await expect(roll).toBeFocused();
  expect(await pageKey(page)).toEqual(before);
  expect(await rowValue(page.locator('#encrypt'), 'Ciphertext c')).toBe(ciphertextBefore);
  const audit = await new AxeBuilder({ page }).include('#keygen')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(audit.violations).toEqual([]);

  await roll.press('Enter');
  await expect(status).toHaveClass(/ok/);
  await expect(roll).toBeFocused();
  const after = await pageKey(page);
  expect(after.n).toBe(after.p * after.q);
  expect((after.e * after.d) % after.phi).toBe(1n);
  expect(errors).toEqual([]);
});
