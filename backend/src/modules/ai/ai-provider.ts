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

export class AiProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}
