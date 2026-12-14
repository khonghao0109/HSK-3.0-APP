/**
 * The handwriting samples on the phone (Q512; development variant only): one file for each writer and mode, in the
 * app's documents. They leave the phone only as a file the PO saves or text the PO copies; there is no network here.
 * https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/
 */
import { Directory, File, Paths } from 'expo-file-system';

import { type HandwritingSample, parseSamples, type SampleMode } from './sample-format';

const FOLDER = 'handwriting-samples';
const folder = () => new Directory(Paths.document, FOLDER);
const nameOf = (writer: string, mode: SampleMode) => `${writer}-${mode}.json`;
const nextOf = (name: string) => `${name}.tmp`;

/** Throws when the file is there but cannot be read: it is never taken for empty and written over. */
function read(name: string): HandwritingSample[] {
  const file = new File(folder(), name);
  if (file.exists) return parseSamples(file.textSync());
  // A move deletes the old file before it names the new one: stopped in between, the new one has every sample.
  const next = new File(folder(), nextOf(name));
  if (!next.exists) return [];
  try {
    return parseSamples(next.textSync());
  } catch {
    return []; // the very first save, cut short: there was nothing before it
  }
}

export const loadSamples = (writer: string, mode: SampleMode) => read(nameOf(writer, mode));

/**
 * Adds the sample, in place of an earlier one of the same character. The old file stays until the new one is whole; a
 * sample that could not be read back is refused, or it would spoil the file.
 */
export function saveSample(sample: HandwritingSample): void {
  parseSamples(JSON.stringify([sample]));
  const name = nameOf(sample.writer, sample.mode);
  const samples = read(name).filter(({ hanzi }) => hanzi !== sample.hanzi);
  folder().create({ intermediates: true, idempotent: true });
  const file = () => new File(folder(), name);
  const next = () => new File(folder(), nextOf(name));
  // Left by a save that was stopped (see `read`): named first, or the write below would go over the only copy.
  if (samples.length > 0 && !file().exists) next().moveSync(file());
  const written = next();
  written.writeSync(JSON.stringify([...samples, sample]));
  written.moveSync(file(), { overwrite: true });
}

export function allSamples(): HandwritingSample[] {
  if (!folder().exists) return [];
  const names = folder()
    .list()
    .map(({ uri }) => uri.replace(/\.tmp$/, '').split('/').pop() ?? '')
    .filter((name) => name.endsWith('.json'));
  return [...new Set(names)].sort().flatMap(read);
}
