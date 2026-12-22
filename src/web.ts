import { el, type GameModule, type TableHandle, type View } from '@tapisvert/tapis/web';
import { type HandScene, type Legal, legal, type TableScene } from './game.ts';

const SUIT = { c: '\u2663', d: '\u2666', h: '\u2665', s: '\u2660' } as const;
const SUIT_NAME = { c: 'clubs', d: 'diamonds', h: 'hearts', s: 'spades' } as const;

export const drawsSeats = true;

export const style = `
.card { --w: 3rem; width: var(--w); height: calc(var(--w) * 1.4); border-radius: calc(var(--w) * .12); background: var(--card); color: var(--ink);
  display: inline-flex; flex-direction: column; align-items: center; justify-content: center; line-height: 1; font-weight: 800; flex: none;
  box-shadow: 0 1px 4px #0007; font-size: calc(var(--w) * .5); font-variant-numeric: tabular-nums; }
.card span { font-size: calc(var(--w) * .52); margin-top: calc(var(--w) * .04); font-family: "Segoe UI Symbol", "Noto Sans Symbols2", "DejaVu Sans", sans-serif; }
/* Four colours: a flush is easier to see, and red and green never meet. */
.card.s { color: #1d2420; } .card.h { color: #c22f2f; } .card.d { color: #2360b5; } .card.c { color: #2c7a3f; }
.card.back { background: repeating-linear-gradient(45deg, #8c2f39 0 4px, #a64450 4px 8px); border: calc(var(--w) * .06) solid var(--card); }
.card.none { background: #0002; box-shadow: inset 0 0 0 1.5px #ffffff26; }
.card.new { animation: he-deal .35s ease-out; }
@keyframes he-deal { from { transform: translateY(-40%) rotate(-8deg); opacity: 0; } }
.cards { display: flex; gap: .3rem; justify-content: center; }
.he-chip { background: #0006; border-radius: 99px; padding: .1em .7em; font-weight: 700; white-space: nowrap; font-variant-numeric: tabular-nums; }
.he-chip::before { content: ""; display: inline-block; width: .7em; height: .7em; border-radius: 50%; background: var(--gold); margin-right: .35em; box-shadow: inset 0 0 0 .13em #b9861a; }
.he-button { background: #fff; color: #111; border-radius: 50%; width: 1.5em; height: 1.5em; display: inline-grid; place-items: center; font-size: .8em; font-weight: 800; flex: none; }
.he-time { height: 5px; border-radius: 3px; background: #0005; overflow: hidden; }
.he-time i { display: block; height: 100%; background: var(--gold); }
.he-time.short i { background: var(--red); }

.he-phone { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; padding: 0 12px 10px; }
.he-info { display: flex; justify-content: space-between; gap: 8px; color: var(--chalk-dim); font-size: .85rem; }
.he-others { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 6px; margin: 0; padding: 0; list-style: none; }
.he-others li { background: #0003; border-radius: 10px; padding: 5px 8px; font-size: .85rem; min-width: 0; border: 2px solid transparent; }
.he-others li.turn { border-color: var(--gold); }
.he-others li.gone { opacity: .5; }
.he-others .who { display: flex; gap: 4px; align-items: center; font-weight: 700; }
.he-others .who span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.he-others .what { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 0 4px; white-space: nowrap; }
.he-others .cards { gap: .15rem; margin-top: 3px; justify-content: flex-start; } .he-others .card { --w: 1.6rem; }
.he-board { display: grid; gap: 6px; justify-items: center; }
.he-board .card { --w: min(3.4rem, calc((100vw - 60px) / 5)); }
.he-mine { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; text-align: center; container-type: size; }
.he-mine .cards { gap: .6rem; background: none; border-radius: 16px; padding: 0; min-height: 0; color: inherit; font-weight: inherit; }
.he-mine .card { --w: min(38cqw, 48cqh, 7.5rem); }
.he-best { font-weight: 600; min-height: 1.4em; }
.he-money { display: flex; gap: 12px; align-items: center; justify-content: center; font-size: 1.05rem; }
.he-say { text-align: center; font-weight: 600; min-height: 1.4em; margin: 0; }
.he-acts { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 8px; min-height: 56px; }
.he-acts button { min-height: 56px; padding: 6px 8px; line-height: 1.15; }
.he-acts .fold { background: #8c3b3b; color: #fff; } .he-acts .call { background: var(--chalk); }
.he-raise { display: grid; gap: 8px; background: #0004; border-radius: 14px; padding: 10px; }
.he-raise output { font-size: 1.4rem; font-weight: 800; text-align: center; }
.he-raise input { padding: 0; min-height: 44px; accent-color: var(--gold); background: none; }
.he-peek { display: none; } .he-peek .card { --w: 1.7rem; } .he-total { display: flex; justify-content: center; align-items: center; gap: 12px; }
/* Short phones: tighter rows, and with the raise panel open the other players
   make room for the hand. */
@media (max-height: 700px) {
  .he-phone { gap: 5px; } .he-others { gap: 4px; } .he-others li { padding: 2px 6px; font-size: .78rem; line-height: 1.3; }
  .he-others li { position: relative; } .he-others .cards { position: absolute; right: 3px; bottom: 3px; margin: 0; } .he-others .card { --w: 1.2rem; }
  .he-mine { min-height: 112px; } .he-others .what { gap: 0 4px; }
  .he-board { grid-auto-flow: column; align-items: center; justify-content: center; } .he-board .card { --w: min(2.6rem, calc((100vw - 168px) / 5)); }
}
@media (max-height: 700px) and (orientation: portrait) { .he-phone.raising .he-others { display: none; } }
.he-presets { display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; gap: 6px; }
.he-presets button { min-height: 44px; padding: 4px; font-size: .9rem; }
@media (orientation: landscape) and (max-height: 500px) {
  .he-phone { display: grid; grid-template-columns: 1fr 1fr; grid-template-rows: auto auto 1fr auto auto; column-gap: 14px; }
  .he-info { grid-column: 1; } .he-others { grid-column: 1; } .he-board { grid-column: 1; align-self: end; grid-row: 3 / 6; }
  .he-mine { grid-column: 2; grid-row: 1 / 4; padding-right: 84px; } .he-below { grid-column: 2; grid-row: 4 / 6; }
  .he-board .card { --w: min(3rem, 7vw); }
  .he-phone.raising .he-mine { display: none; } .he-phone.raising .he-below { grid-row: 1 / 6; align-content: end; }
  .he-phone.raising .he-peek { display: flex; }
  .he-others { grid-template-columns: repeat(auto-fill, minmax(92px, 1fr)); }
}
.he-below { display: grid; gap: 6px; }

.he-table { flex: 1; min-height: 0; position: relative; container-type: size; font-size: clamp(13px, 1.9cqmin, 30px); }
.he-oval { position: absolute; inset: 15% 12%; border-radius: 50%; background: radial-gradient(ellipse, #22724b, #185438); box-shadow: 0 0 0 1.2em #4a2f1c, 0 .6em 2em 1em #0009; }
.he-middle { position: absolute; left: 50%; top: 48%; transform: translate(-50%, -50%); display: grid; gap: .7em; justify-items: center; text-align: center; width: 60%; }
.he-middle .card { --w: min(12cqh, 8.4cqw); }
.he-middle .cards { gap: .5em; }
.he-middle .he-chip { font-size: 1.4em; }
.he-middle .news { font-size: 1.25em; font-weight: 700; min-height: 2.6em; }
.he-tag { font-size: .7em; font-weight: 700; border-radius: .4em; padding: .1em .4em; background: #ffffff22; flex: none; }
.he-seat { position: absolute; transform: translate(-50%, -50%); width: 11.5em; display: grid; justify-items: center; gap: .3em; }
.he-seat .plate { background: #0d2519; border: 3px solid #2b6446; border-radius: .8em; padding: .3em .7em; width: 100%; text-align: center; }
.he-seat.turn .plate { border-color: var(--gold); box-shadow: 0 0 1.2em #f2c14e88; }
.he-seat.won .plate { background: var(--gold); color: var(--ink); }
.he-seat .name { font-weight: 700; font-size: 1.15em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.he-seat .stack { font-size: 1.1em; font-variant-numeric: tabular-nums; }
.he-seat.gone { opacity: .45; }
.he-seat .cards { min-height: 6.5cqmin; margin-bottom: -1cqmin; } .he-seat .card { --w: 5.5cqmin; }
.he-seat .cards.up { margin-bottom: 0; } .he-seat .cards.up .card { --w: 7cqmin; }
.he-bet { position: absolute; transform: translate(-50%, -50%); font-size: 1.15em; display: flex; gap: .4em; align-items: center; }
.he-blinds { position: absolute; left: 12px; bottom: 8px; color: var(--chalk-dim); }
.he-help { display: grid; gap: 8px; } .he-rank { display: flex; justify-content: space-between; align-items: center; gap: 8px; } .he-rank .card { --w: 1.7rem; }
`;

