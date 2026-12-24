# Educational RSA

## What It Is

Educational RSA is an interactive, browser-based walkthrough of the **RSA public-key cryptosystem** — key generation, encryption/decryption, and digital signatures — performed on real (deliberately small) numbers using native JavaScript `BigInt`. RSA solves the problem of communicating securely and authenticating messages without a pre-shared secret: anyone can encrypt to you or verify your signature with your public key `(n, e)`, while only you, holding the private exponent `d`, can decrypt or sign. Factoring the modulus is enough to recover the private key. An RSA break need not follow that route, and secure use also depends on encoding, key generation, protocols and implementation. The textbook (unpadded) math is shown transparently for teaching; the demo compares raw RSA with RSA-OAEP encryption and discusses RSA-PSS signatures. The final Challenge asks students to write a Python program that tells which of two messages textbook RSA encrypted, and to run the same program against RSA-OAEP for comparison. Production protocols specify the RSA scheme to use.

## Exhibits

1. **Quick RSA overview** distinguishes the public and private operations.
2. **Key generation** derives `n`, `φ(n)`, `e`, and `d` from small classroom primes.
3. **Encrypt and decrypt** traces the public and private modular exponentiations.
4. **Round-trip picture** keeps the message, key, and modular clock synchronized.
5. **Sign and verify** demonstrates the arithmetic and the toy-digest boundary.
6. **What breaks at scale** measures small-key factoring and labels the 2048-bit estimate as a heuristic model.
7. **Why real RSA adds padding** contrasts textbook determinism and malleability with WebCrypto RSA-OAEP.
8. **Challenge** runs your own Python program against textbook RSA and RSA-OAEP and reports its success rate, signed advantage and Wilson interval.

## When to Use It

