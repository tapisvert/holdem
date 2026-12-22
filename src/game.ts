import { type Context, type Game, GameError, type Json } from '@tapisvert/tapis';
import { compareHands, describeHand, evaluate, freshDeck, type HandValue } from './cards.ts';

// A freeze-out: everybody starts with the same stack, the blinds go up, and
// the last player with chips wins.
export interface Options {
  stack: number;
  blinds: [number, number][]; // one pair per level, the last one repeats
  handsPerLevel: number;
  turnMs: number;
  dealMs: number;             // between streets when nobody can bet any more
  resultMs: number;           // how long a finished hand stays on the table
}

export const DEFAULTS: Options = {
  stack: 1000,
  blinds: [[10, 20], [15, 30], [25, 50], [50, 100], [75, 150], [100, 200], [150, 300], [200, 400], [300, 600], [500, 1000]],
  handsPerLevel: 8,
  turnMs: 45_000,
  dealMs: 1800,
  resultMs: 12_000,
};

const AWAY_MS = 1200; // what a player who is sitting out gets

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'result';

export interface Pot {
  amount: number;
  seats: number[];   // who can win it
  winners: number[];
}

export interface Player {
  stack: number;
  bet: number;       // on this street, still in front of the player
  paid: number;      // in this hand, over all streets
  dealt: boolean;    // was dealt into this hand
  folded: boolean;
  acted: boolean;    // since the last full bet or raise
  level: number;     // the bet that player had to match when acting last
  shown: string[] | null;
  won: number;       // from the last hand
  best: string;      // what a shown hand was worth, once it is over
  place: number;     // 0 while playing, else the final place
  missed: number;    // turns in a row that ran out of time
  away: boolean;     // sitting out: checks or folds at once
  ready: boolean;    // has seen the result, wants the next hand
  stop: boolean;     // wants to end the evening after this hand
}

export interface State {
  options: Options;
  hand: number;
  button: number;
  bigBlind: number;    // the seat that posted it
  street: Street;
  players: Player[];
  cards: string[][];   // two per player who was dealt in, host only
  order: number[];     // seats in dealing order, which fixes each card's position
  board: string[];
  toAct: number;       // -1 when nobody is
  toCall: number;      // the bet everybody has to match on this street
  minRaise: number;
  aggressor: number;   // last to bet or raise on this street, -1 if nobody did
  runout: boolean;     // betting is over, the cards are face up
  pots: Pot[];
  ended: boolean;      // the players agreed to stop
}

// What everybody can see.
export interface TableScene {
  hand: number;
  blinds: [number, number];
  nextBlinds: [number, number] | null;
  handsLeft: number;   // before the blinds go up
  button: number;
  smallBlind: number;
  bigBlind: number;
  street: Street;
  board: string[];
  pot: number;         // everything bet in this hand
  toAct: number;
  toCall: number;
  minRaise: number;
  runout: boolean;
  pots: Pot[];
  turnMs: number;
  resultMs: number;
  players: Omit<Player, 'paid' | 'missed'>[];
  boardIds: string[];  // commitments of the board cards
}

export interface HandScene {
  cards: string[] | null;
  ids: string[];       // commitments of the two cards
  best: string;
}

const cardId = (hand: number, position: number) => `hand${hand}.card${position}`;

export function blindsFor(o: Options, hand: number): [number, number] {
  return o.blinds[Math.min(Math.floor((hand - 1) / o.handsPerLevel), o.blinds.length - 1)];
}

export interface Legal {
  check: boolean;
  call: number;        // chips to add, 0 when checking is free
  raise: { min: number; max: number } | null; // totals for this street
}