export function cardFace(card: string | null, extra = ''): HTMLElement {
  if (!card) return el('div', { class: `card back ${extra}`, role: 'img', 'aria-label': 'face-down card' });
  const suit = card[1] as keyof typeof SUIT;
  const rank = card[0] === 'T' ? '10' : card[0];
  return el(
    'div',
    { class: `card ${suit} ${extra}`, role: 'img', 'aria-label': `${rank} of ${SUIT_NAME[suit]}`, 'data-card': card },
    rank,
    // The variation selector asks for the plain glyph, not an emoji.
    el('span', {}, `${SUIT[suit]}\ufe0e`),
  );
}

const nameOf = (v: View, seat: number) => v.seats[seat]?.name ?? `seat ${seat + 1}`;

// What a player is doing right now, in a word or two.
function status(v: View, g: TableScene, seat: number): string {
  const p = g.players[seat];
  if (p.place > 1) return `out, ${ordinal(p.place)}`;
  if (p.dealt && !p.stack && g.street !== 'result') return 'all in';
  if (p.away) return 'sitting out';
  if (!v.seats[seat]?.connected) return 'offline';
  if (p.folded) return 'folded';
  if (g.street === 'result' && p.ready) return 'ready';
  return '';
}

// Dealer button and blinds, which move on every hand.
function tags(g: TableScene, seat: number): HTMLElement[] {
  const early = g.street === 'preflop';
  return [
    ...(g.button === seat ? [el('span', { class: 'he-button', title: 'dealer' }, 'D')] : []),
    ...(early && g.smallBlind === seat ? [el('span', { class: 'he-tag', title: 'small blind' }, 'SB')] : []),
    ...(early && g.bigBlind === seat ? [el('span', { class: 'he-tag', title: 'big blind' }, 'BB')] : []),
  ];
}

