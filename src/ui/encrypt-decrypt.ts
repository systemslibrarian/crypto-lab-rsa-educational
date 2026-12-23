// Section 3 — Encrypt / decrypt playground over the shared textbook key.

import { decodeMessage, decrypt, encodeMessage, encrypt } from '../rsa/textbook';
import { modexpTraced } from '../rsa/bigint-math';
import { PlaintextRangeError } from '../rsa/types';
import { el, clear, codeBox, disclosure } from './dom';
import { renderModexp } from './step-trace';
import { onKey } from './store';
import type { RoundTripResult } from './round-trip';

const MAX_MESSAGE_CHARACTERS = 8;

export function encryptDecryptPanel(showRoundTrip: (result: RoundTripResult | null) => void): HTMLElement {
  const msg = el('textarea', { id: 'ed-msg', rows: 2, class: 'text', 'aria-describedby': 'ed-msg-help' }, ['Hi']);
  const out = el('div', { class: 'io-out' });
  const status = el('div', { id: 'ed-msg-status', class: 'status', role: 'status', 'aria-live': 'polite' });

  let render = () => {};

  onKey((k) => {
    render = () => {
      clear(out);
      status.className = 'status';
      status.replaceChildren();
      let result: RoundTripResult | null = null;
      try {
        if (msg.value.includes('\n')) {
          throw new Error('Use a single line. The pasted line break was kept, and nothing was encrypted.');
        }
        if (msg.value.length > MAX_MESSAGE_CHARACTERS) {
          throw new Error(`Use at most ${MAX_MESSAGE_CHARACTERS} characters in this exercise. The entered text was kept.`);
        }

        const m = encodeMessage(msg.value, k.pub.n);
        const c = encrypt(m, k.pub);
        const back = decrypt(c.value, k.priv);
        const recoveredText = decodeMessage(back.value);
        out.append(
          row('Message → integer m', m.toString()),
          explainEncoding(msg.value, m),
          row('Ciphertext c = m^e mod n', c.value.toString()),
          row('Decrypted c^d mod n', `${back.value} → ${JSON.stringify(recoveredText)}`, back.value === m, 'delivered-message'),
          disclosure('Explore square-and-multiply', samHost(m, k.pub.e, k.pub.n), 'ed-math-toggle'),
        );
        msg.removeAttribute('aria-invalid');
        msg.setAttribute('aria-describedby', 'ed-msg-help');
        status.className = 'status warn';
        status.replaceChildren(el('span', {}, ['⚠ Textbook RSA — no padding. Teaching only, never use raw RSA for real messages.']));
        result = { key: k, text: msg.value, m, ciphertext: c.value, recovered: back.value, recoveredText };
      } catch (err) {
        msg.setAttribute('aria-invalid', 'true');
        msg.setAttribute('aria-describedby', 'ed-msg-help ed-msg-status');
        status.className = 'status bad';
        const m = err instanceof PlaintextRangeError ? err.message : (err as Error).message;
        status.replaceChildren(el('span', {}, ['⚠ ' + m]));
      }
      showRoundTrip(result);
    };
    render();
  });

  msg.addEventListener('input', () => render());

  return el('section', { class: 'panel', id: 'encrypt' }, [
    el('h2', {}, ['3 · Encrypt & decrypt']),
    el('p', { id: 'ed-msg-help', class: 'lede' }, [`Type a single line of up to ${MAX_MESSAGE_CHARACTERS} ASCII characters (codes 0–127), with no leading NUL (zero byte). The packed integer m must be smaller than n. Text that does not fit stays in the field and the calculation stops.`]),
    el('div', { class: 'controls' }, [
      el('div', { class: 'field' }, [el('label', { for: 'ed-msg' }, ['Message (short ASCII)']), msg]),
    ]),
    status,
    out,
  ]);
}

function row(label: string, value: string, ok?: boolean, valueClass?: string): HTMLElement {
  const cls = ok === undefined ? 'io-row' : ok ? 'io-row good' : 'io-row bad';
  const box = codeBox(value, label);
  if (valueClass) box.classList.add(valueClass);
  return el('div', { class: cls }, [
    el('span', { class: 'io-row__label' }, [ok === true ? '✓ ' + label : label]),
    box,
  ]);
}

/** Show the text→number leap explicitly: each character's byte packed into m. */
function explainEncoding(text: string, m: bigint): HTMLElement {
  const chars = [...text].slice(0, 8);
  const parts = chars.map((ch) => {
    const code = ch.charCodeAt(0);
    return el('span', { class: 'enc-chip' }, [
      el('span', { class: 'enc-chip__ch' }, [ch === ' ' ? '␣' : ch]),
      el('span', { class: 'enc-chip__code mono' }, [String(code)]),
    ]);
  });
  return el('div', { class: 'enc-explain' }, [
    el('p', { class: 'enc-explain__cap' }, [
      'How text becomes a number: each character is its byte value, and the bytes are packed left-to-right into one big integer (base-256).',
    ]),
    el('div', { class: 'enc-chips' }, parts.length ? parts : [el('span', { class: 'enc-chip empty' }, ['(empty)'])]),
    el('p', { class: 'enc-explain__result mono' }, [`packed → m = ${m}`]),
  ]);
}

/**
 * Square-and-multiply host. Defaults to a TINY exponent (e = 3) so the trace is
 * only two rows and the "fast exponentiation" lesson is obvious, then offers the
 * real key exponent. Both traces are computed live over the same base and modulus
 * with modexpTraced — no faked numbers; only the exponent shown changes.
 */
function samHost(m: bigint, realE: bigint, n: bigint): HTMLElement {
  const view = el('div', { class: 'sam-view' });
  const scope = el('p', { class: 'sam-scope', role: 'status' });
  const render = (e: bigint): void => {
    const { result, steps } = modexpTraced(m, e, n);
    scope.textContent = e === realE
      ? `This trace uses the active key and gives the ciphertext above: ${result}.`
      : `This example uses e = ${e} and gives ${result}. Choose e = ${realE} to trace the ciphertext above.`;
    view.replaceChildren(renderModexp(m, e, n, steps));
  };

  const tinyBtn = el('button', { id: 'ed-e-tiny', type: 'button', class: 'btn primary', onclick: () => { setActive(tinyBtn); render(3n); } }, ['Tiny exponent (e = 3)']);
  const realBtn = el('button', { id: 'ed-e-real', type: 'button', class: 'btn', onclick: () => { setActive(realBtn); render(realE); } }, [`Real key exponent (e = ${realE})`]);

  function setActive(active: HTMLElement): void {
    for (const b of [tinyBtn, realBtn]) {
      b.className = b === active ? 'btn primary' : 'btn';
      b.setAttribute('aria-pressed', String(b === active));
    }
  }
  tinyBtn.setAttribute('aria-pressed', 'true');
  realBtn.setAttribute('aria-pressed', 'false');

  render(3n); // start tiny
  return el('div', { class: 'sam-wrap' }, [
    el('div', { class: 'controls sam-controls', role: 'group', 'aria-label': 'Exponent size for the trace' }, [tinyBtn, realBtn]),
    scope,
    view,
    el('p', { class: 'fine' }, ['The small exponent makes the steps easy to read. It does not by itself break RSA. This trace shows arithmetic, not resistance to timing or power leakage. Implementations use measures such as constant-time private operations and blinding to limit particular leaks.']),
  ]);
}
