import * as SecureStore from 'expo-secure-store';

import type { TokenStorage } from './session';

// https://docs.expo.dev/versions/v58.0.0/sdk/securestore/ — WHEN_UNLOCKED_THIS_DEVICE_ONLY:
// readable only while unlocked and not migrated to a new device from a backup.
const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};

export const secureTokenStorage: TokenStorage = {
  getItem: (key) => SecureStore.getItemAsync(key, options),
  setItem: (key, value) => SecureStore.setItemAsync(key, value, options),
  deleteItem: (key) => SecureStore.deleteItemAsync(key, options),
};
