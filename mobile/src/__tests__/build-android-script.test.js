/**
 * scripts/build-android.sh stops before prebuild and Gradle (M7.7d Pha A, A3). `npx` is replaced by a stub on PATH
 * that leaves a mark: a guard that lets the build through is a mark left behind. Nothing is built here.
 * Plain JS: it needs Node's fs/child_process, which the app's TS types do not include.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scriptSandbox } = require('../../test-support/script-sandbox');

const root = path.resolve(__dirname, '../..');
const script = path.join(root, 'scripts/build-android.sh');

let stubs;
let mark;
beforeEach(() => {
  stubs = fs.mkdtempSync(path.join(os.tmpdir(), 'hsk-build-guard-'));
  mark = path.join(stubs, 'reached-prebuild');
  fs.writeFileSync(path.join(stubs, 'npx'), `#!/bin/sh\ntouch "${mark}"\nexit 99\n`, { mode: 0o755 });
});
afterEach(() => fs.rmSync(stubs, { recursive: true, force: true }));

const run = (args, url, at = script) =>
  spawnSync('bash', [at, ...args], {
    encoding: 'utf8',
    env: { PATH: `${stubs}:${process.env.PATH}`, HOME: process.env.HOME, ...(url === undefined ? {} : { EXPO_PUBLIC_API_BASE_URL: url }) },
  });
const out = () => path.join(stubs, 'apk');

describe('build-android.sh: stops before prebuild', () => {
  it.each([
    ['no EXPO_PUBLIC_API_BASE_URL', ['release', 'OUT'], undefined, /EXPO_PUBLIC_API_BASE_URL is not set/],
    ['an empty EXPO_PUBLIC_API_BASE_URL', ['development', 'OUT'], '', /EXPO_PUBLIC_API_BASE_URL is not set/],
    ['a release build with an http URL', ['release', 'OUT'], 'http://192.168.1.20:3000', /needs an https/],
    ['an output folder inside the repo', ['release', path.join(root, 'apk-out')], 'https://api.example.vn', /outside the repo/],
    ['a variant that is not one of the two', ['staging', 'OUT'], 'https://api.example.vn', /release or development/],
  ])('with %s', (_name, args, url, message) => {
    const result = run(args.map((arg) => (arg === 'OUT' ? out() : arg)), url);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(message);
    expect(fs.existsSync(mark)).toBe(false);
    expect(fs.existsSync(path.join(root, 'apk-out'))).toBe(false);
  });

  it('a development build with a LAN http URL goes on to prebuild (the guard is not a blanket refusal)', () => {
    // A copy in a throwaway repository: the script's EXIT trap removes <mobile>/android, never the real one.
    const box = scriptSandbox('build-android.sh');
    const result = run(['development', out()], 'http://192.168.1.20:3000', box.script);
    fs.rmSync(box.repo, { recursive: true, force: true });
    expect(fs.existsSync(mark)).toBe(true);
    expect(result.status).not.toBe(0);
  });
});

describe('build-android.sh: the output folder may not be in any git working tree (review of M7.7d Pha A)', () => {
  it('refuses a folder reached through a symlink into the repo', () => {
    const link = path.join(stubs, 'repo-link');
    fs.symlinkSync(root, link);
    const result = run(['release', path.join(link, 'apk-out')], 'https://api.example.vn');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/outside the repo/);
    expect(fs.existsSync(mark)).toBe(false);
    expect(fs.existsSync(path.join(root, 'apk-out'))).toBe(false);
  });

  it('refuses the root folder of another git repository given as the output folder itself', () => {
    const other = path.join(stubs, 'repo-root');
    fs.mkdirSync(other);
    spawnSync('git', ['init', '-q', other]);
    const result = run(['release', other], 'https://api.example.vn');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/outside the repo/);
    expect(fs.existsSync(mark)).toBe(false);
  });

  it('refuses a folder in another working tree of a git repository (the main checkout of this one, say)', () => {
    const other = path.join(stubs, 'other-checkout');
    fs.mkdirSync(other);
    spawnSync('git', ['init', '-q', other]);
    const result = run(['release', path.join(other, 'apk-out')], 'https://api.example.vn');
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/outside the repo/);
    expect(fs.existsSync(mark)).toBe(false);
  });
});

/**
 * `--verify` against a fake aapt2 (ANDROID_HOME points at the stub folder) and a fake APK holding only
 * assets/app.config, the app config expo-constants embeds: the checks themselves, without a Gradle build.
 */
