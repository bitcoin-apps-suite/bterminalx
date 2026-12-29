/**
 * Who a name belongs to, and where a payment to it goes. The name server is never taken at its word: the owner's signature ties the name to a
 * key, and every address it gives is worked out again here from that key.
 */
import { P2PKH, PrivateKey, ProtoWallet, PublicKey, Transaction, Utils } from '@bsv/sdk';

export const HOST = 'https://pay.bwallet.space/api/paymail';
const KEY = /^0[23][0-9a-f]{64}$/, ANYONE = new PrivateKey(1);
export type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
/** `from`: the key this name was handed over by, when that key signed it over. */
export type Who = { alias: string; key: string; seq: number; from?: string };
const signed = (action: string, f: Record<string, string>) => ['bwallet-paymail', 'v1', action, ...Object.keys(f).sort().map((k) => `${k}=${f[k]}`)].join('|');
const by = async (key: string, action: string, f: Record<string, string>, signature: string) => (await new ProtoWallet('anyone').verifySignature({ data: Utils.toArray(signed(action, f), 'utf8'), signature: Utils.toArray(signature, 'hex'), protocolID: [2, 'bwallet paymail'], keyID: '1', counterparty: key })).valid === true;

async function get(f: Fetch, url: string, init?: RequestInit) {
  const r = await f(url, { ...init, redirect: 'error', credentials: 'omit', signal: AbortSignal.timeout(12_000) }).catch(() => null);
  if (!r) throw new Error('The name service didn’t answer. Try again in a moment.');
  return { status: r.status, body: await r.json().catch(() => null) as Record<string, unknown> | null };
}
/** Null when nobody has the name. Throws when the name can't be trusted. */
export async function lookup(alias: string, f: Fetch = (u, i) => fetch(u, i)): Promise<Who | null> {
  const { status, body } = await get(f, `${HOST}/id/${encodeURIComponent(alias)}@bwalletx.com`);
  if (status === 404) return null;
  const key = String(body?.pubkey ?? '').toLowerCase(), b = body?.binding as Record<string, unknown> | undefined;
  if (status !== 200 || !KEY.test(key)) throw new Error('The name service didn’t answer. Try again in a moment.');
  if (body?.forward) throw new Error(`$${alias} is passed on to another name. bTerminalX can’t check that yet. Look it up in your wallet.`);
  const bad = () => new Error(`$${alias} isn’t signed by its owner, so nothing says who would get the money. Don’t pay it.`);
  if (!b || String(b.alias).toLowerCase() !== alias || typeof b.signature !== 'string' || !/^[0-9a-f]{100,160}$/i.test(b.signature) || !Number.isInteger(b.seq) || !b.timestamp || (b.identityKey && String(b.identityKey).toLowerCase() !== key)) throw bad();
  let from: string | undefined;
  try {
    if (!(await by(key, 'bind', { alias, seq: String(b.seq), identityKey: key, timestamp: String(b.timestamp) }, b.signature))) throw bad();
    const o = b.handover as { from?: string; releaseSignature?: string; releaseTimestamp?: string } | undefined;
    if (o && !(o.from && o.releaseSignature && o.releaseTimestamp && await by(o.from, 'release', { alias, to: key, seq: String(b.seq), identityKey: o.from, timestamp: o.releaseTimestamp }, o.releaseSignature))) throw bad();
    from = o?.from?.toLowerCase();
  } catch { throw bad(); }
  return { alias, key, seq: b.seq as number, ...(from ? { from } : {}) };
}

/**
 * The key each name had when you last paid it from here. A name's signature only shows that its key signed for itself: whoever runs the name service
 * could give $sam a new key, properly signed by that new key. Only a memory catches that. Public keys, so they stay when somebody logs out.
 */
