import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * R19 (docs/PLAN.md 5.1): HTTPS only outside dev builds. Expo's iOS template ships
 * `NSAllowsArbitraryLoads: true` with a localhost exception; it is replaced here.
 * Only a development build (`APP_VARIANT=development`, M7.7d) may reach a LAN or
 * loopback backend, through `NSAllowsLocalNetworking`. Android release manifests have
 * no `usesCleartextTraffic`; app.json blocks the AD_ID permission.
 */
export const isDevelopmentBuild = process.env.APP_VARIANT === 'development';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: config.name ?? 'Hán Lộ',
  slug: config.slug ?? 'hsk-mobile',
  ios: {
    ...config.ios,
    infoPlist: {
      ...config.ios?.infoPlist,
      NSAppTransportSecurity: isDevelopmentBuild
        ? { NSAllowsArbitraryLoads: false, NSAllowsLocalNetworking: true }
        : { NSAllowsArbitraryLoads: false },
    },
  },
});
