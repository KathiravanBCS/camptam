import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { backoffDelayMs } from '../jobs/job-backoff';
import {
  type MailboxAccess,
  MailboxReauthRequiredError,
} from './mailbox-access.service';

export const graphBaseUrl = 'https://graph.microsoft.com/v1.0';

/** Swappable in tests. */
export const GRAPH_FETCH = Symbol('GRAPH_FETCH');
export type GraphFetch = (url: string, init: RequestInit) => Promise<Response>;
export const GRAPH_SLEEP = Symbol('GRAPH_SLEEP');
export type GraphSleep = (ms: number) => Promise<void>;

/** Microsoft answered with an error we will not retry. `status` is Microsoft's; never forwarded blindly to our caller. */
export class GraphError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly correlationId: string,
    readonly retryAfterMs?: number,
  ) {
    super(message);
  }
}

const maxAttempts = 5;
const maxWaitMs = 60_000;

/** Microsoft's Retry-After: seconds, or an HTTP date. */
export function parseRetryAfter(
  value: string | null,
  now = Date.now(),
): number | undefined {
  if (!value) return undefined;

  const seconds = Number(value);

  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);

  const date = Date.parse(value);

  return Number.isNaN(date) ? undefined : Math.max(0, date - now);
}

export interface GraphRequest {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  /** A path under /v1.0 (starting with /me) or a full https://graph.microsoft.com/v1.0/ address. */
  path: string;
  query?: Record<string, string | number | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
}

/**
 * Talks to Microsoft Graph as one mailbox. Reads are retried (429 with Retry-After, 502, 503, 504) with
 * backoff and jitter, and a 401 refreshes the token once. Writes are NEVER retried here: a send that
 * times out may have been accepted, so the caller must reconcile instead of repeating it.
 */
@Injectable()
export class GraphClient {
  private readonly logger = new Logger(GraphClient.name);

  constructor(
    @Inject(GRAPH_FETCH) private readonly doFetch: GraphFetch,
    @Inject(GRAPH_SLEEP) private readonly sleep: GraphSleep,
  ) {}

  async request<T>(access: MailboxAccess, request: GraphRequest): Promise<T> {
    const response = await this.send(access, request);

    if (response.status === 204) return undefined as T;

    const text = await response.text();

    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Like request, for a raw response (attachments, 202 with no body). */
  async send(access: MailboxAccess, request: GraphRequest): Promise<Response> {
    const method = request.method ?? 'GET';
    const retryable = method === 'GET';
    const correlationId = randomUUID();
    const url = this.buildUrl(request);
    let refreshed = false;
    let forceRefresh = false;

    for (let attempt = 1; ; attempt++) {
      const token = await access.tokenFor(forceRefresh);
      forceRefresh = false;
      let response: Response;

      try {
        response = await this.doFetch(url, {
          method,
          headers: {
            authorization: `Bearer ${token}`,
            accept: 'application/json',
            'client-request-id': correlationId,
            // Ids that stay the same when a message moves between folders.
            prefer: 'IdType="ImmutableId"',
            ...(request.body === undefined
              ? {}
              : { 'content-type': 'application/json' }),
            ...request.headers,
          },
          body:
            request.body === undefined
              ? undefined
              : JSON.stringify(request.body),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (error) {
        if (retryable && attempt < maxAttempts) {
          await this.sleep(backoffDelayMs(attempt));
          continue;
        }

        throw new GraphError(
          0,
          'network_error',
          error instanceof Error ? error.message : 'Could not reach Microsoft',
          correlationId,
        );
      }

      if (response.ok) return response;

      if (response.status === 401 && !refreshed) {
        refreshed = true;
        forceRefresh = true;
        continue;
      }

      if (response.status === 401) throw new MailboxReauthRequiredError();

      const retryAfterMs = parseRetryAfter(response.headers.get('retry-after'));
      const transient = [429, 502, 503, 504].includes(response.status);

      if (transient && retryable && attempt < maxAttempts) {
        const wait = Math.min(
          maxWaitMs,
          retryAfterMs ?? backoffDelayMs(attempt),
        );

        this.logger.warn(
          `Graph ${response.status} (correlation ${correlationId}), waiting ${wait} ms before attempt ${attempt + 1}`,
        );
        await this.sleep(wait);
        continue;
      }

      throw await this.toError(response, correlationId, retryAfterMs);
    }
  }

  private buildUrl(request: GraphRequest): string {
    const base = request.path.startsWith('https://')
      ? request.path
      : `${graphBaseUrl}${request.path}`;

    if (!base.startsWith(`${graphBaseUrl}/`)) {
      throw new Error('Refusing to call an address outside Microsoft Graph');
    }

    const url = new URL(base);

    for (const [name, value] of Object.entries(request.query ?? {})) {
      if (value !== undefined) url.searchParams.set(name, String(value));
    }

    return url.toString();
  }

  private async toError(
    response: Response,
    correlationId: string,
    retryAfterMs: number | undefined,
  ): Promise<GraphError> {
    let code = 'graph_error';
    let message = `Microsoft Graph answered ${response.status}`;

    try {
      const parsed = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      code = parsed.error?.code ?? code;
      message = parsed.error?.message ?? message;
    } catch {
      // not JSON: keep the generic message
    }

    return new GraphError(
      response.status,
      code,
      message,
      correlationId,
      retryAfterMs,
    );
  }
}
