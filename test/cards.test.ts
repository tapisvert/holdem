import assert from 'node:assert/strict';
import { test } from 'node:test';
import { compareHands, describeHand, evaluate, freshDeck } from '../src/cards.ts';

const value = (s: string) => evaluate(s.split(' '));

test('every five-card hand falls in its category as often as it should', () => {
  // The known counts over all C(52, 5) hands.
  const want = [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40];
  const got = new Array<number>(9).fill(0);
  const d = freshDeck();
  for (let a = 0; a < 48; a++)
    for (let b = a + 1; b < 49; b++)
      for (let c = b + 1; c < 50; c++)
        for (let e = c + 1; e < 51; e++) for (let f = e + 1; f < 52; f++) got[evaluate([d[a], d[b], d[c], d[e], d[f]])[0]]++;
  assert.deepEqual(got, want);
});

test('seven cards are worth their best five', () => {
  const d = freshDeck();
  let seed = 1;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const seen = new Set<number>();
  for (let n = 0; n < 20000; n++) {
    for (let i = 0; i < 7; i++) {
      const j = i + rnd(52 - i);
      [d[i], d[j]] = [d[j], d[i]];
    }
    const seven = d.slice(0, 7);
    let best = [-1];
    for (let i = 0; i < 6; i++)
      for (let j = i + 1; j < 7; j++) {
        const v = evaluate(seven.filter((_, k) => k !== i && k !== j));
        if (compareHands(v, best) > 0) best = v;
      }
    assert.deepEqual(evaluate(seven), best, seven.join(' '));
    seen.add(best[0]);
  }
  assert.ok(seen.size >= 8, 'the sample reached the rare hands');
});

test('ties are broken by the right cards', () => {
  const order = [
    'As Kd Qh Jc 9s',
    '2s 2d 5h 4c 3s',
    '2s 2d Ah Kc 3s',
    'As Ad 5h 4c 3s',
    '3s 3d 2h 2c 4s',
    '3s 3d 2h 2c As',
    '2s 2d 2h 4c 3s',
    'As 2d 3h 4c 5s',
    '2d 3h 4c 5s 6s',
    'Ts Jd Qh Kc As',
    '2s 3s 4s 5s 7s',
    '2s 2d 2h Ac As',
    '3s 3d 3h 2c 2s',
    '2s 2d 2h 2c 3s',
    'As 2s 3s 4s 5s',
    '2s 3s 4s 5s 6s',
    'Ts Js Qs Ks As',
  ].map(value);
  for (let i = 1; i < order.length; i++) assert.ok(compareHands(order[i], order[i - 1]) > 0, `hand ${i}`);
  assert.equal(compareHands(value('As Kd Qh Jc 9s 2d 3h'), value('Ad Ks Qc Jh 9d 3c 2h')), 0, 'cards six and seven do not count');
  assert.equal(compareHands(value('As Ad Ks Kd Qs Qd Jh'), value('As Ad Ks Kd Qs 2d 3h')), 0, 'nor does a third pair');
});

test('names', () => {
  assert.equal(describeHand(value('As 2d 3h 4c 5s')), 'straight, five high');
  assert.equal(describeHand(value('6s 6d 6h As Ad')), 'full house, sixes over aces');
  assert.equal(describeHand(value('Ts Js Qs Ks As')), 'royal flush');
});
