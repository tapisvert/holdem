import assert from 'node:assert/strict';
import { test } from 'node:test';
import { type Context, type Game, replay, Table, ViewTracker } from '@tapisvert/tapis';
import { compareHands, evaluate } from '../src/cards.ts';
import { DEFAULTS, holdem, legal, makePots, type Options, type State, type TableScene } from '../src/game.ts';

// A clock the test moves by hand.
class Clock {
  t = 1_000_000;
  timers: { at: number; fn: () => void; h: number }[] = [];
  n = 0;
  now = () => this.t;
  setTimer = (fn: () => void, ms: number) => (this.timers.push({ at: this.t + ms, fn, h: ++this.n }), this.n);
  clearTimer = (h: unknown) => void (this.timers = this.timers.filter((x) => x.h !== h));
  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      if (!this.timers[0] || this.timers[0].at > end) break;
      const due = this.timers.shift() as { at: number; fn: () => void };
      this.t = due.at;
      due.fn();
    }
    this.t = end;
  }
}

// Seat 0 gets the first button. `decks` fixes the deals, one per hand: the
// dealing order starts left of the button and goes round twice, then the
// board. Whatever a deck leaves out is filled up.
function rig(game: Game<State>, decks: string[]): Game<State> {
  let hand = 0;
  const wrap = (ctx: Context): Context => {
    const real = ctx.rng.shuffle.bind(ctx.rng);
    const rng = Object.create(ctx.rng);
    rng.int = () => ctx.seats - 1;
    rng.shuffle = (deck: string[]) => {
      const text = decks[hand++];
      if (!text) return real(deck);
      const wanted = text.split(' ');
      return [...wanted, ...deck.filter((c) => !wanted.includes(c))];
    };
    return { ...ctx, rng };
  };
  return {
    ...game,
    setup: (ctx) => game.setup(wrap(ctx)),
    act: (s, i, ctx) => game.act(s, i, wrap(ctx)),
    expire: (s, id, ctx) => (game.expire as NonNullable<typeof game.expire>)(s, id, wrap(ctx)),
  };
}

function start(seats: number, decks: string[] = [], options: Partial<Options> = {}, stacks?: number[]) {
  const clock = new Clock();
  let i = 0;
  let game = rig(holdem(options), decks);
  if (stacks) {
    const base = game;
    game = {
      ...base,
      setup(ctx) {
        // Take the difference out before any blind is posted.
        const s = base.setup(ctx);
        s.players.forEach((p, k) => (p.stack += stacks[k] - s.options.stack));
        return s;
      },
    };
  }
  const table = new Table(game, { seats, clock, entropy: (n) => (i++).toString(16).padStart(n * 2, '0') });
  const tokens = Array.from({ length: seats }, (_, k) => table.join(`p${k}`).token);
  const s = () => table.store?.game as State;
  const act = (seat: number, action: string, args: unknown = null) => table.act(tokens[seat], action, args as never);
  const go = (...moves: [number, string, unknown?][]) => {
    for (const [seat, action, args] of moves) {
      const r = act(seat, action, args);
      assert.ok(r.accepted, `seat ${seat} ${action} ${args ?? ''}: ${r.error}`);
    }
  };
  const stacksNow = () => s().players.map((p) => p.stack);
  return { clock, table, tokens, s, act, go, stacksNow };
}

const total = (s: State) => s.players.reduce((n, p) => n + p.stack + (s.street === 'result' ? 0 : p.paid), 0);

test('three players: blinds, order of action, checks, a showdown and the next button', () => {
  // Dealt to seats 1, 2, 0 in turn: seat 1 holds aces, seat 2 kings, seat 0 7-2.
  const g = start(3, ['As Ks 7d Ah Kh 2c 3s 8d 9c Jh 4c']);
  assert.deepEqual(g.stacksNow(), [1000, 990, 980]);
  assert.equal(g.s().toAct, 0, 'left of the big blind');
  assert.match(g.act(1, 'call').error as string, /not your turn/);
  assert.match(g.act(0, 'check').error as string, /a bet of 20/);
  g.go([0, 'call'], [1, 'call']);
  assert.equal(g.s().toAct, 2, 'the big blind still has the option');
  g.go([2, 'check']);
  assert.equal(g.s().street, 'flop');
  assert.deepEqual(g.s().board, ['3s', '8d', '9c']);
  assert.equal(g.s().toAct, 1, 'left of the button from here on');
  g.go([1, 'check'], [2, 'raise', 50], [0, 'fold'], [1, 'call']);
  assert.equal(g.s().street, 'turn');
  g.go([1, 'check'], [2, 'check'], [1, 'check'], [2, 'check']);
  const s = g.s();
  assert.equal(s.street, 'result');
  assert.deepEqual(s.pots, [{ amount: 160, seats: [1, 2], winners: [1] }]);
  assert.deepEqual(g.stacksNow(), [980, 1090, 930]);
  assert.deepEqual(s.players[1].shown, ['As', 'Ah'], 'first left of the button shows first');
  assert.equal(s.players[2].shown, null, 'a beaten hand is mucked');
  assert.equal(s.players[1].best, 'pair of aces');
  g.go([0, 'ready'], [1, 'ready'], [2, 'ready']);
  assert.equal(g.s().hand, 2);
  assert.equal(g.s().button, 1);
});

