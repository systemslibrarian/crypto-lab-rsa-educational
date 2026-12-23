import { addNativeKitNotice } from './native-kit-notice';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';
import { createRsaChallenge, ENCRYPT_LIMIT, MAX_MESSAGE_CHARS, type RsaMode } from './rsa/ind-challenge';
import reading from './reading.json';

interface ReadingRecord {
  readonly citation: string;
  readonly doi: string | null;
  readonly note: string;
}

/** The two sources of the Challenge card, from src/reading.json, the one place the Further reading list is kept. */
export const CHALLENGE_SOURCES = [
  { doi: '10.21236/ada606588', label: 'Rivest, Shamir and Adleman (1978), via its DOI' },
  { doi: '10.17487/rfc8017', label: 'Moriarty et al. (RFC 8017), via its DOI' },
] as const;

/** The card cites each source with its citation and the Challenge part of its note in src/reading.json. */
function withChallengeReading(card: StudentExerciseCard): StudentExerciseCard {
  const records = reading as readonly ReadingRecord[];
  const marker = 'Challenge: ';
  const notes: string[] = [];
  const links: { href: string; label: string }[] = [];
  for (const source of CHALLENGE_SOURCES) {
    const record = records.find((entry) => entry.doi === source.doi);
    const at = record?.note.indexOf(marker) ?? -1;
    if (!record || at < 0) throw new Error('src/reading.json is missing a Challenge note for a Challenge source.');
    notes.push(`Read: ${record.citation} ${record.note.slice(at + marker.length)}`);
    links.push({ href: `https://doi.org/${source.doi}`, label: source.label });
  }
  return { ...card, notes: [...(card.notes ?? []), ...notes], links: [...(card.links ?? []), ...links] };
}

/** The worked attack: encrypt m0 yourself and compare. Same text as python/solutions/reencrypt.py. */
export const PYTHON_REENCRYPT_ATTACK = `def adversary(oracle) -> int:
    m0, m1 = b"YES", b"NO"
    c = oracle.challenge((m0, m1))["ciphertext"]

    # Textbook RSA has no randomness: c = m^e mod n.
    # Anyone with the public key can encrypt m0 too.
    mine = oracle.encrypt(m0)

    # One message under one key always gives the same
    # ciphertext, and two different messages never do.
    # So the two are equal exactly when b = 0.
    return 0 if c == mine else 1
`;

/** Same text as python/starters/adversary.py. No attack logic: it always answers 0. */
export const PYTHON_STARTER = `def adversary(oracle) -> int:
    # This game's public key, as a dict of text.
    key = oracle.public_key()
    print("public key:", key)

    # Your two messages: 1 to 3 printable ASCII bytes each.
    m0, m1 = b"YES", b"NO"
    challenge = oracle.challenge((m0, m1))
    c = challenge["ciphertext"]  # hex text
    print("challenge ciphertext:", c)

    # TODO: decide whether c is the encryption of m0 or of m1.
    # oracle.encrypt(m) returns the ciphertext (hex text)
    # of any message m you choose, at most 16 times.
    return 0  # 0 means m0, 1 means m1
`;

const javascriptShape = `async function attack(oracle) {
  const challenge = await oracle.challenge([[89, 69, 83], [78, 79]]);
  void challenge;
  return 0;
}`;

export const PYTHON_API_HINT =
  `def adversary(oracle) -> int: return 0 if m0 was encrypted, 1 if m1 was. ` +
  `oracle.public_key() returns this game's public key as a dict of text. ` +
  `oracle.encrypt(m) returns the ciphertext of m as hex text (at most ${ENCRYPT_LIMIT} calls). ` +
  `oracle.challenge((m0, m1)) returns {"ciphertext": hex text}, once per game. ` +
  `A message is bytes: 1 to ${MAX_MESSAGE_CHARS} printable ASCII characters, such as b"YES".`;

interface ExerciseText {
  id: string;
  mode: RsaMode;
  label: string;
  description: string;
  publicKey: string;
  question: string;
  prediction: string;
  title: string;
  explanation: string;
}

