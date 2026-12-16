import type { ProviderId, ChatRequestOptions } from './types';
export type Effort = NonNullable<ChatRequestOptions['effort']>;
const common: Effort[] = ['low','medium','high'];
const deep: Effort[] = [...common,'xhigh'];
const full: Effort[] = [...deep,'max'];
// Unknown revisions stay on provider defaults. No effort inference from arbitrary model names.
export function levels(id: ProviderId, model: string): readonly Effort[] {
  if (id==='openai') {
    if (['gpt-6.3-astra','gpt-6.2-sol'].includes(model)) return full;
    if (model==='gpt-6-luna' || model==='gpt-6.1-terra') return ['none', ...full];
  }
  if (id==='anthropic' && /^claude-(opus|sonnet|haiku)-5-5$/.test(model)) return full;
  if (id==='xai' && model==='grok-4.7') return deep;
  if (id==='google') {
    if (model==='gemini-4-carbon') return common;
    if (['gemini-4-neon','gemini-4-hydrogen'].includes(model)) return deep;
  }
  return [];
}
