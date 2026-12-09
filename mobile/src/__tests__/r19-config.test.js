/**
 * R19 gate (docs/PLAN.md 5.1) on the resolved app config and the source tree.
 * Plain JS: it needs Node's fs/child_process, which the app's TS types do not include.
 */
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');

function introspect(env) {
  const output = execFileSync(
    path.join(root, 'node_modules/.bin/expo'),
    ['config', '--json', '--type', 'introspect'],
    { cwd: root, env: { ...process.env, APP_VARIANT: '', ...env }, encoding: 'utf8' },
  );
  return JSON.parse(output);
}

function sourceFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : sourceFiles(full);
    return /\.(ts|tsx|js)$/.test(entry.name) ? [full] : [];
  });
}

/** Already in the app manifest Expo's template generates (`expo config --type introspect`). */
const TEMPLATE_PERMISSIONS = [
  'android.permission.INTERNET',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.VIBRATE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
];

/** Nói records on the phone (Q385): the only permissions this app may add to the template. */
const AUDIO_PERMISSIONS = ['android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.RECORD_AUDIO'];

/** `uses-permission` of every installed package's Android library manifest (merged in by a native build). */
function libraryPermissions(modules) {
  return fs.readdirSync(modules, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory() || entry.name.startsWith('.')) return [];
    const dir = path.join(modules, entry.name);
    if (entry.name.startsWith('@')) return libraryPermissions(dir);
    const manifest = path.join(dir, 'android/src/main/AndroidManifest.xml');
    const own = fs.existsSync(manifest)
      ? [...fs.readFileSync(manifest, 'utf8').matchAll(/<uses-permission[^>]*?android:name="([^"]+)"/g)].map((match) => match[1])
      : [];
    const nested = path.join(dir, 'node_modules');
    return fs.existsSync(nested) ? [...own, ...libraryPermissions(nested)] : own;
  });
}

