import { test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { checkFirefox } from '../scripts/firefox-compat.mjs';
const source = JSON.parse(readFileSync('manifests/firefox.json','utf8'));
test('Firefox release manifest has compatible platform minimums', () => checkFirefox(source));
test.each(['140.0','141.9','142beta',null,undefined])('rejects incompatible or missing minimum %s', value => {
  const m = structuredClone(source);
  m.browser_specific_settings.gecko.strict_min_version = value;
  expect(() => checkFirefox(m)).toThrow(/142/);
});
test('Android overrides cannot reintroduce the warning', () => {
  const m = structuredClone(source);
  m.browser_specific_settings.gecko_android = { strict_min_version: '140.0' };
  expect(() => checkFirefox(m)).toThrow(/Android/);
  m.browser_specific_settings.gecko_android.strict_min_version = '150.0';
  checkFirefox(m);
});
