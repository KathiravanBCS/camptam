import { ConfidentialClientApplication } from '@azure/msal-node';
import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { microsoftConfig } from './microsoft.config';

export interface MicrosoftTokenResult {
  /** Stable identity claims: the tenant and the account's object id inside it. */
  tenantId: string;
  accountId: string;
  /** Display only: can change, never used to identify anyone. */
  email: string;
  displayName: string | null;
  nonce: string | null;
  audience: string | null;
  grantedScopes: string[];
  /** MSAL's serialized token cache (contains the refresh token). Must be stored encrypted. */
  tokenCache: string;
}

/** The one thing the connect flow needs from Microsoft. The MSAL implementation is below; tests supply a fake. */
export interface MicrosoftIdentityClient {
  buildAuthUrl(input: {
    state: string;
    nonce: string;
    codeChallenge: string;
    scopes: string[];
    loginHint?: string;
  }): Promise<string>;
  exchangeCode(input: {
    code: string;
    codeVerifier: string;
    scopes: string[];
  }): Promise<MicrosoftTokenResult>;
}

export const MICROSOFT_IDENTITY = Symbol('MICROSOFT_IDENTITY');

const reservedScopes = new Set([
  'openid',
  'profile',
  'email',
  'offline_access',
]);

/** Authorization code flow with PKCE through @azure/msal-node (a confidential client: the secret stays here). */
@Injectable()
export class MsalIdentityClient implements MicrosoftIdentityClient {
  constructor(
    @Inject(microsoftConfig.KEY)
    private readonly config: ConfigType<typeof microsoftConfig>,
  ) {}

  private app(): ConfidentialClientApplication {
    return new ConfidentialClientApplication({
      auth: {
        clientId: this.config.clientId,
        clientSecret: this.config.clientSecret,
        authority: `https://login.microsoftonline.com/${this.config.authority}`,
      },
    });
  }

  private requestScopes(scopes: string[]): string[] {
    // MSAL adds openid, profile and offline_access itself; passing them twice is rejected.
    return scopes.filter((scope) => !reservedScopes.has(scope));
  }

  buildAuthUrl(input: {
    state: string;
    nonce: string;
    codeChallenge: string;
    scopes: string[];
    loginHint?: string;
  }): Promise<string> {
    return this.app().getAuthCodeUrl({
      scopes: this.requestScopes(input.scopes),
      redirectUri: this.config.redirectUri,
      state: input.state,
      nonce: input.nonce,
      codeChallenge: input.codeChallenge,
      codeChallengeMethod: 'S256',
      responseMode: 'query',
      loginHint: input.loginHint,
    });
  }

  async exchangeCode(input: {
    code: string;
    codeVerifier: string;
    scopes: string[];
  }): Promise<MicrosoftTokenResult> {
    const app = this.app();
    const result = await app.acquireTokenByCode({
      code: input.code,
      codeVerifier: input.codeVerifier,
      redirectUri: this.config.redirectUri,
      scopes: this.requestScopes(input.scopes),
    });
    const claims = (result.idTokenClaims ?? {}) as Record<string, unknown>;
    const text = (value: unknown) =>
      typeof value === 'string' && value !== '' ? value : null;

    return {
      tenantId: text(claims.tid) ?? result.tenantId ?? '',
      accountId: text(claims.oid) ?? '',
      email:
        text(claims.email) ??
        text(claims.preferred_username) ??
        result.account?.username ??
        '',
      displayName: text(claims.name),
      nonce: text(claims.nonce),
      audience: text(claims.aud),
      grantedScopes: result.scopes,
      tokenCache: app.getTokenCache().serialize(),
    };
  }
}
