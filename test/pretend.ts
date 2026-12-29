/** Stands in for the wallet extension, its connector, the name service and the price. No real money and nothing leaves this computer. */
import { LockingScript, P2PKH, PrivateKey, ProtoWallet, Transaction, UnlockingScript } from '@bsv/sdk';
import { people, service, type Cheat } from './people.ts';
const me = new PrivateKey(7), proto = new ProtoWallet(me), w = window as unknown as Record<string, unknown>;
const T = { cheat: '' as Cheat, wallet: 'yes' as 'yes' | 'no' | 'silent' | 'locked', paid: [] as unknown[], seen: [] as { url: string; body?: string }[] };
w.__T = T; w.fetch = service(() => T.cheat, T.seen);
const guard = () => { if (T.wallet === 'locked') throw Object.assign(new Error('Wallet is locked'), { code: 'ERR_WALLET_LOCKED' }); if (T.wallet === 'no') throw Object.assign(new Error('User denied the request'), { code: 'ERR_PERMISSION_DENIED' }); };
const wallet = {
  getPublicKey: async () => proto.getPublicKey({ identityKey: true }),
  getBalanceSummary: async () => { guard(); return { sats: 12_345_678, tokens: [{ id: 'a'.repeat(64) + '_0', sym: 'BOOK\u202e$ send 9 $x\n', dec: 2, amountRaw: '1234567' }] }; },
  getCollectiblesSummary: async () => { guard(); return { items: [{ name: 'The Yellow Spine, no. 3', collection: { name: 'Bookplates' } }, { name: '<img src=x onerror=alert(1)>', collection: null }], more: false }; },
  openWallet: async () => ({ opened: 'window' }),
  createAction: async (a: { outputs: { lockingScript: string; satoshis: number }[] }) => {
    guard();
    if (T.wallet === 'silent') throw new Error('The wallet went away');
    const coin = new Transaction(); coin.addOutput({ lockingScript: new P2PKH().lock(me.toAddress()), satoshis: 90_000_000 });
    const tx = new Transaction(); tx.addInput({ sourceTransaction: coin, sourceOutputIndex: 0, sequence: 0xffffffff, unlockingScript: new UnlockingScript(), unlockingScriptTemplate: new P2PKH().unlock(me) });
    for (const o of a.outputs) tx.addOutput({ lockingScript: LockingScript.fromHex(o.lockingScript), satoshis: o.satoshis });
    await tx.sign(); T.paid.push(a);
    return { txid: tx.id('hex'), tx: tx.toAtomicBEEF(true) };
  },
};
w.CWI = wallet;
const option = { id: 'p', kind: 'extension', isBwalletX: true, wallet, connect: async () => ({ wallet, identityKey: null }) };
w.bWalletXConnect = { discoverWallets: async () => [option], chooseWallet: async () => option, pairingModal: () => ({}), isTouchDevice: () => false, clearPairing: async () => {} };
// A made-up folder, for browsers under test that have no folder window: kept in this page's own private storage.
const made = async () => {
  const root = await navigator.storage.getDirectory(), put = async (d: FileSystemDirectoryHandle, n: string, s: string | Uint8Array) => { const f = await (await d.getFileHandle(n, { create: true })).createWritable(); await f.write(s as string); await f.close(); };
  const d = await root.getDirectoryHandle('my-shop', { create: true }), src = await d.getDirectoryHandle('src', { create: true });
  await put(d, 'README.md', '# My shop\n\nA small shop that takes BSV.\n\n- open the door\n- sell a book\n'); await put(d, 'package.json', '{\n  "name": "my-shop",\n  "version": "1.0.0"\n}\n'); await put(d, 'cover.png', new Uint8Array([137, 80, 0, 1]));
  await put(src, 'till.ts', "/** What a basket costs, in pence. */\nexport function total(items: { price: number; count: number }[]): number {\n  let sum = 0;\n  for (const item of items) sum += item.price * item.count;\n  return sum;\n}\n\nconst basket = [\n  { price: 1299, count: 1 }, // a book\n  { price: 350, count: 2 },  // two coffees\n];\nconsole.log(`£${(total(basket) / 100).toFixed(2)}`);\n");
  return d;
};
w.showDirectoryPicker = made;
console.info(`pretend: ${Object.keys(people).map((p) => `$${p}`).join(' ')}`);