function ordinal(n: number): string {
  return `${n}${n === 2 ? 'nd' : n === 3 ? 'rd' : 'th'}`;
}

// "Ann wins 160 with a pair of aces", one sentence per winner.
export function news(v: View, g: TableScene): string {
  if (g.street !== 'result') return '';
  const winners = g.players.flatMap((p, i) => (p.won ? [i] : []));
  const hand = (i: number) => (g.players[i].best ? ` with ${article(g.players[i].best)}` : '');
  if (winners.length > 1 && g.pots.length === 1) {
    return `${winners.map((i) => (i === v.seat ? 'You' : nameOf(v, i))).join(' and ')} split ${g.pot}${hand(winners[0])}`;
  }
  return winners.map((i) => `${v.seat === i ? 'You win' : `${nameOf(v, i)} wins`} ${g.players[i].won}${hand(i)}`).join('. ');
}

function article(hand: string): string {
  return /^(pair|straight|flush|full|royal)/.test(hand) ? `a ${hand}` : hand;
}

// The board is drawn again only where it changed, so just the new card slides in.
function boardView(): { root: HTMLElement; update(board: string[]): void } {
  const root = el('div', { class: 'cards' });
  let shown: string[] = [];
  return {
    root,
    update(board) {
      if (root.childElementCount && board.join() === shown.join()) return;
      const fresh = root.childElementCount > 0;
      root.replaceChildren(
        ...Array.from({ length: 5 }, (_, i) =>
          board[i] ? cardFace(board[i], fresh && shown[i] !== board[i] ? 'new' : '') : el('div', { class: 'card none' }),
        ),
      );
      shown = board;
    },
  };
}

