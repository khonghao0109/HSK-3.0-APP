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

describe('R19 mobile security gate', () => {
  let release;
  beforeAll(() => {
    release = introspect({});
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

  it('blocks AD_ID and requests no Android or Face ID permission', () => {
    expect(release.android.blockedPermissions).toContain('com.google.android.gms.permission.AD_ID');
    expect(release.android.permissions).toEqual([]);
    expect(release.ios.infoPlist).not.toHaveProperty('NSFaceIDUsageDescription');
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
