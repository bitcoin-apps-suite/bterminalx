import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alias, cents, MOST_SATS, toSats, parse, plain, secret, units, usd } from '../src/words.ts';

test('a line is only ever words', () => {
  assert.deepEqual(parse('open "my file.txt"'), ['open', 'my file.txt']);
  assert.deepEqual(parse('price | send 5 $x; $(whoami)'), ['price', '|', 'send', '5', '$x;', '$(whoami)']);
});
test('amounts are dollars and whole cents, or nothing', () => {
  assert.deepEqual(['1', '$1', '0.5', '12.34', '1,000', '1e3', '-1', '1.234', 'NaN', '', '0x10', '１'].map(cents), [100, 100, 50, 1234, null, null, null, null, null, null, null, null]);
  assert.equal(usd(123456), '$1,234.56'); assert.equal(units('1234567', 2), '12,345.67'); assert.equal(units('5', 8), '0.00000005'); assert.equal(units('100', 0), '100'); assert.equal(units('1e9', 2), '?');
});
test('a wrong price can’t make a small payment huge', () => {
  assert.equal(toSats(100, 20), 5_000_000); assert.ok(toSats(10_000, 13.8) < MOST_SATS); assert.ok(toSats(10_000, 0.1) > MOST_SATS);
});
test('only our own names', () => {
  assert.deepEqual(['$Sam', 'sam', 'sam@bwalletx.com', 'sam@evil.com', '$sаm', '../x', '1BoatSLRHtKNngkdXEeobR76b53LETtpyT_too_long_for_a_name', '$'].map(alias), ['sam', 'sam', 'sam', null, null, null, null, null]);
});
test('text from elsewhere can’t move, hide or start a new line', () => {
  assert.equal(plain('a\u202eb\u0000c\n$ send 9 $x'), 'a b c $ send 9 $x'); assert.equal(plain('👩‍👧 hi'), '👩‍👧 hi'); assert.equal(Array.from(plain('😀'.repeat(300))).length, 200);
});
test('recovery words and keys are recognised, ordinary commands aren’t', () => {
  // Not a wallet: these twelve fail the checksum on purpose. Keep it that way.
  const twelve = 'zebra apple river candle orbit velvet mango pillow ginger tunnel anchor maple';
  for (const bad of [twelve, `send 1 ${twelve}`, twelve.split(' ').map((w, i) => `${i + 1}. ${w}`).join('\n'), twelve.toUpperCase(), twelve.replaceAll(' ', ', '), 'a'.repeat(64), `name ${'0f'.repeat(32)}`, 'K' + 'x'.repeat(51), '5' + 'J'.repeat(50), 'xprv9s21ZrQH143K' + 'a'.repeat(95), '-----BEGIN PRIVATE KEY-----', twelve.replaceAll(' ', '-'), twelve.split(' ').map((w, i) => `#${i + 1}: "${w}"`).join(' '), 'ábaco abdomen abeja abierto abogado abono aborto abrazo abrir abuelo abuso acabar', '的 一 是 在 不 了 有 和 人 这 中 大', `0x${'ab'.repeat(32)}`, Array(32).fill('ab').join(':'), Array(32).fill('0F').join(' ')]) assert.equal(secret(bad), true, bad.slice(0, 40));
  for (const ok of ['send 1 $sam', 'open src/components/Button.tsx', 'help', 'name 02' + 'ab'.repeat(32), 'open "a long file name with a few words.txt"']) assert.equal(secret(ok), false, ok);
});