type Kept = { key: string; seq: number };
/** `get` throws when what was kept can't be read: that must never look like a name nobody has paid. `set` says whether it was really kept. */
export type Memory = { get(alias: string): Kept | null; set(who: Who): boolean };
const KEPT = 'bterminalx-names';
const unreadable = () => new Error('This browser’s record of who you’ve paid can’t be read, so a swapped name couldn’t be noticed. Nothing was sent. Pay from your wallet, or clear this site’s data to start the record again.');
function all(): Map<string, Kept> {
  let raw: unknown;
  try { raw = JSON.parse(localStorage.getItem(KEPT) ?? '{}'); } catch { throw unreadable(); }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw unreadable();
  return new Map(Object.entries(raw as Record<string, unknown>).map(([a, v]) => { const k = v as Partial<Kept> | null; if (typeof k?.key !== 'string' || !KEY.test(k.key) || !Number.isInteger(k.seq)) throw unreadable(); return [a, { key: k.key, seq: k.seq! }]; }));
}
export const memory: Memory = {
  get: (alias) => all().get(alias) ?? null,
  // The number never goes down, not even through `trust`: an older record served in between must not make room for an old handover. (An older record of the same key is still "same": it pays the key already paid.)
  set(who) { try { const now = all(), had = now.get(who.alias); localStorage.setItem(KEPT, JSON.stringify(Object.fromEntries(now.set(who.alias, { key: who.key, seq: Math.max(had?.seq ?? 0, who.seq) })))); return all().get(who.alias)?.key === who.key; } catch { return false; } },
};
/**
 * first: never paid from here. same: the key it had. passed: a new key, signed over by the old one. changed: a new key and nobody signed it over,
 * or an old record served again (its number has to be higher than the one remembered).
 */
export function known(who: Who, m: Memory = memory): 'first' | 'same' | 'passed' | 'changed' {
  const had = m.get(who.alias);
  return !had ? 'first' : had.key === who.key ? 'same' : who.from === had.key && who.seq > had.seq ? 'passed' : 'changed';
}

export type Destination = { outputs: { lockingScript: string; satoshis: number; outputDescription: string }[]; reference: string };
export const scriptFor = (key: string, prefix: string, suffix: string) => new P2PKH().lock(PublicKey.fromString(key).deriveChild(ANYONE, `2-3241645161d8-${prefix} ${suffix}`).toAddress()).toHex();
/** Where to pay. Every output has to be this person's own, and together exactly this much. */
export async function destination(who: Who, sats: number, f: Fetch = (u, i) => fetch(u, i)): Promise<Destination> {
  const no = (why: string) => new Error(`Not paid: ${why}. Nothing was sent.`);
  const { status, body } = await get(f, `${HOST}/p2p-destination/${encodeURIComponent(who.alias)}@bwalletx.com`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ satoshis: sats }) });
  const outs = body?.outputs as { script?: unknown; satoshis?: unknown; derivationPrefix?: unknown; derivationSuffix?: unknown }[] | undefined;
  if (status !== 200 || !Array.isArray(outs) || !outs.length || outs.length > 10) throw no('the name service didn’t give an address');
  let sum = 0;
  for (const o of outs) {
    const p = o.derivationPrefix, s = o.derivationSuffix;
    if (typeof p !== 'string' || typeof s !== 'string' || p.length > 100 || s.length > 100 || String(o.script).toLowerCase() !== scriptFor(who.key, p, s)) throw no(`the address given doesn’t belong to $${who.alias}`);
    if (!Number.isSafeInteger(o.satoshis) || (o.satoshis as number) <= 0) throw no('the amount given isn’t right');
    sum += o.satoshis as number;
  }
  if (sum !== sats) throw no('the amount given isn’t what you asked for');
  if (typeof body?.reference !== 'string' || !body.reference || body.reference.length > 200) throw no('the name service left out its reference');
  return { outputs: outs.map((o) => ({ lockingScript: String(o.script), satoshis: o.satoshis as number, outputDescription: `To $${who.alias}` })), reference: body.reference };
}
/** Tells their wallet the payment is there. False: it's paid, but they haven't been told. */
export async function deliver(who: Who, reference: string, tx: number[], f: Fetch = (u, i) => fetch(u, i)): Promise<boolean> {
  try {
    const beef = Utils.toHex(Transaction.fromAtomicBEEF(tx).toBEEF());
    return (await get(f, `${HOST}/receive-beef/${encodeURIComponent(who.alias)}@bwalletx.com`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ beef, reference }) })).status === 200;
  } catch { return false; }
}
