import {
  mountStudentWorkspace,
  type StudentExercise,
} from 'crypto-lab-hidden-bit/experiments';
import { createRsaChallenge, type RsaMode } from './rsa/ind-challenge';
import { withReading } from './reading';

/** Encrypt m0 yourself and compare: exact against deterministic textbook RSA. */
export const PYTHON_REENCRYPT_ATTACK = `def adversary(oracle) -> int:
    pair = (b"YES", b"NO")
    challenge = oracle.challenge(pair)
    mine = oracle.encrypt(pair[0])
    return 0 if challenge["ciphertext"] == mine else 1
`;

export const PYTHON_STARTER = `def adversary(oracle) -> int:
    # public_key(None) describes the fresh key for this trial.
    key = oracle.public_key(None)
    challenge = oracle.challenge((b"YES", b"NO"))
    # TODO: use key, encrypt(message), and challenge to distinguish m0 from m1.
    _ = (key, challenge)
    return 0
`;

const javascriptShape = `async function attack(oracle) {
  const challenge = await oracle.challenge([[89, 69, 83], [78, 79]]);
  void challenge;
  return 0;
}`;

const pythonApiHint =
  'def adversary(oracle) -> int returns exactly 0 for m0 or 1 for m1. public_key(None) returns the declared public key. encrypt(message: bytes) returns fixed-width ciphertext hex and allows at most 16 calls. challenge((m0: bytes, m1: bytes)) returns {"ciphertext": str} once. Messages must be distinct printable ASCII byte strings of length 1–3.';

function exercise(
  id: string,
  mode: RsaMode,
  label: string,
  description: string,
  prediction: string,
  explanation: string,
): StudentExercise<0 | 1> {
  return {
    id,
    label,
    description,
    inputHint:
      'Each trial draws a fresh key and fair challenge bit. You may make at most sixteen public-key encryptions, then submit one pair of distinct printable ASCII byte strings from one to three bytes. The checker accepts exactly integer 0 or 1.',
    apiHint:
      'async function attack(oracle) returns 0 or 1. public_key(null) describes the public key; encrypt(bytes) returns ciphertext hex; challenge([m0, m1]) returns { ciphertext } once.',
    metric: {
      kind: 'distinguishing',
      explanation:
        'Success is the fraction of correct message guesses; signed advantage is twice that rate minus one. The interval is Wilson’s success interval transformed to the advantage scale.',
    },
    card: withReading('challenge', {
      construction: label,
      game: 'Choose two distinct short messages, receive the encryption of one selected by a fresh fair bit, and return which message was encrypted.',
      budget:
        'One challenge pair and at most sixteen public encryptions. Malformed or repeated calls fail the trial closed.',
      predict: prediction,
    }),
    starter: javascriptShape,
    python: { starter: PYTHON_STARTER, apiHint: pythonApiHint },
    worked: {
      source: javascriptShape,
      pythonSource: PYTHON_REENCRYPT_ATTACK,
      title: 'Encrypt the first candidate yourself and compare',
      prediction,
      explanation,
    },
    createGame: () => createRsaChallenge(mode),
  };
}

export const rsaExercises: readonly StudentExercise<0 | 1>[] = [
  exercise(
    'rsa-textbook',
    'textbook',
    'Textbook RSA: c = m^e mod n',
    'The deterministic public-key operation shown in the lesson, on a fresh small classroom key each trial.',
    'Success exactly 1, signed advantage 1. Re-encrypting m0 reproduces the challenge exactly only when m0 was selected.',
    'This attack never factors the modulus. Deterministic public-key encryption reveals which known candidate was encrypted because anyone can run the public operation.',
  ),
  exercise(
    'rsa-oaep',
    'oaep',
    'Control: RSA-OAEP (SHA-256), 2048-bit key',
    'WebCrypto RSA-OAEP on a fresh key each trial, with a fresh random seed for every encryption.',
    'Expected success is approximately 1/2 for this named program; finite batches can finish above or below 1/2. A ciphertext collision is possible but extraordinarily unlikely.',
    'Randomization defeats this equality test in the declared experiment. The batch does not prove an IND-CCA theorem or establish the security of a deployment.',
  ),
];

export function rsaChallengePanel(): HTMLElement {
  const panel = document.createElement('section');
  panel.id = 'challenge';
  panel.className = 'panel';
  panel.setAttribute('aria-label', 'Challenge');
  mountStudentWorkspace(panel, {
    exercises: rsaExercises,
    kind: 'Distinguish',
    level: 'Intermediate',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Write a Python distinguisher that tells which chosen message was encrypted, then measure what randomized encoding changes.',
    intro:
      'Choose two short messages and ask the challenger to encrypt one of them under a fresh key. Your program receives the public key and may perform its own public encryptions before naming the selected message. Comparing deterministic textbook RSA with randomized OAEP makes the equality leak directly measurable.',
    rules:
      'Each trial samples a fresh key and fair bit. The score is the fraction of correct answers in this run; independent guesses average one half over repeated trials, while finite batches vary. Invalid input, a repeated challenge, a seventeenth encryption, an exception or a timeout fails closed. OAEP key generation makes its batches slower.',
    worlds: [
      { label: 'b = 0', title: 'Encrypt m0', description: 'The challenge encrypts the first submitted message.' },
      { label: 'b = 1', title: 'Encrypt m1', description: 'The challenge encrypts the second submitted message.' },
    ],
    runtimeHint:
      'Every trial gets a fresh Python namespace, RSA key and challenge bit. Python runs in a dedicated worker with an external deadline; a timeout terminates that worker and a later Run starts clean.',
    traceHint:
      'The transcript records public oracle calls and reveals the chosen message only after scoring. It never exports private keys, challenge randomness or hidden state.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Predict the textbook score before running code.',
        'Re-encrypt the first candidate and compare the full fixed-width ciphertext.',
        'Run the same program against OAEP and explain why equality stops identifying the selected message.',
        'Explain why increasing the textbook modulus size does not repair determinism.',
      ],
      handIn:
        'Submit your Python program, predictions, batch history and Wilson intervals, plus a paragraph explaining why deterministic public-key encryption cannot hide which known message was sent.',
      link: {
        href: 'https://github.com/systemslibrarian/crypto-lab-rsa-educational/blob/main/docs/attack-challenge.md',
        label: 'Instructor and student worksheet',
      },
    },
    defaultTrials: 20,
    maxTrials: 200,
    pythonKit: {
      href: 'rsa-educational-python-kit.zip',
      label: 'Download the Python kit',
    },
    exportFilename: 'rsa-educational-ind-cpa-experiment.json',
  });
  return panel;
}
