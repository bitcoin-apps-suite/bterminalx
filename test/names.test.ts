import assert from 'node:assert/strict';
import { test } from 'node:test';
import { destination, known, lookup, memory, type Memory } from '../src/names.ts';
import { service, type Cheat } from './people.ts';

const as = (c: Cheat) => service(() => c);
test('a name belongs to the key that signed it', async () => {
  const w = (await lookup('sam', as('')))!;
  assert.match(w.key, /^0[23]/); assert.equal(await lookup('nobody', as('')), null);
  for (const c of ['unsigned', 'other-key', 'other-name'] as Cheat[]) await assert.rejects(lookup('sam', as(c)), /isn’t signed by its owner/, c);
  await assert.rejects(lookup('sam', as('forward')), /passed on/); await assert.rejects(lookup('sam', as('down')), /didn’t answer/);
});
test('a new key is only believed when the old one signed it over', async () => {
  const kept = new Map<string, { key: string; seq: number }>(), m: Memory = { get: (a) => kept.get(a) ?? null, set: (w) => { kept.set(w.alias, { key: w.key, seq: w.seq }); return true; } }, first = (await lookup('sam', as('')))!;
  assert.equal(known(first, m), 'first'); m.set(first); assert.equal(known(first, m), 'same');
  const taken = (await lookup('sam', as('swapped')))!; assert.notEqual(taken.key, first.key); assert.equal(known(taken, m), 'changed');
  assert.equal(known((await lookup('sam', as('passed')))!, m), 'passed');
  kept.set('sam', { key: first.key, seq: 3 }); assert.equal(known((await lookup('sam', as('passed')))!, m), 'changed', 'an old handover can’t be served again');
});
test('a record that can’t be read never passes for a first payment, and isn’t written over', async () => {
  const box = new Map<string, string>(), w = (await lookup('sam', as('')))!;
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); } } });
  assert.equal(known(w), 'first'); assert.equal(memory.set({ ...w, seq: 5 }), true); assert.equal(memory.set(w), true); assert.equal(memory.get('sam')!.seq, 5, 'the number never goes down'); const other = (await lookup('mira', as('')))!; memory.set({ ...other, alias: 'sam' }); assert.deepEqual(memory.get('sam'), { key: other.key, seq: 5 }); memory.set(w); assert.equal(known((await lookup('sam', as('passed')))!), 'changed', 'an old handover after an old record'); assert.equal(known(w), 'same');
  for (const bad of ['{', '[]', 'null', '{"sam":"x"}', '{"mira":{"key":"zz","seq":1}}']) { box.set('bterminalx-names', bad); assert.throws(() => known(w), /can’t be read/, bad); assert.equal(memory.set(w), false); assert.equal(box.get('bterminalx-names'), bad); }
});
test('the name service can’t send the money anywhere else, or change how much', async () => {
  const w = (await lookup('sam', as('')))!, good = await destination(w, 5000, as(''));
  assert.deepEqual(good.outputs.map((o) => o.satoshis), [5000]); assert.equal(good.reference, 'ref1');
  await assert.rejects(destination(w, 5000, as('address')), /doesn’t belong to \$sam/); await assert.rejects(destination(w, 5000, as('amount')), /isn’t what you asked for/); await assert.rejects(destination(w, 5000, as('more')), /doesn’t belong/); await assert.rejects(destination(w, 5000, as('down')), /didn’t answer/);
});
