import { expect, it } from 'vitest';
import { openrouter, xai } from '../src/adapters/optional';
import { actualCost, baselineCost, priceFor } from '../src/core/savings';
import { detectProvider } from '../src/core/detect';
const opts = {model:'grok-4.7',system:'sys',messages:[{role:'user' as const,text:'text'}], maxOutputTokens:401};
it('uses stateless Grok responses, with system and user turns',()=>{
  const req=xai.chatRequest('fake',opts);
  expect(req.url).toBe('https://api.x.ai/v1/responses');
  expect(JSON.parse(req.body!)).toMatchObject({store:false,input:[{role:'system',content:'sys'},{role:'user',content:'text'}]});
  expect(xai.parseModels({data:[{id:'grok-4.7'},{id:'unrelated'}]})).toEqual(['grok-4.7']);
  expect(detectProvider('xai-client-secret.test').kind).toBe('refused');
});
it('converts ticks, excludes reasoning text, and counts only reported output',()=>{
  const r=xai.parseChat({usage:{input_tokens:420,input_tokens_details:{cached_tokens:220},output_tokens:80,cost_in_usd_ticks:'27000000'},output:[{type:'reasoning',content:[{type:'output_text',text:'ignore'}]},{type:'message',content:[{type:'output_text',text:'answer'}]}]});
  expect(r.text).toBe('answer');
  expect(r.usage).toMatchObject({uncachedInput:200,cacheRead:220,output:80,billed:.0027});
  expect(actualCost(r.usage,priceFor('xai',opts.model))).toBe(.0027);
});
it('verifies OpenRouter directly, uses a supported token limit, and tracks credits',()=>{
  expect(openrouter.verifyRequest('fake').url).toBe('https://openrouter.ai/api/v1/key');
  expect(()=>openrouter.parseModels({data:{}})).toThrow();
  const req=openrouter.chatRequest('fake',{...opts,model:'openai/gpt-4.1-mini'});
  expect(req.url).toBe('https://openrouter.ai/api/v1/chat/completions');
  expect(JSON.parse(req.body!).max_tokens).toBe(401);
  const u=openrouter.parseUsage({prompt_tokens:1000,prompt_tokens_details:{cached_tokens:700},completion_tokens:10,cost:.02});
  expect(u.uncachedInput).toBe(300);
  const p=priceFor('openrouter','openai/gpt-4.1-mini');
  expect(actualCost(u,p)).toBe(.02);
  expect(baselineCost(u,p,0)).toBeCloseTo(.02021,7);
  expect(baselineCost({...u,billed:0},p,0)).toBe(0);
});
