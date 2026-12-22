# holdem

Texas hold'em for two to eight people. Everybody holds their own two cards on
their phone, and a tablet or a TV in the middle shows the board, the pot and
the chips. It runs on the [tapis](https://github.com/tapisvert/tapis) engine.
No accounts and no internet: one computer in the room is the dealer.

![A tablet with the board between two phones with their hands](docs/screenshot.png)

## Play

The computer needs [Node.js](https://nodejs.org) 22.18 or later and
[git](https://git-scm.com). In a terminal:

```
git clone https://github.com/tapisvert/holdem.git
cd holdem
npm install
npm start
```

It prints a QR code and an address like `http://192.168.1.20:8080/`, and stops
with Ctrl-C. Everybody has to be on the same network as the computer.

1. On the tablet, open the address, then "Use this device as the table" in the
   menu. It works without a tablet too: the phones show everything that is on
   the table.
2. Each player scans the code on the tablet and enters a name.
3. When everybody is in, anyone taps Start.

It is no-limit, and a freeze-out: 1000 chips each, blinds from 10/20 that go
up every 8 hands, and the last player with chips wins. To stop earlier, the
players tap "End game" after a hand; once all have, the biggest stack wins.

- You have 45 seconds to act. After that you check, or fold when there is a
  bet. Twice in a row and you sit out until you tap "I am back".
- A phone that locks or loses the wifi gets its seat and its cards back when
  the page is opened again.
- If the computer is stopped in the middle, `npm start` goes on with the same
  hand. `npm start -- --new` does not.
- "How to play" in the menu has the rules in short and the ranking of hands.
- Tap your cards to turn them face down while somebody looks over your
  shoulder.

`npm start -- --stack 2000 --turn-seconds 90 --hands-per-level 12` changes the
game, and `--web-port 9000` the port. `npm start -- --help` lists the options.

## Can the dealer cheat?

The computer that runs the game knows every card, and it belongs to one of the
players. Before the first bet of a hand it sends everybody a hash of each card
that can come into play (SHA-256 over a random salt and the card). Later it
sends the salt together with the card: yours to you alone, the board and shown
hands to all. The phones check each one and say so when it does not match, so
a card cannot be swapped once the betting has begun. A folded hand stays
secret, also after the game.

This does not prove that the deck was shuffled fairly, or that the owner of
the computer is not reading its memory.

## The code

[`src/game.ts`](src/game.ts) has the betting, the pots and the clock,
[`src/cards.ts`](src/cards.ts) ranks the hands and [`src/web.ts`](src/web.ts)
draws the phones and the table. `npm test` checks the ranking against the known
counts over all 2,598,960 five-card hands, and plays random games in which no
chip may go missing and no phone may see a card it should not.
`npx playwright install chromium` once, then `npm run test:browser`, plays in
real browsers.

MIT licensed.
