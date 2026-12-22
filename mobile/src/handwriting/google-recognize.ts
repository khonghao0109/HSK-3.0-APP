/**
 * M7.5d (Q564): handwriting read by Google's input tools, as the Hanzii web does. Only the stroke points and the size of
 * the pad are sent: no cookie, no account, no id, and a fixed `device` string rather than the phone's own.
 * The caller keeps the on-phone matcher's results whenever this fails.
 */
import type { Point } from '../learn/strokes';

// Unofficial, undocumented endpoint: Google may block it at any time; the on-phone matcher is the way back (Q564).
export const GOOGLE_HANDWRITING_URL = 'https://inputtools.google.com/request?itc=zh-t-i0-handwrit&app=translate';
export const ONLINE_TIMEOUT_MS = 2500;
const MAX_RESULTS = 10;
const DEVICE = 'Mozilla/5.0';
const HAN = /^\p{Script=Han}$/u;

/** The characters Google reads in the strokes (pad units), best first; throws on any error, timeout or odd answer. */
export async function recognizeOnline(
  strokes: readonly (readonly Point[])[],
  box: { width: number; height: number },
  signal?: AbortSignal,
): Promise<string[]> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  const timer = setTimeout(stop, ONLINE_TIMEOUT_MS);
  signal?.addEventListener('abort', stop);
  if (signal?.aborted) stop();
  try {
    const response = await fetch(GOOGLE_HANDWRITING_URL, {
      method: 'POST',
      credentials: 'omit',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        app_version: 0.4,
        api_level: '537.36',
        device: DEVICE,
        input_type: 0,
        options: 'enable_pre_space',
        requests: [
          {
            writing_guide: { writing_area_width: Math.round(box.width), writing_area_height: Math.round(box.height) },
            pre_context: '',
            max_num_results: MAX_RESULTS,
            max_completions: 0,
            language: 'zh',
            ink: strokes.map((stroke) => [stroke.map(([x]) => Math.round(x)), stroke.map(([, y]) => Math.round(y))]),
          },
        ],
      }),
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const answer: unknown = await response.json();
    // A fetch that ignores its signal still answers too late.
    if (controller.signal.aborted) throw new Error('Handwriting request given up');
    return characters(answer);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/** `["SUCCESS", [[id, [candidates…], …]]]` → the single Chinese characters among the candidates. */
function characters(answer: unknown): string[] {
  const results = Array.isArray(answer) && answer[0] === 'SUCCESS' && Array.isArray(answer[1]) ? answer[1][0] : null;
  const candidates: unknown = Array.isArray(results) ? results[1] : null;
  if (!Array.isArray(candidates)) throw new Error('Unexpected handwriting answer');
  const found = new Set<string>();
  for (const item of candidates) if (typeof item === 'string' && HAN.test(item)) found.add(item);
  return [...found].slice(0, MAX_RESULTS);
}
