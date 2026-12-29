/** What a typed line means, and what may be shown. No page and no wallet in here. */

/** Words, keeping "quoted text" together. Curly quotes count: macOS types them by itself. Nothing else is special: no pipes, no $(…), no scripts. */
export const parse = (line: string): string[] => Array.from(line.matchAll(/["“”]([^"“”]*)["“”]?|(\S+)/g), (m) => m[1] ?? m[2]);

/** Plain text from anywhere else: no control, hidden or direction-changing characters (the joiners some scripts and emoji need stay). One line. */
export const plain = (s: unknown, max = 200): string => Array.from(String(s ?? '').replace(/(?![\u200c\u200d])[\p{C}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim()).slice(0, max).join('');

/** Looks like recovery words or a private key. Never run, shown or kept. Wrong now and then, which costs nothing: no command is this long. */
export function secret(text: string): boolean {
  let run = 0;
  // Any alphabet (word lists exist in many), however they're numbered, quoted or joined.
  for (const w of text.normalize('NFKC').split(/[\s,;:._/|\\"'“”‘’«»()[\]{}<>#*=+\-–—、。]+/)) { if (!w || /^\d+$/.test(w)) continue; run = /^\d{0,2}[\p{L}\p{M}]{1,10}$/u.test(w) ? run + 1 : 0; if (run >= 12) return true; }
  const joined = text.replace(/(?<=\b[0-9a-f]{2})[\s:]+(?=[0-9a-f]{2}\b)/gi, ''); // aa:bb:cc, as some tools print keys
  return /(^|[^0-9a-z]|0x)[0-9a-f]{64}($|[^0-9a-z])/i.test(joined) || /(^|[^0-9a-z])([5KLc9][1-9A-HJ-NP-Za-km-z]{50,51}|[xt]prv[1-9A-HJ-NP-Za-km-z]{60,})/i.test(text) || /BEGIN [A-Z ]*PRIVATE KEY/.test(text);
}

/** "1", "$1", "0.50": dollars, in whole cents. Null when it isn't an amount. */
export function cents(s: string): number | null {
  const m = /^\$?(\d{1,6})(?:\.(\d{1,2}))?$/.exec(s);
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
}
/** The most BSV one send may be, whatever the price is said to be: a wrong price mustn’t turn $100 into a fortune. Review when BSV is under $8 or over $200. */
export const MOST_SATS = 15 * 1e8;
export const toSats = (c: number, usdPerBsv: number) => Math.round((c / 100 / usdPerBsv) * 1e8);
export const usd = (c: number) => `$${(c / 100).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const bsv = (sats: number) => `${(sats / 1e8).toFixed(8)} BSV`;
/** A token amount in its smallest steps, as people write it. */
export function units(raw: string, dec: number): string {
  if (!/^\d{1,40}$/.test(raw) || !(dec >= 0 && dec <= 18)) return '?';
  const all = raw.padStart(dec + 1, '0'), whole = all.slice(0, all.length - dec).replace(/\B(?=(\d{3})+$)/g, ','), rest = dec ? all.slice(-dec).replace(/0+$/, '') : '';
  return rest ? `${whole}.${rest}` : whole;
}
export const shortKey = (k: string) => `${k.slice(0, 6)}…${k.slice(-4)}`;

/** "$sam", "sam" or "sam@bwalletx.com" → "sam". Null for anything else: other services' names aren't checked here, so they aren't paid here. */
export function alias(s: string): string | null {
  const m = /^\$?([a-z0-9](?:[a-z0-9_-]{0,30}[a-z0-9])?)(?:@bwalletx\.com)?$/i.exec(s.trim());
  return m ? m[1].toLowerCase() : null;
}