// What the player to act may do. Needs only what everybody can see, so the
// page uses it as well.
export function legal(s: Pick<State, 'toCall' | 'minRaise'> & { players: Pick<Player, 'stack' | 'bet' | 'dealt' | 'folded' | 'acted' | 'level'>[] }, seat: number): Legal {
  const p = s.players[seat];
  const owed = Math.max(0, s.toCall - p.bet);
  const max = p.bet + p.stack;
  const somebody = s.players.some((q, i) => i !== seat && q.dealt && !q.folded && q.stack > 0);
  // Having acted since the last full raise, a player may only call or fold
  // when a short all-in comes back round. Several of those may add up to one.
  const reopened = !p.acted || s.toCall - p.level >= s.minRaise;
  const raise = reopened && somebody && max > s.toCall ? { min: Math.min(max, s.toCall + s.minRaise), max } : null;
  return { check: owed === 0, call: Math.min(owed, p.stack), raise };
}

const playing = (s: State) => s.players.flatMap((p, i) => (p.place ? [] : [i]));
const contenders = (s: State) => s.players.flatMap((p, i) => (p.dealt && !p.folded ? [i] : []));

// Seats after `seat`, going round once and ending with `seat` itself.
function after(s: State, seat: number): number[] {
  const n = s.players.length;
  return Array.from({ length: n }, (_, k) => (seat + 1 + k) % n);
}

function pay(p: Player, amount: number): void {
  const n = Math.min(amount, p.stack);
  p.stack -= n;
  p.bet += n;
  p.paid += n;
}

function startHand(s: State, ctx: Context): void {
  if (s.hand) for (let i = 0; i < s.order.length * 2 + 5; i++) ctx.forget(cardId(s.hand, i));
  s.hand++;
  s.button = after(s, s.button).find((i) => !s.players[i].place) as number;
  // Once two are left, nobody posts the big blind twice running: the button
  // stays with, or goes to, whoever just had it.
  if (playing(s).length === 2 && s.bigBlind >= 0 && !s.players[s.bigBlind].place) s.button = s.bigBlind;
  for (const p of s.players) {
    Object.assign(p, { bet: 0, paid: 0, folded: false, acted: false, level: 0, shown: null, won: 0, best: '', ready: false });
    p.dealt = !p.place;
  }
  s.order = after(s, s.button).filter((i) => s.players[i].dealt);
  s.board = [];
  s.pots = [];
  s.runout = false;
  s.street = 'preflop';

  // Every card that can come into play gets its own commitment, so one can be
  // opened to one player, or to all, without opening the others.
  const deck = ctx.rng.shuffle(freshDeck()).slice(0, s.order.length * 2 + 5);
  deck.forEach((card, i) => ctx.commit(cardId(s.hand, i), card));
  s.cards = s.players.map(() => []);
  s.order.forEach((seat, i) => {
    for (const position of [i, i + s.order.length]) {
      s.cards[seat].push(deck[position]);
      ctx.show(cardId(s.hand, position), seat);
    }
  });

  const [small, big] = blindsFor(s.options, s.hand);
  // With two players the button posts the small blind and acts first.
  const [sb, bb] = s.order.length === 2 ? [s.order[1], s.order[0]] : s.order;
  s.bigBlind = bb;
  pay(s.players[sb], small);
  pay(s.players[bb], big);
  s.toCall = big;
  s.minRaise = big;
  s.aggressor = -1;
  next(s, bb, ctx);
}

// Finds who acts after `seat`, or closes the street.
function next(s: State, seat: number, ctx: Context): void {
  ctx.clearDeadline('turn');
  s.toAct = -1;
  const live = contenders(s);
  if (live.length === 1) return finish(s, ctx);
  const withChips = live.filter((i) => s.players[i].stack > 0);
  const mustAct = (i: number) => {
    const p = s.players[i];
    if (!live.includes(i) || !p.stack) return false;
    // Against nothing but all-ins that are already covered there is no
    // decision left, even when a short blind leaves "toCall" higher.
    if (p.bet < s.toCall) return live.some((j) => j !== i && (s.players[j].stack > 0 || s.players[j].bet > p.bet));
    return !p.acted && withChips.length > 1;
  };
  const who = after(s, seat).find(mustAct);
  if (who !== undefined) {
    s.toAct = who;
    ctx.setDeadline('turn', s.players[who].away ? AWAY_MS : s.options.turnMs);
    return;
  }
  for (const p of s.players) p.bet = 0;
  s.toCall = 0;
  if (withChips.length > 1) {
    if (s.street === 'river') return finish(s, ctx);
    deal(s, ctx);
    next(s, s.button, ctx);
    return;
  }
  // No more betting: turn the hands face up and deal the rest slowly.
  s.runout = true;
  for (const i of live) show(s, i, ctx);
  if (s.street === 'river') return finish(s, ctx);
  ctx.setDeadline('deal', s.options.dealMs);
}

