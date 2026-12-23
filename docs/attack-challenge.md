# Challenge: which message was encrypted?

Worksheet for teachers and students. The live **Challenge** runs Python in the
shared Crypto Lab runner, pinned at a reviewed commit. The downloadable Python
kit plays the same game on your own computer.

## The game

1. Every game makes a new RSA key and a new secret bit b (0 or 1).
2. `oracle.public_key()` returns the public key as a dict of text: `{"n": hex,
   "e": hex}` for textbook RSA, a JSON Web Key (n and e in base64url) for
   RSA-OAEP. `oracle.public_key(None)` works too.
3. `oracle.encrypt(m)` returns the ciphertext of a message m as hex text. At
   most 16 calls per game, before or after the challenge.
4. `oracle.challenge((m0, m1))` takes two different messages and returns
   `{"ciphertext": hex text}`: the encryption of m_b. Once per game.
5. A message is bytes: 1 to 3 printable ASCII characters, such as `b"YES"`.
6. `def adversary(oracle) -> int:` returns 0 (m0 was encrypted) or 1 (m1 was
   encrypted). `True` and `False` count as 1 and 0.

A broken rule ends the game with an error, and the run stops: a wrong message,
a second challenge, a 17th `encrypt` call, an exception, or more than 4 seconds.
The page reports the success rate, the signed advantage 2p − 1 and a Wilson 95%
interval for that run.

## Predictions, made before the code was written

| Exercise | Program | Predicted result |
| --- | --- | --- |
| Textbook RSA | Encrypt m0 yourself and compare with the challenge ciphertext | Success rate 100% (advantage 1) in every batch: one message under one key always gives the same ciphertext, and two different messages never do |
| RSA-OAEP (comparison) | The same program | About 50% (advantage about 0): it answers 1 in every game and wins only when b = 1. A batch of 20 usually ends between 30% and 70% |
| Either exercise | Guessing, or always 0 | About 50% |

The RSA-OAEP result shows only that this one attack fails. It does not prove
that OAEP is secure, and it says nothing about key generation, side channels or
how a real system uses RSA.

## Questions

1. Before you run anything: what success rate do you expect for textbook RSA?
2. Why does encrypting m0 yourself tell you which message was encrypted?
3. Run the same program on RSA-OAEP. Why does comparing ciphertexts stop working?
4. This lab's textbook keys are small, so you could also factor n. Why would a
   2048-bit textbook RSA key still not stop the comparison attack?

Hand in your program, your predictions, the success rate and Wilson interval of
each run, and a short paragraph: why can textbook RSA not hide which of two
known messages was sent?

## How it is checked

`src/rsa/ind-challenge.test.ts` recomputes textbook ciphertexts independently,
checks both worlds, the fixed-width hex, every refusal and its text, the
16-call limit, a new key in every game, the secret bit drawn with
`crypto.getRandomValues`, the result record, and the shared fixtures in `python/fixtures/`. The
browser tests cover the panel, results, sharing, a Python load failure,
exceptions, wrong answers, refusals caught by the program, the time limit, and
the links `#challenge`, `#student-adversary` and `#attack-challenge`.

`npm run test:student-mutations` puts 26 deliberate mistakes into the game one
at a time, requires a changed production build and a failure of the named test
for each, and checks that the restored source builds the same bundle again.

The kit's tests (`python/tests/test_kit.py`, also run by `npm test`) check the
same rules, refusal texts and limits, that the program gets only `public_key`,
`encrypt` and `challenge` and runs in a separate process that does not hold the
game, and that it accepts and refuses the same values as the page.

## Further reading

- **RSA construction.** R. L. Rivest, A. Shamir and L. Adleman, “A Method for Obtaining Digital Signatures and Public-Key Cryptosystems,” Massachusetts Institute of Technology, 1978; [doi:10.21236/ada606588](https://doi.org/10.21236/ada606588). Library ID CL10132.
- **Probabilistic encryption.** Shafi Goldwasser and Silvio Micali, “Probabilistic Encryption,” Journal of Computer and System Sciences, vol. 28, no. 2, 1984, pp. 270–299; [doi:10.1016/0022-0000(84)90070-9](https://doi.org/10.1016/0022-0000(84)90070-9). Library ID CL18657.
- **Attack on textbook RSA.** Dan Boneh, Antoine Joux and Phong Q. Nguyen, “Why Textbook ElGamal and RSA Encryption Are Insecure,” Advances in Cryptology – ASIACRYPT 2000, Lecture Notes in Computer Science, 2000, pp. 30–43; [doi:10.1007/3-540-44448-3_3](https://doi.org/10.1007/3-540-44448-3_3). Library ID CL17009.
- **Textbook RSA deployment failure.** Jeffrey Knockel, Thomas Ristenpart and Jedidiah Crandall, “When Textbook RSA is Used to Protect the Privacy of Hundreds of Millions of Users,” arXiv, 2018; [doi:10.48550/arxiv.1802.03367](https://doi.org/10.48550/arxiv.1802.03367). Library ID ARX-1802.03367v1.
- **RSA and OAEP specification.** K. Moriarty (ed.), B. Kaliski, J. Jonsson and A. Rusch, “PKCS #1: RSA Cryptography Specifications Version 2.2,” RFC 8017, 2016; [doi:10.17487/rfc8017](https://doi.org/10.17487/rfc8017). Library ID CL18904.
- **Factoring scale.** Shi Bai, Emmanuel Thomé and Paul Zimmermann, “Factorisation of RSA-704 with CADO-NFS,” IACR Cryptology ePrint Archive, Report 2012/369, 2012; [official IACR ePrint publication](https://eprint.iacr.org/2012/369) (no DOI). Library ID CL9728.
- **Flawed RSA key generation.** Matúš Nemec, Marek Sýs, Petr Švenda, Dušan Klinec and Vashek Matyáš, “The Return of Coppersmith’s Attack: Practical Factorization of Widely Used RSA Moduli,” Proceedings of the 2017 ACM SIGSAC Conference on Computer and Communications Security (CCS), 2017, pp. 1631–1648; [doi:10.1145/3133956.3133969](https://doi.org/10.1145/3133956.3133969). Library ID CL12137.
- **Physical leakage boundary.** Pierre-Alain Fouque, Sébastien Kunz-Jacques, Gwenaëlle Martinet, Frédéric Muller and Frédéric Valette, “Power Attack on Small RSA Public Exponent,” Lecture Notes in Computer Science, 2006, pp. 339–353; [doi:10.1007/11894063_27](https://doi.org/10.1007/11894063_27)
