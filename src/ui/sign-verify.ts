// Section 4 — Sign / verify, with a toggle to compare the original and edited text.

import { sign, verify } from '../rsa/textbook';
import { el, clear, codeBox } from './dom';
import { onKey } from './store';

export function signVerifyPanel(): HTMLElement {
  const msg = el('textarea', { id: 'sv-msg', rows: 2, class: 'text', 'aria-describedby': 'sv-msg-help' }, ['transfer $100']);
  const tamper = el('input', { type: 'checkbox', id: 'sv-tamper' }) as HTMLInputElement;
  const out = el('div', { class: 'io-out' });
  const verdict = el('div', { class: 'verdict', role: 'status', 'aria-atomic': 'true' });

  let render = () => {};
  onKey((k) => {
    render = () => {
      clear(out);
      const original = msg.value;
      const { signature, digest } = sign(original, k.priv);
      // Change the delivered text after signing; a reduced toy digest may still match.
      const delivered = tamper.checked ? original + ' (altered)' : original;
      const res = verify(delivered, signature, k.pub);

      if (res.ok && tamper.checked) {
        verdict.className = 'verdict';
        verdict.textContent = 'Toy digest collision. The altered text produced the same digest, so the arithmetic check passed without establishing that the text was unchanged.';
      } else if (res.ok) {
        verdict.className = 'verdict good';
        verdict.textContent = '✓ Signature VALID — the displayed message digest matches under this public key';
      } else {
        verdict.className = 'verdict bad';
        verdict.textContent = '✗ Signature INVALID — the delivered text’s digest differs from the signed digest';
      }

      out.append(
        el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, ['H(message) signed — H = FNV-1a on UTF-8 bytes, reduced modulo n; zero maps to one']), codeBox(digest.toString(), 'digest')]),
        el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, ['Signature s = H(m)^d mod n  (H = toy hash)']), codeBox(signature.toString(), 'signature')]),
        el('div', { class: 'io-row delivered-message' }, [el('span', { class: 'io-row__label' }, ['Delivered message verifier sees']), codeBox(delivered, 'message')]),
        el('div', { class: 'io-row' }, [el('span', { class: 'io-row__label' }, ['Recovered s^e mod n vs fresh H(m)']), codeBox(`${res.recovered}  vs  ${res.expected}`, 'check')]),
      );
    };
    render();
  });

  msg.addEventListener('input', () => render());
  tamper.addEventListener('change', () => render());

  return el('section', { class: 'panel', id: 'sign' }, [
    el('h2', {}, ['5 · Sign & verify']),
    el('p', { class: 'lede' }, ['Sign with the private key and check the result with the public key. Turn on “tamper” to compare the signed digest with the digest of altered text. The check fails if the digests differ. This small toy digest can collide.']),
    el('p', { class: 'fine' }, [
      'In production, RSA signature verification checks a message against a public key. To know who signed it, the verifier also needs a trusted link between that key and the claimed signer. The message remains readable. ',
      el('a', { href: 'https://www.rfc-editor.org/rfc/rfc8017.html#section-8.1' }, ['RSASSA-PSS']),
      ' hashes and encodes the message before applying the private-key operation; verification checks that encoding against the supplied message. ',
      'It is a separate scheme from RSA-OAEP encryption, even though both use RSA exponentiation.',
    ]),
    el('div', { class: 'controls' }, [
      el('div', { class: 'field grow' }, [el('label', { for: 'sv-msg' }, ['Message to sign']), msg]),
      el('label', { class: 'check', for: 'sv-tamper' }, [tamper, ' Tamper with the message after signing']),
    ]),
    el('p', { class: 'fine', id: 'sv-msg-help' }, ['Line breaks are included in the digest as UTF-8 line feeds (0A).']),
    el('div', { class: 'status warn' }, [
      el('span', {}, [
        '⚠ Textbook RSA signing — no padding (no PKCS#1 v1.5, no PSS), and the 64-bit FNV-1a toy hash reads the UTF-8 message bytes, reduces the result modulo n, and maps zero to one for this exercise. It is not collision resistant, so these signatures are forgeable. Teaching only.',
      ]),
    ]),
    out,
    verdict,
  ]);
}
