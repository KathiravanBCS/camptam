import { Inject, Injectable } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { aiConfig } from './ai.config';
import {
  AI_FETCH,
  AiProviderError,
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
    } catch {
      throw new AiProviderError('The AI service could not be reached', 0);
    }

    if (!response.ok) {
      throw new AiProviderError(
        `The AI service answered ${response.status}`,
        response.status,
      );
    }

    const body = (await response.json()) as ChatResponse;
    const text = body.choices?.[0]?.message?.content;

    if (typeof text !== 'string') {
      throw new AiProviderError('The AI service sent no answer', 502);
    }

    return {
      text,
      model: body.model ?? this.config.model,
      inputTokens: body.usage?.prompt_tokens,
      outputTokens: body.usage?.completion_tokens,
    };
  }
}
