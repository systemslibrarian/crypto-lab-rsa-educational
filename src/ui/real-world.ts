// Section 6 — Real-world RSA: textbook determinism (a leak) vs randomized OAEP.

import { encodeMessage, encrypt, decrypt } from '../rsa/textbook';
import { asPlaintext } from '../rsa/types';
import { generateOaepKey, oaepEncrypt, toHex } from '../rsa/oaep';
import type { OaepKey } from '../rsa/oaep';
import { el, clear, codeBox } from './dom';
import { LINKS } from '../rsa/links';
import { onKey } from './store';
import type { Keypair } from '../rsa/types';

export function realWorldPanel(): HTMLElement {
  const out = el('div', { class: 'io-out' });
  const oaepOutput = el('div');
  const malleHost = el('div', { class: 'io-out' });
  const status = el('div', { id: 'rw-status', class: 'status', role: 'status', 'aria-atomic': 'true' });
  const oaepButton = el('button', { id: 'rw-run-oaep', type: 'button', class: 'btn primary', onclick: () => runOaep() }, ['Run the real OAEP comparison']);
  let oaepKey: OaepKey | null = null;
  let oaepRunning = false;

  let render = () => {};
  onKey((k) => {
    renderMalleability(malleHost, k);
    render = () => {
      clear(out);
      // Textbook: encrypt the SAME plaintext twice → identical ciphertext (leaks equality).
      // Use a message that fits the current key. The third branch is load-bearing:
      // a single 'H' encodes to m = 72, so for ANY key with n <= 72 — and p = 3,
      // q = 5 is both the smallest key this lab can build and a perfectly valid
      // one — asPlaintext threw a PlaintextRangeError straight out of this
      // listener. setKey has no try/catch, so the rejection propagated back into
      // keygenPanel's own catch, which painted "message m = 72 is not in range
      // for n = 15" on the SECTION 2 status banner and abandoned the key: a valid
      // keypair reported as a keygen failure, blamed on a panel four sections
      // away. Fall back to a bare integer, the way roundTripPanel already did.
      const text = k.pub.n > 0x4869n ? 'Hi' : k.pub.n > 0x48n ? 'H' : '';
      const m = text ? encodeMessage(text, k.pub.n) : asPlaintext(k.pub.n > 2n ? 2n : 0n, k.pub.n);
      const shown = text ? `"${text}"` : `m = ${m}`;
      const c1 = encrypt(m, k.pub).value;
      const c2 = encrypt(m, k.pub).value;
      out.append(
        el('h3', { class: 'warn-h' }, ['⚠ Textbook RSA — deterministic']),
        el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, [`Encrypt ${shown} once`]), codeBox(c1.toString(), 'c1')]),
        el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, [`Encrypt ${shown} again`]), codeBox(c2.toString(), 'c2')]),
        el('div', { class: 'verdict bad' }, [
          c1 === c2 ? '✗ Identical ciphertexts under the same key reveal equal message representatives.' : 'unexpected',
        ]),
      );
    };
    render();
  });

  async function runOaep(): Promise<void> {
    if (oaepRunning) return;
    oaepRunning = true;
    oaepButton.setAttribute('aria-disabled', 'true');
    oaepOutput.replaceChildren();
    status.className = 'status';
    status.textContent = oaepKey ? 'Running two fresh encryptions with the existing 2048-bit RSA-OAEP key…' : 'Generating a separate 2048-bit RSA-OAEP key…';
    try {
      oaepKey ??= await generateOaepKey();
      const a = toHex(await oaepEncrypt(oaepKey, 'Hi'));
      const b = toHex(await oaepEncrypt(oaepKey, 'Hi'));
      const differ = a !== b;
      const oaepBlock = el('div', { class: 'oaep-block' }, [
        el('h3', { class: differ ? 'ok-h' : 'warn-h' }, [
          differ ? 'RSA-OAEP (WebCrypto) — different ciphertexts' : 'RSA-OAEP (WebCrypto) — matching ciphertexts',
        ]),
        el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, ['Encrypt "Hi" once']), codeBox(a.slice(0, 64) + '…', 'OAEP ciphertext 1 prefix', { value: a, label: 'full OAEP ciphertext 1' })]),
        el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, ['Encrypt "Hi" again']), codeBox(b.slice(0, 64) + '…', 'OAEP ciphertext 2 prefix', { value: b, label: 'full OAEP ciphertext 2' })]),
        el('p', { class: 'fine' }, [
          'The display shows prefixes. The comparison and Copy buttons use the full 256-byte ciphertexts. ',
          differ
            ? 'Here two encryptions of the same input produced different outputs. '
            : 'This trial observed equal ciphertexts. The cause of the match remains undetermined. ',
          'OAEP security depends on correctly chosen parameters and fresh, unpredictable randomness. Comparing two outputs cannot establish security.',
        ]),
      ]);
      oaepOutput.replaceChildren(oaepBlock);
      status.className = differ ? 'status ok' : 'status';
      status.textContent = differ ? 'The two ciphertexts differ in this run.' : 'The two ciphertexts matched in this run.';
    } catch (err) {
      status.className = 'status bad';
      status.replaceChildren(el('span', {}, ['⚠ ' + (err as Error).message]));
    } finally {
      oaepRunning = false;
      oaepButton.removeAttribute('aria-disabled');
    }
  }

  return el('section', { class: 'panel', id: 'realworld' }, [
    el('h2', {}, ['7 · Why real RSA adds padding']),
    el('p', { class: 'lede' }, ['With the same key, raw RSA always encrypts the same message to the same ciphertext, revealing when messages match. RSA-OAEP uses a fresh random seed for each encryption, so repeated encryptions of the same message will usually differ. A random seed can repeat.']),
    el('p', { class: 'fine' }, ['The OAEP comparison uses “Hi” and a separate 2048-bit WebCrypto key with SHA-256. Changing the small textbook key changes only the textbook examples.']),
    el('p', { class: 'fine' }, [
      el('a', { href: 'https://www.rfc-editor.org/rfc/rfc8017.html#section-7.1.1' }, ['RFC 8017 §7.1.1']),
      ' limits the input to the modulus length minus twice the hash length minus two bytes. Here that is 256 − 2 × 32 − 2 = 190 bytes. The limit counts encoded bytes, so a UTF-8 message can reach it in fewer than 190 characters.',
    ]),
    el('div', { class: 'controls' }, [oaepButton]),
    status,
    out,
    oaepOutput,
    el('h3', { class: 'rt-subhead' }, ['A second reason: textbook RSA is malleable']),
    el('p', { class: 'lede' }, [
      'With the public modulus n, someone can ',
      el('em', {}, ['multiply']),
      ' two raw RSA ciphertexts under the same key. The result encrypts the product of their message representatives reduced modulo n: ',
      el('span', { class: 'mono' }, ['Enc(a)·Enc(b) mod n = Enc(a·b mod n)']),
      '. The lesson uses the private key to decrypt and check the result. OAEP changes how messages are encoded before the public-key operation.',
    ]),
    malleHost,
    el('p', { class: 'fine' }, [
      'In a historical ',
      el('a', { href: 'https://doi.org/10.48550/arxiv.1802.03367' }, ['QQ Browser case study']),
      ', researchers recovered a session key because the browser used textbook RSA and the server exposed information about the decrypted result. They did not have to factor the 1024-bit modulus.',
    ]),
    el('p', { class: 'fine' }, [
      'RSA implementations must treat decoding errors consistently. A historical risk is the PKCS #1 v1.5 padding oracle, covered in the ',
      el('a', { href: LINKS.rsaForge, target: '_blank', rel: 'noopener' }, ['RSA Forge lab']),
      '. Use the RSA scheme specified by your protocol and a vetted implementation. ',
      el('a', { href: 'https://www.rfc-editor.org/rfc/rfc8017.html#section-7' }, ['PKCS #1 v2.2']),
      ' requires OAEP support for new RSA encryption applications and retains RSAES-PKCS1-v1_5 for compatibility. For signatures, §8 requires RSA-PSS in new applications and retains RSA signature v1.5 for compatibility.',
    ]),
  ]);
}

