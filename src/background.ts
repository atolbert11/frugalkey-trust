import ExtPay from 'extpay';
import { ADAPTERS } from './adapters';
import { detectProvider, maskKey, providerById } from './core/detect';
import { systemPrompt, type PackId } from './core/rules';
import { actualCost, emptyLedger, priceFor, record, type Ledger } from './core/savings';
import { LICENSE_TTL, planFor, type Plan } from './core/plan';
import { addSpend, checkCap, rollover, type SpendCap, type SpendState } from './core/spendcap';
import { BRIEF_INSTRUCTION, DEFAULT_SPLIT, shouldSplit, startFromBrief, trimForSend } from './core/threads';
import type { ChatMessage, HttpRequest, ProviderId } from './core/types';
import type { KeyInfo, PublicState, Reply, Request } from './platform/messages';
import { open, seal, wipeVault } from './platform/vault';

const api: typeof chrome = (globalThis as any).browser ?? chrome;
const MAX_OUT = 4096;

// Licence checks go to ExtensionPay only. Must run at the top level of the worker.
const extpay = ExtPay('frugalkey');
extpay.startBackground();

interface Stored {
  sealed: Partial<Record<ProviderId, string>>;
  keys: KeyInfo[];
  active: ProviderId | null;
  pack: PackId | null;
  auto: boolean;
  cap: SpendCap;
  spend: SpendState | null;
  ledger: Ledger;
  thread: ChatMessage[];
  /** Tokens the current thread no longer re-sends because it was started from a brief. */
  briefAvoided: number;
  splits: number;
  /** Epoch ms of first run; starts the 14-day trial. */
  firstRun: number | null;
  /** Last licence answer from ExtensionPay, cached so the panel opens instantly and works offline. */
  license: { paid: boolean; installedAt: number | null; checkedAt: number };
}

const DEFAULTS: Stored = {
  sealed: {}, keys: [], active: null, pack: null, auto: true,
  cap: { daily: null, monthly: null }, spend: null, ledger: emptyLedger(),
  thread: [], briefAvoided: 0, splits: 0,
  firstRun: null, license: { paid: false, installedAt: null, checkedAt: 0 },
};

async function load(): Promise<Stored> {
  const got = await api.storage.local.get('fk');
  const s: Stored = { ...DEFAULTS, ...(got.fk ?? {}) };
  if (!s.firstRun) { s.firstRun = Date.now(); await api.storage.local.set({ fk: s }); }
  return s;
}

function planOf(s: Stored): Plan {
  const started = Math.min(s.firstRun ?? Date.now(), s.license.installedAt ?? Infinity);
  return planFor({ paid: s.license.paid, startedAt: started, monthSpent: rollover(s.spend).monthSpent });
}

/** Ask ExtensionPay whether this browser has paid. Keeps the cached answer if offline. */
async function refreshLicense(s: Stored, force = false): Promise<void> {
  if (!force && Date.now() - s.license.checkedAt < LICENSE_TTL) return;
  try {
    const u = await extpay.getUser();
    s.license = { paid: !!u.paid, installedAt: u.installedAt ? +new Date(u.installedAt) : null, checkedAt: Date.now() };
    await save(s);
  } catch { /* network trouble: keep the last answer */ }
}
const save = (s: Stored) => api.storage.local.set({ fk: s });

function publicState(s: Stored): PublicState {
  const k = s.keys.find(x => x.provider === s.active);
  return {
    keys: s.keys, active: s.active, pack: s.pack, auto: s.auto, cap: s.cap,
    spend: rollover(s.spend), ledger: s.ledger, thread: s.thread, splits: s.splits,
    priced: !!(k && s.active && priceFor(s.active, k.model)?.verified),
    plan: planOf(s),
  };
}

async function call(req: HttpRequest): Promise<any> {
  // Only the provider that owns this key is ever contacted; the host is fixed in the adapter.
  const res = await fetch(req.url, { method: req.method, headers: req.headers, body: req.body });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = json?.error?.message ?? `${res.status} ${res.statusText}`;
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return json;
}

function pickModel(id: ProviderId, models: string[]): string {
  const preferred = providerById(id).preferredModels.find(m => models.includes(m));
  return preferred ?? models[0] ?? providerById(id).preferredModels[0] ?? '';
}

async function addKey(s: Stored, raw: string, forced?: ProviderId): Promise<Reply> {
  const key = raw.trim();
  const d = detectProvider(key);
  // Refused keys are never stored or sent, even if the user picks a provider by hand.
  if (d.kind === 'refused')
    return { ok: false, code: 'refused-key', error: d.reason === 'admin'
      ? `This is an admin key, which can't run models. Create a regular API key in your ${providerById(d.provider).name} console.`
      : `This isn't an API key. Frugalkey only works with API keys from your ${providerById(d.provider).name} console, never with app or subscription sign-ins.` };
  if (!forced && d.kind !== 'match') return { ok: false, code: 'unknown-key', error: 'This key format is not recognised. Pick the provider it came from.' };
  const provider = forced ?? (d as { provider: ProviderId }).provider;
  const a = ADAPTERS[provider];
  let models: string[];
  try {
    models = a.parseModels(await call(a.verifyRequest(key)));
  } catch (e: any) {
    // An ambiguous sk- key is tried against OpenAI only. If that fails, ask; never try other providers.
    if (d.kind === 'match' && d.ambiguous && !forced)
      return { ok: false, code: 'ambiguous-failed', error: 'OpenAI did not accept this key. Which service is it from?' };
    return { ok: false, code: 'http', error: e.message };
  }
  s.sealed[provider] = await seal(key);
  const info: KeyInfo = { provider, masked: maskKey(key), models, model: pickModel(provider, models) };
  s.keys = [...s.keys.filter(k => k.provider !== provider), info];
  s.active = provider;
  await save(s);
  return { ok: true, state: publicState(s) };
}