describe('R19 mobile security gate', () => {
  let release;
  beforeAll(() => {
    release = introspect({});
  }, 120000);

  it('names the two variants apart (Q410): application id, name and the variant embedded for the bundle', () => {
    const dev = introspect({ APP_VARIANT: 'development' });
    expect([release.android.package, release.name, release.extra.appVariant]).toEqual(['vn.hanlo.app', 'Hán Lộ', 'release']);
    expect([dev.android.package, dev.name, dev.extra.appVariant]).toEqual(['vn.hanlo.app.dev', 'Hán Lộ Dev', 'development']);
    // iOS as Android (M7.7d Pha B, TL): one identifier per variant.
    expect([release.ios.bundleIdentifier, dev.ios.bundleIdentifier]).toEqual(['vn.hanlo.app', 'vn.hanlo.app.dev']);
    // Any other value is the release build.
    expect(introspect({ APP_VARIANT: 'staging' }).android.package).toBe('vn.hanlo.app');
  }, 120000);

  it('only the development variant allows cleartext in the Android manifest', () => {
    const cleartext = (config) => config._internal.modResults.android.manifest.manifest.application[0].$['android:usesCleartextTraffic'];
    expect(cleartext(release)).toBeUndefined();
    expect(cleartext(introspect({ APP_VARIANT: 'development' }))).toBe('true');
  }, 120000);

  it('allows no cleartext traffic in a non-dev build', () => {
    const ats = release.ios.infoPlist.NSAppTransportSecurity;
    expect(ats).toEqual({ NSAllowsArbitraryLoads: false });
    const text = JSON.stringify(release);
    expect(text).not.toMatch(/usesCleartextTraffic|NSExceptionAllowsInsecureHTTPLoads/);
    expect(text).not.toMatch(/"NSAllowsArbitraryLoads":true/);
  });

  it('only a development build may reach a local network backend', () => {
    const dev = introspect({ APP_VARIANT: 'development' });
    expect(dev.ios.infoPlist.NSAppTransportSecurity).toEqual({
      NSAllowsArbitraryLoads: false,
      NSAllowsLocalNetworking: true,
    });
  }, 120000);

  // The exceptions: the two audio permissions (README, "Gate bảo mật R19").
  // Not checked: manifests of Maven artifacts that only a Gradle build resolves (no merged manifest here).
  it('adds no Android permission beyond the Expo template except RECORD_AUDIO and MODIFY_AUDIO_SETTINGS', () => {
    const app = release._internal.modResults.android.manifest.manifest['uses-permission']
      .filter((permission) => permission.$['tools:node'] !== 'remove')
      .map((permission) => permission.$['android:name']);
    // Of the template, only INTERNET is left: the rest is blocked (M7.7d, `BLOCKED` below).
    expect(app.sort()).toEqual(['android.permission.INTERNET', ...AUDIO_PERMISSIONS].sort());
    const added = libraryPermissions(path.join(root, 'node_modules')).filter((name) => !TEMPLATE_PERMISSIONS.includes(name));
    expect([...new Set(added)]).toEqual(['android.permission.MODIFY_AUDIO_SETTINGS']);
  });

  // M7.7d Pha A, read on the APK (aapt2) and the Gradle manifest merger report; README "Build APK Android".
  // Template and libraries add these, and nothing in the app uses them, so they are taken out of the merged manifest.
  const BLOCKED = [
    'android.permission.READ_EXTERNAL_STORAGE', // template + expo-file-system: the app writes in its cache only
    'android.permission.SYSTEM_ALERT_WINDOW', // template: the dev menu overlay
    'android.permission.USE_BIOMETRIC', // androidx.biometric via expo-secure-store: no requireAuthentication
    'android.permission.USE_FINGERPRINT', // as above
    'android.permission.VIBRATE', // template: the app never vibrates
    'android.permission.WAKE_LOCK', // media3 via expo-audio: no wake mode is set, nothing plays in the background
    'android.permission.WRITE_EXTERNAL_STORAGE', // template + expo-file-system
    'com.google.android.gms.permission.AD_ID',
  ];

  it('takes out every permission the app does not use (APK of M7.7d)', () => {
    expect([...release.android.blockedPermissions].sort()).toEqual([...BLOCKED].sort());
    const kept = release._internal.modResults.android.manifest.manifest['uses-permission']
      .filter((permission) => permission.$['tools:node'] !== 'remove')
      .map((permission) => permission.$['android:name']);
    expect(kept.sort()).toEqual(['android.permission.INTERNET', ...AUDIO_PERMISSIONS].sort());
  });

  it('blocks AD_ID, and the app config requests nothing else on Android and no Face ID permission', () => {
    expect(release.android.blockedPermissions).toContain('com.google.android.gms.permission.AD_ID');
    // expo-file-system asks for INTERNET and the two storage permissions; Expo drops the blocked ones from the list.
    expect([...release.android.permissions].sort()).toEqual(['android.permission.INTERNET', ...AUDIO_PERMISSIONS].sort());
    expect(release.ios.infoPlist).not.toHaveProperty('NSFaceIDUsageDescription');
  });

  it('Android says why with the very sentence iOS shows (Q412)', () => {
    const source = fs.readFileSync(path.join(root, 'src/audio/practice-recorder.ts'), 'utf8');
    const why = /export const MIC_WHY = '([^']+)';/.exec(source)?.[1];
    expect(why).toBe(release.ios.infoPlist.NSMicrophoneUsageDescription);
  });

  it('says in Vietnamese why iOS is asked for the mic, and records or plays nothing in the background', () => {
    expect(release.ios.infoPlist.NSMicrophoneUsageDescription).toBe(
      'Hán Lộ dùng micro để bạn ghi lại giọng đọc rồi nghe lại ngay trên máy. Bản ghi không được gửi đi.',
    );
    expect(Object.keys(release.ios.infoPlist).filter((key) => /UsageDescription$/.test(key))).toEqual(['NSMicrophoneUsageDescription']);
    expect(release.ios.infoPlist).not.toHaveProperty('UIBackgroundModes');
    const application = release._internal.modResults.android.manifest.manifest.application[0];
    expect(application.service ?? []).toEqual([]);
  });

  it('ships no analytics or session-replay SDK and no secret env var', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps.filter((d) => /analytics|segment|amplitude|mixpanel|sentry|firebase|replay|logrocket|datadog|posthog/i.test(d))).toEqual([]);
    const env = sourceFiles(path.join(root, 'src'))
      .flatMap((file) => fs.readFileSync(file, 'utf8').match(/process\.env\.[A-Z_]+/g) ?? []);
    expect([...new Set(env)]).toEqual(['process.env.EXPO_PUBLIC_API_BASE_URL']);
  });

  it('has no console logging anywhere in the app source', () => {
    const offenders = sourceFiles(path.join(root, 'src')).filter((file) =>
      /\bconsole\.\w+\s*\(/.test(fs.readFileSync(file, 'utf8')),
    );
    expect(offenders).toEqual([]);
  });
});