function timer(root: HTMLElement, table: TableHandle): { bar: HTMLElement; set(at: number | null, length: number): void } {
  const fill = el('i');
  const bar = el('div', { class: 'he-time' }, fill);
  let at: number | null = null;
  let length = 1;
  const draw = () => {
    const left = at === null ? 0 : Math.max(0, at - table.now());
    fill.style.width = `${Math.min(100, (100 * left) / length)}%`;
    bar.classList.toggle('short', left < 10_000);
    bar.style.visibility = at === null ? 'hidden' : 'visible';
  };
  const tick = setInterval(() => (root.isConnected ? draw() : clearInterval(tick)), 200);
  return {
    bar,
    set(a, l) {
      at = a;
      length = l;
      draw();
    },
  };
}

const deadline = (v: View, id: string) => v.deadlines.find((d) => d.id === id)?.at ?? null;

export const active: GameModule['active'] = (v) => {
  const g = v.global as unknown as TableScene;
  return g.toAct >= 0 ? [g.toAct] : [];
};

export const mount: GameModule['mount'] = (root, table) => (table.screen === 'table' ? bigScreen(root, table) : phone(root, table));

function blindsLine(g: TableScene): string {
  const next = g.nextBlinds ? `, ${g.nextBlinds.join('/')} in ${g.handsLeft} hand${g.handsLeft === 1 ? '' : 's'}` : '';
  return `Blinds ${g.blinds.join('/')}${next}`;
}

// ---------------------------------------------------------------- the table

function bigScreen(root: HTMLElement, table: TableHandle): { update(v: View): void } {
  const board = boardView();
  const pot = el('div', { class: 'he-chip' });
  const said = el('div', { class: 'news', role: 'status' });
  const blinds = el('div', { class: 'he-blinds' });
  const around = el('div', {});
  root.append(el('div', { class: 'he-table' }, el('div', { class: 'he-oval' }), el('div', { class: 'he-middle' }, pot, board.root, said), around, blinds));
  const time = timer(root, table);
  return {
    update(v) {
      const g = v.global as unknown as TableScene;
      board.update(g.board);
      pot.textContent = `Pot ${g.pot}`;
      said.textContent = news(v, g) || (g.runout ? 'All in' : g.toAct >= 0 ? `${nameOf(v, g.toAct)} to act` : '');
      blinds.textContent = `Hand ${g.hand}. ${blindsLine(g)}`;
      const n = g.players.length;
      const parts: HTMLElement[] = [];
      g.players.forEach((p, i) => {
        // Seat 0 at the bottom, then clockwise.
        const angle = Math.PI / 2 + (2 * Math.PI * i) / n;
        const place = (rx: number, ry: number) =>
          `left:clamp(6.2em, ${50 + rx * Math.cos(angle)}%, 100% - 6.2em);top:${50 + ry * Math.sin(angle)}%`;
        const turn = g.toAct === i;
        const word = status(v, g, i);
        const cards = p.shown
          ? el('div', { class: 'cards up' }, ...p.shown.map((c) => cardFace(c)))
          : el('div', { class: 'cards' }, ...(p.dealt && !p.folded && g.street !== 'result' ? [cardFace(null), cardFace(null)] : []));
        parts.push(
          el(
            'div',
            { class: `he-seat${turn ? ' turn' : ''}${p.won ? ' won' : ''}${p.folded || p.place > 1 || p.away ? ' gone' : ''}`, style: place(41, 39), 'data-seat': i },
            cards,
            el(
              'div',
              { class: 'plate' },
              el('div', { class: 'name' }, nameOf(v, i)),
              el('div', { class: 'stack' }, p.place > 1 ? word : `${p.stack}${word ? ` - ${word}` : ''}`),
              turn && time.bar,
            ),
          ),
        );
        const marks = tags(g, i);
        if (p.bet || marks.length) {
          parts.push(
            el(
              'div',
              { class: 'he-bet', style: place(26, 20) },
              ...marks,
              p.bet > 0 && el('span', { class: 'he-chip' }, String(p.bet)),
            ),
          );
        }
      });
      around.replaceChildren(...parts);
      time.set(deadline(v, 'turn'), g.turnMs);
    },
  };
}

