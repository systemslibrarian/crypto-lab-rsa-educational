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
    el('p', { class: 'fine' }, [
      'The 2048 in RSA-2048 is the modulus length, not 2048 bits of security. ',
      el('a', { href: 'https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-57pt1r5.pdf' }, ['NIST SP 800-57 Part 1, Table 2']),
      ' associates RSA-2048 with 112 bits of classical security and RSA-3072 with 128. ',
      'Those estimates do not protect against Shor’s algorithm on a sufficiently capable fault-tolerant quantum computer. Quantum computers already exist. A fault-tolerant machine can still be too small or slow to compromise deployed RSA keys. No public demonstration has reached that Q-Day threshold.',
    ]),
    el('p', { class: 'fine' }, [
      'In a hybrid encryption scheme, RSA-OAEP can carry a short secret used to establish a symmetric key; an authenticated cipher such as AES-GCM protects the larger message. ',
      'TLS 1.3 uses RSA for signatures when an RSA key is selected, and excludes RSA key transport. It also supports pre-shared-key handshakes. ',
      el('a', { href: 'https://www.rfc-editor.org/rfc/rfc8017.html#section-7.1' }, ['RSA-OAEP specification']),
      ' · ',
      el('a', { href: 'https://www.rfc-editor.org/rfc/rfc9846.html#section-2' }, ['TLS 1.3 specification']),
      '.',
    ]),
    el('p', { class: 'fine' }, [
      'Secondary reading: ',
      el('a', { href: 'https://ceoeconomy.com/article/rsa-encryption-explained-how-it-works-quantum-ai-threat' }, ['CEO Economy, “RSA explained” (10 December 2026)']),
      '. Use the standards linked here for the exact encryption, signature, and handshake distinctions.',
    ]),
  ]);
}
