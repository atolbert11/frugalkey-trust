import { checkFirefox } from './firefox-compat.mjs';
// Rebuilds background.js (the only code that holds keys or calls the network) and
// compares it byte for byte with the one inside a published store package.
// Usage: node scripts/verify-build.mjs path/to/frugalkey-chrome.zip
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const zip = process.argv[2];
if (!zip) { console.error('Usage: node scripts/verify-build.mjs <store-package.zip>'); process.exit(2); }
const sha = b => createHash('sha256').update(b).digest('hex');
const firefox = /firefox/i.test(zip);

const out = await build({
  entryPoints: ['src/background.ts'], bundle: true, format: 'iife', write: false,
  target: firefox ? 'firefox128' : 'chrome116', minify: true, sourcemap: false, legalComments: 'none',
});
const mine = sha(out.outputFiles[0].contents);
const dir = mkdtempSync(join(tmpdir(), 'fk-'));
execFileSync('unzip', ['-q', '-o', zip, 'background.js', 'manifest.json', '-d', dir]);
const theirs = sha(readFileSync(join(dir, 'background.js')));
const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
if (firefox || manifest.browser_specific_settings?.gecko) checkFirefox(manifest);

console.log(`version          ${manifest.version}`);
console.log(`host access      ${manifest.host_permissions.join(', ')}`);
console.log(`optional hosts   ${(manifest.optional_host_permissions ?? []).join(', ')}`);
console.log(`rebuilt          ${mine}`);
console.log(`in package       ${theirs}`);
console.log(mine === theirs ? 'MATCH: the published background script is built from this source.' : 'MISMATCH');
process.exit(mine === theirs ? 0 : 1);
