import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { emailConfig } from './email.config';

const LEGACY_VERSION = 'v1';
const VERSION = 'v2';
const LEGACY_KEY_ID = 'k1';

/**
 * Everything secret in the email module: AES-256-GCM encryption of provider credentials and HMAC
 * signing of unsubscribe links. Separate keys are derived from the master secrets.
 *
 * Rotation: set CREDENTIALS_ENCRYPTION_KEY to the new secret, give it a new CREDENTIALS_ENCRYPTION_KEY_ID,
 * and list the old ones in CREDENTIALS_ENCRYPTION_KEYS_PREVIOUS (`id:secret,id:secret`). New data is
 * encrypted with the current key, old data stays readable, and `isCurrent()` tells a job what to re-encrypt.
 */
@Injectable()
export class SecretBoxService {
  readonly keyId: string;
  private readonly encryptionKeys = new Map<string, Buffer>();
  private readonly signingKey: Buffer;

  constructor(@Inject(emailConfig.KEY) config: ConfigType<typeof emailConfig>) {
    const derive = (master: string, info: string) =>
      Buffer.from(hkdfSync('sha256', master, 'camptam', info, 32));

    this.keyId = config.keyId ?? LEGACY_KEY_ID;
    this.encryptionKeys.set(
      this.keyId,
      derive(config.masterKey, 'credentials-encryption'),
    );

    for (const previous of config.previousKeys ?? []) {
      this.encryptionKeys.set(
        previous.id,
        derive(previous.secret, 'credentials-encryption'),
      );
    }

    this.signingKey = derive(config.masterKey, 'link-signing');
  }

  /** `v2.<keyId>.<iv>.<tag>.<ciphertext>` (base64url). A new random IV every time. */
  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.keyFor(this.keyId), iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);

    return [
      VERSION,
      this.keyId,
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      data.toString('base64url'),
    ].join('.');
  }

  /** Reads both the current format and the older `v1.<iv>.<tag>.<ciphertext>` (tried against every known key). */
  decrypt(envelope: string): string {
    const parts = envelope.split('.');

    if (parts[0] === VERSION && parts.length === 5) {
      const [, keyId, iv, tag, data] = parts;

      return this.open(this.keyFor(keyId), iv, tag, data);
    }

    if (parts[0] === LEGACY_VERSION && parts.length === 4) {
      const [, iv, tag, data] = parts;

      for (const key of this.encryptionKeys.values()) {
        try {
          return this.open(key, iv, tag, data);
        } catch {
          // wrong key: try the next one
        }
      }
    }

    throw new Error('Unreadable stored credentials');
  }

  /** True when `envelope` was written with the current key and format (nothing to re-encrypt). */
  isCurrent(envelope: string): boolean {
    const [version, keyId] = envelope.split('.');

    return version === VERSION && keyId === this.keyId;
  }

  private keyFor(keyId: string): Buffer {
    const key = this.encryptionKeys.get(keyId);

    if (!key) throw new Error('Unreadable stored credentials');

    return key;
  }

  private open(key: Buffer, iv: string, tag: string, data: string): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));

    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
  }

  /** A signed, URL-safe token carrying `payload`. */
  signToken(payload: object): string {
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');

    return `${body}.${this.mac(body)}`;
  }

  /** The payload of a token made by signToken(), or null if it was changed or is malformed. */
  verifyToken<T>(token: string): T | null {
    const [body, signature, extra] = token.split('.');

    if (!body || !signature || extra !== undefined) return null;
    if (!this.safeEqual(signature, this.mac(body))) return null;

    try {
      return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
    } catch {
      return null;
    }
  }

  /** Compares two secrets without leaking where they differ. */
  safeEqual(a: string, b: string): boolean {
    const left = createHmac('sha256', this.signingKey).update(a).digest();
    const right = createHmac('sha256', this.signingKey).update(b).digest();

    return timingSafeEqual(left, right);
  }

  randomSecret(bytes = 32): string {
    return randomBytes(bytes).toString('base64url');
  }

  private mac(body: string): string {
    return createHmac('sha256', this.signingKey)
      .update(body)
      .digest('base64url');
  }
}
