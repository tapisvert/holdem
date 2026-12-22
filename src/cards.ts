// A card is two characters, rank then suit: "As", "Td", "2c".
export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';

export function freshDeck(): string[] {
  return [...SUITS].flatMap((s) => [...RANKS].map((r) => r + s));
}

export const CATEGORIES = [
  'high card',
  'pair',
  'two pair',
  'three of a kind',
  'straight',
  'flush',
  'full house',
  'four of a kind',
  'straight flush',
] as const;

// [category, then the ranks that break ties, most important first]. Compare
// two with compareHands(). Ranks count from 0 (deuce) to 12 (ace).
export type HandValue = number[];

// Highest rank of a straight in a set of ranks, -1 if there is none. The ace
// also plays below the deuce.
function straightHigh(ranks: Set<number>): number {
  for (let high = 12; high >= 3; high--) {
    let ok = true;
    for (let k = 0; k < 5 && ok; k++) ok = ranks.has(high - k < 0 ? 12 : high - k);
    if (ok) return high;
  }
  return -1;
}

// The best five-card hand in five to seven cards.
export function evaluate(cards: readonly string[]): HandValue {
  const ranks = cards.map((c) => RANKS.indexOf(c[0]));
  const count = new Array<number>(13).fill(0);
  for (const r of ranks) count[r]++;
  const bySuit = [...SUITS].map((s) => ranks.filter((_, i) => cards[i][1] === s).sort((a, b) => b - a));
  const flush = bySuit.find((l) => l.length >= 5);
  if (flush) {
    const high = straightHigh(new Set(flush));
    if (high >= 0) return [8, high];
  }
  const having = (n: number) => [...count.keys()].filter((r) => count[r] === n).reverse();
  const quads = having(4);
  const trips = having(3);
  const pairs = having(2);
  const kickers = (used: number[], n: number) =>
    [...count.keys()].filter((r) => count[r] > 0 && !used.includes(r)).reverse().slice(0, n);
  if (quads.length) return [7, quads[0], ...kickers([quads[0]], 1)];
  if (trips.length && trips.length + pairs.length >= 2) return [6, trips[0], Math.max(trips[1] ?? -1, pairs[0] ?? -1)];
  if (flush) return [5, ...flush.slice(0, 5)];
  const high = straightHigh(new Set(ranks));
  if (high >= 0) return [4, high];
  if (trips.length) return [3, trips[0], ...kickers([trips[0]], 2)];
  if (pairs.length >= 2) return [2, pairs[0], pairs[1], ...kickers(pairs.slice(0, 2), 1)];
  if (pairs.length) return [1, pairs[0], ...kickers([pairs[0]], 3)];
  return [0, ...kickers([], 5)];
}

export function compareHands(a: HandValue, b: HandValue): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

const NAMES = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'jack', 'queen', 'king', 'ace'];
const plural = (r: number) => (r === 4 ? 'sixes' : `${NAMES[r]}s`);

export function describeHand(v: HandValue): string {
  const [category, a, b] = v;
  switch (category) {
    case 8:
      return a === 12 ? 'royal flush' : `straight flush, ${NAMES[a]} high`;
    case 7:
      return `four ${plural(a)}`;
    case 6:
      return `full house, ${plural(a)} over ${plural(b)}`;
    case 5:
      return `flush, ${NAMES[a]} high`;
    case 4:
      return `straight, ${NAMES[a]} high`;
    case 3:
      return `three ${plural(a)}`;
    case 2:
      return `two pair, ${plural(a)} and ${plural(b)}`;
    case 1:
      return `pair of ${plural(a)}`;
    default:
      return `${NAMES[a]} high`;
  }
}
