# Challenge: which message was encrypted?

Worksheet for instructors and students. The live **Challenge** runs Python in
the shared Crypto Lab worker runner, pinned at an immutable reviewed release.
The downloadable kit mirrors the same game for a local Python environment.

## The game

1. Every trial samples a fresh RSA key and fair hidden bit.
2. `public_key(None)` returns only the declared public key.
3. `encrypt(message: bytes)` permits at most sixteen public encryptions of
   one-to-three-byte printable ASCII messages.
4. `challenge((m0, m1))` accepts one pair of distinct messages and encrypts the
   message selected by the hidden bit.
5. `def adversary(oracle) -> int:` returns exactly 0 for `m0` or 1 for `m1`.
   Malformed or repeated calls fail the trial closed.

This is the two-message indistinguishability experiment for public-key
encryption. The browser reports success, signed advantage `2p − 1`, and a
Wilson interval derived only from that run.

## Predictions derived before implementation

| Construction | Named equality program | Predicted result |
| --- | --- | --- |
| Textbook RSA | Encrypt `m0` and compare full fixed-width ciphertexts | Exact success 1 and signed advantage 1 because the public operation is deterministic |
| RSA-OAEP control | Run the same equality test | Expected success approximately 1/2 under the fair bit; finite batches vary, and a ciphertext collision is possible but extraordinarily unlikely |

The OAEP experiment illustrates why this equality attack stops working. It is
not an experimental proof of IND-CCA security and says nothing about key
generation, side channels, protocol error handling, or a deployment beyond the
declared browser oracle.

## Verification

`src/rsa/ind-challenge.test.ts` independently recomputes textbook ciphertexts,
checks both challenge worlds, validates fixed widths and the sixteen-query
budget, reproduces the shared browser/Python fixture, and checks the OAEP
control. Browser tests cover the standard panel, result lifecycle, sharing,
runtime-load failure, exceptions, wrong types, timeout recovery, and both
legacy fragments.

The Tier A mutation runner inverts each challenger/checker condition one at a
time, requires a changed production-bundle hash and a named failed assertion,
then proves that the restored source reproduces the baseline hash.

## Further reading

- **RSA construction.** R. L. Rivest, A. Shamir and L. Adleman, “A Method for Obtaining Digital Signatures and Public-Key Cryptosystems,” Massachusetts Institute of Technology, 1978; [doi:10.21236/ada606588](https://doi.org/10.21236/ada606588). Library ID CL10132.
- **Factoring scale.** Shi Bai, Emmanuel Thomé and Paul Zimmermann, “Factorisation of RSA-704 with CADO-NFS,” IACR Cryptology ePrint Archive, Report 2012/369, 2012; [official IACR ePrint publication](https://eprint.iacr.org/2012/369) (no DOI). Library ID CL9728.
- **Textbook RSA deployment failure.** Jeffrey Knockel, Thomas Ristenpart and Jedidiah Crandall, “When Textbook RSA is Used to Protect the Privacy of Hundreds of Millions of Users,” arXiv, 2018; [doi:10.48550/arxiv.1802.03367](https://doi.org/10.48550/arxiv.1802.03367). Library ID ARX-1802.03367v1.
- **RSA and OAEP specification.** K. Moriarty (ed.), B. Kaliski, J. Jonsson and A. Rusch, “PKCS #1: RSA Cryptography Specifications Version 2.2,” RFC 8017, 2016; [doi:10.17487/rfc8017](https://doi.org/10.17487/rfc8017). Library ID CL18904.
- **Physical leakage boundary.** Pierre-Alain Fouque, Sébastien Kunz-Jacques, Gwenaëlle Martinet, Frédéric Muller and Frédéric Valette, “Power Attack on Small RSA Public Exponent,” Lecture Notes in Computer Science, 2006, pp. 339–353; [doi:10.1007/11894063_27](https://doi.org/10.1007/11894063_27)
