// Section 2 — Interactive key generation. Owns the shared key (store).

import {
  generateKeypair,
  keygenTrace,
  KeygenError,
  MAX_EDUCATIONAL_PRIME,
  randomKeypair,
  validExponents,
} from '../rsa/keygen';
import { gcd, isProbablePrime } from '../rsa/bigint-math';
import { el, clear } from './dom';
import { renderSteps } from './step-trace';
import { getKey, setKey } from './store';

const SMALL_PRIMES = [3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 257, 263];

export function keygenPanel(): HTMLElement {
  // Defaults give n = 67591 (17 bits) — small enough to factor instantly, big enough
  // to hold a 2-character message so the encrypt/real-world panels work on first load.
  const primeAttrs = { type: 'number', min: '2', max: MAX_EDUCATIONAL_PRIME.toString(), step: '1', inputmode: 'numeric', class: 'num' };
  const pInput = el('input', { ...primeAttrs, id: 'kg-p', value: '257' }) as HTMLInputElement;
  const qInput = el('input', { ...primeAttrs, id: 'kg-q', value: '263' }) as HTMLInputElement;
  const eSelect = el('select', { id: 'kg-e', class: 'num' }) as HTMLSelectElement;
  const status = el('div', { class: 'status', role: 'status', 'aria-live': 'polite' });
  const trace = el('div', { class: 'trace-host' });
  let preferredExponent = '17';

  function refreshExponents(): void {
    clear(eSelect);
    let p: bigint;
    let q: bigint;
    try {
      p = readPrimeInput('p', pInput);
      q = readPrimeInput('q', qInput);
    } catch {
      return;
    }
    // Reject the cheap range boundary before Miller-Rabin so a pasted enormous
    // integer cannot turn an input event into expensive synchronous work.
    if (p > MAX_EDUCATIONAL_PRIME || q > MAX_EDUCATIONAL_PRIME) return;
    if (!isProbablePrime(p) || !isProbablePrime(q) || p === q) return;
    const phi = (p - 1n) * (q - 1n);
    const exponents = validExponents(phi);
    const preferred = BigInt(preferredExponent);
    if (preferred > 1n && preferred < phi && gcd(preferred, phi) === 1n && !exponents.includes(preferred)) {
      exponents.push(preferred);
    }
    for (const e of exponents) {
      eSelect.append(el('option', { value: e.toString() }, [e.toString()]));
    }
    if (eSelect.querySelector(`option[value="${preferredExponent}"]`)) {
      eSelect.value = preferredExponent;
    }
  }

  function activeKeyNote(): string {
    const active = getKey();
    return active ? ` Other panels still use the generated key n = ${active.pub.n}, e = ${active.pub.e}.` : '';
  }

  function markDraft(): void {
    clear(trace);
    status.className = 'status';
    const replacement = eSelect.value && eSelect.value !== preferredExponent
      ? ` Exponent ${preferredExponent} is unavailable for these primes. The form selected ${eSelect.value}.`
      : '';
    status.textContent = 'Inputs changed.' + replacement + ' Choose Generate to use these parameters.' + activeKeyNote();
  }

  function build(): void {
    try {
      const p = readPrimeInput('p', pInput);
      const q = readPrimeInput('q', qInput);
      const e = BigInt(eSelect.value || '0');
      const k = generateKeypair(p, q, e);
      setKey(k);
      preferredExponent = eSelect.value;
      status.className = 'status ok';
      const detail = p === 2n || q === 2n
        ? ' Prime 2 is allowed here for arithmetic. RFC 8017 requires distinct odd primes.'
        : '';
      status.replaceChildren(el('span', {}, ['✓ valid keypair generated for this exercise — shared with the panels below.' + detail]));
      clear(trace);
      trace.append(renderSteps(keygenTrace(k)));
    } catch (err) {
      status.className = 'status bad';
      const msg = err instanceof KeygenError ? err.message : (err as Error).message;
      const kids: Array<Node | string> = [el('span', {}, ['⚠ ' + msg + activeKeyNote()])];
      if (err instanceof KeygenError) {
        kids.push(
          el('a', { class: 'status-link', href: '#breaks' }, [
            '→ See exactly how a weak modulus falls in Section 5',
          ]),
        );
      }
      status.replaceChildren(...kids);
      clear(trace);
    }
  }

  for (const input of [pInput, qInput]) {
    input.addEventListener('input', () => {
      refreshExponents();
      markDraft();
    });
  }
  eSelect.addEventListener('change', () => {
    preferredExponent = eSelect.value;
    markDraft();
  });

  const datalist = el('datalist', { id: 'small-primes' }, SMALL_PRIMES.map((p) => el('option', { value: String(p) })));
  pInput.setAttribute('list', 'small-primes');
  qInput.setAttribute('list', 'small-primes');

  const panel = el('section', { class: 'panel', id: 'keygen' }, [
    el('h2', {}, ['2 · Generate a key, step by step']),
    el('p', { class: 'lede' }, ['Choose two small primes from 2 through 65,537, or roll random ones. Every intermediate value is shown. Standards-compliant RSA uses distinct odd primes; this exercise also accepts 2 where an exponent is available.']),
    datalist,
    el('div', { class: 'controls' }, [
      labelled('Prime p', pInput),
      labelled('Prime q', qInput),
      labelled('Exponent e', eSelect),
      el('button', { id: 'kg-generate', type: 'button', class: 'btn primary', onclick: build }, ['Generate']),
      el('button', {
        id: 'kg-random',
        type: 'button',
        class: 'btn',
        onclick: () => {
          let k: ReturnType<typeof randomKeypair>;
          try {
            k = randomKeypair(16);
          } catch {
            status.className = 'status bad';
            status.textContent = 'No new random key was generated. Roll again to retry.' + activeKeyNote();
            return;
          }
          pInput.value = k.p.toString();
          qInput.value = k.q.toString();
          refreshExponents();
          eSelect.value = k.pub.e.toString();
          build();
        },
      }, ['🎲 Roll random primes']),
      el('button', {
        id: 'kg-weak',
        type: 'button',
        class: 'btn ghost',
        title: 'A deliberately weak choice',
        onclick: () => {
          pInput.value = '3';
          qInput.value = '3';
          refreshExponents();
          build();
        },
      }, ['Try a too-small / repeated prime']),
    ]),
    status,
    trace,
    phiAside(),
  ]);

  // initial render
  refreshExponents();
  build();
  return panel;
}

