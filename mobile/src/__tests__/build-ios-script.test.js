/**
 * scripts/build-ios-sim.sh (M7.7d Pha B, B5): the same guards as the Android script before prebuild, mobile/ios removed
 * when it ends, and `--verify` on a Simulator .app. `npx` is a stub that leaves a mark; `plutil` is a stub that hands
 * back an Info.plist kept as JSON (macOS's plutil -convert json does the same on a real one). Nothing is built here.
 * Plain JS: it needs Node's fs/child_process, which the app's TS types do not include.
 */
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { scriptSandbox } = require('../../test-support/script-sandbox');

const root = path.resolve(__dirname, '../..');
const script = path.join(root, 'scripts/build-ios-sim.sh');

let stubs;
let mark;
beforeEach(() => {
  stubs = fs.mkdtempSync(path.join(os.tmpdir(), 'hsk-ios-guard-'));
  mark = path.join(stubs, 'reached-prebuild');
  fs.writeFileSync(path.join(stubs, 'npx'), `#!/bin/sh\ntouch "${mark}"\nexit 99\n`, { mode: 0o755 });
});
afterEach(() => fs.rmSync(stubs, { recursive: true, force: true }));

const run = (args, url, extra = {}, at = script) =>
  spawnSync('bash', [at, ...args], {
    encoding: 'utf8',
    env: { PATH: `${stubs}:${process.env.PATH}`, HOME: process.env.HOME, ...extra, ...(url === undefined ? {} : { EXPO_PUBLIC_API_BASE_URL: url }) },
  });
const out = () => path.join(stubs, 'app');

describe('build-ios-sim.sh: stops before prebuild, as the Android script', () => {
  it.each([
    ['no EXPO_PUBLIC_API_BASE_URL', ['release', 'OUT'], undefined, /EXPO_PUBLIC_API_BASE_URL is not set/],
    ['an empty EXPO_PUBLIC_API_BASE_URL', ['development', 'OUT'], '', /EXPO_PUBLIC_API_BASE_URL is not set/],
    ['a release build with an http URL', ['release', 'OUT'], 'http://localhost:3347', /needs an https/],
    ['an output folder inside the repo', ['release', path.join(root, 'app-out')], 'https://api.example.vn', /outside the repo/],
    ['a variant that is not one of the two', ['staging', 'OUT'], 'https://api.example.vn', /release or development/],
  ])('with %s', (_name, args, url, message) => {
    const result = run(args.map((arg) => (arg === 'OUT' ? out() : arg)), url);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(message);
    expect(fs.existsSync(mark)).toBe(false);
    expect(fs.existsSync(path.join(root, 'app-out'))).toBe(false);
  });

  it('a development build with a localhost http URL goes on to prebuild', () => {
    // A copy in a throwaway repository: the script's EXIT trap removes <mobile>/ios, never the real one.
    const box = scriptSandbox('build-ios-sim.sh');
    const result = run(['development', out()], 'http://localhost:3347', {}, box.script);
    fs.rmSync(box.repo, { recursive: true, force: true });
    expect(fs.existsSync(mark)).toBe(true);
    expect(result.status).not.toBe(0);
  });
});

describe('build-ios-sim.sh: mobile/ios goes away when the script ends (B1)', () => {
  let box;
  let native;
  beforeEach(() => {
    box = scriptSandbox('build-ios-sim.sh');
    native = path.join(box.mobile, 'ios');
  });
  afterEach(() => fs.rmSync(box.repo, { recursive: true, force: true }));

  it('when prebuild fails', () => {
    fs.writeFileSync(path.join(stubs, 'npx'), '#!/bin/sh\nmkdir -p ios\nexit 99\n', { mode: 0o755 });
    const result = run(['development', out()], 'http://localhost:3347', {}, box.script);
    expect(result.status).toBe(99);
    expect(fs.existsSync(native)).toBe(false);
  });

  it('when pod install fails after prebuild', () => {
    fs.writeFileSync(path.join(stubs, 'npx'), '#!/bin/sh\nmkdir -p ios\nexit 0\n', { mode: 0o755 });
    fs.writeFileSync(path.join(stubs, 'pod'), '#!/bin/sh\nexit 3\n', { mode: 0o755 });
    const result = run(['development', out()], 'http://localhost:3347', {}, box.script);
    expect(result.status).toBe(3);
    expect(fs.existsSync(native)).toBe(false);
  });

  it('puts package.json back when prebuild rewrote it, even when prebuild fails', () => {
    const before = fs.readFileSync(path.join(box.mobile, 'package.json'), 'utf8');
    fs.writeFileSync(path.join(stubs, 'npx'), '#!/bin/sh\nmkdir -p ios\necho changed > package.json\nexit 99\n', { mode: 0o755 });
    const result = run(['development', out()], 'http://localhost:3347', {}, box.script);
    expect(result.status).toBe(99);
    expect(fs.readFileSync(path.join(box.mobile, 'package.json'), 'utf8')).toBe(before);
    expect(fs.existsSync(native)).toBe(false);
  });
});

