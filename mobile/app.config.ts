import type { ConfigContext, ExpoConfig } from 'expo/config';
import { withAndroidManifest, withGradleProperties } from 'expo/config-plugins';

/**
 * R19 (docs/PLAN.md 5.1): HTTPS only outside dev builds. Expo's iOS template ships
 * `NSAllowsArbitraryLoads: true` with a localhost exception; it is replaced here.
 * Only a development build (`APP_VARIANT=development`, M7.7d) may reach a LAN or
 * loopback backend, through `NSAllowsLocalNetworking` on iOS and `usesCleartextTraffic`
 * on Android. Release manifests have no `usesCleartextTraffic`; app.json blocks the
 * AD_ID permission.
 *
 * Two variants (Q410), as https://docs.expo.dev/tutorial/eas/multiple-app-variants/. Every
 * `APP_VARIANT` other than `development` is the release build. The variant is embedded in
 * `extra.appVariant` for `src/config.ts`, so the bundle and the manifest cannot disagree.
 */
export const isDevelopmentBuild = process.env.APP_VARIANT === 'development';

const VARIANT = isDevelopmentBuild
  ? { appVariant: 'development', package: 'vn.hanlo.app.dev', name: 'Hán Lộ Dev' } // PO 09/12/2026: the name of the test APK
  : { appVariant: 'release', package: 'vn.hanlo.app', name: 'Hán Lộ' };

/**
 * `android:usesCleartextTraffic="true"` on the application of the development variant only.
 * Local config plugin as https://docs.expo.dev/config-plugins/plugins/ (withAndroidManifest).
 */
function withDevelopmentCleartext(config: ExpoConfig): ExpoConfig {
  if (!isDevelopmentBuild) return config;
  return withAndroidManifest(config, (mod) => {
    const application = mod.modResults.manifest.application?.[0];
    if (application) application.$['android:usesCleartextTraffic'] = 'true';
    return mod;
  });
}

/**
 * expo-camera's ML Kit document scanner (Google Play services) is on unless this Gradle property says otherwise; its config
 * plugin only offers the barcode switch. The app never scans documents (M7.5b). Read by expo-camera's android/build.gradle,
 * which only applies when it is built from source (`expo.autolinking.android.buildFromSource` in package.json).
 */
function withoutDocumentScanner(config: ExpoConfig): ExpoConfig {
  return withGradleProperties(config, (mod) => {
    const key = 'expo.camera.document-scanner-enabled';
    mod.modResults = mod.modResults.filter((entry) => !(entry.type === 'property' && entry.key === key));
    mod.modResults.push({ type: 'property', key, value: 'false' });
    return mod;
  });
}

export default ({ config }: ConfigContext): ExpoConfig =>
  withoutDocumentScanner(withDevelopmentCleartext({
    ...config,
    name: VARIANT.name,
    slug: config.slug ?? 'hsk-mobile',
    android: { ...config.android, package: VARIANT.package },
    ios: {
      ...config.ios,
      // As Android (TL, M7.7d Pha B): one identifier per variant, so both install side by side on a Simulator.
      bundleIdentifier: VARIANT.package,
      infoPlist: {
        ...config.ios?.infoPlist,
        NSAppTransportSecurity: isDevelopmentBuild
          ? { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true }
          : { NSAllowsArbitraryLoads: false },
      },
    },
    extra: { ...config.extra, appVariant: VARIANT.appVariant },
  }));
