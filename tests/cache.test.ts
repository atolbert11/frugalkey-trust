import { expect, it } from 'vitest';
import { openai } from '../src/adapters/openai';
import { emptyLedger, priceFor, record, totalTokens } from '../src/core/savings';
import { cacheDiscount } from '../src/core/reviews';

const model = 'gpt-6.2-sol';
it('uses stateless Responses for GPT-6 without changing attachment or author order', () => {
  const r = openai.chatRequest('fake', {model, system:'rules', messages:[
    {role:'user', text:'one'}, {role:'assistant',text:'two'}, {role:'user',text:'three',attachment:'file'}
  ],maxOutputTokens:4096});
  expect(r.url).toBe('https://api.openai.com/v1/responses');
  expect(JSON.parse(r.body!)).toEqual({model, instructions:'rules',store:false,max_output_tokens:4096,
    input:[{role:'user',content:'one'},{role:'assistant',content:'two'},{role:'user',content:'three\n\n<attached>\nfile\n</attached>'}]});
  const parsed = openai.parseChat({model,output:[{type:'reasoning',content:[{type:'output_text',text:'private'}]},
    {type:'message',content:[{type:'output_text',text:'Hi'},{type:'output_text',text:'!'}]}]});
  expect(parsed.text).toBe('Hi!');
});
it('prices one cold write and a subsequent mixed hit without double counting', () => {
  const p = priceFor('openai',model);
  const first = openai.parseUsage({input_tokens:12000,input_tokens_details:{cache_write_tokens:12000}});
  const second = openai.parseUsage({input_tokens:15000,input_tokens_details:{cached_tokens:12000,cache_write_tokens:3000}});
  const cold = record(emptyLedger(),first,p,0);
  expect(cold.actual).toBeCloseTo(.030,8);
  expect(cold.baseline).toBeCloseTo(.024,8);
  expect(cacheDiscount(first,p)).toBeCloseTo(-.006,8);
  const warm = record(cold,second,p,0);
  expect(warm.actual).toBeCloseTo(.0387,8);
  expect(warm.baseline).toBeCloseTo(.054,8);
  expect(warm.tokens).toBe(27000);
  expect(cacheDiscount(first,p)+cacheDiscount(second,p)).toBeCloseTo(.0153,8);
});
it('bounds broken counts and prices missing cache details as ordinary input', () => {
  expect(totalTokens(openai.parseUsage({input_tokens:5,input_tokens_details:{cached_tokens:4,cache_write_tokens:7},output_tokens:3}))).toBe(8);
  expect(openai.parseUsage({input_tokens:10,output_tokens:1})).toEqual({uncachedInput:10,cacheRead:0,cacheWrite:0,output:1});
});
