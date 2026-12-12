import type { ProviderId } from '../core/types';
import { anthropic } from './anthropic';
import { google } from './google';
import { openai, openaiCompatible } from './openai';

export type Adapter = typeof anthropic;

/** xAI and OpenRouter speak the OpenAI format; they ship in v1.1 after their docs are confirmed. */
export const ADAPTERS: Record<ProviderId, Adapter> = {
  anthropic,
  google,
  openai,
  xai: openaiCompatible('https://api.x.ai'),
  openrouter: openaiCompatible('https://openrouter.ai/api'),
};
