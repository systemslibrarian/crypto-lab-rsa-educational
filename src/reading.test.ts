import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CHALLENGE_SOURCES } from './student-challenge';

interface ReadingRecord {
  readonly label: string;
  readonly citation: string;
  readonly doi: string | null;
  readonly officialSource?: string;
  readonly catalogId?: string;
  readonly checkedUtc: string;
  readonly note: string;
}

const READING = JSON.parse(readFileSync('src/reading.json', 'utf8')) as ReadingRecord[];
const sourceText = [
  'src/ui/overview.ts',
  'src/ui/encrypt-decrypt.ts',
  'src/ui/what-breaks.ts',
  'src/ui/real-world.ts',
  'src/student-challenge.ts',
].map((path) => readFileSync(path, 'utf8')).join('\n');
const page = readFileSync('index.html', 'utf8');
const readme = readFileSync('README.md', 'utf8');
const worksheet = readFileSync('docs/attack-challenge.md', 'utf8');
const expectedDois = [
  '10.21236/ada606588',
  '10.1016/0022-0000(84)90070-9',
  '10.1007/3-540-44448-3_3',
  '10.48550/arxiv.1802.03367',
  '10.17487/rfc8017',
  '10.1145/3133956.3133969',
  '10.1007/11894063_27',
];
/** Each label part of a reading entry names one exhibit, and this is its panel. */
const EXHIBITS: Record<string, string> = {
  'RSA construction': 'overview',
  'Arithmetic and leakage boundary': 'encrypt',
  'Factoring scale': 'breaks',
  'Textbook RSA and OAEP': 'realworld',
  Challenge: 'challenge',
};
const marker = (record: ReadingRecord): string => (record.doi ? `doi:${record.doi}` : record.officialSource!);

describe('Further reading data', () => {
  it('pins the reviewed DOI and official-source set in rendered order', () => {
    expect(READING.flatMap((record) => (record.doi ? [record.doi] : []))).toEqual(expectedDois);
    expect(READING.flatMap((record) => (record.officialSource ? [record.officialSource] : []))).toEqual([
      'https://eprint.iacr.org/2012/369',
    ]);
    const start = page.indexOf('<!-- BEGIN GENERATED FURTHER READING -->');
    const end = page.indexOf('<!-- END GENERATED FURTHER READING -->');
    expect(start).toBeGreaterThan(-1);
    const markup = page.slice(start, end);
    let previous = -1;
    for (const record of READING) {
      const offset = markup.indexOf(record.doi ? `>doi:${record.doi}</a>` : `href="${record.officialSource}"`);
      expect(offset).toBeGreaterThan(previous);
      previous = offset;
    }
    for (const record of READING) expect(record.checkedUtc).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('maps every note to a real exhibit and keeps Challenge notes free of decimal fractions', () => {
    for (const { label, note } of READING) {
      for (const exhibit of label.split(', ')) {
        expect(Object.keys(EXHIBITS)).toContain(exhibit);
        const id = EXHIBITS[exhibit]!;
        expect(sourceText).toContain(id === 'challenge' ? "panel.id = 'challenge'" : `id: '${id}'`);
        expect(note).toContain(`${exhibit}: `);
      }
      const challenge = note.indexOf('Challenge: ');
      if (challenge >= 0) expect(note.slice(challenge)).not.toMatch(/\b\d+\.\d+\b/);
    }
    for (const source of CHALLENGE_SOURCES) {
      const record = READING.find((entry) => entry.doi === source.doi);
      expect(record?.label.split(', ')).toContain('Challenge');
    }
  });

  it('keeps README and worksheet source lists synchronized with the data file', () => {
    for (const record of READING) {
      expect(readme).toContain(marker(record));
      expect(worksheet).toContain(marker(record));
    }
    expect(worksheet.trim().split('\n').at(-1)).toContain('doi:10.1007/11894063_27');
  });
});
