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

const VERSION = 'v1';

/**
 * Everything secret in the email module: AES-256-GCM encryption of provider credentials and HMAC
 * signing of unsubscribe links. Two separate keys are derived from one master secret.
 */
@Injectable()
export class SecretBoxService {
  private readonly encryptionKey: Buffer;
  private readonly signingKey: Buffer;

  constructor(@Inject(emailConfig.KEY) config: ConfigType<typeof emailConfig>) {
    const derive = (info: string) =>
      Buffer.from(hkdfSync('sha256', config.masterKey, 'camptam', info, 32));

    this.encryptionKey = derive('credentials-encryption');
    this.signingKey = derive('link-signing');
  }

  /** `v1.<iv>.<tag>.<ciphertext>` (base64url). A new random IV every time. */
  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const data = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);

    return [
      VERSION,
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      data.toString('base64url'),
    ].join('.');
  }

  decrypt(envelope: string): string {
    const [version, iv, tag, data] = envelope.split('.');

    if (version !== VERSION || !iv || !tag || !data) {
      throw new Error('Unreadable stored credentials');
    }

    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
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
