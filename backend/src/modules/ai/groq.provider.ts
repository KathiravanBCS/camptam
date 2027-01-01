import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { aiConfig } from './ai.config';
import {
  AI_FETCH,
  AiProviderError,
  classifyAiStatus,
  type AiJsonRequest,
  type AiJsonResult,
  type AiProvider,
} from './ai-provider';

interface ChatResponse {
  model?: string;
  choices?: Array<{ message?: { content?: string } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

@Injectable()
export class GroqProvider implements AiProvider {
  readonly name = 'groq';
  private readonly logger = new Logger(GroqProvider.name);

  constructor(
    @Inject(aiConfig.KEY) private readonly config: ConfigType<typeof aiConfig>,
    @Inject(AI_FETCH)
    private readonly doFetch: (
      url: string,
      init: RequestInit,
    ) => Promise<Response>,
  ) {}

  async completeJson(request: AiJsonRequest): Promise<AiJsonResult> {
    let response: Response;

    try {
      response = await this.doFetch(
        `${this.config.endpoint}/chat/completions`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${this.config.apiKey}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: this.config.model,
            temperature: 0.2,
            max_tokens: request.maxOutputTokens,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: request.system },
              { role: 'user', content: request.user },
            ],
          }),
          signal: AbortSignal.timeout(30_000),
        },
      );
    } catch (error) {
      this.logger.warn(
        `AI call failed before an answer (model ${this.config.model}): ${
          error instanceof Error ? error.name : 'unknown'
        }`,
      );
      throw new AiProviderError(
        'The AI service could not be reached',
        0,
        'unreachable',
      );
    }

    if (!response.ok) {
      const detail = await this.readError(response);

      this.logger.warn(
        `AI call refused: status ${response.status}, type ${detail.type}, code ${detail.code}, model ${this.config.model}, message "${detail.message}"`,
      );
      throw new AiProviderError(
        `The AI service answered ${response.status}`,
        response.status,
        classifyAiStatus(response.status),
      );
    }

    const body = (await response.json()) as ChatResponse;
    const text = body.choices?.[0]?.message?.content;

    if (typeof text !== 'string') {
      throw new AiProviderError(
        'The AI service sent no answer',
        502,
        'no_answer',
      );
    }

    return {
      text,
      model: body.model ?? this.config.model,
      inputTokens: body.usage?.prompt_tokens,
      outputTokens: body.usage?.completion_tokens,
    };
  }

  /** Only the provider's own error fields are read and logged, never the request or any mail text. */
  private async readError(
    response: Response,
  ): Promise<{ type: string; code: string; message: string }> {
    try {
      const body = (await response.json()) as {
        error?: { type?: unknown; code?: unknown; message?: unknown };
      };
      const text = (value: unknown) =>
        typeof value === 'string' ? value.slice(0, 200) : 'none';

      return {
        type: text(body.error?.type),
        code: text(body.error?.code),
        message: text(body.error?.message),
      };
    } catch {
      return { type: 'none', code: 'none', message: 'no readable error body' };
    }
  }
}
