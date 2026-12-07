// Section 1 — Quick RSA overview: the trapdoor metaphor + key diagram.

import { el } from './dom';

export function overviewPanel(): HTMLElement {
  return el('section', { class: 'panel', id: 'overview' }, [
    el('h2', {}, ['1 · The big idea: a trapdoor']),
    el('p', { class: 'lede' }, [
      'Multiplying two prime numbers is easy. Factoring the product back into those primes is hard. ',
      'RSA is built on that gap — the easy door swings one way only. The gap is not the whole story: ',
      'factoring n breaks RSA, but breaking RSA is not known to require factoring.',
    ]),
    el('div', { class: 'trapdoor' }, [
      el('div', { class: 'trapdoor__side ok' }, [
        el('span', { class: 'trapdoor__icon', 'aria-hidden': 'true' }, ['→']),
        el('strong', {}, ['Easy: multiply']),
        el('p', {}, ['p × q = n. A computer does this instantly, even for 600-digit primes.']),
      ]),
      el('div', { class: 'trapdoor__side hard' }, [
        el('span', { class: 'trapdoor__icon', 'aria-hidden': 'true' }, ['⟂']),
        el('strong', {}, ['Hard: factor']),
        el('p', {}, ['For a well-generated 2048-bit RSA modulus, recovering its two prime factors is considered infeasible with known classical methods. The bit length alone cannot establish how the primes were chosen.']),
      ]),
    ]),
    el('div', { class: 'keycards' }, [
      el('div', { class: 'keycard pub' }, [
        el('h3', {}, ['🔓 Public key (n, e)']),
        el('p', {}, ['Shared with anyone. Used to encrypt to you, and to verify your signatures.']),
      ]),
      el('div', { class: 'keycard priv' }, [
        el('h3', {}, ['🔑 Private key (n, d)']),
        el('p', {}, ['The modulus n is shared with the public key. The private exponent d is secret. It is used for decryption or signing, depending on the scheme.']),
      ]),
    ]),
  ]);
}
