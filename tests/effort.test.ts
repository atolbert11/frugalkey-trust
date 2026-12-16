import {expect,it} from 'vitest';
import {levels} from '../src/core/effort';
import {ADAPTERS} from '../src/adapters';
import type {ProviderId} from '../src/core/types';
const cases:[ProviderId,string,string,string][]=[
  ['openai','gpt-6.2-sol','reasoning.effort','medium'],
  ['openai','gpt-6.3-astra','reasoning.effort','medium'],
  ['anthropic','claude-sonnet-5-5','output_config.effort','medium'],
  ['google','gemini-4-carbon','generationConfig.thinkingConfig.thinkingLevel','MEDIUM'],
  ['xai','grok-4.7','reasoning.effort','medium']
];
it.each(cases)('sets %s %s effort only when selected',(id,model,path,value)=>{
  const opts={model,system:'test',messages:[],maxOutputTokens:4096};
  const a=ADAPTERS[id];
  expect(levels(id,model)).toContain('medium');
  expect(JSON.parse(a.chatRequest('sample',opts).body!)).not.toHaveProperty(path);
  expect(JSON.parse(a.chatRequest('sample',{...opts,effort:'medium'}).body!)).toHaveProperty(path,value);
});
it('limits effort choices by exact model and provider',()=>{
  expect(levels('google','gemini-4-carbon')).not.toContain('xhigh');
  expect(levels('openrouter','openai/gpt-4.1-mini')).toEqual([]);
  expect(levels('openai','gpt-6.3-astra-other')).toEqual([]);
  expect(levels('xai','grok-4.7')).not.toContain('none');
});