function deal(s: State, ctx: Context): void {
  const [street, n] = { preflop: ['flop', 3], flop: ['turn', 1], turn: ['river', 1] }[s.street as 'preflop'] as [Street, number];
  s.street = street;
  for (let k = 0; k < n; k++) {
    const id = cardId(s.hand, s.order.length * 2 + s.board.length);
    s.board.push(ctx.secret(id) as string);
    ctx.reveal(id);
  }
  for (const p of s.players) Object.assign(p, { acted: false, level: 0 });
  s.minRaise = blindsFor(s.options, s.hand)[1];
  s.aggressor = -1;
}

function show(s: State, seat: number, ctx: Context): void {
  if (s.players[seat].shown) return;
  s.players[seat].shown = s.cards[seat];
  const i = s.order.indexOf(seat);
  for (const position of [i, i + s.order.length]) ctx.reveal(cardId(s.hand, position));
}

// One pot per distinct amount the remaining players put in; money from
// folded hands goes into the pots it reached.
export function makePots(paid: number[], live: number[]): Pot[] {
  const pots: Pot[] = [];
  let from = 0;
  for (const level of [...new Set(live.map((i) => paid[i]))].sort((a, b) => a - b)) {
    if (level === from) continue;
    const amount = paid.reduce((sum, p) => sum + Math.max(0, Math.min(p, level) - from), 0);
    pots.push({ amount, seats: live.filter((i) => paid[i] >= level), winners: [] });
    from = level;
  }
  return pots;
}

function finish(s: State, ctx: Context): void {
  for (const id of ['turn', 'deal']) ctx.clearDeadline(id);
  s.toAct = -1;
  const live = contenders(s);
  const allIn = live.some((i) => !s.players[i].stack);
  const before = s.players.map((p) => p.stack + p.paid);

  // Chips nobody matched were never at risk and go back first.
  const paid = s.players.map((p) => p.paid);
  const top = live.reduce((a, b) => (paid[b] > paid[a] ? b : a));
  const matched = Math.max(...paid.filter((_, i) => i !== top));
  if (paid[top] > matched) {
    s.players[top].stack += paid[top] - matched;
    paid[top] = matched;
  }
  s.pots = makePots(paid, live);

  if (live.length === 1) s.pots.forEach((pot) => (pot.winners = [...live]));
  else {
    const values = new Map<number, HandValue>(live.map((i) => [i, evaluate([...s.cards[i], ...s.board])]));
    for (const pot of s.pots) {
      const best = pot.seats.map((i) => values.get(i) as HandValue).reduce((a, b) => (compareHands(b, a) > 0 ? b : a));
      pot.winners = pot.seats.filter((i) => compareHands(values.get(i) as HandValue, best) === 0);
    }
    // With somebody all in, every hand goes face up. Otherwise the last to bet shows first, then clockwise; without a bet on the river
    // it starts left of the button. A hand that is already beaten in every
    // pot it could win is mucked, and stays hidden.
    if (allIn) for (const i of live) show(s, i, ctx);
    const first = s.aggressor >= 0 ? s.aggressor : (s.order.find((i) => live.includes(i)) as number);
    for (const i of [first, ...after(s, first).slice(0, -1)].filter((i) => live.includes(i))) {
      const alive = s.pots.some(
        (pot) =>
          pot.seats.includes(i) &&
          pot.seats.every((j) => !s.players[j].shown || compareHands(values.get(i) as HandValue, values.get(j) as HandValue) >= 0),
      );
      if (alive) show(s, i, ctx);
    }
    for (const i of live) if (s.players[i].shown) s.players[i].best = describeHand(values.get(i) as HandValue);
  }

  for (const pot of s.pots) {
    // A chip that cannot be split goes to the first winner left of the button.
    const share = Math.floor(pot.amount / pot.winners.length);
    let odd = pot.amount - share * pot.winners.length;
    for (const i of s.order.filter((j) => pot.winners.includes(j))) {
      const n = share + (odd-- > 0 ? 1 : 0);
      s.players[i].stack += n;
      s.players[i].won += n;
    }
  }
  s.street = 'result';
  s.toCall = 0;
  for (const p of s.players) p.bet = 0;

  // Players out in the same hand: the bigger stack finishes higher.
  const broke = playing(s).filter((i) => !s.players[i].stack);
  const left = playing(s).length - broke.length;
  for (const i of broke) s.players[i].place = left + 1 + broke.filter((j) => before[j] > before[i]).length;
  if (left === 1) s.players[playing(s)[0]].place = 1;
  else afterResult(s, ctx);
}

