import {
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, resolve } from 'node:path';

import {
  convertHsk30Paper,
  Hsk30SourceError,
  renderExamAudio,
  renderExamImage,
  type Hsk30Paper,
  type SkippedQuestion,
} from '../../src/modules/content-hsk1/hsk30-exam';

/**
 * M4.6b: chuyển đề mẫu HSK 3.0 cấp 1–3 (seeddata, chỉ đọc) thành `ExamFile` cho
 * `npm run content:import:exam`. Không truy cập mạng; ảnh và mp3 phần Nghe lấy từ `assets/`.
 *
 *   npm run content:convert:hsk30-exam -- --source <seeddata/Dethi> --out /tmp/hsk-m46b [--levels 1,2,3]
 *
 * Ghi `<out>/exam/hsk<L>-De0N.json`, `<out>/png/*.{png,mp3}` (thư mục `--images` của
 * importer), `<out>/skipped.json`; in tổng kết.
 */
function arg(args: readonly string[], flag: string): string | undefined {
  const index = args.indexOf(flag);
  return index === -1 ? undefined : args[index + 1];
}

async function main() {
  const args = process.argv.slice(2);
  const source = arg(args, '--source');
  const out = arg(args, '--out');
  if (!source || !out) throw new Error('Cần --source và --out');
  const levels = (arg(args, '--levels') ?? '1,2,3').split(',').map(Number);
  mkdirSync(join(out, 'exam'), { recursive: true });
  mkdirSync(join(out, 'png'), { recursive: true });

  const skipped: SkippedQuestion[] = [];
  const summary: Record<string, unknown> = {};
  for (const level of levels) {
    const levelDir = resolve(source, `HSK3.0_HSK${level}_DeThi`);
    const byType: Record<string, number> = {};
    const skippedByReason: Record<string, number> = {};
    let papers = 0;
    let images = 0;
    let pngBytes = 0;
    let sourceImages = 0;
    let audios = 0;
    let audioBytes = 0;
    for (const name of readdirSync(join(levelDir, 'data')).sort()) {
      if (!/^De\d+\.json$/u.test(name)) continue;
      const paperDir = name.replace(/\.json$/u, '');
      const paper = JSON.parse(
        readFileSync(join(levelDir, 'data', name), 'utf8'),
      ) as Hsk30Paper;
      const converted = convertHsk30Paper(paper, { level, paperDir });
      const rendered = [];
      for (const job of converted.images) {
        const image = await renderExamImage(job, levelDir, join(out, 'png'));
        rendered.push(image);
        pngBytes += statSync(join(out, 'png', image.file ?? '')).size;
        sourceImages += job.sources.length;
      }
      const heard = converted.audios.map((job) =>
        renderExamAudio(job, levelDir, join(out, 'png')),
      );
      for (const audio of heard)
        audioBytes += statSync(join(out, 'png', audio.file)).size;
      audios += heard.length;
      images += rendered.length;
      papers += 1;
      for (const section of converted.file.sections)
        for (const part of section.parts)
          for (const q of part.questions) {
            const key = `${section.skill}:${q.type}:${q.tags[1] ?? ''}`;
            byType[key] = (byType[key] ?? 0) + 1;
          }
      for (const s of converted.skipped)
        skippedByReason[s.reason] = (skippedByReason[s.reason] ?? 0) + 1;
      skipped.push(...converted.skipped);
      writeFileSync(
        join(out, 'exam', `hsk${level}-${paperDir}.json`),
        `${JSON.stringify({ ...converted.file, images: rendered, audios: heard }, null, 2)}\n`,
      );
    }
    const kept = Object.values(byType).reduce((n, c) => n + c, 0);
    // M4.6b: dừng khi mất > 20% câu của một cấp (Nghe cấp 4–6 bỏ qua không tính).
    const lostReadWrite = Object.entries(skippedByReason)
      .filter(([reason]) => reason !== 'listening_deferred')
      .reduce((n, [, c]) => n + c, 0);
    if (lostReadWrite > 0.2 * (kept + lostReadWrite))
      throw new Error(
        `HSK${level}: bỏ ${lostReadWrite}/${kept + lostReadWrite} câu (> 20%)`,
      );
    summary[`HSK${level}`] = {
      papers,
      kept,
      byType,
      skippedByReason,
      pngImages: images,
      sourceWebp: sourceImages,
      pngBytes,
      listening: Object.entries(byType)
        .filter(([key]) => key.startsWith('listening:'))
        .reduce((n, [, c]) => n + c, 0),
      audios,
      audioBytes,
    };
  }
  writeFileSync(
    join(out, 'skipped.json'),
    `${JSON.stringify(skipped, null, 2)}\n`,
  );
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Hsk30SourceError ? `FAIL source: ${error.message}` : error,
  );
  process.exitCode = 1;
});
