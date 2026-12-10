/**
 * The native side of modules/hanzi-ocr (M7.5b Pha A, Q417-Q418), read as source: jest cannot run Kotlin or Swift, and
 * a build cannot see what a later edit adds. Plain JS: it needs Node's fs.
 */
const fs = require('node:fs');
const path = require('node:path');

const moduleRoot = path.resolve(__dirname, '../../modules/hanzi-ocr');
const CODES = ['OCR_UNSUPPORTED', 'OCR_FAILED', 'OCR_BAD_IMAGE'];

function files(dir, pattern) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return files(full, pattern);
    return pattern.test(entry.name) ? [full] : [];
  });
}

const kotlin = files(path.join(moduleRoot, 'android'), /\.kt$/).map((file) => fs.readFileSync(file, 'utf8')).join('\n');
const swift = files(path.join(moduleRoot, 'ios'), /\.swift$/).map((file) => fs.readFileSync(file, 'utf8')).join('\n');

describe('modules/hanzi-ocr', () => {
  it('is an Expo module with one Kotlin and one Swift class of the name the JS side asks for', () => {
    const config = JSON.parse(fs.readFileSync(path.join(moduleRoot, 'expo-module.config.json'), 'utf8'));
    expect(config).toEqual({
      platforms: ['apple', 'android'],
      apple: { modules: ['HanziOcrModule'] },
      android: { modules: ['vn.hanlo.hanziocr.HanziOcrModule'] },
    });
    expect(kotlin).toContain('Name("HanziOcr")');
    expect(swift).toContain('Name("HanziOcr")');
  });

  // Android has no OCR_UNSUPPORTED: the bundled model ships in the APK and needs API 23, below the app's minSdk 24.
  it.each([
    ['Kotlin', () => kotlin, ['OCR_BAD_IMAGE', 'OCR_FAILED']],
    ['Swift', () => swift, CODES],
  ])('%s rejects with one of the three codes only, never a free message', (_name, source, expected) => {
    const rejects = [...source().matchAll(/\breject\(([^)]*)\)/g)].map((match) => match[1]);
    expect(rejects.length).toBeGreaterThanOrEqual(expected.length);
    const codes = rejects.map((args) => /^"([A-Z_]+)"/.exec(args.trim())?.[1]);
    expect(codes.filter((code) => !CODES.includes(code))).toEqual([]);
    expect(new Set(codes)).toEqual(new Set(expected));
  });

  it('Android uses the bundled Chinese model of ML Kit, pinned, and no Google Play services model', () => {
    const gradle = fs.readFileSync(path.join(moduleRoot, 'android/build.gradle'), 'utf8');
    expect(gradle).toMatch(/implementation\s*\(?\s*['"]com\.google\.mlkit:text-recognition-chinese:16\.0\.1['"]/);
    expect(gradle).not.toMatch(/play-services-mlkit/);
    expect(kotlin).toContain('ChineseTextRecognizerOptions');
  });

  it('iOS asks Vision for zh-Hans at the accurate level, and says OCR_UNSUPPORTED when the phone lacks it', () => {
    expect(swift).toContain('.accurate');
    expect(swift).toContain('"zh-Hans"');
    expect(swift).toContain('supportedRecognitionLanguages()');
  });

  it('reads only a file in the app cache, and sends nothing: no network API and no write outside the cache', () => {
    // The guards themselves: a resolved path (symlinks, "..") that starts inside the cache folder.
    expect(kotlin).toContain('File(it).canonicalFile');
    expect(kotlin).toContain('!file.path.startsWith(cache.path + File.separator)');
    expect(kotlin).toContain('context.cacheDir.canonicalFile');
    expect(swift).toContain('url.resolvingSymlinksInPath().standardizedFileURL.path.hasPrefix(base + "/")');
    expect(swift).toContain('.cachesDirectory');
    const network = /URLSession|HttpURLConnection|okhttp|Socket|NSURLConnection|URLRequest|openConnection|java\.net\.URL\b/i;
    expect(kotlin).not.toMatch(network);
    expect(swift).not.toMatch(network);
    expect(kotlin).not.toMatch(/FileOutputStream|writeBytes|writeText|\.createNewFile/);
    expect(swift).not.toMatch(/\.write\(to:|createFile\(/);
  });
});
