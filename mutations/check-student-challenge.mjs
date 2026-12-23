/**
 * Student Attack Challenge: every mutation below breaks the CHALLENGER or the
 * CHECKER (never the display), and each must be caught by a named owning
 * assertion in an executed test. Syntax, import and unrelated runtime failures
 * do not count. Adapted from crypto-lab-nonce-collision's runner of the same
 * name; the restored source must pass the same tests it passed before.
 *
 * Writes test-results/student-challenge-mutations.json as evidence.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'rsa-educational-challenge-mutations-'));
const C = "src/rsa/ind-challenge.ts";
const TESTS = ["src/rsa/ind-challenge.test.ts"];
const digest = (text) => createHash('sha256').update(text).digest('hex');
const originals = Object.fromEntries([C].map((file) => [file, readFileSync(join(root, file), 'utf8')]));
const lockedRunner = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages['node_modules/crypto-lab-hidden-bit'];

/** Each mutation names the test title that must fail with an assertion. */
const owners = {
  "inverted scorer": "textbook: the challenge is m_b^e mod n under the published key, for the bit drawn from one random byte",
  "reversed worlds": "textbook: the challenge is m_b^e mod n under the published key, for the bit drawn from one random byte",
  "fixed coin": "textbook: the challenge is m_b^e mod n under the published key, for the bit drawn from one random byte",
  "textbook ciphertext unpadded": "pads every textbook ciphertext to the width of the modulus",
  "message byte type omitted": "accepts only 1 to 3 printable ASCII bytes",
  "message length bound loosened": "accepts only 1 to 3 printable ASCII bytes",
  "message lower printable bound loosened": "accepts only 1 to 3 printable ASCII bytes",
  "message upper printable bound loosened": "accepts only 1 to 3 printable ASCII bytes",
  "equal messages accepted": "refuses malformed challenges with exact messages, once only, and failures are fatal",
  "second challenge permitted": "refuses malformed challenges with exact messages, once only, and failures are fatal",
  "forgotten sticky failure": "refuses malformed challenges with exact messages, once only, and failures are fatal",
  "17th encryption permitted": "allows at most 16 encrypt calls",
  "scored with a query outstanding": "rejects a result while a query is outstanding, closes after finish, and accepts only 0 or 1",
  "game stays open after finish": "rejects a result while a query is outstanding, closes after finish, and accepts only 0 or 1",
  "invalid answer coerced": "rejects a result while a query is outstanding, closes after finish, and accepts only 0 or 1",
  "public_key argument ignored": "public_key takes no argument: oracle.public_key() and oracle.public_key(None) both work",
  "public_key() refused": "public_key takes no argument: oracle.public_key() and oracle.public_key(None) both work",
  "challenge with three messages accepted": "refuses malformed challenges with exact messages, once only, and failures are fatal",
  "m0 not checked": "refuses malformed challenges with exact messages, once only, and failures are fatal",
  "encrypt message not checked": "encrypt refuses anything but 1 to 3 printable ASCII bytes, and the refusal ends the game",
  "coin not from crypto randomness": "draws the secret bit from crypto.getRandomValues when no test platform is given",
  "fixed textbook key": "every game has a new key",
  "reused OAEP key": "every game has a new key",
  "world record swapped": "the result names the answer, the encrypted message and both worlds correctly",
  "result detail names the guess": "the result names the answer, the encrypted message and both worlds correctly",
  "result titles swapped": "the result names the answer, the encrypted message and both worlds correctly",
};