async function chat(s: Stored, messages: ChatMessage[]): Promise<{ text: string; cost: number | null; tokens: number; avoided: number }> {
  if (!s.active) throw Object.assign(new Error('Add a key first.'), { code: 'no-key' });
  const info = s.keys.find(k => k.provider === s.active)!;
  const key = await open(s.sealed[s.active]!);
  const { messages: trimmed, avoided } = planOf(s).savingsOn ? trimForSend(messages) : { messages, avoided: 0 };
  const a = ADAPTERS[s.active];
  const result = a.parseChat(await call(a.chatRequest(key, {
    model: info.model, system: systemPrompt(s.pack ?? 'general'), messages: trimmed, maxOutputTokens: MAX_OUT,
  })));
  const price = priceFor(s.active, info.model);
  const cost = actualCost(result.usage, price);
  const totalAvoided = avoided + s.briefAvoided;
  s.ledger = record(s.ledger, result.usage, price, totalAvoided);
  if (cost != null) s.spend = addSpend(rollover(s.spend), cost);
  const u = result.usage;
  return { text: result.text, cost, tokens: u.uncachedInput + u.cacheWrite + u.cacheRead + u.output, avoided: totalAvoided };
}

async function split(s: Stored): Promise<void> {
  const r = await chat(s, [...s.thread, { role: 'user', text: BRIEF_INSTRUCTION }]);
  const fresh = startFromBrief(s.thread, r.text);
  s.thread = fresh.messages;
  s.briefAvoided = fresh.avoidedPerTurn;
  s.splits += 1;
}

async function send(s: Stored, text: string, attachment?: string): Promise<Reply> {
  s.spend = rollover(s.spend);
  const capped = checkCap(s.cap, s.spend);
  if (!capped.ok)
    return { ok: false, code: 'over-cap', error: `Your ${capped.which} limit of $${capped.limit.toFixed(2)} is reached. Raise it in Settings to keep going.`, state: publicState(s) };

  let didSplit = false;
  const savingsOn = planOf(s).savingsOn;
  if (savingsOn && s.auto && shouldSplit(s.thread, DEFAULT_SPLIT)) { await split(s); didSplit = true; }

  s.thread = [...s.thread, { role: 'user', text, ...(attachment ? { attachment } : {}) }];
  const r = await chat(s, s.thread);
  s.thread = [...s.thread, { role: 'assistant', text: r.text }];
  await save(s);
  return {
    ok: true, state: publicState(s),
    event: { text: r.text, tokens: r.tokens, cost: r.cost, split: didSplit, suggestSplit: savingsOn && !s.auto && shouldSplit(s.thread, DEFAULT_SPLIT) },
  };
}

async function handle(req: Request): Promise<Reply> {
  const s = await load();
  switch (req.type) {
    case 'state': await refreshLicense(s); return { ok: true, state: publicState(s) };
    case 'refreshPlan': await refreshLicense(s, true); return { ok: true, state: publicState(s) };
    case 'upgrade': await extpay.openPaymentPage(req.plan); return { ok: true, state: publicState(s) };
    case 'restore': await extpay.openLoginPage(); return { ok: true, state: publicState(s) };
    case 'addKey': return addKey(s, req.key, req.provider);
    case 'useProvider': if (s.sealed[req.provider]) s.active = req.provider; break;
    case 'setModel': s.keys = s.keys.map(k => (k.provider === s.active ? { ...k, model: req.model } : k)); break;
    case 'setPack': s.pack = req.pack; break;
    case 'setAuto': s.auto = req.auto; break;
    case 'setCap': s.cap = req.cap; break;
    case 'newThread': s.thread = []; s.briefAvoided = 0; break;
    case 'split': if (!planOf(s).savingsOn) return { ok: false, code: 'free-limit', error: 'Thread splitting is paused for the rest of the month on the Free plan.', state: publicState(s) }; await split(s); break;
    case 'send': return send(s, req.text, req.attachment);
    case 'wipe': {
      // Only Frugalkey's own data. ExtensionPay's licence record stays, so a paid plan survives a reset.
      await api.storage.local.remove('fk'); await wipeVault();
      const fresh: Stored = { ...DEFAULTS, firstRun: s.firstRun, license: s.license };
      await save(fresh);
      return { ok: true, state: publicState(fresh) };
    }
  }
  await save(s);
  return { ok: true, state: publicState(s) };
}

api.runtime.onMessage.addListener((req: Request, _sender, respond) => {
  handle(req)
    .then(respond)
    .catch((e: any) => respond({ ok: false, code: e.code ?? 'http', error: e.message ?? String(e) } satisfies Reply));
  return true;
});

// Chrome: toolbar click opens the side panel. Firefox uses sidebar_action and ignores this.
(api as any).sidePanel?.setPanelBehavior?.({ openPanelOnActionClick: true }).catch(() => {});