test('the last to bet on the river shows first, and a later winner shows too', () => {
  const g = start(3, ['As Ks 7d Ah Kh 2c 3s 8d 9c Jh 4c']);
  g.go([0, 'fold'], [1, 'call'], [2, 'check'], [1, 'check'], [2, 'check'], [1, 'check'], [2, 'check']);
  g.go([1, 'check'], [2, 'raise', 40], [1, 'call']);
  assert.deepEqual(g.s().players[2].shown, ['Ks', 'Kh'], 'the bettor shows although beaten');
  assert.deepEqual(g.s().players[1].shown, ['As', 'Ah']);
});

test('everybody folds to a raise: no cards shown, the unmatched part goes back', () => {
  const g = start(3);
  g.go([0, 'raise', 200], [1, 'fold'], [2, 'fold']);
  assert.deepEqual(g.stacksNow(), [1030, 990, 980]);
  assert.deepEqual(g.s().pots, [{ amount: 50, seats: [0], winners: [0] }]);
  assert.ok(g.s().players.every((p) => !p.shown));
  assert.match(g.act(1, 'fold').error as string, /not your turn/);
  g.go([0, 'show']);
  assert.equal(g.s().players[0].shown?.length, 2, 'the winner may show anyway');
});

test('heads-up: the button has the small blind and acts first, then last', () => {
  const g = start(2);
  assert.equal(g.s().button, 0);
  assert.deepEqual(g.stacksNow(), [990, 980]);
  assert.equal(g.s().toAct, 0);
  g.go([0, 'call'], [1, 'check']);
  assert.equal(g.s().toAct, 1);
  g.go([1, 'check'], [0, 'check']);
  assert.equal(g.s().toAct, 1);
});

test('raises: at least the last raise, and a short all-in does not reopen the betting', () => {
  const g = start(4, [], {}, [1000, 1000, 1000, 250]);
  // Button 0, blinds 1 and 2, seat 3 first.
  assert.equal(g.s().toAct, 3);
  g.go([3, 'fold']);
  assert.match(g.act(0, 'raise', 39).error as string, /between 40 and 1000/);
  assert.match(g.act(0, 'raise', 1001).error as string, /between/);
  assert.match(g.act(0, 'raise', 40.5).error as string, /whole/);
  assert.match(g.act(0, 'raise', '60').error as string, /whole/);
  g.go([0, 'raise', 60]);
  assert.match(g.act(1, 'raise', 99).error as string, /between 100/);
  g.go([1, 'raise', 160]);
  assert.match(g.act(2, 'raise', 250).error as string, /between 260/);

  const h = start(4, [], {}, [1000, 1000, 1000, 250]);
  h.go([3, 'call'], [0, 'raise', 200], [1, 'fold'], [2, 'call'], [3, 'raise', 250]);
  assert.equal(h.s().toCall, 250);
  assert.equal(h.s().toAct, 0);
  assert.match(h.act(0, 'raise', 600).error as string, /only call or fold/, 'seat 0 has acted and faces less than a full raise');
  h.go([0, 'call'], [2, 'call']);
  assert.equal(h.s().street, 'flop');

  // With somebody yet to act behind, that player may still raise.
  const k = start(4, [], {}, [1000, 30, 1000, 1000]);
  k.go([3, 'call'], [0, 'call'], [1, 'raise', 30]);
  assert.equal(k.s().toAct, 2);
  assert.deepEqual(legal(k.s(), 2).raise, { min: 50, max: 1000 });
  k.go([2, 'raise', 100]);
  assert.equal(k.s().toAct, 3);
  assert.deepEqual(legal(k.s(), 3).raise, { min: 170, max: 1000 }, 'a full raise reopens it for everybody');
});

