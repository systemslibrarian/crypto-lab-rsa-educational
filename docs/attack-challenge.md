# Attack Challenge: which message was encrypted?

Worksheet for instructors and students. The challenge is the **Attack Challenge**
section after "What breaks" on the live page. It runs in the shared Crypto Lab
student runner (`crypto-lab-hidden-bit`), pinned at a reviewed commit.

## The game

This is IND-CPA, the indistinguishability game for public-key encryption.

1. Each game makes a fresh key pair and draws a fair bit b.
2. The program may call `publicKey(null)`, and `encrypt(text)` up to 16 times.
   Anyone holding the public key can encrypt.
3. It names two messages, m0 and m1, each 1 to 3 printable ASCII characters,
   and receives the encryption of m_b. It guesses b.

| Exercise | Encryption | Key |
|---|---|---|
| Textbook | c = m^e mod n, no padding | this lab's small key (16-bit primes) |
| Control | RSA-OAEP with SHA-256, via WebCrypto | fresh 2048-bit key |

## Predictions, worked out before the code

| Program | Exercise | Predicted success |
|---|---|---|
| Encrypt m0 yourself and compare | Textbook | 1: deterministic encryption repeats |
| Same | OAEP | Approximately 1/2: each encryption draws a fresh random seed, so matches are extremely unlikely. |

An independent guess is correct with probability 1/2 on each trial. Report the
observed fraction correct and its confidence interval. Individual batches can
finish above or below 1/2.

A 4096-bit textbook key scores exactly the same 1: the attack never factors n.

## How the checker is tested

`src/rsa/ind-challenge.test.ts` covers the following:

- **Textbook RSA.** The textbook challenge is m_b^e mod n under the published
  key, recomputed with the lab's own `modexp`.
- **The `encrypt` oracle.** It is the same deterministic map.
- **OAEP.** The key is 2048-bit, the challenge has the right size, and
  repeated encryptions differ.
- **The rules.** Messages, challenge pairs and encryption counts are
  validated with exact messages. Failures are sticky. No answer is scored
  while a query is outstanding.
- **Both worlds.** They give identical shapes and identical errors.
- **The worked program.** It wins each tested textbook game and answers 1 in the
  tested OAEP cases.

`npm run test:student-mutations` applies 11 mutations to the challenger. Each
must be caught by its named owning assertion. The evidence is in
`docs/evidence/student-challenge-mutations.json` and in each CI run's artifact.