/** [name, [[file, before, after], ...]] — each anchor must occur exactly once. */
const mutations = [
  ["inverted scorer", [[C, "won: guess === bit,", "won: guess !== bit,"]]],
  ["reversed worlds", [[C, "const ciphertext = bit === 1 ? c1 : c0;", "const ciphertext = bit === 0 ? c1 : c0;"]]],
  ["fixed coin", [[C, "const bit = (raw[0] & 1) as 0 | 1;", "const bit = ((raw[0] & 0) + 1) as 0 | 1;"]]],
  ["textbook ciphertext unpadded", [[C, "return c.toString(16).padStart(keys.nBytes * 2, '0');", "return c.toString(16);"]]],
  ["message byte type omitted", [[C, "if (!(raw instanceof Uint8Array)) throw", "if (!(raw instanceof Uint8Array) && !Array.isArray(raw)) throw"]]],
  ["message length bound loosened", [[C, "raw.length > MAX_MESSAGE_CHARS", "raw.length > MAX_MESSAGE_CHARS + 1"]]],
  ["message lower printable bound loosened", [[C, "byte < 0x20", "byte < 0x1f"]]],
  ["message upper printable bound loosened", [[C, "byte > 0x7e", "byte > 0x7f"]]],
  ["equal messages accepted", [[C, "if (m0 === m1) throw", "if (m0 === m1 && m0 === '') throw"]]],
  ["second challenge permitted", [[C, "if (used >= 1) throw", "if (used >= 2) throw"]]],
  ["forgotten sticky failure", [[C, "if (failure) throw failure;", "if (false) throw failure;"]]],
  ["17th encryption permitted", [[C, "if (encryptions >= ENCRYPT_LIMIT) throw", "if (encryptions > ENCRYPT_LIMIT) throw"]]],
  ["scored with a query outstanding", [[C, "if (pending !== 0) return fail(", "if (false) return fail("]]],
  ["game stays open after finish", [[C, "if (closed) throw new Error('This game is already closed.');", "if (closed && failure) throw new Error('This game is already closed.');"]]],
  ["invalid answer coerced", [[C, "if (answer !== 0 && answer !== 1) return fail(new TypeError('Return exactly 0 (m0 was encrypted) or 1 (m1 was encrypted).'));", "if (answer !== 0 && answer !== 1) return 0;"]]],
  ["public_key argument ignored", [[C, "if (arg !== null && !(Array.isArray(arg) && arg.length === 0)) {", "if (arg === undefined) {"]]],
  ["public_key() refused", [[C, "if (arg !== null && !(Array.isArray(arg) && arg.length === 0)) {", "if (arg !== null) {"]]],
  ["challenge with three messages accepted", [[C, "if (!Array.isArray(arg) || arg.length !== 2) throw", "if (!Array.isArray(arg) || arg.length < 2) throw"]]],
  ["m0 not checked", [[C, "m0 = parseMessage(arg[0], 'm0');", "m0 = String(arg[0]);"]]],
  ["encrypt message not checked", [[C, "message = parseMessage(arg, 'The message');", "message = String(arg);"]]],
  ["coin not from crypto randomness", [[C, "randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n))", "randomBytes: (n) => new Uint8Array(n)"]]],
  ["fixed textbook key", [[C, "platform.textbookPublicKey ?? randomKeypair(16).pub", "platform.textbookPublicKey ?? { ...randomKeypair(16).pub, n: 4292870399n, e: 65537n }"]]],
  ["reused OAEP key", [[C, "const oaep = await generateOaepKey();", "const oaep = await ((globalThis as unknown as { rsaKey?: Promise<OaepKey> }).rsaKey ??= generateOaepKey());"]]],
  ["world record swapped", [[C, "distinguishing: { bit, guess },", "distinguishing: { bit: guess, guess },"]]],
  ["result detail names the guess", [[C, "The game encrypted m${bit}.", "The game encrypted m${guess}."]]],
  ["result titles swapped", [[C, "title: guess === bit ? 'Correct guess' : 'Incorrect guess',", "title: guess === bit ? 'Incorrect guess' : 'Correct guess',"]]],
];

const evidence = {
  recordedAt: new Date().toISOString(),
  baselinePassed: 0,
  baselineBuildPassed: false,
  baselineBundle: undefined,
  validationCommand: 'npm run build',
  sources: Object.fromEntries(Object.entries(originals).map(([file, text]) => [file, digest(text)])),
  testsSha256: Object.fromEntries(TESTS.map((file) => [file, digest(readFileSync(join(root, file), 'utf8'))])),
  runnerSha256: digest(readFileSync(fileURLToPath(import.meta.url), 'utf8')),
  sharedRunner: { resolved: lockedRunner.resolved, integrity: lockedRunner.integrity },
  mutations: [],
  restoredPassed: 0,
  restored: false,
  allKilled: false,
};

function productionBundle() {
  const dist = join(temporary, 'dist');
  const files = [];
  const walk = (directory) => {
    for (const name of readdirSync(directory).sort()) {
      const absolute = join(directory, name);
      if (statSync(absolute).isDirectory()) walk(absolute);
      else if (!name.endsWith('.map')) files.push(absolute);
    }
  };
  walk(dist);
  const bundleHash = createHash('sha256');
  for (const file of files) {
    bundleHash.update(file.slice(dist.length + 1));
    bundleHash.update('\0');
    bundleHash.update(readFileSync(file));
    bundleHash.update('\0');
  }
  const entry = files.map((file) => file.slice(dist.length + 1))
    .find((file) => /^assets\/index-[A-Za-z0-9_-]+\.js$/.test(file));
  if (!entry) throw new Error('Production build has no index-<hash>.js entry.');
  return { sha256: bundleHash.digest('hex'), entry, files: files.map((file) => file.slice(dist.length + 1)) };
}

