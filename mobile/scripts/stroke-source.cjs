// M7.5a (Q465, Z2): the backend stroke file is kept in parts under a manifest (the secret scan refuses text files
// over 2 MiB). This reads the parts the manifest lists, in its order, and checks the sha256 of the join; the backend
// importer also checks each part. Used by scripts/build-handwriting-pack.mjs and the handwriting tests.
const { createHash } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// module.path: the folder of this file (Node and Jest), as __dirname.
const STROKES = join(module.path, '../../backend/content/hanzi/makemeahanzi/graphics-hsk1-9');

/** The rows {character, strokes, medians} of the stroke file, in order. */
function readStrokeRows() {
  const manifest = JSON.parse(readFileSync(join(STROKES, 'manifest.json'), 'utf8'));
  const text = manifest.parts.map((part) => readFileSync(join(STROKES, part.file), 'utf8')).join('');
  const sha256 = createHash('sha256').update(text).digest('hex');
  if (sha256 !== manifest.sha256) throw new Error(`stroke parts join to ${sha256}, manifest says ${manifest.sha256}`);
  return text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => JSON.parse(line));
}

module.exports = { readStrokeRows };
