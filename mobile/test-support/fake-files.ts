/** expo-file-system in memory, for what is written and read as text. `disk` is every file by uri; `fail` breaks the named call. */
export const disk = new Map<string, string>();
export const fail = { write: false, move: false, pick: false };
/** What `Directory.pickDirectoryAsync` answers with: a folder outside the app, as Android's. */
export const PICKED = 'content://picked';

const join = (parts: (string | { uri: string })[]) => parts.map((part) => (typeof part === 'string' ? part : part.uri).replace(/\/$/, '')).join('/');

export class File {
  uri: string;
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts);
  }
  get exists() {
    return disk.has(this.uri);
  }
  textSync() {
    const text = disk.get(this.uri);
    if (text === undefined) throw new Error('no such file');
    return text;
  }
  writeSync(text: string) {
    // A write that fails leaves half of the text, as a full disk or a killed app does.
    disk.set(this.uri, fail.write ? text.slice(0, text.length / 2) : text);
    if (fail.write) throw new Error('disk full');
  }
  moveSync(to: File, options?: { overwrite?: boolean }) {
    if (to.exists && !options?.overwrite) throw new Error('cannot move');
    // As native: the old file is deleted first, so a move that fails leaves neither name but the source's.
    disk.delete(fail.move ? to.uri : '');
    if (fail.move) throw new Error('cannot move');
    disk.set(to.uri, this.textSync());
    disk.delete(this.uri);
    this.uri = to.uri;
  }
}

export class Directory {
  uri: string;
  static pickDirectoryAsync = jest.fn(async () => {
    if (fail.pick) throw new Error('picker closed');
    return new Directory(PICKED);
  });
  constructor(...parts: (string | { uri: string })[]) {
    this.uri = join(parts);
  }
  create() {}
  get exists() {
    return [...disk.keys()].some((uri) => uri.startsWith(`${this.uri}/`));
  }
  list() {
    return [...disk.keys()].filter((uri) => uri.startsWith(`${this.uri}/`)).map((uri) => new File(uri));
  }
  createFile(name: string, _type: string | null) {
    disk.set(`${this.uri}/${name}`, '');
    return new File(this.uri, name);
  }
}

export const Paths = { document: new Directory('file:///data/documents') };
