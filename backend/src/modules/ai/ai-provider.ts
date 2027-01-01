export const AI_PROVIDER = Symbol('AI_PROVIDER');
export const AI_FETCH = Symbol('AI_FETCH');

export interface AiJsonRequest {
  system: string;
  user: string;
  maxOutputTokens: number;
}

export interface AiJsonResult {
  text: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
}

/** What the mail features need from any AI provider. No tools, no browsing: text in, JSON text out. */
export interface AiProvider {
  readonly name: string;
  completeJson(request: AiJsonRequest): Promise<AiJsonResult>;
}

export type AiFailureKind =
  | 'auth'
  | 'model'
  | 'rate_limit'
  | 'unavailable'
  | 'rejected'
  | 'unreachable'
  | 'no_answer';

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly kind: AiFailureKind = 'unavailable',
  ) {
    super(message);
  }
}

export function classifyAiStatus(status: number): AiFailureKind {
  if (status === 401 || status === 403) return 'auth';
  if (status === 404) return 'model';
  if (status === 429) return 'rate_limit';
  if (status >= 500) return 'unavailable';

  return 'rejected';
}
