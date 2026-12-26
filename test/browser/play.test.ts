import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { serveGame, type Table } from '@tapisvert/tapis';
import { type Browser, chromium, type Page } from 'playwright';
import { holdem, type Options, type State } from '../../src/game.ts';

let browser: Browser;
before(async () => {
  browser = await chromium.launch();
});
after(() => browser.close());

const SIZES = [[390, 844], [320, 568], [740, 360], [412, 915], [360, 740], [360, 640], [430, 932], [844, 390]];

async function sit(names: string[], options: Partial<Options> = {}) {
  const { host, table, webPort } = await serveGame(holdem({ dealMs: 300, ...options }), {
    id: 'holdem',
    web: { title: "Texas hold'em", module: new URL('../../src/web.ts', import.meta.url) },
    bind: '127.0.0.1',
    port: 0,
    webPort: 0,
    print: () => {},
  });
  const url = `http://127.0.0.1:${webPort}/`;
  const errors: string[] = [];
  const open = async (width: number, height: number, address = url) => {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: address === url, hasTouch: true });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(address);
    return page;
  };
  const tablet = await open(1180, 820, `${url}t/holdem/table`);
  const phones: Page[] = [];
  for (const [i, name] of names.entries()) {
    const p = await open(SIZES[i][0], SIZES[i][1]);
    await p.fill('input[name=name]', name);
    await p.tap('.join button');
    await p.waitForSelector(i < 7 ? 'text=You are in' : '.he-phone');
    phones.push(p);
  }
  if (names.length < 8) await phones[0].tap('.start');
  await Promise.all([...phones.map((p) => p.waitForSelector('.he-phone')), tablet.waitForSelector('.he-table')]);
  const state = () => (table as Table<State>).store?.game as State;
  const changed = async (version: number) => {
    for (let i = 0; i < 200 && table.version === version; i++) await new Promise((r) => setTimeout(r, 20));
    assert.ok(table.version > version, 'the tap reached the host');
  };
  // Taps a button of the player to act and waits until it counted.
  const act = async (text: RegExp) => {
    const version = table.version;
    await phones[state().toAct].locator('.he-acts button:enabled', { hasText: text }).first().tap();
    await changed(version);
  };
  const close = async () => {
    for (const c of browser.contexts()) await c.close();
    await host.close();
    assert.deepEqual(errors, []);
  };
  return { url, table, tablet, phones, state, act, changed, close };
}

const faces = (p: Page, where: string) => p.locator(`${where} [data-card]`).evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.card));

test('a hand among three phones: private cards, a bet, a phone killed and back mid-hand, a showdown', async () => {
  const g = await sit(['Ann', 'Bob', 'Cat']);
  try {
    const s = g.state();
    for (const [i, p] of g.phones.entries()) {
      await p.waitForSelector('.he-mine [data-card]');
      assert.deepEqual(await faces(p, '.he-mine'), s.cards[i]);
      const html = await p.content();
      for (const [j, cards] of s.cards.entries()) {
        if (j !== i) for (const c of cards) assert.ok(!html.includes(`"${c}"`), `phone ${i} holds ${c} of seat ${j}`);
      }
    }
    assert.deepEqual(await faces(g.tablet, '.he-table'), [], 'the table shows no card face up');

    // The raise panel fits every phone, and what it says is what is bet.
    const first = s.toAct;
    const p = g.phones[first];
    await p.tap('text=Raise...');
    await p.tap('text="Pot"');
    assert.match((await p.locator('.he-raise output').textContent()) ?? '', /Raise to 70/);
    const box = await p.locator('.he-raise').boundingBox();
    const view = p.viewportSize();
    assert.ok(box && view && box.y >= 0 && box.y + box.height <= view.height, JSON.stringify([box, view]));
    const version = g.table.version;
    const confirm = p.locator('.he-raise .he-acts button').last();
    // A refused raise leaves the panel usable.
    const act = g.table.act;
    g.table.act = () => ({ accepted: false, error: 'stale: table is at version 9', version: 9 });
    await confirm.tap();
    await p.waitForSelector('.toast');
    g.table.act = act;
    await p.waitForSelector('.he-raise .he-acts button:enabled');
    await p.tap('text="Pot"');
    await confirm.tap();
    await g.changed(version);
    assert.equal(g.state().toCall, 70);
    await g.tablet.waitForSelector(`.he-seat[data-seat="${g.state().toAct}"].turn`);

    // The next to act loses the phone, and comes back to the same two cards.
    const gone = g.state().toAct;
    const context = g.phones[gone].context();
    await g.phones[gone].close();
    await g.phones[first].waitForSelector(`.he-others [data-seat="${gone}"] :text("offline")`);
    g.phones[gone] = await context.newPage();
    await g.phones[gone].goto(g.url);
    await g.phones[gone].waitForSelector('.he-acts button');
    assert.deepEqual(await faces(g.phones[gone], '.he-mine'), g.state().cards[gone]);

    await g.act(/Call/);
    await g.act(/Call/);
    await g.tablet.waitForFunction(() => document.querySelectorAll('.he-middle [data-card]').length === 3);
    while (g.state().street !== 'result') await g.act(/Check/);
    const winner = g.state().players.findIndex((q) => q.won);
    await g.tablet.waitForSelector('.he-seat.won');
    assert.deepEqual(await faces(g.tablet, `.he-seat[data-seat="${winner}"]`), g.state().cards[winner]);
    // A split pot reads "You and Bob split 140" instead.
    await g.phones[winner].waitForSelector('text=/You win \\d+ with|You.* split \\d+/');
    for (const q of g.phones) await q.tap('text=Next hand');
    await g.phones[0].waitForSelector('text=Hand 2');
  } finally {
    await g.close();
  }
});

