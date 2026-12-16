import { describe, expect, it } from 'vitest';
import { anthropic } from '../src/adapters/anthropic';
import { google } from '../src/adapters/google';
import { openai } from '../src/adapters/openai';
import type { ChatRequestOptions } from '../src/core/types';

const opts: ChatRequestOptions = {
  model: 'm',
  system: 'rules',
  maxOutputTokens: 1000,
  messages: [
    { role: 'user', text: 'hi' },
    { role: 'assistant', text: 'hello' },
    { role: 'user', text: 'sum this', attachment: 'PAGE' },
  ],
};

describe('anthropic', () => {
  const r = anthropic.chatRequest('sk-ant-k', opts);
  const body = JSON.parse(r.body!);
  it('sends browser-access and version headers, key in header', () => {
    expect(r.url).toBe('https://api.anthropic.com/v1/messages');
    expect(r.headers['x-api-key']).toBe('sk-ant-k');
    expect(r.headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(r.headers['anthropic-version']).toBe('2023-06-01');
  });
  it('caches the system prompt and the end of history only', () => {
    expect(body.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(body.messages[2].content[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(body.messages[0].content[0].cache_control).toBeUndefined();
    expect(body.messages[2].content[0].text).toContain('PAGE');
  });
  it('normalises usage', () => {
    expect(anthropic.parseUsage({ input_tokens: 10, cache_creation_input_tokens: 5, cache_read_input_tokens: 100, output_tokens: 7 }))
      .toEqual({ uncachedInput: 10, cacheWrite: 5, cacheRead: 100, output: 7 });
  });
  it('gives a safe action for authentication errors', () => {
    expect(() => anthropic.parseChat({ type: 'error', error: { type:'authentication_error', message:'private' } })).toThrow('Check your Anthropic API key.');
  });
});

describe('openai', () => {
  const r = openai.chatRequest('sk-proj-k', opts);
  const body = JSON.parse(r.body!);
  it('puts the stable system prompt first and uses bearer auth', () => {
    expect(r.headers.authorization).toBe('Bearer sk-proj-k');
    expect(body.messages[0]).toEqual({ role: 'system', content: 'rules' });
    expect(body.max_completion_tokens).toBe(1000);
  });
  it('splits cached from uncached prompt tokens', () => {
    expect(openai.parseUsage({ prompt_tokens: 1000, completion_tokens: 50, prompt_tokens_details: { cached_tokens: 800 } }))
      .toEqual({ uncachedInput: 200, cacheWrite: 0, cacheRead: 800, output: 50 });
  });
});

describe('google', () => {
  const r = google.chatRequest('AIza-k', opts);
  const body = JSON.parse(r.body!);
  it('keeps the key out of the URL', () => {
    expect(r.url).not.toContain('AIza');
    expect(r.headers['x-goog-api-key']).toBe('AIza-k');
  });
  it('maps roles and the system instruction', () => {
    expect(body.systemInstruction.parts[0].text).toBe('rules');
    expect(body.contents[1].role).toBe('model');
  });
  it('counts thinking as output and separates cached prompt tokens', () => {
    expect(google.parseUsage({ promptTokenCount: 1000, cachedContentTokenCount: 600, candidatesTokenCount: 40, thoughtsTokenCount: 10 }))
      .toEqual({ uncachedInput: 400, cacheWrite: 0, cacheRead: 600, output: 50 });
  });
  it('lists only models that generate content', () => {
    expect(google.parseModels({ models: [
      { name: 'models/a', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/b', supportedGenerationMethods: ['embedContent'] },
    ] })).toEqual(['a']);
  });
});

it('never includes a Gemini thought block in the transferable conversation', () => {
  const r=google.parseChat({candidates:[{content:{parts:[{thought:true,text:'reasoning'},{text:'answer'}]}}]});
  expect(r.text).toBe('answer');
});
it('does not surface provider-supplied error text in the panel', () => {
  for (const adapter of [anthropic, google, openai]) {
    expect(()=>adapter.parseChat({type:'error',error:{message:'sensitive error'}})).toThrow(/could not complete/);
  }
});
