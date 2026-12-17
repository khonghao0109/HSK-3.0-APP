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

/** Nói records on the phone (Q385); camera lookup takes a photo (Q418, M7.5b): the only permissions this app may add. */
const AUDIO_PERMISSIONS = ['android.permission.MODIFY_AUDIO_SETTINGS', 'android.permission.RECORD_AUDIO'];
const APP_PERMISSIONS = ['android.permission.INTERNET', 'android.permission.CAMERA', ...AUDIO_PERMISSIONS];

/** Why iOS is asked for the camera, as the mic sentence (PO Q441, M7.5b Pha A). */
const CAMERA_WHY = 'Hán Lộ dùng camera để chụp chữ Hán rồi nhận chữ ngay trên máy. Ảnh không được gửi đi.';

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
  it('adds no Android permission beyond the Expo template except the two audio ones, CAMERA and the two of expo-notifications', () => {
    const app = release._internal.modResults.android.manifest.manifest['uses-permission']
      .filter((permission) => permission.$['tools:node'] !== 'remove')
      .map((permission) => permission.$['android:name']);
    // Of the template, only INTERNET is left: the rest is blocked (M7.7d, `BLOCKED` below).
    expect(app.sort()).toEqual([...APP_PERMISSIONS].sort());
    const added = libraryPermissions(path.join(root, 'node_modules')).filter((name) => !TEMPLATE_PERMISSIONS.includes(name));
    // CAMERA: expo-camera and expo-image-picker (Q418, Q421). POST_NOTIFICATIONS and RECEIVE_BOOT_COMPLETED:
    // expo-notifications (Q484, M7.3), to show the study reminders and schedule them again after a reboot.
    expect([...new Set(added)].sort()).toEqual([
      'android.permission.CAMERA',
      'android.permission.MODIFY_AUDIO_SETTINGS',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.RECEIVE_BOOT_COMPLETED',
    ]);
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
    // Q421: photos are picked with the system Photo Picker, which needs no permission; none of these may come back.
    'android.permission.READ_MEDIA_IMAGES',
    'android.permission.READ_MEDIA_VIDEO',
    'android.permission.READ_MEDIA_VISUAL_USER_SELECTED',
    // M7.3, read on the APK: expo-notifications brings ShortcutBadger (launcher badges), Firebase Messaging (push) and
    // the install referrer. Study reminders are local notifications without badges (Q484): none of these is used.
    'android.permission.READ_APP_BADGE',
    'com.anddoes.launcher.permission.UPDATE_COUNT',
    'com.google.android.c2dm.permission.RECEIVE',
    'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
    'com.htc.launcher.permission.READ_SETTINGS',
    'com.htc.launcher.permission.UPDATE_SHORTCUT',
    'com.huawei.android.launcher.permission.CHANGE_BADGE',
    'com.huawei.android.launcher.permission.READ_SETTINGS',
    'com.huawei.android.launcher.permission.WRITE_SETTINGS',
    'com.majeur.launcher.permission.UPDATE_BADGE',
    'com.oppo.launcher.permission.READ_SETTINGS',
    'com.oppo.launcher.permission.WRITE_SETTINGS',
    'com.sec.android.provider.badge.permission.READ',
    'com.sec.android.provider.badge.permission.WRITE',
    'com.sonyericsson.home.permission.BROADCAST_BADGE',
    'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
    'me.everything.badger.permission.BADGE_COUNT_READ',
    'me.everything.badger.permission.BADGE_COUNT_WRITE',
  ];

  it('takes out every permission the app does not use (APK of M7.7d)', () => {
    expect([...release.android.blockedPermissions].sort()).toEqual([...BLOCKED].sort());
    const kept = release._internal.modResults.android.manifest.manifest['uses-permission']
      .filter((permission) => permission.$['tools:node'] !== 'remove')
      .map((permission) => permission.$['android:name']);
    expect(kept.sort()).toEqual([...APP_PERMISSIONS].sort());
  });

  it('blocks AD_ID, and the app config requests nothing else on Android and no Face ID permission', () => {
    expect(release.android.blockedPermissions).toContain('com.google.android.gms.permission.AD_ID');
    // expo-file-system asks for INTERNET and the two storage permissions; Expo drops the blocked ones from the list.
    expect([...release.android.permissions].sort()).toEqual([...APP_PERMISSIONS].sort());
    expect(release.ios.infoPlist).not.toHaveProperty('NSFaceIDUsageDescription');
  });

  it('Android says why it wants the camera with the very sentence iOS shows (Q441, M7.5b Pha B1)', () => {
    const source = fs.readFileSync(path.join(root, 'src/ocr/ocr-model.ts'), 'utf8');
    const why = /export const CAMERA_WHY = '([^']+)';/.exec(source)?.[1];
    expect(why).toBe(release.ios.infoPlist.NSCameraUsageDescription);
  });

  it('Android says why with the very sentence iOS shows (Q412)', () => {
    const source = fs.readFileSync(path.join(root, 'src/audio/practice-recorder.ts'), 'utf8');
    const why = /export const MIC_WHY = '([^']+)';/.exec(source)?.[1];
    expect(why).toBe(release.ios.infoPlist.NSMicrophoneUsageDescription);
  });

  it('says in Vietnamese why iOS is asked for the mic, and records or plays nothing in the background', () => {
    expect(release.ios.infoPlist.NSMicrophoneUsageDescription).toBe(
      'Hán Lộ dùng micro để bạn ghi lại giọng đọc và nghe lại trên máy. Bản ghi chỉ được gửi đi để chấm thanh điệu khi bạn bấm Chấm và đã đồng ý.',
    );
    // Camera lookup (M7.5b): the camera only. Photos are picked with PHPicker, which asks iOS for nothing (Q421).
    expect(Object.keys(release.ios.infoPlist).filter((key) => /UsageDescription$/.test(key)).sort()).toEqual([
      'NSCameraUsageDescription',
      'NSMicrophoneUsageDescription',
    ]);
    expect(release.ios.infoPlist.NSCameraUsageDescription).toBe(CAMERA_WHY);
    expect(release.ios.infoPlist).not.toHaveProperty('UIBackgroundModes');
    const application = release._internal.modResults.android.manifest.manifest.application[0];
    expect(application.service ?? []).toEqual([]);
  });

  it('gives the development variant the very permissions of the release (M7.5b: camera and photo picker)', () => {
    const dev = introspect({ APP_VARIANT: 'development' });
    const usage = (config) => Object.fromEntries(Object.entries(config.ios.infoPlist).filter(([key]) => /UsageDescription$/.test(key)));
    expect(usage(dev)).toEqual(usage(release));
    expect([...dev.android.permissions].sort()).toEqual([...release.android.permissions].sort());
    expect([...dev.android.blockedPermissions].sort()).toEqual([...release.android.blockedPermissions].sort());
  }, 120000);

  it('builds expo-camera from source with its ML Kit barcode and document scanners off (M7.5b: about 20 MB of APK)', () => {
    // The published expo-camera AAR declares both scanners as runtime dependencies, whatever the Gradle properties say.
    const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
    expect(pkg.expo.autolinking.android.buildFromSource).toEqual(['expo-camera']);
    const properties = Object.fromEntries(
      release._internal.modResults.android.gradleProperties.filter((entry) => entry.type === 'property').map((entry) => [entry.key, entry.value]),
    );
    expect(properties['expo.camera.barcode-scanner-enabled']).toBe('false');
    expect(properties['expo.camera.document-scanner-enabled']).toBe('false');
  });

  it('keeps the handwriting measuring screen out of the release too (M7.5a Pha 5)', () => {
    const bench = fs.readFileSync(path.join(root, 'src/app/dev-handwriting.tsx'), 'utf8');
    expect(bench).toMatch(/export default function DevHandwritingBench\(\) \{\n  if \(!isDevelopmentVariant\(\)\) return <Redirect href="\/" \/>;\n  return <Bench \/>;\n\}/);
  });

  it('keeps the handwriting sample screen out of the release too (Q512)', () => {
    const collector = fs.readFileSync(path.join(root, 'src/app/dev-handwriting-samples.tsx'), 'utf8');
    expect(collector).toMatch(/export default function DevHandwritingSamples\(\) \{\n  if \(!isDevelopmentVariant\(\)\) return <Redirect href="\/" \/>;\n  return <Collector \/>;\n\}/);
  });

  it('keeps the OCR measuring screen out of the release: the route sends it home unless the build is the development variant', () => {
    // Rendered in dev-ocr-bench.test.tsx; here, the guard and the variant test it relies on, as source.
    const bench = fs.readFileSync(path.join(root, 'src/app/dev-ocr.tsx'), 'utf8');
    expect(bench).toMatch(/export default function DevOcrBench\(\) \{\n  if \(!isDevelopmentVariant\(\)\) return <Redirect href="\/" \/>;\n  return <Bench \/>;\n\}/);
    const config = fs.readFileSync(path.join(root, 'src/config.ts'), 'utf8');
    expect(config).toContain("return Constants.expoConfig?.extra?.appVariant === 'development';");
    expect(release.extra.appVariant).toBe('release');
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