test('short all-ins that add up to a full raise do reopen it', () => {
  const g = start(5, [], {}, [1000, 1000, 1000, 145, 220]);
  g.go([3, 'call'], [4, 'call'], [0, 'call'], [1, 'call'], [2, 'check']);
  g.go([1, 'raise', 100], [2, 'call'], [3, 'raise', 125], [4, 'raise', 200], [0, 'fold']);
  assert.deepEqual(legal(g.s(), 1).raise, { min: 300, max: 980 }, 'facing 100 more after betting 100');
  g.go([1, 'call']);
  assert.deepEqual(legal(g.s(), 2).raise, { min: 300, max: 980 });
});

test('when three become two, nobody posts the big blind twice running', () => {
  // Button 0, blinds 1 and 2. Seat 0 loses everything to seat 1.
  const g = start(3, ['As Ks 7d Ah Kh 2c 3s 8d 9c Jh 4c'], {}, [300, 1000, 1000]);
  g.go([0, 'raise', 300], [1, 'call'], [2, 'fold']);
  g.clock.advance(DEFAULTS.dealMs * 4);
  g.go([1, 'ready'], [2, 'ready']);
  const s = g.s();
  assert.equal(s.players[0].place, 3);
  assert.equal(s.button, 2, 'seat 2 had the big blind, so now it has the button and the small one');
  assert.equal(s.players[2].bet, 10);
  assert.equal(s.players[1].bet, 20);
});

test('with somebody all in, beaten hands are shown as well', () => {
  const g = start(3, ['As Ks 7d Ah Kh 2c 3s 8d 9c Jh 4c'], {}, [1000, 100, 1000]);
  g.go([0, 'raise', 100], [1, 'call'], [2, 'call']);
  while (g.s().street !== 'result') g.go([g.s().toAct, 'check']);
  assert.ok(g.s().players.every((p) => p.shown));
});

test('side pots: each goes to the best hand that paid for it', () => {
  // Order 1, 2, 3, 0. Seat 1 aces, seat 2 kings, seat 3 queens, seat 0 junk.
  const g = start(4, ['As Ks Qs 7d Ah Kh Qh 2c 3s 8d 9c Jh 4c'], {}, [1000, 100, 300, 600]);
  g.go([3, 'raise', 600], [0, 'call'], [1, 'call'], [2, 'call']);
  assert.equal(g.s().runout, true);
  assert.ok(g.s().players.every((p) => p.shown), 'all-in hands go face up');
  assert.equal(g.s().board.length, 0);
  for (const n of [3, 4, 5]) {
    g.clock.advance(DEFAULTS.dealMs);
    assert.equal(g.s().board.length, n);
  }
  assert.equal(g.s().street, 'river');
  g.clock.advance(DEFAULTS.dealMs);
  const s = g.s();
  assert.deepEqual(s.pots, [
    { amount: 400, seats: [0, 1, 2, 3], winners: [1] },
    { amount: 600, seats: [0, 2, 3], winners: [2] },
    { amount: 600, seats: [0, 3], winners: [3] },
  ]);
  assert.deepEqual(g.stacksNow(), [400, 400, 600, 600]);
});

test('a split pot, with the odd chip going left of the button', () => {
  // Seats 1 and 2 both play the board's ace-high straight.
  const g = start(3, ['2s 2d 7d 3s 3d 2c As Kd Qh Jc Ts'], { blinds: [[5, 10]] });
  g.go([0, 'raise', 25], [1, 'call'], [2, 'call'], [1, 'check'], [2, 'raise', 10], [0, 'fold'], [1, 'call']);
  g.go([1, 'check'], [2, 'check'], [1, 'check'], [2, 'check']);
  assert.deepEqual(g.s().pots[0].winners, [1, 2]);
  assert.equal(g.s().pots[0].amount, 95);
  assert.deepEqual(g.stacksNow(), [975, 1013, 1012]);
});

test('calling with less than the bet is an all-in, and the others play on', () => {
  const h = start(3, [], {}, [1000, 25, 1000]);
  h.go([0, 'fold'], [1, 'fold']); // seat 1 keeps 15
  h.go([0, 'ready'], [1, 'ready'], [2, 'ready']);
  // Button 1, small blind 2, big blind 0.
  assert.equal(h.s().toAct, 1);
  h.go([1, 'call']);
  assert.equal(h.s().players[1].stack, 0, 'calling 20 with 15 is an all-in');
  h.go([2, 'call'], [0, 'check']);
  assert.equal(h.s().street, 'flop');
  assert.equal(h.s().toAct, 2, 'the other two play on');
});