describe('build-android.sh --verify (review of M7.7d Pha A)', () => {
  const RELEASE = { id: 'vn.hanlo.app', label: 'Hán Lộ' };
  // CAMERA: camera lookup (Q418, M7.5b). POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED: study reminders (M7.3).
  const permissions = (id) => ['android.permission.INTERNET', 'android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.RECORD_AUDIO', 'android.permission.CAMERA', 'android.permission.POST_NOTIFICATIONS', 'android.permission.RECEIVE_BOOT_COMPLETED', 'android.permission.ACCESS_NETWORK_STATE', `${id}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`];
  const fakeApk = ({ id = RELEASE.id, label = RELEASE.label, extraPermissionLines = [], manifestLines = [], appVariant = 'release' } = {}) => {
    const sdk = path.join(stubs, 'sdk');
    fs.mkdirSync(path.join(sdk, 'build-tools/36.0.0'), { recursive: true });
    const badging = [`package: name='${id}' versionCode='1'`, `application-label:'${label}'`, ...permissions(id).map((name) => `uses-permission: name='${name}'`), ...extraPermissionLines].join('\n');
    const manifest = ['E: manifest', '  E: application', ...manifestLines].join('\n');
    fs.writeFileSync(path.join(stubs, 'badging.txt'), `${badging}\n`);
    fs.writeFileSync(path.join(stubs, 'manifest.txt'), `${manifest}\n`);
    fs.writeFileSync(path.join(sdk, 'build-tools/36.0.0/aapt2'), `#!/bin/sh\nif [ "$2" = badging ]; then cat "${stubs}/badging.txt"; else cat "${stubs}/manifest.txt"; fi\n`, { mode: 0o755 });
    const unpacked = path.join(stubs, 'unpacked');
    fs.mkdirSync(path.join(unpacked, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(unpacked, 'assets/app.config'), JSON.stringify({ name: label, extra: { appVariant } }));
    const apk = path.join(stubs, 'app.apk');
    fs.rmSync(apk, { force: true });
    spawnSync('zip', ['-q', '-r', apk, 'assets'], { cwd: unpacked });
    return { apk, sdk };
  };
  const verify = (variant, { apk, sdk }) =>
    spawnSync('bash', [script, '--verify', variant, apk], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: process.env.HOME, ANDROID_HOME: sdk } });

  it('passes a release APK that is what it should be', () => {
    const result = verify('release', fakeApk());
    expect(result.stdout).toMatch(/verified release/);
    expect(result.status).toBe(0);
  });

  it('fails a release APK whose bundle carries the development variant (it would accept http)', () => {
    const result = verify('release', fakeApk({ appVariant: 'development' }));
    expect(result.stdout).toMatch(/FAIL bundle variant/);
    expect(result.status).toBe(1);
  });

  it('fails an APK that asks for a permission through uses-permission-sdk-23', () => {
    const result = verify('release', fakeApk({ extraPermissionLines: ["uses-permission-sdk-23: name='android.permission.ACCESS_FINE_LOCATION'"] }));
    expect(result.stdout).toMatch(/FAIL permissions/);
    expect(result.status).toBe(1);
  });

  it('fails a release APK that brings a network security config (it could allow cleartext)', () => {
    const result = verify('release', fakeApk({ manifestLines: ['    A: http://schemas.android.com/apk/res/android:networkSecurityConfig(0x01010527)=@0x7f150001'] }));
    expect(result.stdout).toMatch(/FAIL networkSecurityConfig/);
    expect(result.status).toBe(1);
  });
});

/**
 * B1 (M7.7d Pha B): mobile/android is removed when the script ends, failed or not. The stub `npx` writes the folder
 * prebuild would write, then the build fails at prebuild or after it. A copy of the scripts in a throwaway repository
 * runs, so the real mobile/android is never written or removed by the test.
 */
describe('build-android.sh: mobile/android goes away when the script ends (M7.7d Pha B, B1)', () => {
  let box;
  let native;
  beforeEach(() => {
    box = scriptSandbox('build-android.sh');
    native = path.join(box.mobile, 'android');
  });
  afterEach(() => fs.rmSync(box.repo, { recursive: true, force: true }));
  const prebuild = (then) =>
    fs.writeFileSync(path.join(stubs, 'npx'), `#!/bin/sh
mkdir -p android
printf '#!/bin/sh\\nexit 1\\n' > android/gradlew
chmod +x android/gradlew
${then}
`, { mode: 0o755 });

  it('when prebuild fails', () => {
    prebuild('exit 99');
    const result = run(['development', out()], 'http://192.168.1.20:3000', box.script);
    expect(result.status).toBe(99);
    expect(fs.existsSync(native)).toBe(false);
  });

  // Gradle on macOS; where /usr/libexec/java_home is missing (Linux CI) the build fails one step earlier.
  it('when the build fails after prebuild', () => {
    prebuild('exit 0');
    const result = run(['development', out()], 'http://192.168.1.20:3000', box.script);
    expect(result.status).not.toBe(0);
    expect(fs.existsSync(native)).toBe(false);
  });
});