/**
 * Live malleability demo: encrypt two plaintexts a and b, MULTIPLY the ciphertexts
 * mod n, decrypt the product, and show it equals a·b mod n — proving an attacker
 * with no key can forge Enc(a·b) from Enc(a) and Enc(b). All real modexp; nothing
 * faked. a and b are chosen so a·b < n so the product is recovered exactly.
 */
function renderMalleability(host: HTMLElement, k: Keypair): void {
  clear(host);
  const n = k.pub.n;
  // Choose two small factors whose product stays below n (so a·b mod n = a·b).
  let a = 3n;
  let b = 5n;
  if (a * b >= n) { a = 2n; b = n > 6n ? 3n : 2n; }
  if (a >= n) a = n - 1n;
  if (b >= n) b = n - 1n;

  const ca = encrypt(asPlaintext(a % n, n), k.pub).value;
  const cb = encrypt(asPlaintext(b % n, n), k.pub).value;
  const cProduct = (ca * cb) % n;           // attacker multiplies ciphertexts — no key needed
  const recovered = decrypt(cProduct, k.priv).value; // what the product decrypts to
  const expected = (a * b) % n;             // product of the plaintexts
  const match = recovered === expected;

  host.append(
    el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, [`a = ${a},  Enc(a)`]), codeBox(ca.toString(), 'ca')]),
    el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, [`b = ${b},  Enc(b)`]), codeBox(cb.toString(), 'cb')]),
    el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, ['Attacker multiplies: Enc(a)·Enc(b) mod n']), codeBox(cProduct.toString(), 'product')]),
    el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, ['That decrypts to']), codeBox(recovered.toString(), 'recovered')]),
    el('div', { class: `verdict ${match ? 'bad' : 'good'}` }, [
      match
        ? `⚠ Decryption gives a·b mod n = ${a}·${b} mod ${n} = ${expected}.`
        : 'unexpected',
    ]),
    el('p', { class: 'fine' }, [
      'OAEP encodes the message using a random seed and hash-based masks before the RSA operation. ',
      'Multiplying two RSA-OAEP ciphertexts does not give a predictable product of the application messages. ',
      'The receiver checks the OAEP encoding before returning a plaintext.',
    ]),
  );
}
