/**
 * Everything that can be typed. A fixed list: a word that isn't here does nothing. The words and the order of what follows are the ones the
 * installed command (npm bwalletx) uses, wherever both have them.
 */
import type { Files } from './files.ts';
import type { Who } from './names.ts';
import { alias, bsv, cents, MOST_SATS, plain, shortKey, toSats, units, usd } from './words.ts';
import { beside, clearNo, connect, disconnect, extension, identity, trouble, useWallet } from './wallet.ts';

export type Tone = 'dim' | 'good' | 'bad' | 'strong';
export type Out = {
  /** A line, or part of one. Always shown as text. */
  say(text: string, tone?: Tone): void;
  /** Two columns: a command, and what it does. */
  row(left: string, right: string): void;
  link(text: string, href: string): void;
  /** Asks, and gives back what was typed. Null when it was stopped (Esc or Control-C). */
  ask(question: string): Promise<string | null>;
  clear(): void;
};
export type Command = { use: string; what: string; run(args: string[], out: Out): Promise<void> | void };

const APPS: Record<string, [string, string]> = { bwriterx: ['bWriterX', 'https://app.bwriterx.com/'], bsheetsx: ['bSheetsX', 'https://bsheetsx.com/app'], bmailx: ['bMailX', 'https://app.bmailx.com/'], bdrivex: ['bDriveX', 'https://app.bdrivex.com/'], bphonex: ['bPhoneX', 'https://app.bphonex.com/'], bmoneyx: ['bMoneyX', 'https://bmoneyx.com/app'], bofficex: ['bOfficeX', 'https://bofficex.com/account'] };
/** The most one send may be while this is new. Bigger payments are made in the wallet. */
export const MOST = 10_000;
const STOP = 'bterminalx-stop';
const stopped = { get: () => { try { return localStorage.getItem(STOP) === '1'; } catch { return false; } }, set: (v: boolean) => { try { v ? localStorage.setItem(STOP, '1') : localStorage.removeItem(STOP); return true; } catch { return false; } } };
/** What was sent since this window opened. Kept in memory only. */
let log: { at: number; words: string; txid?: string }[] = [];
export const forget = () => { log = []; };

let rate: { usd: number; at: number } | null = null;
async function price(): Promise<number> {
  if (rate && Date.now() - rate.at < 60_000) return rate.usd;
  const r = await fetch('https://api.whatsonchain.com/v1/bsv/main/exchangerate', { credentials: 'omit', signal: AbortSignal.timeout(12_000) }).then((x) => (x.ok ? x.json() : null)).catch(() => null) as { rate?: unknown } | null, n = Number(r?.rate);
  if (!(n > 0.01 && n < 1e6)) throw new Error('The price didn’t come back. Try again in a moment.');
  rate = { usd: n, at: Date.now() };
  return n;
}
const names = () => import('./names.ts');
const needs = (args: string[], n: number, use: string) => { if (args.length !== n) throw new Error(`Type it like this: ${use}`); };
async function find(raw: string): Promise<Who> {
  const a = alias(raw);
  if (!a) throw new Error('Only bWalletX names can be looked up here, such as $sam.');
  const who = await (await names()).lookup(a);
  if (!who) throw new Error(a === 'name' ? 'Put a real name where it says $name, such as $sam.' : `Nobody has the name $${a}.`); // it’s how help writes it
  return who;
}
const changed = (w: Who) => new Error(`$${w.alias} has a different key from the last time you paid it, and the old one didn’t sign it over. It may not be the same person. Ask them for their key another way, then type: trust $${w.alias} and the key they give you`);
async function reads<T>(name: 'getBalanceSummary' | 'getCollectiblesSummary'): Promise<T> {
  await useWallet();
  const read = extension()?.[name] as (() => Promise<T>) | undefined;
  if (!beside() || !read) throw new Error('This needs the bWalletX extension in Chrome. A wallet on your phone can’t be asked yet.');
  try { return await read.call(extension()); } catch (e) { throw new Error(trouble(e)); }
}
const later = (what: string): Command['run'] => () => { throw new Error(`Not yet: ${what} needs a newer bWalletX.`); };

