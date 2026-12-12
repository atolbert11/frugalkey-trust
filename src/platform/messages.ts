import type { PackId } from '../core/rules';
import type { Ledger } from '../core/savings';
import type { SpendCap, SpendState } from '../core/spendcap';
import type { ChatMessage, ProviderId } from '../core/types';

export interface KeyInfo { provider: ProviderId; masked: string; models: string[]; model: string }

export interface PublicState {
  keys: KeyInfo[];
  active: ProviderId | null;
  pack: PackId | null;
  auto: boolean;
  cap: SpendCap;
  spend: SpendState;
  ledger: Ledger;
  thread: ChatMessage[];
  splits: number;
  priced: boolean;
}

export type Request =
  | { type: 'state' }
  | { type: 'addKey'; key: string; provider?: ProviderId }
  | { type: 'useProvider'; provider: ProviderId }
  | { type: 'setModel'; model: string }
  | { type: 'setPack'; pack: PackId }
  | { type: 'setAuto'; auto: boolean }
  | { type: 'setCap'; cap: SpendCap }
  | { type: 'send'; text: string; attachment?: string }
  | { type: 'split' }
  | { type: 'newThread' }
  | { type: 'wipe' };

export type Reply =
  | { ok: true; state: PublicState; event?: SendEvent }
  | { ok: false; error: string; code?: 'unknown-key' | 'refused-key' | 'ambiguous-failed' | 'over-cap' | 'no-key' | 'http'; state?: PublicState };

export interface SendEvent {
  text: string;
  tokens: number;
  cost: number | null;
  split: boolean;
  suggestSplit: boolean;
}
