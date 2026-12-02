import * as SecureStore from 'expo-secure-store';

import { secureTokenStorage } from '../auth/secure-token-storage';

jest.mock('expo-secure-store', () => ({
  WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only-constant',
  getItemAsync: jest.fn(async () => 'stored'),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));

describe('secureTokenStorage', () => {
  it('keeps entries on this device only, never migrated to a backup restore', async () => {
    const options = { keychainAccessible: 'device-only-constant' };

    await secureTokenStorage.setItem('k', 'v');
    await expect(secureTokenStorage.getItem('k')).resolves.toBe('stored');
    await secureTokenStorage.deleteItem('k');

    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('k', 'v', options);
    expect(SecureStore.getItemAsync).toHaveBeenCalledWith('k', options);
    expect(SecureStore.deleteItemAsync).toHaveBeenCalledWith('k', options);
  });
});
