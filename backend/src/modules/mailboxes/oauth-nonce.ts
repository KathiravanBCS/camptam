import { createHash } from 'node:crypto';

/**
 * The OpenID nonce for one sign-in, derived from its PKCE verifier. The verifier is stored encrypted and never
 * leaves the server, so the callback can rebuild the nonce and MSAL can check it against the id token, while the
 * nonce in the browser URL reveals nothing about the verifier.
 */
export function nonceForVerifier(verifier: string): string {
  return createHash('sha256')
    .update(`camptam-oauth-nonce:${verifier}`)
    .digest('base64url');
}