function requireBuild(label) {
  const result = spawnSync('npm', ['run', 'build'], { cwd: temporary, encoding: 'utf8', timeout: 300_000, maxBuffer: 16 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error(`${label} did not typecheck and build: ${result.error ?? result.stdout + result.stderr}`);
  return productionBundle();
}

function runTests() {
  const reportPath = join(temporary, 'mutation-test-report.json');
  rmSync(reportPath, { force: true });
  const result = spawnSync(process.execPath, [join(root, 'node_modules/vitest/vitest.mjs'), 'run', ...TESTS, '--reporter=json', `--outputFile=${reportPath}`, '--maxWorkers=2'], {
    cwd: temporary, encoding: 'utf8', timeout: 600_000, maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  let report;
  try { report = JSON.parse(readFileSync(reportPath, 'utf8')); }
  catch { throw new Error(`Vitest did not return a test report: ${result.stderr}\n${result.stdout.slice(-1500)}`); }
  const failedAssertions = report.testResults.flatMap((file) => file.assertionResults
    .filter((test) => test.status === 'failed')
    .map((test) => ({ name: test.fullName, messages: test.failureMessages })));
  return { code: result.status, report, failedAssertions };
}

const restoreAll = () => { for (const [file, text] of Object.entries(originals)) writeFileSync(join(temporary, file), text); };
const SKIP = new Set(['node_modules', '.git', 'dist', 'test-results', 'playwright-report']);

try {
  cpSync(root, temporary, { recursive: true, filter: (src) => !SKIP.has(src.slice(root.length + 1).split(/[\\/]/)[0]) });
  symlinkSync(join(root, 'node_modules'), join(temporary, 'node_modules'), 'dir');
  evidence.baselineBundle = requireBuild('Baseline');
  evidence.baselineBuildPassed = true;
  const baseline = runTests();
  if (baseline.code !== 0 || baseline.report.numPassedTests < 1) throw new Error('Baseline tests must pass before checking mutations.');
  evidence.baselinePassed = baseline.report.numPassedTests;
  console.log(`Baseline: ${baseline.report.numPassedTests} tests passed.`);
  for (const [name, edits] of mutations) {
    restoreAll();
    for (const [file, before, after] of edits) {
      const current = readFileSync(join(temporary, file), 'utf8');
      if (current.split(before).length !== 2) throw new Error(`Mutation anchor must occur exactly once: ${name}`);
      writeFileSync(join(temporary, file), current.replace(before, after));
    }
    const mutatedBundle = requireBuild(`Mutation ${name}`);
    if (mutatedBundle.sha256 === evidence.baselineBundle.sha256) throw new Error(`Mutation did not change the production bundle: ${name}`);
    const result = runTests();
    if (result.code === 0) throw new Error(`SURVIVED: ${name}`);
    const owner = result.failedAssertions.find((test) => test.name.endsWith(owners[name]));
    if (!owner || !owner.messages.some((message) => /AssertionError|promise resolved .*instead of rejecting|expected .* to (throw|be|equal)/s.test(message))) {
      throw new Error(`Mutation ${name} did not fail its named owning assertion (${owners[name]}); failures were: ${result.failedAssertions.map((t) => t.name).join(' | ')}`);
    }
    evidence.mutations.push({
      name,
      owner: owner.name,
      failureMessages: owner.messages.map((m) => m.slice(0, 600)),
      otherFailures: result.failedAssertions.filter((t) => t !== owner).map((t) => t.name),
      typecheckPassed: true,
      buildPassed: true,
      bundle: mutatedBundle,
      bundleChanged: true,
      mutatedSha256: Object.fromEntries(edits.map(([file]) => [file, digest(readFileSync(join(temporary, file), 'utf8'))])),
      killed: true,
    });
    console.log(`KILLED: ${name} (${owner.name}).`);
  }
  restoreAll();
  const restoredBundle = requireBuild('Restoration');
  const restored = runTests();
  evidence.restoredPassed = restored.report.numPassedTests;
  evidence.restored = restored.code === 0 && evidence.restoredPassed === evidence.baselinePassed
    && restoredBundle.sha256 === evidence.baselineBundle.sha256
    && Object.entries(originals).every(([file, text]) => digest(readFileSync(join(temporary, file), 'utf8')) === digest(text)
      && digest(readFileSync(join(root, file), 'utf8')) === digest(text));
  if (!evidence.restored) throw new Error('The restored tests or original source integrity check failed.');
  evidence.restoredBundle = restoredBundle;
  evidence.allKilled = evidence.mutations.length === mutations.length;
  console.log(`All ${mutations.length} challenger and checker mutations were detected by executed tests; restored source passes ${evidence.restoredPassed} tests.`);
} finally {
  mkdirSync(join(root, 'test-results'), { recursive: true });
  writeFileSync(join(root, 'test-results/student-challenge-mutations.json'), JSON.stringify(evidence, null, 2) + '\n');
  rmSync(temporary, { recursive: true, force: true });
}
