import type { ProviderId } from '../core/types';
import { anthropic } from './anthropic';
import { google } from './google';
import { xai, openrouter } from './optional';
import { openai } from './openai';

export type Adapter = typeof anthropic;


export const ADAPTERS: Record<ProviderId, Adapter> = {
  anthropic,
  google,
  openai,
  xai, openrouter,
};
