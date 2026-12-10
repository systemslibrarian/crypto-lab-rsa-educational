import { mountStudentWorkspace, type StudentExercise } from 'crypto-lab-hidden-bit/experiments';
import 'crypto-lab-hidden-bit/experiments/style.css';
import { createRsaChallenge, type RsaMode } from './rsa/ind-challenge';

/** Encrypt m0 yourself and compare: wins whenever encryption is deterministic. */
export const REENCRYPT_ATTACK = `async function attack(oracle) {
  const { ciphertext } = await oracle.challenge({ m0: 'YES', m1: 'NO' });
  const mine = await oracle.encrypt('YES');
  return ciphertext === mine ? 0 : 1;
}`;

const starter = `async function attack(oracle) {
  // await oracle.publicKey(null) → the public key (hex fields).
  // await oracle.encrypt(text) → ciphertext hex, as anyone with the public key can compute; at most 16.
  // await oracle.challenge({ m0, m1 }) → { ciphertext } of one of them, once.
  // Messages: 1 to 3 printable ASCII characters. Return 0 for m0, 1 for m1.
  const { ciphertext } = await oracle.challenge({ m0: 'YES', m1: 'NO' });
  return 0;   // replace with your own test
}`;

const apiHint = 'async function attack(oracle) → 0 or 1. await oracle.publicKey(null); await oracle.encrypt(text) → hex (up to 16); await oracle.challenge({ m0, m1 }) → { ciphertext }, once.';

function exercise(id: string, mode: RsaMode, label: string, description: string, worked: StudentExercise<0 | 1>['worked']): StudentExercise<0 | 1> {
  return {
    id, label, description, apiHint, starter, worked,
    inputHint: 'Each game: a fresh key pair. You may encrypt anything yourself, because the key is public; then you name two messages and get the encryption of one of them.',
    metric: { kind: 'distinguishing' },
    createGame: () => createRsaChallenge(mode),
  };
}

export const rsaExercises: readonly StudentExercise<0 | 1>[] = [
  exercise('rsa-textbook', 'textbook', 'Textbook RSA: c = m^e mod n',
    'The encryption from the panels above, on a fresh small key each game, with no padding.',
    {
      source: REENCRYPT_ATTACK,
      title: 'Encrypt m0 yourself and compare',
      prediction: 'Success 1. Textbook RSA is deterministic: the same message under the same key always gives the same ciphertext, so encrypting "YES" yourself reproduces the challenge exactly when m0 was chosen.',
      explanation: 'No key size fixes this: the attack never factors n. Any deterministic public-key encryption loses this game, because the attacker can run the encryption too.',
    }),
  exercise('rsa-oaep', 'oaep', 'Control: RSA-OAEP (SHA-256), 2048-bit key',
    'Real RSA-OAEP from WebCrypto, on a fresh 2048-bit key each game. Every encryption draws a fresh random seed.',
    {
      source: REENCRYPT_ATTACK,
      title: 'The same program against OAEP',
      prediction: 'Expected success is approximately 1/2 for this control. Fresh random seeds make a ciphertext match extremely unlikely. Finite batches can finish above or below 1/2.',
      explanation: 'Randomized padding is what makes a public-key scheme able to win this game at all. RSA-OAEP is proved IND-CCA2 secure in the random-oracle model, assuming RSA is hard to invert. That is a theorem about every efficient program, which no batch can show.',
    }),
];

export function rsaChallengePanel(): HTMLElement {
  const panel = document.createElement('section');
  panel.id = 'attack-challenge';
  panel.setAttribute('aria-label', 'Student Attack Challenge');
  queueMicrotask(() => {
    mountStudentWorkspace(panel, {
      exercises: rsaExercises,
      heading: 'Attack Challenge: which message was encrypted?',
      kicker: 'WRITE, PREDICT, TEST',
      intro: 'Write your own attack on RSA encryption in JavaScript. You choose two messages; the challenger encrypts one of them. Predict how often your program names the right one, then see what padding changes.',
      rules: 'Each game makes a fresh key and flips a fair coin. Your program returns 0 or 1. The score is the fraction of correct answers in this batch. Independent guesses average 1/2 over repeated games, and individual batches vary. A malformed request, a 17th encryption, an exception or a timeout aborts the batch. OAEP games generate a 2048-bit key each, so batches take a few seconds.',
      classroom: {
        title: 'A classroom experiment',
        steps: [
          'Encrypt the same message twice in the panel above and note that the ciphertext repeats.',
          'Write the re-encrypt program and predict its success against textbook RSA.',
          'Run it on RSA-OAEP. Explain the result in terms of what each encryption draws at random.',
          'Explain why a 4096-bit textbook key would score exactly the same as this small one.',
        ],
        handIn: 'Submit your program, predictions, exported JSON, batch history and Wilson intervals, and a paragraph on why deterministic public-key encryption cannot hide which of two known messages was sent.',
        link: { href: 'https://github.com/systemslibrarian/crypto-lab-rsa-educational/blob/main/docs/attack-challenge.md', label: 'Instructor and student worksheet' },
      },
      defaultTrials: 20,
      maxTrials: 200,
      exportFilename: 'rsa-educational-ind-cpa-experiment.json',
    });
    // The shared workspace defaults to a real-or-random game. In RSA's
    // challenge, the bit selects one of two messages in either construction.
    for (const bit of [0, 1]) {
      const label = panel.querySelector(`#student-bit${bit}-guess0`)?.closest('tr')?.querySelector('th[scope="row"]');
      if (label) label.textContent = `Bit ${bit} · Encrypt m${bit}`;
    }
  });
  return panel;
}
