/** The wallet: who you are, what it lets this app read, and paying. Every payment is approved in the wallet itself. */
type Output = { lockingScript: string; satoshis: number; outputDescription: string };
export type Wallet = { getPublicKey(a: { identityKey: true }): Promise<{ publicKey: string }>; createAction(a: { description: string; labels: string[]; outputs: Output[]; options: object }): Promise<{ txid?: string; tx?: number[] }>; forget?(): Promise<void> };
export type Totals = { sats: number; tokens: { id: string; sym?: string; dec?: number; amountRaw?: string }[] };
export type Items = { items: { name?: unknown; collection?: { name?: unknown } | null }[]; more?: boolean };
type Extension = { getBalanceSummary?(): Promise<Totals>; getCollectiblesSummary?(): Promise<Items>; openWallet?(o?: { toggle: true }): Promise<{ opened?: string; closed?: true } | undefined> };
type Option = { id: string; kind: string; isBwalletX?: boolean; wallet?: unknown; connect(o?: unknown): Promise<{ wallet: Wallet | null; identityKey: string | null }> };
type Connector = { discoverWallets(o: { probeLocal?: boolean; pairing?: () => unknown }): Promise<Option[]>; chooseWallet(list: Option[], o?: { title?: string }): Promise<Option | null>; pairingModal(): unknown; isTouchDevice?(): boolean; hasReturnFragment?(): boolean; resumeReturnedPairing?(): Promise<{ wallet: Wallet } | null>; clearPairing?(): Promise<void> };
const connector = () => (window as unknown as { bWalletXConnect?: Connector }).bWalletXConnect;
export const extension = () => (window as unknown as { CWI?: Extension }).CWI;
const REMEMBER = 'bterminalx-identity', KEY = /^0[23][0-9a-f]{64}$/;
let wallet: Wallet | null = null, busy = false, inBrowser = false;
let who: string | null = (() => { try { const k = localStorage.getItem(REMEMBER); return k && KEY.test(k) ? k : null; } catch { return null; } })();
function set(key: string | null) { who = key; try { key ? localStorage.setItem(REMEMBER, key) : localStorage.removeItem(REMEMBER); } catch { /* this visit only */ } }
async function take(from: { wallet: Wallet | null; identityKey?: string | null }, extensionIs: boolean) {
  if (!from.wallet) throw new Error('That wallet can’t be used here.');
  const key = (from.identityKey ?? (await from.wallet.getPublicKey({ identityKey: true })).publicKey).toLowerCase();
  if (!KEY.test(key)) throw new Error('That wallet didn’t say who it is.');
  wallet = from.wallet; inBrowser = extensionIs; set(key);
}
export const identity = () => who;
export const connecting = () => busy;
/** True when the connected wallet is the extension in this browser: only that one is asked for totals, and only that one pays. */
export const beside = () => inBrowser;
export async function connect(): Promise<boolean> {
  const C = connector();
  if (!C) throw new Error('The wallet connection didn’t load. Reload the page and try again.');
  if (busy) return false;
  busy = true;
  try {
    const touch = !!C.isTouchDevice?.(), choice = await C.chooseWallet(await C.discoverWallets({ probeLocal: false, pairing: () => C.pairingModal() }), { title: 'Connect a wallet to bTerminalX' });
    if (!choice) return false;
    await take(await choice.connect(touch ? { login: { nonce: crypto.randomUUID(), expiresAt: Date.now() + 5 * 60_000 } } : undefined), !!choice.isBwalletX && choice.kind !== 'pairing' && !!extension());
    return true;
  } finally { busy = false; }
}
/** The wallet, for a command. Somebody who connected before and has the extension isn't asked which wallet again. */
export async function useWallet(): Promise<Wallet> {
  if (wallet) return wallet;
  if (who && extension()) {
    const here = (await connector()?.discoverWallets({ probeLocal: false }))?.find((o) => o.isBwalletX && o.kind !== 'pairing');
    if (here) { await take(await here.connect(), true); return wallet!; }
  }
  throw new Error('No wallet is connected. Type login.');
}
export async function finishReturn(): Promise<boolean> {
  const C = connector();
  if (!C?.hasReturnFragment?.() || !C.resumeReturnedPairing) return false;
  const back = await C.resumeReturnedPairing();
  if (back) await take(back, false);
  return !!back;
}
export async function disconnect() {
  // Tell the extension too: it then asks before this site is let back in, and stops its reads. Other rights stay until “Remove all access” in the wallet.
  window.postMessage({ type: 'bwallet:disconnect' }, location.origin);
  const old = wallet; wallet = null; inBrowser = false; set(null);
  if (old?.forget) await Promise.race([old.forget().catch(() => {}), new Promise((done) => setTimeout(done, 3000))]); else await connector()?.clearPairing?.();
}
/** What went wrong with the wallet, in words. */
export function trouble(e: unknown): string {
  const x = e as { code?: string; message?: string };
  if (x?.code === 'ERR_PERMISSION_DENIED' || /den(y|ied)|reject|cancel|refus/i.test(x?.message ?? '')) return 'Your wallet said no. Nothing was shared or sent.';
  if (/lock/i.test(`${x?.code} ${x?.message}`)) return 'Your wallet is locked. Unlock it, then try again.';
  return x?.message || 'Your wallet didn’t answer. Try again.';
}
/** After asking for a payment: only a clear no means nothing went out. */
export const clearNo = (e: unknown) => { const x = e as { code?: string; message?: string; maybeSent?: boolean }; return x?.maybeSent !== true && x?.code !== 'NO_ANSWER_MAYBE_SENT' && (x?.code === 'ERR_PERMISSION_DENIED' || x?.code === 'WERR_INSUFFICIENT_FUNDS' || /^(user )?(denied|rejected|cancelled)|insufficient|not enough/i.test(x?.message ?? '')); };
