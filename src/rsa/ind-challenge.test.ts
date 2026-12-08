import { describe, expect, it } from 'vitest';
import { modexp } from './bigint-math';
import { encodeMessage } from './textbook';
import { createRsaChallenge, encryptHex, ENCRYPT_LIMIT, parseMessage, type RsaMode } from './ind-challenge';
import { REENCRYPT_ATTACK } from '../student-challenge';

const bitByte = (b: number) => ({ randomBytes: () => Uint8Array.of(b) });
const compile = (src: string) => new Function(`${src}\nreturn attack;`)() as (o: unknown) => Promise<0 | 1>;
async function wins(mode: RsaMode, games: number, seed0: number): Promise<number> {
  let w = 0;
  for (let i = 0; i < games; i++) {
    const game = await createRsaChallenge(mode, bitByte((seed0 + i * 37) & 0xff));
    if ((await game.finish(game.parseResult(await compile(REENCRYPT_ATTACK)(game.oracles)))).won) w++;
  }
  return w;
}
const pk = async (game: Awaited<ReturnType<typeof createRsaChallenge>>) => game.oracles.publicKey(null) as Promise<Record<string, string>>;

describe('IND-CPA challenger', () => {
  it('textbook: the challenge is m_b^e mod n under the published key, for the bit drawn from one random byte', async () => {
    for (const b of [0x10, 0x11]) {
      const game = await createRsaChallenge('textbook', bitByte(b));
      const { n, e } = await pk(game);
      const N = BigInt('0x' + n), E = BigInt('0x' + e);
      const { ciphertext } = await game.oracles.challenge({ m0: 'YES', m1: 'NO' }) as { ciphertext: string };
      const expected = modexp(encodeMessage(b & 1 ? 'NO' : 'YES', N), E, N);
      expect(BigInt('0x' + ciphertext)).toBe(expected);
      expect(ciphertext.length).toBe(Math.ceil(n.length / 2) * 2);
      expect((await game.finish((b & 1) as 0 | 1)).won).toBe(true);
    }
  });

  it('pads every textbook ciphertext to the width of the modulus', async () => {
    // n = 3233 = 61·53 is two bytes; 'A' = 65 encrypts to 65^17 mod 3233 = 0xae6 (computed with Python),
    // whose natural hex has only three digits. Every ciphertext must be four, so length never hints at c.
    const keys = { mode: 'textbook' as const, pub: { n: 3233n, e: 17n }, nBytes: 2, publicKey: {} };
    expect(await encryptHex(keys, 'A')).toBe('0ae6');
  });

  it('textbook: the encrypt oracle is the same deterministic map', async () => {
    const game = await createRsaChallenge('textbook', bitByte(0));
    const { n, e } = await pk(game);
    const c = await game.oracles.encrypt('Hi') as string;
    expect(BigInt('0x' + c)).toBe(modexp(encodeMessage('Hi', BigInt('0x' + n)), BigInt('0x' + e), BigInt('0x' + n)));
    expect(await game.oracles.encrypt('Hi')).toBe(c);
  });

  it('oaep: a fresh 2048-bit key; the challenge decrypts to m_b and repeated encryptions differ', async () => {
    for (const b of [0x20, 0x21]) {
      const game = await createRsaChallenge('oaep', bitByte(b));
      const key = await pk(game);
      // base64url of a 2048-bit modulus: 256 bytes → 342 characters, no padding.
      expect(key.n.length).toBe(342);
      const a1 = await game.oracles.encrypt('YES') as string;
      const a2 = await game.oracles.encrypt('YES') as string;
      expect(a1).not.toBe(a2);
      expect(a1.length).toBe(512);
      const { ciphertext } = await game.oracles.challenge({ m0: 'YES', m1: 'NO' }) as { ciphertext: string };
      expect(ciphertext.length).toBe(512);
      expect((await game.finish((b & 1) as 0 | 1)).won).toBe(true);
    }
  });

  it('accepts only 1 to 3 printable ASCII characters', () => {
    expect(parseMessage('abc', 'm')).toBe('abc');
    for (const bad of ['', 'abcd', 'é', '\0a', 'a\n', 5]) expect(() => parseMessage(bad, 'm')).toThrow();
  });

  it('refuses malformed challenges with exact messages, once only, and failures are fatal', async () => {
    const cases: [unknown, string][] = [
      [null, 'challenge expects { m0, m1 }.'],
      [{ m0: 'A', m1: 'A' }, 'm0 and m1 must differ.'],
      [{ m0: 'A', m1: 'TOOLONG' }, 'm1 must be 1 to 3 printable ASCII characters.'],
    ];
    for (const [arg, message] of cases) {
      const g = await createRsaChallenge('textbook', bitByte(0));
      await expect(g.oracles.challenge(arg)).rejects.toThrow(message);
      await expect(g.oracles.encrypt('A')).rejects.toThrow(message);
    }
    const g = await createRsaChallenge('textbook', bitByte(0));
    await g.oracles.challenge({ m0: 'A', m1: 'B' });
    await expect(g.oracles.challenge({ m0: 'A', m1: 'B' })).rejects.toThrow('This game encrypts one challenge.');
    const g2 = await createRsaChallenge('textbook', bitByte(0));
    await expect(g2.oracles.publicKey(1)).rejects.toThrow('Call publicKey(null).');
  });

  it(`allows at most ${ENCRYPT_LIMIT} encrypt calls`, async () => {
    const g = await createRsaChallenge('textbook', bitByte(0));
    for (let i = 0; i < ENCRYPT_LIMIT; i++) await g.oracles.encrypt('A');
    await expect(g.oracles.encrypt('A')).rejects.toThrow(`This game allows at most ${ENCRYPT_LIMIT} encrypt calls.`);
  });

  it('rejects a result while a query is outstanding, closes after finish, and accepts only 0 or 1', async () => {
    const g = await createRsaChallenge('textbook', bitByte(0));
    const inflight = g.oracles.encrypt('A');
    expect(() => g.finish(0)).toThrow('Await every oracle query before returning an answer.');
    await expect(inflight).rejects.toThrow('Await every oracle query before returning an answer.');
    const g2 = await createRsaChallenge('textbook', bitByte(0));
    await g2.finish(1);
    await expect(g2.oracles.encrypt('A')).rejects.toThrow('This game is already closed.');
    for (const bad of [2, '0', null]) {
      const g3 = await createRsaChallenge('textbook', bitByte(0));
      expect(() => g3.parseResult(bad)).toThrow('Return exactly 0 (m0 was encrypted) or 1 (m1 was encrypted).');
    }
  });

  it('both worlds give identical representations and identical exact errors', async () => {
    for (const mode of ['textbook', 'oaep'] as const) {
      const shapes = new Set<string>();
      const errors = new Set<string>();
      for (const b of [0, 1]) {
        const g = await createRsaChallenge(mode, bitByte(b));
        const out = await g.oracles.challenge({ m0: 'YES', m1: 'NO' }) as Record<string, string>;
        shapes.add(JSON.stringify([Object.keys(out), mode === 'oaep' ? out.ciphertext.length : 'n-width']));
        const bad = await createRsaChallenge(mode, bitByte(b));
        errors.add(await bad.oracles.challenge({ m0: 'X', m1: 'X' }).catch((e: Error) => `${e.name}: ${e.message}`) as string);
      }
      expect(shapes.size, mode).toBe(1);
      expect(errors.size, mode).toBe(1);
    }
  });
});

describe('worked program', () => {
  it('re-encryption wins every textbook game', async () => {
    expect(await wins('textbook', 20, 1)).toBe(20);
  });
  it('re-encryption answers 1 on every OAEP game, so it wins exactly when b = 1', async () => {
    let w = 0, ones = 0;
    for (let i = 0; i < 8; i++) {
      const b = i & 1;
      ones += b;
      const game = await createRsaChallenge('oaep', bitByte(b));
      const guess = await compile(REENCRYPT_ATTACK)(game.oracles);
      expect(guess).toBe(1);
      if ((await game.finish(game.parseResult(guess))).won) w++;
    }
    expect(w).toBe(ones);
  });
});