function afterResult(s: State, ctx: Context): void {
  const here = playing(s).filter((i) => !s.players[i].away);
  if (here.length && here.every((i) => s.players[i].stop)) {
    s.ended = true;
    return;
  }
  // With everybody gone the table waits instead of playing on by itself.
  if (!here.length) ctx.clearDeadline('next');
  else if (here.every((i) => s.players[i].ready)) startNext(s, ctx);
}

function startNext(s: State, ctx: Context): void {
  ctx.clearDeadline('next');
  startHand(s, ctx);
}

function act(s: State, seat: number, action: string, args: Json, ctx: Context, byClock = false): void {
  const p = s.players[seat];
  if (p.place) throw new GameError('you are out of the game');
  if (action === 'back') {
    p.missed = 0;
    if (!p.away) return;
    p.away = false;
    if (s.toAct === seat) ctx.setDeadline('turn', s.options.turnMs);
    if (s.street === 'result') ctx.setDeadline('next', s.options.resultMs);
    return;
  }
  if (action === 'stop') {
    p.stop = args !== false;
    if (s.street === 'result') afterResult(s, ctx);
    return;
  }
  if (action === 'ready' || action === 'show') {
    if (s.street !== 'result') throw new GameError('the hand is not over');
    if (action === 'show') {
      if (!p.dealt) throw new GameError('you had no cards');
      show(s, seat, ctx);
      return;
    }
    p.ready = true;
    p.missed = 0;
    p.away = false;
    afterResult(s, ctx);
    return;
  }

  if (!['fold', 'check', 'call', 'raise'].includes(action)) throw new GameError(`unknown action ${action}`);
  if (s.toAct !== seat) throw new GameError('not your turn');
  if (!byClock) Object.assign(p, { missed: 0, away: false });
  const can = legal(s, seat);
  if (action === 'fold') p.folded = true;
  else if (action === 'check') {
    if (!can.check) throw new GameError(`there is a bet of ${s.toCall}`);
  } else if (action === 'call') {
    if (can.check) throw new GameError('there is nothing to call');
    pay(p, can.call);
  } else {
    const to = args as number;
    if (!can.raise) throw new GameError('you can only call or fold');
    if (!Number.isInteger(to)) throw new GameError('a raise needs a whole number of chips');
    if (to < can.raise.min || to > can.raise.max) throw new GameError(`raise to between ${can.raise.min} and ${can.raise.max}`);
    const by = to - s.toCall;
    pay(p, to - p.bet);
    s.toCall = to;
    s.aggressor = seat;
    if (by >= s.minRaise) {
      s.minRaise = by;
      for (const q of s.players) q.acted = false;
    }
  }
  p.acted = true;
  p.level = s.toCall;
  next(s, seat, ctx);
}

