import {
  readingEntries,
  renderReadingSection,
  withReadingNotes,
  type ReadingData,
  type StudentExerciseCard,
} from 'crypto-lab-hidden-bit/experiments';

/** Relevant library sections were read before these notes were written.
 * DOI metadata was checked against Crossref or DataCite on 11 December 2026. */
export const READING_DATA = {
  papers: {
    rsa: {
      doi: '10.21236/ada606588',
      cite: 'R. L. Rivest, A. Shamir and L. Adleman, “A Method for Obtaining Digital Signatures and Public-Key Cryptosystems,” Massachusetts Institute of Technology, 1978',
      short: 'Rivest, Shamir and Adleman (1978)',
      library: 'CL10132',
      checkedUtc: '2026-12-11',
    },
    rsa704: {
      url: 'https://eprint.iacr.org/2012/369',
      cite: 'Shi Bai, Emmanuel Thomé and Paul Zimmermann, “Factorisation of RSA-704 with CADO-NFS,” IACR Cryptology ePrint Archive, Report 2012/369, 2012',
      short: 'Bai, Thomé and Zimmermann (2012)',
      library: 'CL9728',
      checkedUtc: '2026-12-11',
    },
    textbookDeployment: {
      doi: '10.48550/arxiv.1802.03367',
      cite: 'Jeffrey Knockel, Thomas Ristenpart and Jedidiah Crandall, “When Textbook RSA is Used to Protect the Privacy of Hundreds of Millions of Users,” arXiv, 2018',
      short: 'Knockel, Ristenpart and Crandall (2018)',
      library: 'ARX-1802.03367v1',
      checkedUtc: '2026-12-11',
    },
    pkcs1: {
      doi: '10.17487/rfc8017',
      cite: 'K. Moriarty (ed.), B. Kaliski, J. Jonsson and A. Rusch, “PKCS #1: RSA Cryptography Specifications Version 2.2,” RFC 8017, 2016',
      short: 'Moriarty et al. (RFC 8017)',
      library: 'CL18904',
      checkedUtc: '2026-12-11',
    },
    power: {
      doi: '10.1007/11894063_27',
      cite: 'Pierre-Alain Fouque, Sébastien Kunz-Jacques, Gwenaëlle Martinet, Frédéric Muller and Frédéric Valette, “Power Attack on Small RSA Public Exponent,” Lecture Notes in Computer Science, 2006, pp. 339–353',
      short: 'Fouque et al. (2006)',
      library: 'CL13824',
      checkedUtc: '2026-12-11',
    },
  },
  exhibits: {
    overview: [
      { paper: 'rsa', why: 'Sections V–VI introduce the public/private exponent construction and its encryption and signature uses.' },
    ],
    encrypt: [
      { paper: 'power', why: 'The attack model shows that a readable arithmetic trace is not evidence of resistance to physical power leakage.' },
    ],
    breaks: [
      { paper: 'rsa704', why: 'Sections 1–2 report the RSA-704 computation and its stage-specific cost; compare that historical point with the explicitly heuristic model.' },
    ],
    realworld: [
      { paper: 'textbookDeployment', why: 'The deployment case study shows how textbook RSA and a server-side response channel exposed a session key without factoring the modulus.' },
      { paper: 'pkcs1', why: 'Sections 5 and 7 define the RSA primitives and RSAES-OAEP, including its encoding and parameter requirements.' },
    ],
    challenge: [
      { paper: 'rsa', why: 'The paper that introduced RSA. Its encryption needs only the public key, so anyone can run it, as your program does in this game.' },
      { paper: 'pkcs1', why: 'The RSA standard. Its plain operation RSAEP is c = m^e mod n with no randomness, while the RSA-OAEP encryption steps draw a new random seed for every message. It also states the conditions under which RSA-OAEP is proven secure; one batch in this game cannot show that.' },
    ],
  },
  labels: {
    overview: 'RSA construction',
    encrypt: 'Arithmetic and leakage boundary',
    breaks: 'Factoring scale',
    realworld: 'Textbook RSA and OAEP',
    challenge: 'Challenge',
  },
} as const satisfies ReadingData;

export function withReading(id: string, card: StudentExerciseCard): StudentExerciseCard {
  return withReadingNotes(READING_DATA, id, card);
}

export function readingSectionMarkup(): string {
  return renderReadingSection(READING_DATA);
}

export function readingSources() {
  return readingEntries(READING_DATA);
}
