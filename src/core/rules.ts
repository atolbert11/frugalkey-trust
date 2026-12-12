export type PackId = 'general' | 'coding' | 'research' | 'writing';

const BASE = [
  'Give each deliverable once. After it, end with a one-line receipt: Version | Changed items | Verification | Unresolved.',
  'Never repeat a deliverable you already gave; refer to it instead.',
  'If a task cannot be verified as asked, ask for the missing input first.',
  'If the same step fails twice, stop and report the last observed state.',
  'Never wait in a loop for approvals or background jobs; stop and say what to resume with.',
];

const PACKS: Record<PackId, string[]> = {
  general: ['Answer directly, then add only what the person needs to act.'],
  coding: [
    'Change only what was asked; return changed code once, as a complete file or a minimal diff.',
    'Say how the change was checked.',
  ],
  research: ['Lead with the finding. Cite sources inline. Mark anything unverified as such.'],
  writing: ['Return the full draft once. For later edits, return only the changed passages.'],
};

export const PACK_LABELS: Record<PackId, string> = {
  general: 'General',
  coding: 'Coding',
  research: 'Research',
  writing: 'Writing',
};

/** The system prompt is stable across a thread, so providers can cache it. */
export function systemPrompt(pack: PackId, custom: string[] = []): string {
  return [...BASE, ...PACKS[pack], ...custom].map(r => `- ${r}`).join('\n');
}
