import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PYTHON_REENCRYPT_ATTACK, PYTHON_STARTER } from './student-challenge';

const python = spawnSync('python3', ['--version'], { encoding: 'utf8' });
const hasPython = !python.error && python.status === 0;

describe('take-home Python kit', () => {
  it('ships the same helper functions that the page puts in scope', () => {
    // The page loads the shared runner's helpers; the kit carries a copy so that a
    // program that runs on the page also runs at home. They must stay identical.
    expect(readFileSync('python/labkit/helpers.py', 'utf8'))
      .toBe(readFileSync('node_modules/crypto-lab-hidden-bit/python/labkit/helpers.py', 'utf8'));
  });

  it('ships the page starter and the page solution as its own files', () => {
    expect(readFileSync('python/starters/adversary.py', 'utf8')).toBe(PYTHON_STARTER);
    expect(readFileSync('python/solutions/reencrypt.py', 'utf8')).toBe(PYTHON_REENCRYPT_ATTACK);
  });

  // The kit's own tests (python/tests/test_kit.py) run here too, so that npm test checks the kit.
  // Without python3 they are reported as skipped; without the cryptography package the two
  // RSA-OAEP kit tests skip themselves.
  it.skipIf(!hasPython)('passes its own Python tests', () => {
    const run = spawnSync('python3', ['-m', 'unittest', 'discover', '-s', 'tests'], {
      cwd: 'python', encoding: 'utf8', timeout: 120_000, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' },
    });
    expect(run.status, run.stderr.slice(-3000)).toBe(0);
    expect(run.stderr).toMatch(/\nOK\b/);
  }, 150_000);
});