function exercise(text: ExerciseText): StudentExercise<0 | 1> {
  return {
    id: text.id,
    label: text.label,
    description: text.description,
    inputHint:
      `Send two different messages m0 and m1, each 1 to ${MAX_MESSAGE_CHARS} printable ASCII bytes. ` +
      `You may call encrypt up to ${ENCRYPT_LIMIT} times, before or after the challenge. ` +
      `${text.publicKey} Return 0 if m0 was encrypted or 1 if m1 was encrypted.`,
    apiHint:
      'async function attack(oracle) returns 0 or 1. public_key() returns the public key; encrypt(bytes) returns ciphertext hex; challenge([m0, m1]) returns { ciphertext } once.',
    metric: {
      kind: 'distinguishing',
      explanation:
        'Success rate: the percentage of games in which your program named the encrypted message. Signed advantage = 2 × success rate − 1: 0 means no better than guessing, 1 means always right. The interval is the Wilson 95% interval for the success rate, written as an advantage.',
    },
    card: withChallengeReading({
      construction: text.label,
      game: 'You send two different messages m0 and m1. The game picks a secret bit b at random and gives you the encryption of m_b. You answer b: 0 or 1.',
      budget:
        `One challenge and at most ${ENCRYPT_LIMIT} encrypt calls in each game. A wrong message, a second challenge or a ${ENCRYPT_LIMIT + 1}th encrypt call ends the game with an error.`,
      predict: text.question,
    }),
    starter: javascriptShape,
    python: { starter: PYTHON_STARTER, apiHint: PYTHON_API_HINT },
    worked: {
      source: javascriptShape,
      pythonSource: PYTHON_REENCRYPT_ATTACK,
      title: text.title,
      prediction: text.prediction,
      explanation: text.explanation,
    },
    createGame: () => createRsaChallenge(text.mode),
  };
}

export const rsaExercises: readonly StudentExercise<0 | 1>[] = [
  exercise({
    id: 'rsa-textbook',
    mode: 'textbook',
    label: 'Textbook RSA',
    description:
      'Plain RSA as in the lessons above: c = m^e mod n, with no padding. Each game makes a new small key (two 16-bit primes).',
    publicKey: 'public_key() gives {"n": hex, "e": hex}.',
    question:
      'A program that only guesses is right in about half of the games. What success rate can your program reach here, and what does it use that a guesser does not?',
    prediction:
      'Success rate 100% (signed advantage 1) in every batch. Encrypting m0 again gives exactly the challenge ciphertext when the game chose m0, and never when it chose m1.',
    title: 'Encrypt m0 yourself and compare',
    explanation:
      'Textbook RSA has no randomness: under one key, one message always gives the same ciphertext, and anyone with the public key can compute it. So you can test each of your two messages. The attack never factors n, so a larger key would not stop it. RSA-OAEP adds a new random seed to every encryption, so your own encryption of m0 no longer matches the challenge.',
  }),
  exercise({
    id: 'rsa-oaep',
    mode: 'oaep',
    label: 'RSA-OAEP (comparison)',
    description:
      'RSA-OAEP with SHA-256 from the browser’s WebCrypto, on a new 2048-bit key in each game. OAEP puts a new random value into every encryption.',
    publicKey: 'public_key() gives the key as a JSON Web Key: n and e in base64url.',
    question:
      'Run your program for Textbook RSA here without changes. What success rate do you expect, and why?',
    prediction:
      'About 50% (signed advantage about 0). The program answers 1 in almost every game, so it wins only the games in which b = 1. A batch of 20 games usually ends between 30% and 70%.',
    title: 'The same program against RSA-OAEP',
    explanation:
      'OAEP adds a new random seed to each encryption, so encrypting m0 again gives a different ciphertext from the challenge, also when the game chose m0. Comparing ciphertexts tells you nothing. A result near 50% shows only that this one attack fails here; it does not prove that OAEP is secure.',
  }),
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
    goal: 'Write a Python program that finds out which of your two messages was encrypted with textbook RSA, then run it against RSA-OAEP.',
    intro:
      'You choose two short messages. The game picks one of them in secret and encrypts it with a new RSA key. Your program gets the public key and the ciphertext, and it may encrypt messages of its own. It must say which message was encrypted.',
    rules:
      `Every game uses a new key and a new secret bit b. Your score is the percentage of games in which your program named the right message. A program that only guesses is right about half the time, and a short batch can end a little above or below 50%. The game ends with an error, and the run stops, when your program breaks a rule: a wrong message, a second challenge, a ${ENCRYPT_LIMIT + 1}th encrypt call, an exception, or more than 4 seconds. RSA-OAEP games take a little longer because each one makes a new 2048-bit key.`,
    worlds: [
      { label: 'b = 0', title: 'Encrypt m0', description: 'The challenge ciphertext is the encryption of m0, your first message.' },
      { label: 'b = 1', title: 'Encrypt m1', description: 'The challenge ciphertext is the encryption of m1, your second message.' },
    ],
    runtimeHint:
      'Each game runs your program again from the start, with a new RSA key and a new secret bit. A game may take at most 4 seconds; after a timeout, Python starts again on your next run.',
    traceHint:
      'The record shows the oracle calls of the last game. It tells you which message was encrypted only after your answer was scored. It never shows a private key.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        'Predict the success rate for Textbook RSA before you run any code.',
        'Write a program for Textbook RSA that uses only the oracle. Run it and compare the result with your prediction.',
        'Run the same program on RSA-OAEP. Explain why it no longer wins.',
        'Explain why a larger textbook RSA key would not stop this attack.',
      ],
      handIn:
        'Hand in your program, your predictions, the success rate and Wilson interval of each run, and a short paragraph: why can textbook RSA not hide which of two known messages was sent?',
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
    onMount: addNativeKitNotice,
  });
  return panel;
}
