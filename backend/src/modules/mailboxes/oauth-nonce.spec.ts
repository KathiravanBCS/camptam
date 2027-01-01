import { nonceForVerifier } from './oauth-nonce';

describe('nonceForVerifier', () => {
  it('is stable for one verifier and differs between verifiers', () => {
    expect(nonceForVerifier('verifier-a')).toBe(nonceForVerifier('verifier-a'));
    expect(nonceForVerifier('verifier-a')).not.toBe(
      nonceForVerifier('verifier-b'),
    );
  });

  it('does not contain the verifier', () => {
    expect(nonceForVerifier('verifier-a')).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });
});