- **Establishing keys / encrypting a symmetric key over an untrusted channel** — RSA-OAEP lets a sender encrypt a short secret to a recipient's public key with no prior shared secret.
- **Digital signatures and code/document signing** — RSA-PSS verification checks a signature against the message and public key. Establishing who controls that key requires an authenticated binding.
- **Interoperability with existing PKI** — RSA support may be required for interoperability with existing TLS certificates, S/MIME, or other established systems. Follow the applicable protocol and post-quantum migration requirements.
- **Teaching public-key cryptography** — RSA’s arithmetic is simple enough to compute by hand on small numbers, making key generation, factor recovery, and the modular-exponentiation trapdoor concrete.
- **When NOT to use it:** do not use **textbook (unpadded) RSA** for anything real — it is deterministic and malleable. Select a vetted protocol for the job and its migration plan. Ed25519 provides signatures, while X25519 supplies Diffie–Hellman key agreement inside a protocol. Public-key encryption needs an encryption scheme, such as HPKE with an X25519-based KEM. These classical schemes, like RSA, are vulnerable to a sufficiently capable quantum computer. [NIST IR 8547](https://csrc.nist.gov/pubs/ir/8547/final) describes the transition to post-quantum key establishment and signatures. Never invent your own padding.

## Live Demo

**[systemslibrarian.github.io/crypto-lab-rsa-educational](https://systemslibrarian.github.io/crypto-lab-rsa-educational/)**

Generate a keypair from two small primes between 2 and 65,537 (or roll random ones) and watch every step — `n`, `φ(n)`, `e`, and `d` — derived in the open, with a plain-language gloss on what `φ` counts and why `d` is inverted mod `φ`. The explicit ceiling keeps the Number-based clock exact and the synchronous factoring exercise responsive; it is a demo boundary, not an RSA limit. **Encrypt and decrypt** a short message, seeing the text-to-integer encoding spelled out byte by byte and the square-and-multiply math shown progressively (the short `e = 3` example shows two steps, and the active-key option traces the ciphertext shown above). A dedicated **round-trip picture** draws `"Hi" → m → [^e mod n, public] → c → [^d mod n, private] → m → "Hi"` as one flow with the key cards under the arrows that use them, and an animated **mod-n clock** shows the mapping under `^e` and the return under `^d`. The picture follows the current message and active key from Encrypt & decrypt. It clears both the picture and its replay control when the message is refused. A fixed point stays on one mark. The identity `e·d = k·φ + 1` helps explain *why* decryption undoes encryption. Then **sign and verify** with a tamper toggle that changes the delivered text and compares the reduced digests, **factor a weak key** in milliseconds and contrast it with a model estimate for a well-generated 2048-bit modulus (weak-key errors link forward to this panel). A final panel shows why real RSA adds randomized OAEP padding by comparing deterministic textbook ciphertext against WebCrypto RSA-OAEP, and demonstrates **malleability live** — multiplying two ciphertexts modulo the public modulus and checking the result with the private key. Controls include the two primes, the public exponent `e`, the message, the exponent-size toggle, the signature tamper switch, and the factoring launcher.

Changing a prime keeps the chosen exponent whenever it still satisfies this lesson’s range and coprimality rules, even if it falls outside the short list of suggestions for the new primes. If the form selects a replacement, the status message names it. Select Generate to apply the draft key to the other panels.

The key generator uses the inverse modulo φ(n) for its worked trace. With p = 5, q = 11 and e = 3 it displays d = 27. RFC 8017 §3.2 also allows d = 7 because 3 × 7 is 1 modulo λ(55) = 20. Both invert the public operation on every residue modulo 55. The clock distinguishes the coprime case, where Euler’s theorem applies directly, from the general argument modulo the two primes. The lesson permits 2 as a prime for classroom arithmetic. A valid RFC 8017 RSA key uses distinct odd primes. With p = 2 and q = 3, φ(6) = 2 and the exercise has no exponent in its range 1 < e < φ(n). The signing panel feeds UTF-8 bytes into FNV-1a, then reduces the 64-bit result modulo n and maps zero to one for its classroom digest.

The signing input keeps line breaks and includes each one as an LF byte (`0A`) in the digest. The verifier’s displayed message preserves them as well.

## What Can Go Wrong

- **The teaching text encoding is limited** — the encrypt/decrypt playground packs up to eight ASCII characters (codes 0–127) from one line in base-256. Longer or multi-line entries stay in the field and stop the calculation. Non-ASCII text and a leading NUL (zero byte) are visibly rejected: an integer alone cannot preserve leading zero bytes. Empty text maps to zero, and the packed integer must still be smaller than `n`. This encoding is for inspecting textbook RSA arithmetic; it is not a general message format.
- **Textbook (unpadded) RSA is deterministic** — under the same public key, equal plaintext representatives give equal ciphertexts and equal ciphertexts imply equal representatives. Section 7 of the demo shows this directly, then contrasts it with randomized RSA-OAEP. For RSA-OAEP, the display shows each ciphertext prefix and the Copy button copies the complete ciphertext as hexadecimal. If the browser refuses clipboard access, the complete value appears for manual copying. The comparison uses a 2048-bit RSA key with SHA-256. RFC 8017 §7.1.1 limits that profile to 190 input bytes, so a real protocol typically uses public-key encryption for short key material. [PKCS #1 v2.2 §7](https://www.rfc-editor.org/rfc/rfc8017.html#section-7) requires OAEP support for new RSA encryption applications and retains RSAES-PKCS1-v1_5 for compatibility.
- **Textbook RSA is malleable** — for raw RSA under the same public key, multiplying ciphertexts modulo the public modulus `n` gives a ciphertext for the product of the message representatives modulo `n`. The lesson uses the private key to decrypt and check the result. OAEP changes the message representation before RSA. The RSA operation remains multiplicative on the encoded integers, but the decoded result does not give a predictable product of the original messages.
- **Key generation matters.** The timing shown belongs to the small example selected in the browser. The 2048-bit card displays a heuristic estimate for a well-generated modulus. Modulus length alone cannot establish that a particular key is strong. The projection is not a hardware benchmark. The RSA-704 team in 2012 estimated about 500 CPU-years for sieving alone.
- **Small public exponent without padding** — `e = 3` on an unpadded short message sent to several recipients leaks the plaintext via the Chinese Remainder Theorem and an integer cube root (Håstad's broadcast attack). A small public exponent alone is not a mathematical break. The lab models arithmetic and protocol choices; it does not assess resistance to timing or power leakage. Constant-time private operations and blinding address specific implementation risks, as illustrated by [OpenSSL’s FIPS 140-3 security policy, §12.1](https://csrc.nist.gov/CSRC/media/projects/cryptographic-module-validation-program/documents/security-policies/140sp5586.pdf#page=93).
- **RSA signatures require a specified encoding.** [PKCS #1 v2.2 §8](https://www.rfc-editor.org/rfc/rfc8017.html#section-8) requires RSASSA-PSS in new applications and retains RSASSA-PKCS1-v1_5 for compatibility. The classroom sign/verify panel uses raw RSA with a toy digest. It rejects altered text when the reduced digests differ. A collision can leave the arithmetic check unchanged.
- **RSA key transport lacks forward secrecy.** A later compromise of the RSA decryption key can expose recorded RSA key-transport sessions. An RSA signature can instead authenticate ephemeral (EC)DHE. In that case, later compromise of the signing key alone does not recover past session keys. Fault tolerance helps control errors in a quantum calculation. Q-Day for RSA would also require enough capacity and speed to compromise deployed RSA keys in practice.

## Real-World Usage

- **TLS certificates** — RSA was still the most common public-key type in certificates logged to Certificate Transparency when Cloudflare launched its [Radar CT dashboard](https://radar.cloudflare.com/certificate-transparency) ([Cloudflare blog, 26 September 2025](https://blog.cloudflare.com/new-regional-internet-traffic-and-certificate-transparency-insights-on-radar/): more than 65% RSA, the rest ECDSA, with ECDSA "increasingly adopted"); see the live dashboard for the current split. RSA signatures on certificates use RSASSA-PKCS1-v1_5 or RSASSA-PSS.
- **SSH authentication** — OpenSSH uses RSA host and user keys (commonly 3072/4096-bit) with the `rsa-sha2-256` / `rsa-sha2-512` signature algorithms.
- **S/MIME email** — [RFC 8551 §2.3](https://www.rfc-editor.org/rfc/rfc8551.html#section-2.3) lists mechanisms sending and receiving agents need to support for protecting a content-encryption key. For the cited mechanisms it specifies ECDH ephemeral-static with P-256 or X25519 (both MUST), PKCS #1 v1.5 RSA key transport (MUST-), and RSAES-OAEP (SHOULD+). These levels describe implementation support. [§1.3](https://www.rfc-editor.org/rfc/rfc8551.html#section-1.3) explains the suffixes.
- **Code signing** — A valid signature provides integrity evidence for the data covered by the signing format. For example, [Windows Authenticode](https://learn.microsoft.com/en-us/windows/win32/debug/pe-format#authenticode-pe-image-hash) verifies the PE image hash defined by the format. Trust in the publisher is a separate verification decision.
- **JSON Web Tokens (JWT)** — RFC 7518 `RS256/RS384/RS512` use RSASSA-PKCS1-v1_5; `PS256/PS384/PS512` use RSASSA-PSS.

**Standards reviewed 15 November 2026:** the certificate key-type share above is Cloudflare's published September 2025 figure, not a 2026 number — the live Radar dashboard is the current source; S/MIME requirement levels are quoted from RFC 8551 §1.3 and §2.3.

## How to Run Locally

```bash
git clone https://github.com/systemslibrarian/crypto-lab-rsa-educational
cd crypto-lab-rsa-educational
npm install
npm run dev
```

No environment variables are required. Run the crypto unit tests with `npm test` (Miller-Rabin, modexp, factoring, key recovery, the Challenge contract, Further reading data, and the `n=3233`/`d=2753` KAT with sign/verify tamper checks). `npm test` also runs the Python kit's own tests when `python3` is installed (the two RSA-OAEP kit tests need the `cryptography` package and skip without it); `npm run test:python` runs only the kit tests. Run the accessibility gate with `npm run test:a11y`.

## Explanation sources reviewed 12 December 2026

The opening lesson distinguishes modulus length from classical security strength, RSA-OAEP key transport from bulk authenticated encryption, and RSA-PSS signatures from encryption. The signing panel explains that verification checks the message against a public key. Establishing the signer’s identity also requires a trusted binding to that key. See [NIST FIPS 186-5 §3.3](https://nvlpubs.nist.gov/nistpubs/FIPS/NIST.FIPS.186-5.pdf). Sources: [NIST SP 800-57 Part 1 Rev. 5, Table 2](https://nvlpubs.nist.gov/nistpubs/SpecialPublications/NIST.SP.800-57pt1r5.pdf), [RFC 8017 §§7.1 and 8.1](https://www.rfc-editor.org/rfc/rfc8017.html), and [TLS 1.3, RFC 9846 §2](https://www.rfc-editor.org/rfc/rfc9846.html#section-2). TLS 1.3 permits RSA authentication but excludes RSA key transport and also supports PSK-based handshakes.

[CEO Economy, “RSA explained” (10 December 2026)](https://ceoeconomy.com/article/rsa-encryption-explained-how-it-works-quantum-ai-threat) is linked as secondary background. The primary specifications govern the technical wording; the article's signature and TLS simplifications are not adopted. The capped Challenge bibliography remains separate.

## Challenge

Write a Python program that tells which of two messages was encrypted. In each
game you choose two different messages m0 and m1, each 1 to 3 printable ASCII
bytes. The game picks a secret bit b at random, encrypts m_b with a new key and
gives you the ciphertext. Your program gets the public key, may call `encrypt`
up to 16 times, and returns 0 or 1. It wins the game when it names the
encrypted message.

- **Textbook RSA** (`rsa-textbook`): plain c = m^e mod n, with a new small key
  (two 16-bit primes) in each game. Encrypting m0 yourself and comparing wins
  every game: success rate 100%.
- **RSA-OAEP (comparison)** (`rsa-oaep`): WebCrypto RSA-OAEP with SHA-256 and a
  new 2048-bit key in each game. The same program answers 1 every time, so it
  wins about half of the games; a batch of 20 usually ends between 30% and 70%.
  This shows that this one attack fails, not that OAEP is secure.

A program that only guesses wins about half of the games in both exercises. A
broken rule (a wrong message, a second challenge, a 17th `encrypt` call, an
exception, or more than 4 seconds) ends the run with an error. Python starts
only on the first Run, in the shared Crypto Lab runner (`crypto-lab-hidden-bit`,
pinned at a reviewed commit).

The panel links `rsa-educational-python-kit.zip`, built from [python/](python/):
the same game in Python, `run_game.py`, the starter, the worked solution and the
kit's tests. The native kit runs Python with your local account’s permissions.
Run only your own or trusted Python files. See [python/README.md](python/README.md) and the worksheet
[docs/attack-challenge.md](docs/attack-challenge.md).

Tests: `src/rsa/ind-challenge.test.ts` (19 tests of the game),
`src/python-kit.test.ts` (the kit's files match the page, and its 32 Python
tests pass), `e2e/student-challenge.claims.spec.ts` (10 browser tests) and
`npm run test:student-mutations` (26 deliberate mistakes in the game, each
caught by the test that names it).

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **RSA construction, Challenge.** R. L. Rivest, A. Shamir and L. Adleman, “A Method for Obtaining Digital Signatures and Public-Key Cryptosystems,” Massachusetts Institute of Technology, 1978. [doi:10.21236/ada606588](https://doi.org/10.21236/ada606588). RSA construction: Sections V–VI introduce the public/private exponent construction and its encryption and signature uses. Challenge: The paper that introduced RSA. Its encryption needs only the public key, so anyone can run it, as your program does in this game.
- **Textbook RSA and OAEP, Challenge.** Shafi Goldwasser and Silvio Micali, “Probabilistic Encryption,” Journal of Computer and System Sciences, vol. 28, no. 2, 1984, pp. 270–299. [doi:10.1016/0022-0000(84)90070-9](https://doi.org/10.1016/0022-0000(84)90070-9). Textbook RSA and OAEP: The paper that introduced probabilistic encryption and its goal: an adversary who knows the encryption method and sees a ciphertext learns nothing about the message. Textbook RSA cannot meet that goal because it is deterministic, which is why RSA-OAEP adds a random seed. Challenge: The game tests this goal with two messages you choose; under textbook RSA anyone can encrypt a guess and compare, as your program does.
- **Textbook RSA and OAEP.** Dan Boneh, Antoine Joux and Phong Q. Nguyen, “Why Textbook ElGamal and RSA Encryption Are Insecure,” Advances in Cryptology – ASIACRYPT 2000, Lecture Notes in Computer Science, 2000, pp. 30–43. [doi:10.1007/3-540-44448-3_3](https://doi.org/10.1007/3-540-44448-3_3). Textbook RSA and OAEP: Shows that RSA and ElGamal used without preprocessing of the message are insecure: a short secret such as a session key can often be recovered from its ciphertext alone by a meet-in-the-middle search that uses the multiplicative property of the malleability demo in Why real RSA adds padding.
- **Textbook RSA and OAEP.** Jeffrey Knockel, Thomas Ristenpart and Jedidiah Crandall, “When Textbook RSA is Used to Protect the Privacy of Hundreds of Millions of Users,” arXiv, 2018. [doi:10.48550/arxiv.1802.03367](https://doi.org/10.48550/arxiv.1802.03367). Textbook RSA and OAEP: The deployment case study shows how textbook RSA and a server-side response channel exposed a session key without factoring the modulus.
- **Textbook RSA and OAEP, Challenge.** K. Moriarty (ed.), B. Kaliski, J. Jonsson and A. Rusch, “PKCS #1: RSA Cryptography Specifications Version 2.2,” RFC 8017, 2016. [doi:10.17487/rfc8017](https://doi.org/10.17487/rfc8017). Textbook RSA and OAEP: Sections 5 and 7 define the RSA primitives and RSAES-OAEP, including its encoding and parameter requirements. Challenge: The RSA standard. Its plain operation RSAEP is c = m^e mod n with no randomness, while the RSA-OAEP encryption steps draw a new random seed for every message. It also states the conditions under which RSA-OAEP is proven secure; one batch in this game cannot show that.
- **Factoring scale.** Shi Bai, Emmanuel Thomé and Paul Zimmermann, “Factorisation of RSA-704 with CADO-NFS,” IACR Cryptology ePrint Archive, Report 2012/369, 2012. [Official source (no DOI)](https://eprint.iacr.org/2012/369). Factoring scale: Sections 1–2 report the RSA-704 computation and its stage-specific cost; compare that historical point with the explicitly heuristic model.
- **Factoring scale.** Matúš Nemec, Marek Sýs, Petr Švenda, Dušan Klinec and Vashek Matyáš, “The Return of Coppersmith’s Attack: Practical Factorization of Widely Used RSA Moduli,” Proceedings of the 2017 ACM SIGSAC Conference on Computer and Communications Security (CCS), 2017, pp. 1631–1648. [doi:10.1145/3133956.3133969](https://doi.org/10.1145/3133956.3133969). Factoring scale: A flaw in the way a widely used hardware library built its RSA primes made 1024- and 2048-bit moduli practical to factor from the public modulus alone, with an extension of Coppersmith’s method. Modulus length did not make those keys strong, as the 2048-bit card of What breaks at scale warns.
- **Arithmetic and leakage boundary.** Pierre-Alain Fouque, Sébastien Kunz-Jacques, Gwenaëlle Martinet, Frédéric Muller and Frédéric Valette, “Power Attack on Small RSA Public Exponent,” Lecture Notes in Computer Science, 2006, pp. 339–353. [doi:10.1007/11894063_27](https://doi.org/10.1007/11894063_27). Arithmetic and leakage boundary: The attack model shows that a readable arithmetic trace is not evidence of resistance to physical power leakage.

<!-- END GENERATED FURTHER READING -->

The page, this list and the Challenge card share `src/reading.json`; run `npm run reading:write` after editing it, and the build runs `npm run reading:check`. [docs/doi-verification.json](docs/doi-verification.json) records the bibliographic check of every DOI.

## Related Demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [RSA Forge](https://systemslibrarian.github.io/crypto-lab-rsa-forge/)
- [Factor Forge](https://systemslibrarian.github.io/crypto-lab-factor-forge/)
- [Kyber Vault](https://systemslibrarian.github.io/crypto-lab-kyber-vault/)
- [Dilithium Seal](https://systemslibrarian.github.io/crypto-lab-dilithium-seal/)
- [Shor](https://systemslibrarian.github.io/crypto-lab-shor/)

<!-- END GENERATED RELATED DEMOS -->

---

*Part of the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"Whether you eat or drink, or whatever you do, do all to the glory of God." — 1 Corinthians 10:31*
