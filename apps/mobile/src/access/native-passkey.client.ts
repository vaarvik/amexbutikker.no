import type { PasskeyCredential, PasskeyOptions } from '@amexbutikker/contracts';
import { Passkey } from 'react-native-passkey';
import type { PasskeyCreateRequest, PasskeyGetRequest } from 'react-native-passkey';
import type { PasskeyPrompt } from './access.ports';

/**
 * iOS passkeys through react-native-passkey (AuthenticationServices). The phone uses the site's
 * passkeys because the app lists `webcredentials:<host>` and the site's
 * apple-app-site-association lists the app. The API built the options; it checks the result.
 */
export class NativePasskeyClient implements PasskeyPrompt {
  public async create(options: PasskeyOptions): Promise<PasskeyCredential> {
    return { ...(await Passkey.create(options as unknown as PasskeyCreateRequest)) };
  }

  public async get(options: PasskeyOptions): Promise<PasskeyCredential> {
    return { ...(await Passkey.get(options as unknown as PasskeyGetRequest)) };
  }
}
