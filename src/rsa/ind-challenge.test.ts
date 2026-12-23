import { afterEach, describe, expect, it, vi } from 'vitest';
import fixtures from '../../python/fixtures/vectors.json';
import refusals from '../../python/fixtures/refusals.json';
import { modexp } from './bigint-math';
import { encodeMessage } from './textbook';
import {
  createRsaChallenge,
  encryptHex,
  ENCRYPT_LIMIT,
  MAX_MESSAGE_CHARS,
  parseMessage,
  type RsaMode,
  type RsaPlatform,
} from './ind-challenge';

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
const bitByte = (bit: number, textbookPublicKey?: { n: bigint; e: bigint }): RsaPlatform => ({
  randomBytes: () => Uint8Array.of(bit),
  ...(textbookPublicKey ? { textbookPublicKey } : {}),
});

async function reencryptAttack(oracles: Readonly<Record<string, (argument: unknown) => Promise<unknown>>>): Promise<0 | 1> {
  const { ciphertext } = (await oracles.challenge!([bytes('YES'), bytes('NO')])) as { ciphertext: string };
  const mine = (await oracles.encrypt!(bytes('YES'))) as string;
  return ciphertext === mine ? 0 : 1;
}

async function wins(mode: RsaMode, games: number, seed0: number): Promise<number> {
  let count = 0;
  for (let index = 0; index < games; index += 1) {
    const game = await createRsaChallenge(mode, bitByte((seed0 + index * 37) & 0xff));
    if ((await game.finish(game.parseResult(await reencryptAttack(game.oracles)))).won) count += 1;
  }
  return count;
}

const publicKey = async (game: Awaited<ReturnType<typeof createRsaChallenge>>) =>
  game.oracles.public_key(null) as Promise<Record<string, string>>;

