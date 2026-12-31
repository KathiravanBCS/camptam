import { SecretBoxService } from './secret-box.service';

const box = (config: Record<string, unknown>) =>
  new SecretBoxService(config as never);

describe('SecretBoxService key rotation', () => {
  const oldKey = 'o'.repeat(40);
  const newKey = 'n'.repeat(40);

  it('round-trips and names the key in the envelope', () => {
    const current = box({ masterKey: oldKey, keyId: 'k1' });
    const sealed = current.encrypt('secret value');

    expect(sealed.startsWith('v2.k1.')).toBe(true);
    expect(current.decrypt(sealed)).toBe('secret value');
    expect(current.isCurrent(sealed)).toBe(true);
  });

  it('still reads values written with an old key after rotation, and reports them as not current', () => {
    const before = box({ masterKey: oldKey, keyId: 'k1' }).encrypt('keep me');
    const after = box({
      masterKey: newKey,
      keyId: 'k2',
      previousKeys: [{ id: 'k1', secret: oldKey }],
    });

    expect(after.decrypt(before)).toBe('keep me');
    expect(after.isCurrent(before)).toBe(false);
    expect(after.isCurrent(after.encrypt('x'))).toBe(true);
  });

  it('cannot read a value once its key is retired', () => {
    const before = box({ masterKey: oldKey, keyId: 'k1' }).encrypt('gone');
    const retired = box({ masterKey: newKey, keyId: 'k2' });

    expect(() => retired.decrypt(before)).toThrow(
      'Unreadable stored credentials',
    );
  });

  it('reads the older v1 format that Brevo credentials were stored in', () => {
    const { createCipheriv, hkdfSync, randomBytes } =
      jest.requireActual<typeof import('node:crypto')>('node:crypto');
    const key = Buffer.from(
      hkdfSync('sha256', oldKey, 'camptam', 'credentials-encryption', 32),
    );
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key, iv);
    const data = Buffer.concat([
      cipher.update('legacy', 'utf8'),
      cipher.final(),
    ]);
    const v1 = [
      'v1',
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      data.toString('base64url'),
    ].join('.');

    expect(box({ masterKey: oldKey }).decrypt(v1)).toBe('legacy');
  });
});
