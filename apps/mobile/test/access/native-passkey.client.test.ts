import { describe, expect, it, vi } from 'vitest';
import { NativePasskeyClient } from '../../src/access/native-passkey.client';

vi.mock('react-native-passkey', () => ({
  Passkey: {
    create: vi.fn((request: { challenge: string }) =>
      Promise.resolve({ id: `new-${request.challenge}` }),
    ),
    get: vi.fn((request: { challenge: string }) =>
      Promise.resolve({ id: `old-${request.challenge}` }),
    ),
  },
}));

describe('NativePasskeyClient', () => {
  it('creates a passkey from the API options', async () => {
    await expect(new NativePasskeyClient().create({ challenge: 'c' })).resolves.toEqual({
      id: 'new-c',
    });
  });

  it('signs with a stored passkey', async () => {
    await expect(new NativePasskeyClient().get({ challenge: 's' })).resolves.toEqual({
      id: 'old-s',
    });
  });
});
