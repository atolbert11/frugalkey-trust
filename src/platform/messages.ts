import type { SwitchChoice, TransferMode } from '../core/transfer';
import type { Plan } from '../core/plan';
import type { PackId } from '../core/rules';
import type { Ledger } from '../core/savings';
import type { SpendCap, SpendState } from '../core/spendcap';
import type { ChatMessage, ProviderId } from '../core/types';

export interface KeyInfo { provider: ProviderId; masked: string; unavailable?: boolean; efforts?: Record<string, import('../core/effort').Effort>; models: string[]; model: string }

export interface PublicState {
  keys: KeyInfo[];
  active: ProviderId | null;
  transfer: TransferMode;
  carriedFrom: ProviderId | null;
  revision: number;
  pack: PackId | null;
  auto: boolean;
  cap: SpendCap;
  spend: SpendState;
  ledger: Ledger;
  thread: ChatMessage[];
  splits: number;
  priced: boolean;
  plan: Plan;
  billing: { status?: 'active' | 'past_due' | 'canceled'; cancelAt?: number; stale?: boolean };
}

export type Request =
  | { type: 'state' }
  | { type: 'reviewOpened' }
  | { type: 'addKey'; revision: number; key: string; provider?: ProviderId }
  | { type: 'useProvider'; provider: ProviderId; choice?: SwitchChoice; revision: number }
  | { type: 'keepCopy'; revision: number }
  | { type: 'restoreLocal'; revision: number }
  | { type: 'setTransfer'; mode: TransferMode; revision: number }
  | { type:'refreshModels'; revision:number }
  | { type:'setEffort'; revision:number; model:string; effort:import('../core/effort').Effort | 'default' }
  | { type: 'setModel'; revision: number; model: string }
  | { type: 'setPack'; pack: PackId }
  | { type: 'setAuto'; auto: boolean }
  | { type: 'setCap'; cap: SpendCap }
  | { type: 'send'; revision: number; provider: ProviderId | null; text: string; attachment?: string }
  | { type: 'split'; revision: number; provider: ProviderId | null }
  | { type: 'newThread'; revision: number }
  | { type: 'wipe' }
  | { type: 'refreshPlan' }
  | { type: 'upgrade'; plan?: 'personal-monthly' | 'personal-yearly' }
  | { type: 'restore' };

export type Reply =
  | { ok: true; state: PublicState; event?: SendEvent }
  | { ok: false; error: string; code?: 'provider-changed' | 'unknown-key' | 'refused-key' | 'ambiguous-failed' | 'over-cap' | 'free-limit' | 'no-key' | 'http'; state?: PublicState };

export interface SendEvent {
  text: string;
  tokens: number;
  cost: number | null;
  split: boolean;
  suggestSplit: boolean;
  invite: boolean;
}
