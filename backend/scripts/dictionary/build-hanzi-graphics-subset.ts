import {
  mkdirSync,
  readdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

import {
  buildGraphicsSubset,
  HSK_WORD_LISTS,
  hskCharacters,
  splitGraphicsSubset,
} from '../../src/modules/dictionary-data/hanzi-graphics-subset';

/**
 * M7.5a (Q465, Z2): tạo `content/hanzi/makemeahanzi/graphics-hsk1-9/` (các phần `part-NN.jsonl`, mỗi phần tối đa 600
 * dòng, và `manifest.json`) từ `graphics.txt` đã tải ở commit ghim (sha256 trong SOURCE.md; dừng nếu khác).
 * Không tải gì từ mạng.
 *   npm run dictionary:build:strokes -- --graphics /tmp/hsk-m75a/src/graphics.txt
 */
function main() {
  const args = process.argv.slice(2);
  const index = args.indexOf('--graphics');
  const graphics = index >= 0 ? args[index + 1] : undefined;
  if (!graphics) {
    console.error('Cần --graphics <graphics.txt>');
    process.exit(2);
  }
  const root = join(__dirname, '../..');
  const chars = hskCharacters(
    HSK_WORD_LISTS.map((name) =>
      readFileSync(join(root, 'scripts/dictionary/raw', name), 'utf8'),
    ),
  );
  const { manifest, parts } = splitGraphicsSubset(
    buildGraphicsSubset(readFileSync(resolve(graphics), 'utf8'), chars),
  );
  const out = join(root, 'content/hanzi/makemeahanzi/graphics-hsk1-9');
  mkdirSync(out, { recursive: true });
  // Parts of an earlier, longer build must not stay behind.
  for (const name of readdirSync(out)) {
    if (/^part-\d{2}\.jsonl$/.test(name)) unlinkSync(join(out, name));
  }
  for (const part of parts) writeFileSync(join(out, part.file), part.text);
  writeFileSync(
    join(out, 'manifest.json'),
    JSON.stringify(manifest, null, 2) + '\n',
  );
  console.log(
    JSON.stringify({ out, characters: chars.size, sha256: manifest.sha256 }),
  );
}

main();