test('a player who does not act is folded and sat out, and can come back', async () => {
  const g = await sit(['Ann', 'Bob', 'Cat'], { turnMs: 700, resultMs: 1500 });
  try {
    const sleeper = g.phones[0];
    await sleeper.waitForSelector('text=I am back', { timeout: 30_000 });
    await g.tablet.waitForSelector('.he-seat[data-seat="0"] :text("sitting out")');
    await sleeper.tap('text=I am back');
    await sleeper.waitForSelector('text=I am back', { state: 'detached' });
    assert.equal(g.state().players[0].away, false);
  } finally {
    await g.close();
  }
});

test('eight players on eight sizes of phone fit, all in on the first hand, and play to a winner', async () => {
  const g = await sit(['Ann', 'Bartholomew the Third', 'Cat', 'Dee', 'Eve', 'Fay', 'Gus', 'Hal']);
  try {
    const plates = await g.tablet.locator('.he-seat').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().toJSON()));
    for (const [i, a] of plates.entries()) {
      assert.ok(a.left >= 0 && a.right <= 1180 && a.top >= 0 && a.bottom <= 820, `seat ${i} is on the screen`);
      for (const b of plates.slice(i + 1)) assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top, `seat ${i} overlaps`);
    }
    for (let hand = 1; g.table.phase === 'playing' && hand < 30; hand++) {
      while (g.state().street !== 'result' && !g.state().runout) {
        const seat = g.state().toAct;
        const p = g.phones[seat];
        await p.waitForSelector('.he-acts button:enabled');
        const fits = await p.evaluate(() => {
          const b = document.querySelector('.he-acts:last-child')?.getBoundingClientRect();
          return !!b && b.bottom <= innerHeight + 0.5 && b.right <= innerWidth + 0.5;
        });
        assert.ok(fits, `the buttons of seat ${seat} are on the screen`);
        const button = p.locator('.he-acts button', { hasText: 'Raise...' });
        if (await button.count()) {
          await button.tap();
          await p.tap('.he-presets >> text=All in');
          const version = g.table.version;
          await p.locator('.he-raise .he-acts button').last().tap();
          await g.changed(version);
        } else await g.act(/Call|Check/);
      }
      await g.tablet.waitForSelector('.he-seat.won', { timeout: 10_000 });
      if (g.table.phase !== 'playing') break;
      const next = `text=Hand ${g.state().hand + 1}`;
      for (const [i, p] of g.phones.entries()) if (!g.state().players[i].place) await p.tap('text=Next hand');
      await g.phones[0].waitForSelector(next);
    }
    const winner = g.state().players.findIndex((p) => p.place === 1);
    await g.phones[winner].waitForSelector('text=You win with all the chips');
    assert.equal(g.state().players[winner].stack, 8000);
    await g.phones[winner].tap('text=Play again');
    await g.phones[(winner + 1) % 8].waitForSelector('.he-mine [data-card]');
  } finally {
    await g.close();
  }
});