describe('IND-CPA challenger', () => {
  it('reproduces the shared browser and Python textbook fixtures', async () => {
    const cases = fixtures as Array<{
      publicKey: { n: string; e: string };
      messages: string[];
      ciphertexts: string[];
    }>;
    for (const fixture of cases) {
      const key = { n: BigInt(`0x${fixture.publicKey.n}`), e: BigInt(`0x${fixture.publicKey.e}`) };
      const game = await createRsaChallenge('textbook', bitByte(0, key));
      expect(await game.oracles.public_key(null)).toEqual(fixture.publicKey);
      for (let index = 0; index < fixture.messages.length; index += 1) {
        expect(await game.oracles.encrypt(bytes(fixture.messages[index]!))).toBe(fixture.ciphertexts[index]);
      }
    }
  });

  it('textbook: the challenge is m_b^e mod n under the published key, for the bit drawn from one random byte', async () => {
    for (const bit of [0x10, 0x11]) {
      const game = await createRsaChallenge('textbook', bitByte(bit));
      const { n, e } = await publicKey(game);
      const modulus = BigInt(`0x${n}`);
      const exponent = BigInt(`0x${e}`);
      const { ciphertext } = (await game.oracles.challenge([bytes('YES'), bytes('NO')])) as { ciphertext: string };
      const expected = modexp(encodeMessage(bit & 1 ? 'NO' : 'YES', modulus), exponent, modulus);
      expect(BigInt(`0x${ciphertext}`)).toBe(expected);
      expect(ciphertext.length).toBe(n.length);
      expect((await game.finish((bit & 1) as 0 | 1)).won).toBe(true);
    }
  });

  it('pads every textbook ciphertext to the width of the modulus', async () => {
    const keys = { mode: 'textbook' as const, pub: { n: 3233n, e: 17n }, nBytes: 2, publicKey: {} };
    expect(await encryptHex(keys, 'A')).toBe('0ae6');
  });

  it('textbook: the encrypt oracle is the same deterministic map', async () => {
    const game = await createRsaChallenge('textbook', bitByte(0));
    const { n, e } = await publicKey(game);
    const ciphertext = (await game.oracles.encrypt(bytes('Hi'))) as string;
    expect(BigInt(`0x${ciphertext}`)).toBe(
      modexp(encodeMessage('Hi', BigInt(`0x${n}`)), BigInt(`0x${e}`), BigInt(`0x${n}`)),
    );
    expect(await game.oracles.encrypt(bytes('Hi'))).toBe(ciphertext);
  });

  it('oaep: a fresh 2048-bit key; the challenge decrypts to m_b and repeated encryptions differ', async () => {
    for (const bit of [0x20, 0x21]) {
      const game = await createRsaChallenge('oaep', bitByte(bit));
      const key = await publicKey(game);
      expect(key.n!.length).toBe(342);
      const first = (await game.oracles.encrypt(bytes('YES'))) as string;
      const second = (await game.oracles.encrypt(bytes('YES'))) as string;
      expect(first).not.toBe(second);
      expect(first.length).toBe(512);
      const { ciphertext } = (await game.oracles.challenge([bytes('YES'), bytes('NO')])) as { ciphertext: string };
      expect(ciphertext.length).toBe(512);
      expect((await game.finish((bit & 1) as 0 | 1)).won).toBe(true);
    }
  });

  it('accepts only 1 to 3 printable ASCII bytes', () => {
    expect(parseMessage(bytes('abc'), 'm')).toBe('abc');
    expect(() => parseMessage('A', 'm')).toThrow('m must be bytes.');
    expect(() => parseMessage([65], 'm')).toThrow('m must be bytes.');
    for (const bad of [
      bytes(''),
      bytes('abcd'),
      Uint8Array.of(0x1f),
      Uint8Array.of(0x7f),
      Uint8Array.of(0xc3, 0xa9),
      Uint8Array.of(0, 97),
      bytes('a\n'),
    ]) {
      expect(() => parseMessage(bad, 'm')).toThrow();
    }
  });

  it('refuses malformed challenges with exact messages, once only, and failures are fatal', async () => {
    const cases: [unknown, string][] = [
      [null, 'challenge expects one pair of messages: oracle.challenge((m0, m1)).'],
      [[bytes('A')], 'challenge expects one pair of messages: oracle.challenge((m0, m1)).'],
      [[bytes('A'), bytes('B'), bytes('C')], 'challenge expects one pair of messages: oracle.challenge((m0, m1)).'],
      [[bytes('A'), bytes('A')], 'm0 and m1 must differ.'],
      [[bytes('A'), bytes('TOOLONG')], 'm1 must be 1 to 3 printable ASCII bytes.'],
      [[bytes('TOOLONG'), bytes('A')], 'm0 must be 1 to 3 printable ASCII bytes.'],
      [['A', bytes('B')], 'm0 must be bytes.'],
    ];
    for (const [argument, message] of cases) {
      const game = await createRsaChallenge('textbook', bitByte(0));
      await expect(game.oracles.challenge(argument)).rejects.toThrow(message);
      await expect(game.oracles.encrypt(bytes('A'))).rejects.toThrow(message);
    }
    const game = await createRsaChallenge('textbook', bitByte(0));
    await game.oracles.challenge([bytes('A'), bytes('B')]);
    await expect(game.oracles.challenge([bytes('A'), bytes('B')])).rejects.toThrow('This game encrypts one challenge.');
  });

  it('public_key takes no argument: oracle.public_key() and oracle.public_key(None) both work', async () => {
    const game = await createRsaChallenge('textbook', bitByte(0));
    // A refusal becomes its message text here, so that it fails the assertion below.
    const key = await game.oracles.public_key([]).then((value) => value, (error: Error) => error.message);
    expect(Object.keys(key as object)).toEqual(['n', 'e']);
    expect(await game.oracles.public_key(null)).toEqual(key);
    for (const bad of [1, 0, [null], 'n', bytes('A')]) {
      const invalid = await createRsaChallenge('textbook', bitByte(0));
      await expect(invalid.oracles.public_key(bad)).rejects.toThrow('public_key takes no argument: call oracle.public_key().');
      await expect(invalid.oracles.encrypt(bytes('A'))).rejects.toThrow('public_key takes no argument');
    }
  });

  it('encrypt refuses anything but 1 to 3 printable ASCII bytes, and the refusal ends the game', async () => {
    for (const [argument, message] of [
      ['YES', 'The message must be bytes.'],
      [[89, 69, 83], 'The message must be bytes.'],
      [[], 'The message must be bytes.'],
      [bytes('ABCD'), `The message must be 1 to ${MAX_MESSAGE_CHARS} printable ASCII bytes.`],
      [Uint8Array.of(0x0a), `The message must be 1 to ${MAX_MESSAGE_CHARS} printable ASCII bytes.`],
    ] as const) {
      const game = await createRsaChallenge('textbook', bitByte(0));
      await expect(game.oracles.encrypt(argument)).rejects.toThrow(message);
      await expect(game.oracles.challenge([bytes('A'), bytes('B')])).rejects.toThrow(message);
    }
    for (const length of [1, MAX_MESSAGE_CHARS]) {
      const game = await createRsaChallenge('textbook', bitByte(0));
      expect(await game.oracles.encrypt(new Uint8Array(length).fill(0x7e))).toMatch(/^[0-9a-f]{8}$/);
    }
  });

  it('refuses each case with the same text as the Python kit', async () => {
    const A = bytes('A');
    const cases: Record<string, (oracles: Record<string, (argument: unknown) => Promise<unknown>>) => Promise<unknown>> = {
      public_key_argument: (o) => o.public_key!(1),
      challenge_shape: (o) => o.challenge!(A),
      m0_type: (o) => o.challenge!([[65], bytes('B')]),
      m0_length: (o) => o.challenge!([bytes('ABCD'), bytes('B')]),
      m1_printable: (o) => o.challenge!([A, bytes('\n')]),
      equal_messages: (o) => o.challenge!([A, A]),
      second_challenge: async (o) => { await o.challenge!([A, bytes('B')]); return o.challenge!([A, bytes('C')]); },
      encrypt_type: (o) => o.encrypt!('A'),
      encrypt_length: (o) => o.encrypt!(bytes('')),
      encrypt_limit: async (o) => { for (let i = 0; i <= ENCRYPT_LIMIT; i += 1) await o.encrypt!(A); },
    };
    expect(Object.keys(cases).sort()).toEqual(Object.keys(refusals.cases).filter((name) => name !== 'answer').sort());
    for (const [name, call] of Object.entries(cases)) {
      const game = await createRsaChallenge('textbook', bitByte(0));
      await expect(call(game.oracles), name).rejects.toThrow(refusals.cases[name as keyof typeof refusals.cases]);
    }
    const game = await createRsaChallenge('textbook', bitByte(0));
    expect(() => game.parseResult(2)).toThrow(refusals.cases.answer);
  });

  it(`allows at most ${ENCRYPT_LIMIT} encrypt calls`, async () => {
    const game = await createRsaChallenge('textbook', bitByte(0));
    for (let index = 0; index < ENCRYPT_LIMIT; index += 1) await game.oracles.encrypt(bytes('A'));
    await expect(game.oracles.encrypt(bytes('A'))).rejects.toThrow(
      `This game allows at most ${ENCRYPT_LIMIT} encrypt calls.`,
    );
  });

  it('rejects a result while a query is outstanding, closes after finish, and accepts only 0 or 1', async () => {
    const game = await createRsaChallenge('textbook', bitByte(0));
    const inflight = game.oracles.encrypt(bytes('A'));
    expect(() => game.finish(0)).toThrow('Await every oracle query before returning an answer.');
    await expect(inflight).rejects.toThrow('Await every oracle query before returning an answer.');
    const closed = await createRsaChallenge('textbook', bitByte(0));
    await closed.finish(1);
    await expect(closed.oracles.encrypt(bytes('A'))).rejects.toThrow('This game is already closed.');
    for (const bad of [2, '0', null]) {
      const invalid = await createRsaChallenge('textbook', bitByte(0));
      expect(() => invalid.parseResult(bad)).toThrow('Return exactly 0 (m0 was encrypted) or 1 (m1 was encrypted).');
    }
  });

  it('both worlds give identical representations and identical exact errors', async () => {
    for (const mode of ['textbook', 'oaep'] as const) {
      const shapes = new Set<string>();
      const errors = new Set<string>();
      for (const bit of [0, 1]) {
        const game = await createRsaChallenge(mode, bitByte(bit));
        const out = (await game.oracles.challenge([bytes('YES'), bytes('NO')])) as Record<string, string>;
        shapes.add(JSON.stringify([Object.keys(out), mode === 'oaep' ? out.ciphertext!.length : 'n-width']));
        const invalid = await createRsaChallenge(mode, bitByte(bit));
        errors.add(
          (await invalid.oracles.challenge([bytes('X'), bytes('X')]).catch((error: Error) => `${error.name}: ${error.message}`)) as string,
        );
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
    let winsCount = 0;
    let ones = 0;
    for (let index = 0; index < 8; index += 1) {
      const bit = index & 1;
      ones += bit;
      const game = await createRsaChallenge('oaep', bitByte(bit));
      const guess = await reencryptAttack(game.oracles);
      expect(guess).toBe(1);
      if ((await game.finish(game.parseResult(guess))).won) winsCount += 1;
    }
    expect(winsCount).toBe(ones);
  });
});

describe('fresh secrets and the scored record', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('draws the secret bit from crypto.getRandomValues when no test platform is given', async () => {
    for (const byte of [0x40, 0x41]) {
      // Only the first draw (the bit) is fixed; the key generator keeps its real random source.
      const spy = vi.spyOn(globalThis.crypto, 'getRandomValues').mockImplementationOnce(<T extends ArrayBufferView | null>(array: T): T => {
        if (array instanceof Uint8Array) array.fill(byte);
        return array;
      });
      const game = await createRsaChallenge('textbook');
      expect(spy).toHaveBeenCalled();
      spy.mockRestore();
      const { n, e } = await publicKey(game);
      const modulus = BigInt(`0x${n}`);
      const { ciphertext } = (await game.oracles.challenge([bytes('YES'), bytes('NO')])) as { ciphertext: string };
      const expected = modexp(encodeMessage(byte & 1 ? 'NO' : 'YES', modulus), BigInt(`0x${e}`), modulus);
      expect(BigInt(`0x${ciphertext}`)).toBe(expected);
    }
  });

  it('every game has a new key', async () => {
    for (const mode of ['textbook', 'oaep'] as const) {
      const moduli = new Set<string>();
      for (let index = 0; index < 4; index += 1) {
        const game = await createRsaChallenge(mode, bitByte(0));
        moduli.add((await publicKey(game)).n!);
      }
      // Two 16-bit primes: a repeated textbook key has probability below one in a million here.
      expect(moduli.size, mode).toBe(4);
    }
  });

  it('a textbook key is two 16-bit primes, so every message is smaller than n', async () => {
    for (let index = 0; index < 20; index += 1) {
      const game = await createRsaChallenge('textbook', bitByte(0));
      const { n, e } = await publicKey(game);
      expect(n).toMatch(/^[0-9a-f]{8}$/);
      expect(e).toBe('00010001');
      expect(BigInt(`0x${n}`)).toBeGreaterThanOrEqual(1n << 30n);
    }
  });

  it('the result names the answer, the encrypted message and both worlds correctly', async () => {
    for (const [bit, guess] of [[0, 0], [0, 1], [1, 0], [1, 1]] as const) {
      const game = await createRsaChallenge('textbook', bitByte(bit));
      await game.oracles.encrypt(bytes('A'));
      await game.oracles.encrypt(bytes('B'));
      await game.oracles.challenge([bytes('YES'), bytes('NO')]);
      const result = await game.finish(guess);
      expect(result.won).toBe(bit === guess);
      expect(result.title).toBe(bit === guess ? 'Correct guess' : 'Incorrect guess');
      expect(result.detail).toBe(`You answered ${guess} (m${guess}). The game encrypted m${bit}.`);
      expect(result.distinguishing).toEqual({ bit, guess });
      expect(result.record).toEqual({ construction: 'textbook' });
      expect(result.queries!.map((query) => [query.method, query.input])).toEqual([
        ['challenge', 'm0="YES" m1="NO"'],
        ['encrypt', '2 calls'],
      ]);
    }
  });
});
