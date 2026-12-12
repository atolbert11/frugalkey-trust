import type { ChatRequestOptions, ChatResult, HttpRequest, Usage } from '../core/types';

/**
 * OpenAI Chat Completions. The same shape serves OpenAI-compatible providers
 * (xAI, OpenRouter) in v1.1 by passing their base URL.
 */
export function openaiCompatible(base: string) {
  const headers = (key: string): Record<string, string> => ({
    authorization: `Bearer ${key}`,
    'content-type': 'application/json',
  });

  const self = {
    verifyRequest(key: string): HttpRequest {
      return { url: `${base}/v1/models`, method: 'GET', headers: headers(key) };
    },

    parseModels(json: any): string[] {
      return Array.isArray(json?.data) ? json.data.map((m: any) => String(m.id)) : [];
    },

    /** OpenAI caches long repeated prefixes automatically, so the system prompt always goes first and never changes. */
    chatRequest(key: string, o: ChatRequestOptions): HttpRequest {
      const messages = [
        { role: 'system', content: o.system },
        ...o.messages.map(m => ({
          role: m.role,
          content: m.attachment ? `${m.text}\n\n<attached>\n${m.attachment}\n</attached>` : m.text,
        })),
      ];
      const body = { model: o.model, messages, max_completion_tokens: o.maxOutputTokens };
      return { url: `${base}/v1/chat/completions`, method: 'POST', headers: headers(key), body: JSON.stringify(body) };
    },

    parseUsage(u: any): Usage {
      const prompt = u?.prompt_tokens ?? 0;
      const cached = u?.prompt_tokens_details?.cached_tokens ?? 0;
      return { uncachedInput: Math.max(0, prompt - cached), cacheWrite: 0, cacheRead: cached, output: u?.completion_tokens ?? 0 };
    },

    parseChat(json: any): ChatResult {
      if (json?.error) throw new Error(json.error.message ?? 'Provider error');
      const text = json?.choices?.[0]?.message?.content ?? '';
      return { text, usage: self.parseUsage(json?.usage), model: json?.model ?? '' };
    },
  };
  return self;
}

export const openai = openaiCompatible('https://api.openai.com');
