import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  HSK_WORD_LISTS,
  hskCharacters,
} from '../../src/modules/dictionary-data/hanzi-graphics-subset';
import {
  buildUnihanSubset,
  UNIHAN_SHA256,
} from '../../src/modules/dictionary-data/unihan-subset';

/**
 * M3.4d (Q494): tạo `content/hanzi/unihan/{characters,radicals}.tsv` từ các tệp Unicode 17.0.0 đã tải (dừng nếu sha256
 * khác bản ghim). Không tải gì từ mạng.
 *   npm run dictionary:build:unihan -- /tmp/unihan/Unihan_IRGSources.txt /tmp/CJKRadicals.txt
 */
function readPinned(file: string, expected: string): string {
  const text = readFileSync(file, 'utf8');
  const digest = createHash('sha256').update(text).digest('hex');
  if (digest !== expected)
    throw new Error(`${file}: sha256 ${digest}, bản ghim là ${expected}`);
  return text;
}

function main() {
  const [irgSources, cjkRadicals] = process.argv.slice(2);
  if (!irgSources || !cjkRadicals) {
    console.error('Cần <Unihan_IRGSources.txt> <CJKRadicals.txt>');
    process.exit(2);
  }
  const root = join(__dirname, '../..');
  const built = buildUnihanSubset(
    readPinned(irgSources, UNIHAN_SHA256.irgSources),
    readPinned(cjkRadicals, UNIHAN_SHA256.cjkRadicals),
    hskCharacters(
      HSK_WORD_LISTS.map((name) =>
        readFileSync(join(root, 'scripts/dictionary/raw', name), 'utf8'),
      ),
    ),
  );
  const out = join(root, 'content/hanzi/unihan');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'characters.tsv'), built.characters);
  writeFileSync(join(out, 'radicals.tsv'), built.radicals);
  console.log(JSON.stringify({ out }));
}

main();
