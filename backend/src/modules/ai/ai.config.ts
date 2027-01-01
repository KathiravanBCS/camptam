import { registerAs } from '@nestjs/config';

/**
 * The AI provider. With no AI_API_KEY the AI features are switched off and nothing is ever sent out.
 * Only Groq has an adapter; its endpoint speaks the OpenAI chat format.
 */
export const aiConfig = registerAs('ai', () => {
  const provider = process.env.AI_PROVIDER ?? 'groq';

  if (provider !== 'groq') {
    throw new Error('AI_PROVIDER must be groq (the only adapter built)');
  }

  return {
    provider,
    providerLabel: 'Groq',
    apiKey: process.env.AI_API_KEY ?? '',
    enabled: (process.env.AI_API_KEY ?? '') !== '',
    model: process.env.AI_MODEL ?? 'llama-3.3-70b-versatile',
    endpoint: (
      process.env.AI_ENDPOINT ?? 'https://api.groq.com/openai/v1'
    ).replace(/\/+$/, ''),
    maxInputChars: Number(process.env.AI_MAX_INPUT_CHARS ?? 6000),
  };
});