test('a big blind that cannot be covered ends the betting at once', () => {
  const one: Partial<Options> = { blinds: [[10, 20], [400, 800]], handsPerLevel: 1 };
  // Seat 0 is dealt aces in the second hand.
  const g = start(2, ['', 'As Kd Ah Kh 3s 8d 9c Jc 4c'], one, [1700, 300]);
  g.go([0, 'fold']);
  assert.deepEqual(g.stacksNow(), [1690, 310]);
  g.go([0, 'ready'], [1, 'ready']);
  // Seat 1 posts its last 310 as a small blind of 400; seat 0 posts 800.
  assert.equal(g.s().runout, true);
  assert.equal(g.s().toAct, -1);
  g.clock.advance(DEFAULTS.dealMs * 4);
  assert.equal(g.table.phase, 'finished');
  assert.deepEqual(g.stacksNow(), [2000, 0]);
});

test('time: a check when it is free, else a fold; twice in a row means sitting out', () => {
  const g = start(3);
  g.clock.advance(DEFAULTS.turnMs - 1);
  assert.equal(g.s().toAct, 0);
  g.clock.advance(1);
  assert.equal(g.s().players[0].folded, true);
  assert.equal(g.s().players[0].away, false, 'once can happen to anybody');
  g.go([1, 'call']);
  g.clock.advance(DEFAULTS.turnMs);
  assert.equal(g.s().street, 'flop', 'the big blind checked');
  g.clock.advance(DEFAULTS.turnMs * 2);
  assert.deepEqual(g.s().players.map((p) => p.away), [false, false, true]);
  // Seat 2 now takes a moment instead of the full time.
  g.go([1, 'check']);
  g.clock.advance(2000);
  assert.equal(g.s().street, 'river');
  g.go([1, 'check'], [2, 'raise', 20]);
  assert.equal(g.s().players[2].away, false, 'acting is coming back');
  g.clock.advance(DEFAULTS.turnMs - 1);
  assert.equal(g.s().toAct, 1);
});

test('a table where everybody has left waits, and goes on when somebody is back', () => {
  const g = start(3);
  g.clock.advance(3_600_000);
  const hand = g.s().hand;
  assert.ok(hand < 6, `stopped at hand ${hand}`);
  assert.equal(g.s().street, 'result');
  g.clock.advance(3_600_000);
  assert.equal(g.s().hand, hand);
  g.go([1, 'back']);
  g.clock.advance(DEFAULTS.resultMs);
  assert.equal(g.s().hand, hand + 1);
});

test('agreeing to stop ends the game after the hand, biggest stack first', () => {
  const g = start(3);
  g.go([0, 'stop'], [1, 'stop'], [2, 'stop'], [2, 'stop', false]);
  g.go([0, 'raise', 100], [1, 'fold'], [2, 'fold']);
  assert.equal(g.table.phase, 'playing', 'seat 2 changed its mind');
  g.go([2, 'stop']);
  assert.equal(g.table.phase, 'finished');
  assert.deepEqual(g.table.store?.outcome, { winners: [0], draw: false });
});

test('going out: places, no more cards, and the last one left wins', () => {
  // Everybody all in; seat 1 has the aces.
  const g = start(3, ['As Ks 7d Ah Kh 2c 3s 8d 9c Jh 4c'], {}, [500, 1000, 300]);
  g.go([0, 'raise', 500], [1, 'call'], [2, 'call']);
  g.clock.advance(DEFAULTS.dealMs * 4);
  assert.equal(g.table.phase, 'finished');
  assert.deepEqual(g.s().players.map((p) => p.place), [2, 1, 3], 'the bigger stack finishes higher');
  assert.deepEqual(g.table.store?.outcome?.winners, [1]);
});

test('makePots merges equal stakes and counts folded chips', () => {
  assert.deepEqual(makePots([50, 50, 20], [0, 1]), [{ amount: 120, seats: [0, 1], winners: [] }]);
  assert.deepEqual(makePots([10, 60, 60, 35], [0, 1, 2]), [
    { amount: 40, seats: [0, 1, 2], winners: [] },
    { amount: 125, seats: [1, 2], winners: [] },
  ]);
});