// ----------------------------------------------------------------- a phone

function phone(root: HTMLElement, table: TableHandle): { update(v: View): void } {
  const info = el('div', { class: 'he-info' });
  const others = el('ul', { class: 'he-others' });
  const board = boardView();
  const pot = el('div', { class: 'he-chip' });
  const cards = el('button', { class: 'cards', 'aria-label': 'Your cards. Tap to hide or show them', onclick: () => ((hidden = !hidden), last && draw(last)) });
  const best = el('div', { class: 'he-best' });
  const money = el('div', { class: 'he-money' });
  const time = timer(root, table);
  const say = el('p', { class: 'he-say', role: 'status' });
  const acts = el('div', {});
  root.append(
    el(
      'div',
      { class: 'he-phone' },
      info,
      others,
      el('div', { class: 'he-board' }, board.root, pot),
      el('div', { class: 'he-mine' }, cards, best, money),
      el('div', { class: 'he-below' }, time.bar, say, acts),
    ),
  );

  let last: View | null = null;
  let hidden = false;
  let raising = false;
  let raiseTo = 0;
  let turnKey = '';

  const button = (cls: string, text: string, f: () => void, disabled = false) => el('button', { class: cls, onclick: f, disabled }, text);
  const row = (...b: HTMLElement[]) => acts.replaceChildren(el('div', { class: 'he-acts' }, ...b));
  // One tap, one action: the buttons go until the host answers.
  const send = async (action: string, args: number | boolean | null = null, any = false) => {
    acts.querySelectorAll('button').forEach((b) => (b.disabled = true));
    if (!(await table.act(action, args, any)) && last) draw(last, true);
  };

  function betting(g: TableScene, can: Legal, seat: number): void {
    const me = g.players[seat];
    const verb = g.toCall ? 'Raise' : 'Bet';
    const main = can.check ? button('call', 'Check', () => void send('check')) : button('call', can.call === me.stack ? `Call ${can.call} (all in)` : `Call ${can.call}`, () => void send('call'));
    if (!can.raise) return row(button('fold', 'Fold', () => void send('fold')), main);
    const { min, max } = can.raise;
    queueMicrotask(showRaising);
    if (!raising) {
      const open = () => {
        raising = true;
        raiseTo = min;
        betting(g, can, seat);
      };
      const more = min === max ? button('', `All in ${me.stack}`, () => void send('raise', max)) : button('', `${verb}...`, open);
      return row(button('fold', 'Fold', () => void send('fold')), main, more);
    }
    const step = Math.max(1, g.blinds[0]);
    const confirm = button('', '', () => void send('raise', raiseTo));
    const out = el('output', {});
    const slider = el('input', { type: 'range', min: 0, max: Math.ceil((max - min) / step), 'aria-label': 'Amount' });
    const set = (n: number, moved = false) => {
      raiseTo = Math.max(min, Math.min(max, Math.round(n)));
      out.textContent = raiseTo === max ? `All in: ${raiseTo}` : `${verb}${g.toCall ? ' to' : ''} ${raiseTo}`;
      confirm.textContent = raiseTo === max ? 'All in' : verb;
      if (!moved) slider.value = String(Math.ceil((raiseTo - min) / step));
    };
    slider.addEventListener('input', () => set(min + Number(slider.value) * step, true));
    // A raise the size of the pot counts the call first.
    const potRaise = (f: number) => g.toCall + f * (g.pot + can.call);
    acts.replaceChildren(
      el(
        'div',
        { class: 'he-raise' },
        el('div', { class: 'he-total' }, el('div', { class: 'cards he-peek' }, ...(hidden ? [] : [...cards.children].map((c) => c.cloneNode(true) as HTMLElement))), out),
        slider,
        el(
          'div',
          { class: 'he-presets' },
          button('quiet', 'Min', () => set(min)),
          button('quiet', '1/2 pot', () => set(potRaise(0.5))),
          button('quiet', 'Pot', () => set(potRaise(1))),
          button('quiet', 'All in', () => set(max)),
        ),
        el(
          'div',
          { class: 'he-acts' },
          button('quiet', 'Back', () => {
            raising = false;
            betting(g, can, seat);
          }),
          confirm,
        ),
      ),
    );
    set(raiseTo);
  }

  const showRaising = () => root.firstElementChild?.classList.toggle('raising', raising && !!acts.querySelector('.he-raise'));

  function draw(v: View, afresh = false): void {
    const g = v.global as unknown as TableScene;
    const hand = v.local as unknown as HandScene | null;
    const me = v.seat === null ? null : g.players[v.seat];
    info.replaceChildren(el('span', {}, `Hand ${g.hand}`), el('span', {}, blindsLine(g)));
    others.replaceChildren(
      ...g.players.flatMap((p, i) => {
        if (i === v.seat) return [];
        const word = status(v, g, i);
        return [
          el(
            'li',
            { class: `${g.toAct === i ? 'turn' : ''}${p.folded || p.place > 1 || p.away ? ' gone' : ''}`, 'data-seat': i },
            el('div', { class: 'who' }, el('span', {}, nameOf(v, i)), ...tags(g, i)),
            el('div', { class: 'what' }, el('span', {}, p.place > 1 ? word : String(p.stack)), p.bet > 0 && el('span', {}, `bet ${p.bet}`), p.place < 2 && word && el('span', {}, word)),
            p.shown && el('div', { class: 'cards' }, ...p.shown.map((c) => cardFace(c))),
          ),
        ];
      }),
    );
    board.update(g.board);
    pot.textContent = `Pot ${g.pot}`;

    const mine = hand?.cards ?? null;
    cards.replaceChildren(...(mine ?? []).map((c) => cardFace(hidden ? null : c)));
    cards.hidden = !mine;
    cards.style.opacity = me?.folded ? '.45' : '';
    best.textContent = !mine ? '' : hidden ? 'Tap to see your cards' : me?.folded ? 'You folded' : (hand?.best ?? '');
    money.replaceChildren(
      ...(me
        ? [
            el('span', { class: 'he-chip' }, `You have ${me.stack}`),
            ...(me.bet ? [el('span', {}, `bet ${me.bet}`)] : []),
            ...tags(g, v.seat as number),
          ]
        : []),
    );
    // Every card came with a commitment sent before the first bet.
    const forged = [...(hand?.ids ?? []).map((id, i) => [id, mine?.[i]]), ...g.boardIds.map((id, i) => [id, g.board[i]])].some(
      ([id, card]) => v.revealed.get(id as string) !== card,
    );

    const myTurn = v.phase === 'playing' && v.seat !== null && g.toAct === v.seat;
    // Another player's screen lighting up must not close the raise panel, but a
    // new decision starts from the plain buttons.
    const key = `${g.hand} ${g.street} ${g.toCall} ${g.toAct}`;
    if (key !== turnKey) raising = false;
    const same = key === turnKey && myTurn && raising;
    turnKey = key;
    if (g.street === 'result') time.set(deadline(v, 'next'), g.resultMs);
    else time.set(deadline(v, 'turn'), g.turnMs);

    if (forged) say.textContent = 'These cards do not match the deck the host fixed at the start of the hand!';
    else if (v.phase !== 'playing' && v.seat !== null && g.players[v.seat].won) say.textContent = news(v, g);
    else if (me && me.place > 1) say.textContent = `You are out, ${ordinal(me.place)} place. ${news(v, g)}`;
    else if (g.street === 'result') say.textContent = news(v, g);
    else if (myTurn) say.textContent = g.toCall > (me?.bet ?? 0) ? `Your turn: ${g.toCall - (me?.bet ?? 0)} to call` : 'Your turn';
    else if (g.runout) say.textContent = 'All in';
    else say.textContent = g.toAct >= 0 ? `${nameOf(v, g.toAct)} is thinking` : '';

    if (same && !afresh) return;
    queueMicrotask(showRaising);
    if (!me || v.phase !== 'playing' || me.place > 1) acts.replaceChildren();
    else if (me.away) row(button('', 'I am back', () => void send('back', null, true)));
    else if (myTurn) betting(g, legal(g, v.seat as number), v.seat as number);
    else if (g.street === 'result') {
      const playing = g.players.filter((p) => !p.place && !p.away);
      const stops = playing.filter((p) => p.stop).length;
      row(
        ...(me.dealt && !me.shown ? [button('quiet', 'Show my cards', () => void send('show', null, true))] : []),
        button('quiet', me.stop ? `Play on after all (${stops}/${playing.length} want to end)` : stops ? `End game (${stops}/${playing.length})` : 'End game', () => void send('stop', !me.stop, true)),
        button('', me.ready ? 'Waiting...' : 'Next hand', () => void send('ready', null, true), me.ready),
      );
    } else acts.replaceChildren(el('div', { class: 'he-acts' }));
  }

  return {
    update(v) {
      last = v;
      draw(v);
    },
  };
}

