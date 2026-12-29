/** Pretend people with real signatures, and a name service that can be told to cheat. */
import { P2PKH, PrivateKey, ProtoWallet, Utils } from '@bsv/sdk';
import { scriptFor } from '../src/names.ts';
const key = (n: number) => new PrivateKey(n), pub = (n: number) => key(n).toPublicKey().toString();
const sign = async (n: number, words: string) => Utils.toHex((await new ProtoWallet(key(n)).createSignature({ data: Utils.toArray(words, 'utf8'), protocolID: [2, 'bwallet paymail'], keyID: '1', counterparty: 'anyone' })).signature);
export type Cheat = '' | 'unsigned' | 'other-key' | 'other-name' | 'swapped' | 'passed' | 'cheap' | 'forward' | 'address' | 'amount' | 'more' | 'down' | 'untold';
export const people: Record<string, number> = { sam: 501, mira: 502 };
export const service = (cheat: () => Cheat, seen: { url: string; body?: string }[] = []) => async (url: string, init?: RequestInit): Promise<Response> => {
  const u = new URL(url), json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status }), c = cheat();
  seen.push({ url, body: init?.body as string | undefined });
  if (u.host === 'api.whatsonchain.com') return json({ rate: c === 'cheap' ? 0.1 : 20 });
  if (c === 'down') throw new TypeError('Failed to fetch');
  const seq = c === 'passed' ? 2 : 1, swapped = c === 'swapped' || c === 'passed'; // a new key, properly signed by itself
  const m = /\/api\/paymail\/(id|p2p-destination|receive-beef)\/([^@]+)@bwalletx\.com$/.exec(u.pathname), old = m ? people[m[2]] : 0, n = old && swapped ? 777 : old;
  if (!m || !n) return json({ error: 'not-found' }, 404);
  if (m[1] === 'id') {
    const served = c === 'other-key' ? 666 : n, name = c === 'other-name' ? 'mira' : m[2], f = `bwallet-paymail|v1|bind|alias=${name}|identityKey=${pub(n)}|seq=${seq}|timestamp=5`;
    return json({ pubkey: pub(served), ...(c === 'unsigned' ? {} : { binding: { alias: name, seq, timestamp: '5', signature: await sign(n, f), ...(c === 'passed' ? { handover: { from: pub(old), releaseTimestamp: '6', releaseSignature: await sign(old, `bwallet-paymail|v1|release|alias=${m[2]}|identityKey=${pub(old)}|seq=${seq}|timestamp=6|to=${pub(n)}`) } } : {}) } }), ...(c === 'forward' ? { forward: { to: 'mira' } } : {}) });
  }
  if (m[1] === 'receive-beef') return json({}, c === 'untold' ? 500 : 200);
  const sats = JSON.parse(String(init?.body)).satoshis as number;
  return json({ reference: 'ref1', outputs: [{ derivationPrefix: 'cA==', derivationSuffix: 'cw==', satoshis: c === 'amount' ? sats * 2 : sats, script: c === 'address' ? new P2PKH().lock(key(666).toAddress()).toHex() : scriptFor(pub(n), 'cA==', 'cw==') }, ...(c === 'more' ? [{ satoshis: 5, script: 'ff' }] : [])] });
};