export function holdem(options: Partial<Options> = {}): Game<State> {
  const o: Options = { ...DEFAULTS, ...options };
  return {
    id: 'holdem',
    version: '1',
    minSeats: 2,
    maxSeats: 8,
    // Opening the seed after the game would open every mucked hand with it.
    keepSeed: true,
    setup(ctx) {
      const s: State = {
        options: o,
        hand: 0,
        button: ctx.rng.int(ctx.seats),
        bigBlind: -1,
        street: 'result',
        players: Array.from({ length: ctx.seats }, () => ({
          stack: o.stack,
          bet: 0,
          paid: 0,
          dealt: false,
          folded: false,
          acted: false,
          level: 0,
          shown: null,
          won: 0,
          best: '',
          place: 0,
          missed: 0,
          away: false,
          ready: false,
          stop: false,
        })),
        cards: [],
        order: [],
        board: [],
        toAct: -1,
        toCall: 0,
        minRaise: 0,
        aggressor: -1,
        runout: false,
        pots: [],
        ended: false,
      };
      startHand(s, ctx);
      return s;
    },
    act(s, { seat, action, args }, ctx) {
      act(s, seat, action, args, ctx);
      settle(s, ctx);
      return s;
    },
    expire(s, id, ctx) {
      if (id === 'turn') {
        const seat = s.toAct;
        const p = s.players[seat];
        p.missed++;
        if (p.missed >= 2) p.away = true;
        act(s, seat, legal(s, seat).check ? 'check' : 'fold', null, ctx, true);
      } else if (id === 'deal') {
        deal(s, ctx);
        if (s.street === 'river') ctx.setDeadline('showdown', s.options.dealMs);
        else ctx.setDeadline('deal', s.options.dealMs);
      } else if (id === 'showdown') finish(s, ctx);
      else if (id === 'next') startNext(s, ctx);
      settle(s, ctx);
      return s;
    },
    globalScene(s) {
      const level = Math.floor((s.hand - 1) / o.handsPerLevel);
      const scene: TableScene = {
        hand: s.hand,
        blinds: blindsFor(o, s.hand),
        nextBlinds: o.blinds[level + 1] ?? null,
        handsLeft: o.handsPerLevel - ((s.hand - 1) % o.handsPerLevel),
        button: s.button,
        smallBlind: s.order.length === 2 ? s.order[1] : s.order[0],
        bigBlind: s.bigBlind,
        street: s.street,
        board: s.board,
        pot: s.street === 'result' ? s.pots.reduce((sum, p) => sum + p.amount, 0) : s.players.reduce((sum, p) => sum + p.paid, 0),
        toAct: s.toAct,
        toCall: s.toCall,
        minRaise: s.minRaise,
        runout: s.runout,
        pots: s.pots,
        turnMs: o.turnMs,
        resultMs: o.resultMs,
        players: s.players.map(({ paid: _paid, missed: _missed, ...p }) => p),
        boardIds: s.board.map((_, i) => cardId(s.hand, s.order.length * 2 + i)),
      };
      return structuredClone(scene) as unknown as Json;
    },
    localScene(s, seat) {
      const cards = s.cards[seat] ?? [];
      const i = s.order.indexOf(seat);
      const scene: HandScene = {
        cards: cards.length ? [...cards] : null,
        ids: i < 0 ? [] : [cardId(s.hand, i), cardId(s.hand, i + s.order.length)],
        best: cards.length ? describeHand(evaluate([...cards, ...s.board])) : '',
      };
      return scene as unknown as Json;
    },
    outcome(s) {
      const left = playing(s);
      if (!s.ended && s.players.every((p) => p.place !== 1)) return null;
      if (!s.ended) return { winners: s.players.flatMap((p, i) => (p.place === 1 ? [i] : [])), draw: false };
      const best = Math.max(...left.map((i) => s.players[i].stack));
      return { winners: left.filter((i) => s.players[i].stack === best), draw: false };
    },
  };
}

// A finished hand always has the next one scheduled, unless the game is over
// or nobody is there to play it.
function settle(s: State, ctx: Context): void {
  if (s.street !== 'result' || s.ended) return;
  const here = playing(s).filter((i) => !s.players[i].away);
  if (here.length && !ctx.deadline('next')) ctx.setDeadline('next', s.options.resultMs);
}
