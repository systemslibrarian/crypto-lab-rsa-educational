/**
 * IND-CPA game for the student Python Challenge.
 *
 * The program sees the public key, may encrypt messages of its choice (as
 * anyone holding the public key can), names two messages m0 and m1, and gets
 * the encryption of m_b. It guesses b.
 *
 *   textbook  c = m^e mod n on this lab's small key: deterministic
 *   oaep      RSA-OAEP with SHA-256 on a fresh 2048-bit WebCrypto key: randomized
 *
 * Both ciphertexts are computed in both worlds; only which one is returned
 * depends on b.
 */
import type { StudentGame, StudentQuery, WireValue } from 'crypto-lab-hidden-bit/experiments';
import { randomKeypair } from './keygen';
import { encodeMessage, encrypt as textbookEncrypt } from './textbook';
import { generateOaepKey, oaepEncrypt, toHex, type OaepKey } from './oaep';
import type { PublicKey } from './types';

export type RsaMode = 'textbook' | 'oaep';
export const MODES: readonly RsaMode[] = ['textbook', 'oaep'];
export const MAX_MESSAGE_CHARS = 3;
export const ENCRYPT_LIMIT = 16;

export interface RsaPlatform {
  randomBytes(length: number): Uint8Array;
  textbookPublicKey?: PublicKey;
}
const webPlatform: RsaPlatform = { randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)) };

/** 1 to 3 printable ASCII characters: within m < n for every key this lab generates. */
export function parseMessage(raw: unknown, name: string): string {
  if (!(raw instanceof Uint8Array)) throw new TypeError(`${name} must be bytes.`);
  if (raw.length < 1 || raw.length > MAX_MESSAGE_CHARS || raw.some((byte) => byte < 0x20 || byte > 0x7e)) {
    throw new RangeError(`${name} must be 1 to ${MAX_MESSAGE_CHARS} printable ASCII bytes.`);
  }
  return String.fromCharCode(...raw);
}

interface Keys { mode: RsaMode; pub?: PublicKey; oaep?: OaepKey; nBytes: number; publicKey: WireValue }

async function makeKeys(mode: RsaMode, platform: RsaPlatform): Promise<Keys> {
  if (mode === 'textbook') {
    const pub = platform.textbookPublicKey ?? randomKeypair(16).pub;
    const nBytes = Math.ceil(pub.n.toString(16).length / 2);
    return {
      mode,
      pub,
      nBytes,
      publicKey: {
        n: pub.n.toString(16).padStart(nBytes * 2, '0'),
        e: pub.e.toString(16).padStart(nBytes * 2, '0'),
      },
    };
  }
  const oaep = await generateOaepKey();
  const jwk = await crypto.subtle.exportKey('jwk', oaep.publicKey);
  return { mode, oaep, nBytes: 256, publicKey: { kty: 'RSA', alg: 'RSA-OAEP-256', n: String(jwk.n), e: String(jwk.e) } };
}

export async function encryptHex(keys: Keys, message: string): Promise<string> {
  if (keys.mode === 'textbook') {
    const c = textbookEncrypt(encodeMessage(message, keys.pub!.n), keys.pub!).value;
    return c.toString(16).padStart(keys.nBytes * 2, '0');
  }
  return toHex(await oaepEncrypt(keys.oaep!, message));
}

export async function createRsaChallenge(mode: RsaMode, platform: RsaPlatform = webPlatform): Promise<StudentGame<0 | 1>> {
  if (!MODES.includes(mode)) throw new TypeError('Unknown construction.');
  const raw = platform.randomBytes(1);
  if (!(raw instanceof Uint8Array) || raw.length !== 1) throw new Error('Random source returned an invalid byte string.');
  const bit = (raw[0] & 1) as 0 | 1;
  const keys = await makeKeys(mode, platform);
  const transcript: StudentQuery[] = [];
  let used = 0;
  let encryptions = 0;
  let pending = 0;
  let closed = false;
  let failure: Error | undefined;
  const fail = (cause: unknown): never => {
    failure ??= cause instanceof Error ? cause : new Error('The oracle failed.');
    throw failure;
  };
  const checkOpen = (): void => {
    if (failure) throw failure;
    if (closed) throw new Error('This game is already closed.');
  };
  const parseResult = (answer: unknown): 0 | 1 => {
    checkOpen();
    if (answer !== 0 && answer !== 1) return fail(new TypeError('Return exactly 0 (m0 was encrypted) or 1 (m1 was encrypted).'));
    return answer;
  };
  const run = async <T>(work: () => Promise<T>): Promise<T> => {
    pending += 1;
    try {
      await Promise.resolve();
      const out = await work();
      checkOpen();
      return out;
    } catch (error) {
      return fail(error);
    } finally {
      pending -= 1;
    }
  };
  return {
    oracles: Object.freeze({
      public_key: async (arg: unknown) => {
        checkOpen();
        // Python: oracle.public_key() arrives as [] and oracle.public_key(None) as null.
        if (arg !== null && !(Array.isArray(arg) && arg.length === 0)) {
          return fail(new TypeError('public_key takes no argument: call oracle.public_key().'));
        }
        return keys.publicKey;
      },
      encrypt: async (arg: unknown) => {
        checkOpen();
        let message: string;
        try {
          message = parseMessage(arg, 'The message');
          if (encryptions >= ENCRYPT_LIMIT) throw new RangeError(`This game allows at most ${ENCRYPT_LIMIT} encrypt calls.`);
          encryptions += 1;
        } catch (error) {
          return fail(error);
        }
        return run(() => encryptHex(keys, message));
      },
      challenge: async (arg: unknown) => {
        checkOpen();
        let m0: string;
        let m1: string;
        try {
          if (!Array.isArray(arg) || arg.length !== 2) throw new TypeError('challenge expects one pair of messages: oracle.challenge((m0, m1)).');
          m0 = parseMessage(arg[0], 'm0');
          m1 = parseMessage(arg[1], 'm1');
          if (m0 === m1) throw new RangeError('m0 and m1 must differ.');
          if (used >= 1) throw new RangeError('This game encrypts one challenge.');
          used += 1;
        } catch (error) {
          return fail(error);
        }
        return run(async () => {
          const c0 = await encryptHex(keys, m0);
          const c1 = await encryptHex(keys, m1);
          const ciphertext = bit === 1 ? c1 : c0;
          transcript.push({ method: 'challenge', input: `m0=${JSON.stringify(m0)} m1=${JSON.stringify(m1)}`, output: `${ciphertext.slice(0, 24)}…` });
          return { ciphertext };
        });
      },
    }),
    parseResult,
    finish: (answer: 0 | 1) => {
      const guess = parseResult(answer);
      if (pending !== 0) return fail(new Error('Await every oracle query before returning an answer.'));
      closed = true;
      if (encryptions > 0) transcript.push({ method: 'encrypt', input: `${encryptions} call${encryptions === 1 ? '' : 's'}`, output: 'ciphertexts' });
      return {
        won: guess === bit,
        title: guess === bit ? 'Correct guess' : 'Incorrect guess',
        detail: `You answered ${guess} (m${guess}). The game encrypted m${bit}.`,
        queries: transcript.map((q) => ({ ...q })),
        distinguishing: { bit, guess },
        record: { construction: mode },
      };
    },
    dispose: () => { closed = true; },
  };
}
