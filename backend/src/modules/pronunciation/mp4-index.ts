type Box = { type: string; start: number; body: number; end: number };

/** The boxes of an MP4 between two offsets; stops at the first one that does not fit. */
function boxes(file: Buffer, from: number, to: number): Box[] {
  const found: Box[] = [];
  for (let start = from; start + 8 <= to; ) {
    const short = file.readUInt32BE(start);
    const wide = short === 1 && start + 16 <= to;
    const size = wide
      ? Number(file.readBigUInt64BE(start + 8))
      : short === 0
        ? to - start
        : short;
    const [body, end] = [start + (wide ? 16 : 8), start + size];
    if (end < body || end > to) break;
    const type = file.toString('latin1', start + 4, start + 8);
    found.push({ type, start, body, end });
    start = end;
  }
  return found;
}

/**
 * Phones write the index (`moov`) of an .m4a after the sound, and ffmpeg cannot go back in a pipe:
 * from about 64 KB it fails. This puts the index first, as `-movflags faststart` does, in memory.
 */
export function indexFirst(file: Buffer): Buffer {
  const top = boxes(file, 0, file.length);
  const moov = top.find(({ type }) => type === 'moov');
  const mdat = top.find(({ type }) => type === 'mdat');
  if (!moov || !mdat || moov.start < mdat.start) return file;
  const index = Buffer.from(file.subarray(moov.start, moov.end));
  const move = (from: number, to: number, [next, ...rest]: string[]) => {
    for (const { type, body, end } of boxes(index, from, to)) {
      if (type === next) move(body, end, rest);
      if (next || (type !== 'stco' && type !== 'co64')) continue;
      // Version and flags, the number of chunks, then where each chunk starts in the file.
      const width = type === 'stco' ? 4 : 8;
      for (let at = body + 8; at + width <= end; at += width)
        if (width === 4)
          index.writeUInt32BE(
            (index.readUInt32BE(at) + index.length) >>> 0,
            at,
          );
        else
          index.writeBigUInt64BE(
            BigInt.asUintN(
              64,
              index.readBigUInt64BE(at) + BigInt(index.length),
            ),
            at,
          );
    }
  };
  move(moov.body - moov.start, index.length, ['trak', 'mdia', 'minf', 'stbl']);
  return Buffer.concat([
    file.subarray(0, mdat.start),
    index,
    file.subarray(mdat.start, moov.start),
    file.subarray(moov.end),
  ]);
}