test('random games keep every chip, hide every card that was not shown, and end', () => {
  let seed = 99;
  const rnd = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  let hands = 0;
  let showdowns = 0;
  let mucks = 0;
  let sides = 0;
  for (let n = 0; n < 40; n++) {
    const seats = 2 + (n % 7);
    const clock = new Clock();
    const game = holdem({ handsPerLevel: 3 });
    const entropy = (bytes: number) => Array.from({ length: bytes }, () => rnd(256).toString(16).padStart(2, '0')).join('');
    const table = new Table(game, { seats, clock, entropy });
    const tokens = Array.from({ length: seats }, (_, k) => table.join(`p${k}`).token);
    const views = tokens.map((t) => {
      const v = new ViewTracker();
      table.watch(t, (u) => v.apply(u));
      return v;
    });
    const spectator = new ViewTracker();
    table.watch('', (u) => spectator.apply(u));
    for (let step = 0; table.phase === 'playing'; step++) {
      assert.ok(step < 20000, 'the game ends');
      const s = table.store?.game as State;
      const scene = spectator.view.global as unknown as TableScene;
      assert.equal(total(s), 1000 * seats);
      assert.ok(s.players.every((p) => p.stack >= 0));
      // Nobody can see a card they should not.
      const visible = JSON.stringify(scene) + JSON.stringify([...spectator.view.revealed].filter(([id]) => id.startsWith(`hand${s.hand}.`)));
      s.players.forEach((p, i) => {
        if (!p.dealt) return;
        for (const c of s.cards[i]) assert.equal(visible.includes(`"${c}"`), !!p.shown, `${c} of seat ${i}`);
        const v = views[i].view;
        const local = v.local as { cards: string[]; ids: string[] };
        assert.deepEqual(local.cards, s.cards[i]);
        assert.deepEqual(local.ids.map((id) => v.revealed.get(id)), s.cards[i], 'each phone could check its own cards');
        for (const [j, q] of s.players.entries()) {
          if (j === i || q.shown || !q.dealt) continue;
          const seen = JSON.stringify(v.global) + JSON.stringify(v.local) + JSON.stringify([...v.revealed].filter(([id]) => id.startsWith(`hand${s.hand}.`)));
          for (const c of s.cards[j]) assert.ok(!seen.includes(`"${c}"`), `seat ${i} sees ${c} of seat ${j}`);
        }
      });
      if (s.toAct >= 0) {
        const can = legal(s, s.toAct);
        assert.deepEqual(legal(scene as never, s.toAct), can, 'the page works out the same choices');
        const moves: [string, number?][] = [];
        if (can.check) moves.push(['check'], ['check']);
        else moves.push(['fold'], ['call'], ['call']);
        if (can.raise) {
          assert.ok(can.raise.min <= can.raise.max);
          moves.push(['raise', can.raise.min], ['raise', rnd(4) ? can.raise.min + rnd(Math.min(200, can.raise.max - can.raise.min + 1)) : can.raise.max]);
        }
        const [a, to] = moves[rnd(moves.length)];
        const r = table.act(tokens[s.toAct], a, to ?? null);
        assert.ok(r.accepted, `${a} ${to}: ${r.error}`);
      } else {
        if (s.street === 'result') {
          hands++;
          const live = s.players.flatMap((p, i) => (p.dealt && !p.folded ? [i] : []));
          if (s.pots.length > 1) sides++;
          if (live.length > 1) {
            showdowns++;
            const value = (i: number) => evaluate([...s.cards[i], ...s.board]);
            for (const pot of s.pots) {
              for (const w of pot.winners) {
                assert.ok(s.players[w].shown, 'a winner shows');
                assert.ok(pot.seats.every((i) => compareHands(value(w), value(i)) >= 0));
              }
            }
            if (live.some((i) => !s.players[i].shown)) mucks++;
          }
        }
        clock.advance(DEFAULTS.resultMs);
      }
    }
    const s = table.store?.game as State;
    assert.equal(s.players.filter((p) => p.place === 1).length, 1);
    assert.equal(s.players.reduce((a, p) => a + p.stack, 0), 1000 * seats);
    assert.equal(spectator.view.revealed.has('tapis.seed'), false);
    if (n < 6) assert.deepEqual(replay(game, table.record() as never).game, s);
  }
  assert.ok(hands > 300 && showdowns > 100 && mucks > 10 && sides > 20, `${hands} hands, ${showdowns} showdowns, ${mucks} mucks, ${sides} with side pots`);
});