function readPrimeInput(label: 'p' | 'q', input: HTMLInputElement): bigint {
  const raw = input.value.trim();
  if (!/^\d+$/.test(raw)) {
    throw new KeygenError(`${label} must be a whole decimal integer.`);
  }
  return BigInt(raw);
}

/** Plain-language gloss for the least-motivated symbol in the flow: φ(n). */
function phiAside(): HTMLElement {
  return el('aside', { class: 'phi-aside', 'aria-label': 'What φ(n) means' }, [
    el('span', { class: 'phi-aside__tag' }, ['WHAT IS φ?']),
    el('p', {}, [
      el('strong', {}, ['φ(n)']),
      ' counts the residues coprime to n. For two distinct primes p and q, φ(n) = (p−1)(q−1). ',
      'This lesson computes the inverse of e modulo φ(n). RSA also permits an inverse modulo ',
      'λ(n) = lcm(p−1, q−1), the least common exponent period of the invertible residues. ',
      'For p = 5, q = 11 and e = 3, both d = 27 (modulo 40) and d = 7 (modulo 20) work.',
    ]),
  ]);
}

function labelled(text: string, control: HTMLElement): HTMLElement {
  const id = control.id || text;
  control.id = id;
  return el('div', { class: 'field' }, [el('label', { for: id }, [text]), control]);
}