describe('build-ios-sim.sh --verify', () => {
  const RELEASE = { CFBundleExecutable: 'HanLo', CFBundleIdentifier: 'vn.hanlo.app', CFBundleDisplayName: 'Hán Lộ', NSAppTransportSecurity: { NSAllowsArbitraryLoads: false }, NSMicrophoneUsageDescription: 'Hán Lộ dùng micro.' };
  // `otool -l` of the executable: lists the __entitlements section only when the app was signed to run locally.
  const fakeApp = (plist = RELEASE, appVariant = 'release', entitled = true) => {
    const app = path.join(stubs, 'HnL.app');
    fs.mkdirSync(path.join(app, 'EXConstants.bundle'), { recursive: true });
    fs.writeFileSync(path.join(app, 'Info.plist'), JSON.stringify(plist));
    fs.writeFileSync(path.join(app, 'EXConstants.bundle/app.config'), JSON.stringify({ extra: { appVariant } }));
    fs.writeFileSync(path.join(stubs, 'plutil'), '#!/bin/sh\n# -convert json -o - <file>\ncat "$5"\n', { mode: 0o755 });
    fs.writeFileSync(path.join(stubs, 'otool'), `#!/bin/sh\necho 'Load command 1'\n${entitled ? "echo '  sectname __entitlements'\n" : ''}`, { mode: 0o755 });
    return app;
  };
  const verify = (variant, app) => run(['--verify', variant, app], undefined);

  it('passes a release app that is what it should be', () => {
    const result = verify('release', fakeApp());
    expect(result.stdout).toMatch(/verified release/);
    expect(result.status).toBe(0);
  });

  it('passes a development app with local networking', () => {
    const dev = { ...RELEASE, CFBundleIdentifier: 'vn.hanlo.app.dev', CFBundleDisplayName: 'Hán Lộ Dev', NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true } };
    const result = verify('development', fakeApp(dev, 'development'));
    expect(result.stdout).toMatch(/verified development/);
    expect(result.status).toBe(0);
  });

  it.each([
    ['the bundle id of the other variant', { ...RELEASE, CFBundleIdentifier: 'vn.hanlo.app.dev' }, 'release', /FAIL bundle id/],
    ['another display name', { ...RELEASE, CFBundleDisplayName: 'Hán Lộ Dev' }, 'release', /FAIL display name/],
    ['local networking in a release app', { ...RELEASE, NSAppTransportSecurity: { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true } }, 'release', /FAIL NSAppTransportSecurity/],
    ['arbitrary loads', { ...RELEASE, NSAppTransportSecurity: { NSAllowsArbitraryLoads: true } }, 'release', /FAIL NSAppTransportSecurity/],
    ['no microphone sentence', { ...RELEASE, NSMicrophoneUsageDescription: undefined }, 'release', /FAIL NSMicrophoneUsageDescription/],
    ['the development variant in its bundle', RELEASE, 'development', /FAIL bundle variant/],
    ['no entitlements (built unsigned: SecureStore fails at start)', RELEASE, 'release', /FAIL entitlements/, false],
  ])('fails a release app with %s', (_name, plist, embedded, message, entitled = true) => {
    const result = verify('release', fakeApp(plist, embedded, entitled));
    expect(result.stdout).toMatch(message);
    expect(result.status).toBe(1);
  });
});

/**
 * Review of B6 (TL 09/12/2026): an app built with CODE_SIGNING_ALLOWED=NO has no keychain entitlement, so SecureStore
 * fails at start on the Simulator. The script signs ad hoc for running locally (identity "-", no certificate, no
 * Apple account). Stubs: `npx` writes ios/ with a workspace, `pod` succeeds, `xcodebuild` records its arguments.
 */
describe('build-ios-sim.sh: xcodebuild signs ad hoc for the Simulator', () => {
  let box;
  beforeEach(() => {
    box = scriptSandbox('build-ios-sim.sh');
  });
  afterEach(() => fs.rmSync(box.repo, { recursive: true, force: true }));

  it('passes CODE_SIGN_IDENTITY=- and never CODE_SIGNING_ALLOWED=NO', () => {
    const argsFile = path.join(stubs, 'xcodebuild-args');
    fs.writeFileSync(path.join(stubs, 'npx'), '#!/bin/sh\nmkdir -p ios/HanLoDev.xcworkspace\nexit 0\n', { mode: 0o755 });
    fs.writeFileSync(path.join(stubs, 'pod'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    fs.writeFileSync(path.join(stubs, 'xcodebuild'), `#!/bin/sh\nprintf '%s\\n' "$@" > "${argsFile}"\nexit 7\n`, { mode: 0o755 });
    const result = run(['development', out()], 'http://localhost:3347', {}, box.script);
    expect(result.status).toBe(7);
    const args = fs.readFileSync(argsFile, 'utf8').split('\n');
    expect(args).toEqual(expect.arrayContaining(['-sdk', 'iphonesimulator', '-configuration', 'Release', 'CODE_SIGN_IDENTITY=-']));
    expect(args).not.toContain('CODE_SIGNING_ALLOWED=NO');
    expect(fs.existsSync(path.join(box.mobile, 'ios'))).toBe(false);
  });
});