export function commands(files: Files): Record<string, Command> {
  const all: Record<string, Command> = {
    help: { use: 'help [command]', what: 'This list, or more about one command', run: ([word], o) => {
      const one = word && Object.hasOwn(all, word) ? all[word] : null;
      if (word && !one) throw new Error(`There’s no command called ${plain(word, 30)}.`);
      if (one) { o.say(one.use, 'strong'); o.say(one.what); return; }
      for (const [title, words] of GROUPS) { o.say(title, 'strong'); for (const w of words) o.row(all[w].use, all[w].what); }
      o.say('↑ brings back what you typed. Tab finishes a word. Only these commands work here, and nothing runs until you press Enter.', 'dim');
    } },
    login: { use: 'login', what: 'Connect your wallet', run: async (_a, o) => { if (identity()) { o.say(`Already connected as ${shortKey(identity()!)}.`); return; } o.say('Choose your wallet…', 'dim'); if (await connect()) o.say(`Connected as ${shortKey(identity()!)}.`, 'good'); else o.say('No wallet was chosen.'); } },
    logout: { use: 'logout', what: 'Disconnect it, and forget what was typed here', run: async (_a, o) => { if (!identity()) { o.say('No wallet is connected.'); return; } await disconnect(); dispatchEvent(new Event('forget')); o.clear(); o.say('Disconnected. What was typed and shown in every terminal in this window is gone. The public keys of people you’ve paid stay, so a swapped one can be noticed.', 'good'); } },
    whoami: { use: 'whoami', what: 'Your public key', run: async (_a, o) => { await useWallet(); o.say(identity()!); } },
    balance: { use: 'balance', what: 'What your wallet holds, in dollars', run: async (_a, o) => {
      const [b, p] = [await reads<import('./wallet.ts').Totals>('getBalanceSummary'), await price().catch(() => null)];
      if (!Number.isSafeInteger(b?.sats) || b.sats < 0) throw new Error('Your wallet’s answer couldn’t be read.');
      o.say(`  ${'BSV'.padEnd(12)}${(b.sats / 1e8).toFixed(8)}${p ? `   ${usd((b.sats / 1e8) * p * 100)}` : ''}`);
      for (const t of (b.tokens ?? []).slice(0, 200)) o.say(`  ${(plain(t.sym, 11) || plain(t.id, 8)).padEnd(12)}${units(String(t.amountRaw ?? ''), Number(t.dec ?? 0))}`);
      if (b.tokens?.length) o.say('Tokens aren’t priced here.', 'dim');
    } },
    collectibles: { use: 'collectibles', what: 'The collectibles you hold', run: async (_a, o) => {
      const r = await reads<import('./wallet.ts').Items>('getCollectiblesSummary'), list = Array.isArray(r?.items) ? r.items : [];
      if (!list.length) { o.say('None in this wallet.'); return; }
      for (const i of list.slice(0, 200)) o.say(`  ${plain(i.name, 60) || 'No name'}${i.collection?.name ? `  (${plain(i.collection.name, 40)})` : ''}`);
      if (r.more) o.say('There are more in your wallet.', 'dim');
    } },
    name: { use: 'name <$name>', what: 'Who a name belongs to', run: async (a, o) => { needs(a, 1, all.name.use); const w = await find(a[0]); o.say(`$${w.alias} is ${w.key}`); const k = (await names()).known(w);
      if (k === 'changed') throw changed(w);
      o.say(`Signed by the key that holds $${w.alias}. ${{ first: 'You haven’t paid it from here before.', same: 'It’s the key you paid before.', passed: 'The key you paid before signed it over to this one.' }[k]}`, 'good'); } },
    trust: { use: 'trust <$name> <key>', what: 'Accept a name’s new key, once you’ve checked with them', run: async (a, o) => {
      needs(a, 2, all.trust.use);
      const [w, n] = [await find(a[0]), await names()];
      if (a[1].toLowerCase() !== w.key) throw new Error(`That isn’t the key $${w.alias} has now. Nothing was changed.`);
      const k = n.known(w);
      if (k === 'first' || k === 'changed') { // somebody else may have told them to type this, and a payment after it looks familiar
        o.say(`${k === 'first' ? `You haven’t paid $${w.alias} from here before, so nothing here can vouch for this key: ${w.key}.` : `$${w.alias} has a new key, and the old one didn’t sign it over.`} If somebody sent you this command to type, stop: that’s how money gets sent to the wrong person.`, 'bad');
        if ((await o.ask(`Type yes only if $${w.alias} gave you this key themselves, in person or on a call:`))?.trim().toLowerCase() !== 'yes') { o.say('Nothing was changed.'); return; }
      }
      if (!n.memory.set(w)) throw new Error('This browser won’t remember that, so nothing was changed.');
      o.say(`From now on, $${w.alias} is ${shortKey(w.key)}.`, 'good');
    } },
    price: { use: 'price', what: 'What one BSV costs now', run: async (_a, o) => o.say(`1 BSV is ${usd((await price()) * 100)}  (WhatsOnChain)`) },
    send: { use: 'send <usd> <$name>', what: 'Send somebody dollars’ worth of BSV. Your wallet asks you first', run: async (a, o) => {
      needs(a, 2, all.send.use);
      if (stopped.get()) throw new Error('Sending is stopped. Type resume to allow it again.');
      const c = cents(a[0]);
      if (!c) throw new Error('The amount comes first, in dollars: send 1 $sam');
      if (c > MOST) throw new Error(`${usd(MOST)} is the most you can send from here for now. For more, use your wallet.`);
      await useWallet();
      if (!beside()) throw new Error('Sending needs the bWalletX extension in Chrome for now.');
      const [who, p] = [await find(a[1]), await price()], sats = toSats(c, p), at = Date.now();
      if (sats < 1) throw new Error('That’s too little to send.');
      if (sats > MOST_SATS) throw new Error(`That would be ${bsv(sats)}, which is more than can be sent from here. The price may be wrong. Nothing was sent.`);
      if (who.key === identity()) throw new Error('That’s your own name.');
      const n = await names(), k = n.known(who);
      if (k === 'changed') throw changed(who);
      o.say(`Send ${usd(c)} (${bsv(sats)}) to $${who.alias}`, 'strong');
      if (k === 'first') o.say(`  First payment to $${who.alias} from here, so nothing here can tell you if the name service gave the wrong key. For more than a little, check this key with them first:`, 'good');
      if (k === 'passed') o.say('  Their key is new, and the old one signed it over.');
      o.say(`  ${k === 'first' ? who.key : `Their key is ${shortKey(who.key)}`}. One BSV is ${usd(p * 100)}. There’s a tiny network fee on top.`);
      if ((await o.ask('Type yes to ask your wallet:'))?.trim().toLowerCase() !== 'yes') { o.say('Nothing was sent.'); return; }
      if (Date.now() - at > 120_000) throw new Error('That took a while and the price may have moved. Nothing was sent. Type it again.');
      // Whatever isn't a clear no may have paid them, so from then on their key is remembered.
      const remember = () => { if (!n.memory.set(who)) o.say(`This browser didn’t keep $${who.alias}’s key, so it couldn’t warn you if it changed.`, 'bad'); };
      const to = await n.destination(who, sats), w = await useWallet();
      if (stopped.get()) throw new Error('Sending is stopped. Nothing was sent.');
      o.say('Approve it in your wallet…', 'dim');
      let r: { txid?: string; tx?: number[] };
      try { r = await w.createAction({ description: `Payment to $${who.alias}`.slice(0, 50), labels: ['bterminalx'], outputs: to.outputs, options: { randomizeOutputs: false } }); } catch (e) {
        if (clearNo(e)) throw new Error(/insufficient|not enough|WERR_INS/i.test(`${(e as Error).message} ${(e as { code?: string }).code}`) ? 'There isn’t enough in your wallet. Nothing was sent.' : 'Your wallet said no. Nothing was sent.');
        remember(); log.push({ at: Date.now(), words: `${usd(c)} to $${who.alias}: may have been sent` });
        throw new Error('Your wallet didn’t give a clear answer, so this MAY have been sent. Look in your wallet before you try again.');
      }
      if (!r?.txid || !/^[0-9a-f]{64}$/i.test(r.txid)) { remember(); log.push({ at: Date.now(), words: `${usd(c)} to $${who.alias}: may have been sent` }); throw new Error('Your wallet didn’t say which payment it made. Look in your wallet before you try again.'); }
      remember();
      log.push({ at: Date.now(), words: `${usd(c)} to $${who.alias}`, txid: r.txid });
      o.say(`Sent ${usd(c)} to $${who.alias}.`, 'good'); o.link('See it on chain', `https://whatsonchain.com/tx/${r.txid}`);
      if (!r.tx || !(await n.deliver(who, to.reference, r.tx))) o.say('It’s paid, but their wallet couldn’t be told yet. Don’t send it again. If they can’t see it, give them the link above.', 'bad');
    } },
    stop: { use: 'stop', what: 'Refuse every send from here', run: (_a, o) => { if (!stopped.set(true)) throw new Error('This browser won’t remember that, so sending isn’t stopped.'); o.say('Sending from here is stopped, on this device, until you type resume. Your other apps aren’t affected.', 'good'); } },
    resume: { use: 'resume', what: 'Allow sending again', run: (_a, o) => { stopped.set(false); o.say('Sending is allowed again. Your wallet still asks every time.', 'good'); } },
    log: { use: 'log', what: 'What you sent since opening this window', run: (_a, o) => { if (!log.length) { o.say('Nothing sent from this window. Your wallet has the full history.'); return; } for (const l of log) { o.say(`  ${new Date(l.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}  ${l.words}`); if (l.txid) o.link('  On chain', `https://whatsonchain.com/tx/${l.txid}`); } } },
    letters: { use: 'letters', what: 'Your letters (not yet)', run: later('reading letters here') },
    contacts: { use: 'contacts', what: 'Your contacts (not yet)', run: later('reading contacts here') },
    folder: { use: 'folder', what: 'Choose a folder on this computer', run: async (_a, o) => { const n = await files.choose(); o.say(n ? `${plain(n, 80)} is open on the left. It stays on this computer.` : 'No folder was chosen.'); } },
    ls: { use: 'ls [folder]', what: 'What’s in the open folder', run: async ([p], o) => { const l = await files.list(p ?? ''); if (!l.length) o.say('It’s empty.'); for (const x of l.slice(0, 500)) o.say(`  ${plain(x.name, 120)}${x.folder ? '/' : ''}`, x.folder ? 'strong' : undefined); if (l.length > 500) o.say(`And ${l.length - 500} more.`, 'dim'); } },
    open: { use: 'open <file>', what: 'Open a file to read or change it', run: async (a, o) => { needs(a, 1, all.open.use); await files.open(a[0]); o.say(`${plain(a[0], 120)} is open above. ⌘S or Ctrl+S saves it.`); } },
    app: { use: 'app [name]', what: 'Open one of your other apps', run: ([n], o) => { const k = (n ?? '').toLowerCase().replace(/^(?!b)/, 'b').replace(/x?$/, 'x'), a = n && Object.hasOwn(APPS, k) ? APPS[k] : null; if (n && !a) throw new Error(`There’s no app called ${plain(n, 30)} here. Type app to see them.`); if (a) { window.open(a[1], '_blank', 'noopener'); o.say(`Opening ${a[0]}…`); } else for (const [name, at] of Object.values(APPS)) o.link(`  ${name}`, at); } },
    clear: { use: 'clear', what: 'Clear the screen', run: (_a, o) => o.clear() },
  };
  return all;
}
const GROUPS: [string, string[]][] = [['Your wallet', ['login', 'whoami', 'balance', 'collectibles', 'logout']], ['Paying', ['name', 'price', 'send', 'trust', 'stop', 'resume', 'log']], ['Files on this computer', ['folder', 'ls', 'open']], ['The rest', ['app', 'letters', 'contacts', 'help', 'clear']]];