export const help: GameModule['help'] = () => {
  const ranks: [string, string][] = [
    ['Straight flush', '5h 6h 7h 8h 9h'],
    ['Four of a kind', 'Qc Qd Qh Qs 4d'],
    ['Full house', 'Tc Td Th 6s 6d'],
    ['Flush', '2s 6s 9s Js Ks'],
    ['Straight', '5c 6d 7s 8h 9c'],
    ['Three of a kind', '8c 8d 8h Kd 3s'],
    ['Two pair', 'Ac Ad 5h 5s Jd'],
    ['Pair', 'Kc Kd 9h 6s 2d'],
    ['High card', 'As Jd 8h 6c 3d'],
  ];
  return el(
    'div',
    { class: 'he-help' },
    el('p', {}, 'Make the best five cards out of your two and the five on the table. Two players start each hand with a forced bet, the blinds. In turn, everybody calls the bet, raises it or folds; then three cards are turned, then one, then one more, with a round of betting after each. The best hand left wins the pot. So does the last player who has not folded.'),
    el('p', {}, 'Hands, best first:'),
    ...ranks.map(([name, cards]) => el('div', { class: 'he-rank' }, el('span', {}, name), el('div', { class: 'cards' }, ...cards.split(' ').map((c) => cardFace(c))))),
  );
};

export const result: GameModule['result'] = (v) => {
  const o = v.outcome;
  if (!o) return '';
  const g = v.global as unknown as TableScene;
  const names = o.winners.map((i) => (i === v.seat ? 'You' : nameOf(v, i)));
  const all = g.players[o.winners[0]].place === 1 ? 'all the chips' : `${g.players[o.winners[0]].stack} chips`;
  return `${names.join(' and ')} ${names.length > 1 || names[0] === 'You' ? 'win' : 'wins'} with ${all}`;
};
