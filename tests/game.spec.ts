import { expect, type Page } from '@playwright/test';
import { BROWSERS, TABLES } from './tables';
import { test } from './test';

const dock = (page: Page) => page.getByRole('region', { name: 'Deine Karten' });
const hint = (page: Page) => dock(page).getByRole('status');
const pile = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
const button = (page: Page, name: string) => dock(page).getByRole('button', { name, exact: true });

/** Sits down at a prepared table, where the player's token is the table's code. */
async function sitDown(page: Page, name: keyof typeof TABLES) {
  const browser = test.info().project.name as keyof typeof BROWSERS;
  const code = BROWSERS[browser] + TABLES[name];
  await page.addInitScript((key) => localStorage.setItem(`shithead:table:${key}`, key), code);
  await page.goto(`/${code}`);
  await expect(dock(page)).toBeVisible();
}

/** Cards overlap, so a tap lands on the strip that is visible. */
async function tap(page: Page, ...cards: string[]) {
  for (const card of cards) await button(page, card).click({ position: { x: 8, y: 26 } });
}

/**
 * Waits for something that is on the page only for a moment. Start it before the tap that causes
 * it. It watches every change, while an expectation looks now and then and can miss it.
 */
const glimpse = (page: Page, text: string) =>
  page.evaluate(
    (wanted) =>
      new Promise<void>((resolve) => {
        const observer = new MutationObserver(() => {
          const isThere = [...document.querySelectorAll('main button, main [role="status"]')].some(
            (element) =>
              (element.getAttribute('aria-label') ?? element.textContent).includes(wanted),
          );
          if (!isThere) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(document.body, {
          attributes: true,
          characterData: true,
          childList: true,
          subtree: true,
        });
      }),
    text,
  );

test('friends meet at a table by link, see its rules, and keep their seats after a reload', async ({
  page,
  openFriend,
}) => {
  await page.goto('/');
  await page.getByLabel('Dein Name').fill('Nicolas');
  await page.getByRole('radio', { name: '5' }).click();
  await page.getByRole('button', { name: /^2 setzt zurück/ }).click();
  await page.getByRole('switch', { name: 'Bube dreht die Richtung' }).click();
  await page.getByRole('button', { name: 'Schließen' }).click();
  await page.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(page.getByText('Nicolas (du)')).toBeVisible();

  const friend = await openFriend();
  await friend.goto(page.url());
  await expect(friend.getByText('Nicolas wartet auf dich.')).toBeVisible();
  await expect(friend.getByText(/Bube dreht/)).toBeVisible();
  await friend.getByLabel('Dein Name').fill('Mara');
  await friend.getByRole('button', { name: 'Mitspielen' }).click();
  await expect(page.getByText('Mara')).toBeVisible();

  await page.getByRole('radio', { name: 'Schwer' }).click();
  await expect(friend.getByRole('radio', { name: 'Schwer' })).toBeChecked();
  await page.getByRole('button', { name: 'Mit 3 Bots starten' }).click();
  for (const player of [page, friend])
    await expect(button(player, 'Fertig getauscht')).toBeEnabled();
  await friend.reload();
  await button(friend, 'Fertig getauscht').click();
  await expect(hint(friend)).toContainText('Nicolas');

  await friend.close();
  await page.getByRole('button', { name: 'Bot spielen lassen' }).click();
  await expect(page.getByText('Mara ist nicht verbunden.')).toBeHidden();
  await button(page, 'Fertig getauscht').click();
  await expect(button(page, 'Legen')).toBeVisible();
});

for (const canShare of [true, false]) {
  test(`the lobby lets you change seats and invite friends (share dialog: ${canShare})`, async ({
    page,
  }) => {
    // Neither the dialog nor the clipboard of the device can be read in every browser.
    await page.addInitScript((canShare) => {
      const keep = (text: string) => {
        document.documentElement.dataset.invitation = text;
        return Promise.resolve();
      };
      Object.defineProperty(navigator, 'share', {
        value: canShare ? ({ url = '' }: ShareData) => keep(url) : undefined,
      });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: keep } });
    }, canShare);
    await page.goto('/');
    await page.getByLabel('Dein Name').fill('Nicolas');
    await page.getByRole('button', { name: 'Tisch eröffnen' }).click();

    const seats = page.getByRole('listitem');
    await expect(seats.first()).toHaveText('Nicolas (du)');
    await seats.nth(1).getByRole('button', { name: 'Hier sitzen' }).click();
    await expect(seats.nth(1)).toHaveText('Nicolas (du)');
    await expect(seats.first()).toHaveText('Hier sitzen');

    await page.getByRole('button', { name: 'Link verschicken' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-invitation', page.url());
    await expect(page.getByRole('button', { name: 'Link kopiert' })).toBeVisible({
      visible: !canShare,
    });
  });
}

test('a link to a table that is gone leads to a new one', async ({ page }) => {
  await page.goto(`/${BROWSERS.chromium}ZZZB`);
  await expect(page.getByText('gibt es nicht mehr.')).toBeVisible();
  await page.getByRole('button', { name: 'Eigenen Tisch eröffnen' }).click();
  await expect(page.getByRole('button', { name: 'Tisch eröffnen', exact: true })).toBeVisible();
});

test('the rules at the table are the ones that were chosen', async ({ page }) => {
  await sitDown(page, 'ownRules');
  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('button', { name: 'Regeln', exact: true }).click();
  const rules = page.getByRole('dialog', { name: 'Regeln', exact: true });
  await expect(rules).toContainText('Die Richtung dreht sich um.');
  await expect(rules).toContainText('Der Nächste setzt aus');
  await expect(rules).not.toContainText('Passt immer und ist unsichtbar.');
  await expect(rules).not.toContainText('Danach passt nur eine 7 oder niedriger.');
});

test('two players react to each other, also when it is not their turn', async ({
  page,
  openFriend,
}) => {
  await page.goto('/');
  await page.getByLabel('Dein Name').fill('Nicolas');
  await page.getByRole('radio', { name: '2' }).click();
  await page.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(page.getByText('Nicolas (du)')).toBeVisible();
  const friend = await openFriend();
  await friend.goto(page.url());
  await friend.getByLabel('Dein Name').fill('Mara');
  await friend.getByRole('button', { name: 'Mitspielen' }).click();
  await page.getByRole('button', { name: 'Karten geben' }).click();
  for (const player of [page, friend]) await button(player, 'Fertig getauscht').click();
  for (const player of [page, friend]) await expect(button(player, 'Legen')).toBeVisible();

  const isDue = (player: Page) => player.locator('main').getAttribute('data-turn');
  const isMyTurn = (await isDue(page)) === 'true';
  const [idle, due] = isMyTurn ? [friend, page] : [page, friend];
  const [idleName, dueName] = isMyTurn ? ['Mara', 'Nicolas'] : ['Nicolas', 'Mara'];
  const hintBefore = await hint(due).textContent();

  await button(idle, 'Reagieren').click();
  await button(idle, 'Auslachen').click();
  await expect(button(idle, 'Auslachen')).toBeHidden();
  await expect(due.getByRole('status', { name: `${idleName}: Auslachen` })).toBeVisible();
  // One at a time.
  await expect(button(idle, 'Reagieren')).toBeDisabled();

  await button(due, 'Reagieren').click();
  await button(due, 'Knurren').click();
  await expect(idle.getByRole('status', { name: `${dueName}: Knurren` })).toBeVisible();
  await expect(hint(due)).toHaveText(hintBefore ?? '');

  await expect(due.getByRole('status', { name: `${idleName}: Auslachen` })).toBeHidden();
  await expect(button(idle, 'Reagieren')).toBeEnabled();
  await due.reload();
  await expect(dock(due)).toBeVisible();
  await expect(due.getByRole('status', { name: /: (Auslachen|Knurren)$/ })).toHaveCount(0);
});

for (const { who, table, checked } of [
  // Pile, its card, the stock and the card in the text, the own six cards, and for each of five players a number, three cards and a name.
  { who: 'for those who play', table: 'sixReactions', checked: 35 },
  // No numbers, but 16 cards in hands and 15 face down.
  { who: 'for those who are out and see all cards', table: 'sixWatching', checked: 55 },
] as const) {
  test(`reactions of a full table cover nothing that counts, ${who}`, async ({ page }) => {
    let show = () => {};
    await page.routeWebSocket(/live$/, (socket) => {
      const server = socket.connectToServer();
      socket.onMessage((message) => server.send(message));
      server.onMessage((message) => socket.send(message));
      show = () => {
        for (const seat of [0, 1, 2, 3, 4, 5]) {
          socket.send(JSON.stringify({ type: 'reaction', seat, reaction: 'haha' }));
        }
      };
    });
    await sitDown(page, table);
    const sizes = [
      [320, 568],
      [344, 882],
      [412, 839],
      [780, 360],
      [667, 300],
      [1280, 720],
      [1280, 800],
    ] as const;
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      expect(await button(page, 'Reagieren').boundingBox()).toMatchObject({
        width: 44,
        height: 44,
      });
      await expect(page.getByRole('status', { name: /: Auslachen$/ })).toHaveCount(0);
      const places = () =>
        page.locator('[data-card], [data-place], li > *').evaluateAll((elements) =>
          elements
            .filter((element) => !element.querySelector('[aria-label$=": Auslachen"]'))
            .map((element) => {
              const { x, y } = element.getBoundingClientRect();
              return [x, y].map(Math.round);
            }),
        );
      const before = await places();
      show();
      await expect(page.getByRole('status', { name: /: Auslachen$/ })).toHaveCount(5);
      const covered = await page.evaluate(async () => {
        await Promise.all(document.getAnimations().map(({ finished }) => finished));
        const all = (selector: string) => [...document.querySelectorAll(selector)];
        const bubbles = all('[role="status"][aria-label$=": Auslachen"]');
        const seats = bubbles.map((bubble) => bubble.closest('li'));
        const kept = [
          ...all('[data-place="pile"], [data-place="pile"] [data-card], [data-place="stock"]'),
          ...all('[data-latest="true"] > span'),
          ...all('section [data-card]'),
          ...seats.flatMap((seat) => [
            ...(seat?.querySelectorAll('[aria-label$="Handkarten"], [data-card]') ?? []),
            ...(seat?.children[2] ? [seat.children[2]] : []),
          ]),
        ];
        const hits = [...bubbles, ...all('[aria-label="Reagieren"] svg')].flatMap((bubble) => {
          const a = bubble.getBoundingClientRect();
          const isCut = a.top < 0 || a.left < 0 || a.right > innerWidth;
          return [
            ...(isCut ? ['cut off'] : []),
            ...(a.width < 44 ? ['too small'] : []),
            ...kept.flatMap((element) => {
              const b = element.getBoundingClientRect();
              const isHit =
                Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 &&
                Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
              return isHit ? [element.getAttribute('aria-label') ?? element.textContent] : [];
            }),
          ];
        });
        return { checked: kept.length, hits };
      });
      expect(covered, `at ${width} × ${height}`).toEqual({ checked, hits: [] });
      expect(await places(), 'nothing moves for a reaction').toEqual(before);
    }
  });
}

test('the place for the reactions pushes no button off the screen', async ({ page }) => {
  await sitDown(page, 'fits');
  for (const [width, height] of [
    [360, 640],
    [390, 664],
    [1280, 720],
    [1366, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(button(page, 'Stapel nehmen')).toBeInViewport({ ratio: 1 });
  }
});

test('a reaction is gone after the phone slept, also when its clock stood still', async ({
  page,
}) => {
  await page.clock.install();
  await sitDown(page, 'sleeping');
  await button(page, 'Reagieren').click();
  await button(page, 'Auslachen').click();
  await expect(button(page, 'Reagieren')).toHaveAttribute('data-showing', 'true');
  await page.clock.pauseAt(new Date(Date.now() + 1000));
  // What the browser says when the phone is unlocked.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(button(page, 'Reagieren')).toBeEnabled();
  await expect(button(page, 'Reagieren')).toHaveAttribute('data-showing', 'false');
});

test('the reactions stay open for a look, and a tap on a card puts them away', async ({ page }) => {
  await sitDown(page, 'reactions');
  await expect(button(page, 'Auslachen')).toBeHidden();
  await button(page, 'Reagieren').click();
  await page.keyboard.press('Escape');
  await expect(button(page, 'Auslachen')).toBeHidden();
  await button(page, 'Reagieren').click();
  for (const [width, height] of [
    [667, 300],
    [320, 568],
  ] as const) {
    await page.setViewportSize({ width, height });
    // The first and the last one, so all of them.
    await expect(button(page, 'Knurren')).toBeInViewport({ ratio: 1 });
    await expect(button(page, 'Heulen')).toBeInViewport({ ratio: 1 });
  }
  await tap(page, 'Karo Bube');
  await expect(button(page, 'Auslachen')).toBeHidden();
  await expect(button(page, 'Karo Bube')).toHaveAttribute('aria-pressed', 'true');
});

test('cards are exchanged by tapping one in hand and one on the table', async ({ page }) => {
  await sitDown(page, 'swap');
  await tap(page, 'Karo Ass', 'Pik 5');
  const onTable = page.locator('[data-place="seat-0"]');
  await expect(onTable.getByRole('button', { name: 'Karo Ass' })).toBeVisible();
  await expect(onTable.getByRole('button', { name: 'Pik 5' })).toBeHidden();
  await button(page, 'Fertig getauscht').click();
  // The 4 is the lowest card in any hand.
  await expect(hint(page)).toHaveText('Du bist dran. Alles passt.');
});

test('only equal cards go together, and the table says why a card does not fit', async ({
  page,
}) => {
  await sitDown(page, 'turn');
  await expect(hint(page)).toHaveText('Du bist dran. 9 oder höher.');
  await tap(page, 'Kreuz 8');
  await expect(hint(page)).toHaveText('Das ist zu niedrig.');
  await expect(button(page, 'Legen')).toBeDisabled();
  await tap(page, 'Kreuz 8');
  await expect(button(page, 'Kreuz 8')).toHaveAttribute('aria-pressed', 'false');
  await tap(page, 'Kreuz 8');
  await tap(page, 'Karo Bube', 'Pik Bube');
  await expect(button(page, 'Kreuz 8')).toHaveAttribute('aria-pressed', 'false');
  await button(page, 'Legen').click();
  await expect(pile(page, /^Stapel mit 5 Karten/)).toBeVisible();
});

test('taking the pile although something fits needs a second tap', async ({ page }) => {
  await sitDown(page, 'turnAgain');
  await button(page, 'Stapel nehmen').click();
  await expect(hint(page)).toContainText('Wirklich nehmen?');
  await button(page, 'Ja, nehmen').click();
  await expect(button(page, 'Kreuz 9')).toBeVisible();
});

test('a move made while the phone connects again is kept', async ({ page }) => {
  let letThrough = () => {};
  let isSlow = false;
  await page.routeWebSocket(/live$/, async (socket) => {
    if (isSlow) await new Promise<void>((resolve) => (letThrough = resolve));
    socket.connectToServer();
  });
  await sitDown(page, 'reconnect');
  await tap(page, 'Karo Bube');

  isSlow = true;
  // What the browser says when the phone is unlocked.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await button(page, 'Legen').click();
  await expect(page.getByText('Schlechte Verbindung. Dein Zug ist gemerkt.')).toBeVisible();
  await expect(button(page, 'Karo Bube')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(page, 'Legen')).toBeDisabled();
  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('button', { name: 'Tisch verlassen' }).click();
  const leaving = page.getByRole('dialog', { name: 'Tisch verlassen' });
  await expect(leaving.getByRole('button', { name: 'Tisch verlassen' })).toBeDisabled();
  await leaving.getByRole('button', { name: 'Schließen' }).click();

  letThrough();
  await expect(button(page, 'Karo Bube')).toBeHidden();
  await expect(page.getByText('Schlechte Verbindung')).toBeHidden();
});

/**
 * A connection that dies without a word when the returned function is called. The ones after it
 * live. `hears` says whether the server still gets what the browser sends.
 */
async function connectOnceBadly(page: Page, { hears }: { hears: boolean }) {
  let isDead = false;
  let connections = 0;
  await page.routeWebSocket(/live$/, (socket) => {
    const isBad = connections++ === 0;
    const server = socket.connectToServer();
    socket.onMessage((message) => {
      if (hears || !(isBad && isDead)) server.send(message);
    });
    server.onMessage((message) => {
      if (!(isBad && isDead)) socket.send(message);
    });
    // The server ends it, but on a dead connection nobody hears of that either.
    server.onClose((code, reason) => {
      if (!(isBad && isDead)) void socket.close({ code, reason });
    });
  });
  return () => {
    isDead = true;
  };
}

for (const lost of ['move', 'answer'] as const) {
  test(`a dead connection is noticed, and the ${lost} it swallowed is not missed`, async ({
    page,
  }) => {
    const die = await connectOnceBadly(page, { hears: lost === 'answer' });
    await sitDown(page, lost === 'move' ? 'lostMove' : 'lostAnswer');
    await tap(page, 'Karo Bube', 'Pik Bube');
    die();
    await button(page, 'Legen').click();
    await expect(page.getByText('Schlechte Verbindung. Dein Zug ist gemerkt.')).toBeVisible();
    await expect(button(page, 'Karo Bube')).toHaveAttribute('aria-pressed', 'true');

    await expect(button(page, 'Karo Bube')).toBeHidden({ timeout: 15_000 });
    await expect(button(page, 'Pik Bube')).toBeHidden();
    await expect(hint(page)).not.toHaveText('Da war jemand schneller. Schau noch einmal hin.');
  });
}

test('whoever leaves over a dead connection does not stay at the table', async ({ page }) => {
  const die = await connectOnceBadly(page, { hears: false });
  await sitDown(page, 'lostLeave');
  const table = page.url();
  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('button', { name: 'Tisch verlassen' }).click();
  die();
  const leaving = page.getByRole('dialog', { name: 'Tisch verlassen' });
  await leaving.getByRole('button', { name: 'Tisch verlassen' }).click();
  await expect(page.getByRole('button', { name: 'Tisch eröffnen' })).toBeVisible({
    timeout: 15_000,
  });
  const code = new URL(table).pathname.slice(1);
  const invitation = await page.request.get(`/api/rooms/${code}`);
  expect(await invitation.json()).toMatchObject({ names: [] });
});

test('whoever leaves a game can come back to their own cards', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Dein Name').fill('Nicolas');
  await page.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await page.getByRole('button', { name: /starten$/ }).click();
  await expect(dock(page)).toBeVisible();
  const cards = () =>
    dock(page)
      .getByRole('button')
      .evaluateAll((all) => all.map((one) => one.getAttribute('aria-label')).filter(Boolean));
  await expect.poll(async () => (await cards()).length).toBeGreaterThan(2);
  const before = await cards();

  await page.getByRole('button', { name: 'Menü' }).click();
  await page.getByRole('button', { name: 'Tisch verlassen' }).click();
  const leaving = page.getByRole('dialog', { name: 'Tisch verlassen' });
  await leaving.getByRole('button', { name: 'Tisch verlassen' }).click();
  await page.getByRole('button', { name: /^Zurück an Tisch/ }).click();
  await page.getByRole('button', { name: 'Mitspielen' }).click();
  await expect.poll(cards).toEqual(before);
});

test('joining over a bad connection takes one seat, also after a reload', async ({
  page,
  openFriend,
}) => {
  await page.goto('/');
  await page.getByLabel('Dein Name').fill('Nicolas');
  await page.getByRole('radio', { name: '6' }).click();
  await page.getByRole('button', { name: 'Tisch eröffnen' }).click();
  await expect(page.getByText('Nicolas (du)')).toBeVisible();

  const friend = await openFriend();
  let asked = 0;
  await friend.route(/api\/rooms/, (route) =>
    route.request().method() === 'GET' && asked++ === 0 ? route.abort() : route.continue(),
  );
  await friend.goto(page.url());
  await expect(friend.getByText('Schlechte Verbindung')).toBeVisible();

  /** What gets lost: at first the request, then only the answer to it. */
  let isHeard = false;
  let late: string | null = null;
  let joined = 0;
  await friend.route(/players$/, async (route) => {
    if (isHeard) await route.fetch();
    else late ??= route.request().postData();
    joined++;
    await route.abort();
  });
  const join = async (attempts: number) => {
    joined = 0;
    await friend.getByLabel('Dein Name').fill('Mara');
    await friend.getByRole('button', { name: 'Mitspielen' }).click();
    await expect.poll(() => joined).toBe(attempts);
    await friend.reload();
  };
  await join(1);
  isHeard = true;
  // It tries again on its own.
  await join(2);
  await expect(friend.getByText('Mara (du)')).toBeVisible();

  // The very first request arrives after all.
  const path = `/api/rooms${new URL(page.url()).pathname}/players`;
  const answer = await friend.request.post(path, { data: JSON.parse(String(late)) as unknown });
  expect(answer.status()).toBe(204);
  await friend.reload();
  await expect(friend.getByText('Mara (du)')).toBeVisible();
  await expect(friend.getByRole('button', { name: 'Hier sitzen' })).toHaveCount(4);
});

test('when nothing fits, one tap takes the pile', async ({ page }) => {
  await sitDown(page, 'stuck');
  await expect(hint(page)).toHaveText('König oder höher, und du hast nichts davon.');
  await button(page, 'Stapel nehmen').click();
  await expect(button(page, 'Kreuz König')).toBeVisible();

  // Six cards fit side by side on every phone, also where they only just do.
  const hand = dock(page).getByRole('group', { name: 'Hand' }).getByRole('button');
  for (let width = 360; width <= 430; width += 4) {
    await page.setViewportSize({ width, height: 844 });
    const tops = await hand.evaluateAll((cards) =>
      cards.map((card) => card.getBoundingClientRect().top),
    );
    expect(tops, `at ${width} px`).toHaveLength(6);
    expect(new Set(tops).size, `rows at ${width} px`).toBe(1);
  }
});

test('a 10 burns the pile where everybody can see it', async ({ page }) => {
  await sitDown(page, 'burn');
  await tap(page, 'Kreuz 10');
  await Promise.all([
    glimpse(page, 'Der Stapel verbrennt!'),
    glimpse(page, 'oben liegt Kreuz 10'),
    pile(page, /^Stapel mit 4 Karten/).click(),
  ]);
  await expect(pile(page, 'Der Stapel ist leer')).toBeVisible();
  await expect(hint(page)).toHaveText('Du bist dran. Alles passt.');
});

test('a bomb goes on everything', async ({ page }) => {
  await sitDown(page, 'bomb');
  await expect(hint(page)).toHaveText('Du bist dran. König oder höher, oder deine Bombe.');
  await tap(page, 'Kreuz 5', 'Karo 5', 'Herz 5');
  await expect(hint(page)).toHaveText('Das geht nur als Bombe aus vier gleichen.');
  await tap(page, 'Pik 5');
  await Promise.all([
    glimpse(page, 'Bombe! Der Stapel verbrennt.'),
    button(page, 'Bombe werfen').click(),
  ]);
  await expect(hint(page)).toHaveText('Du bist dran. Alles passt.');
});

test('the last card in hand goes together with the same one on the table', async ({ page }) => {
  await sitDown(page, 'together');
  await tap(page, 'Herz 9');
  await expect(hint(page)).toHaveText('Spiel zuerst deine Handkarten.');
  await tap(page, 'Kreuz 9');
  await Promise.all([
    glimpse(page, 'Stapel mit 3 Karten, oben liegt'),
    button(page, 'Legen').click(),
  ]);
});

test('four of a kind can be completed out of turn', async ({ page }) => {
  await sitDown(page, 'throwIn');
  await expect(hint(page)).toHaveText('Du kannst reinwerfen!');
  await tap(page, 'Kreuz 9');
  await expect(hint(page)).toHaveText('Reinwerfen geht nur, wenn dann vier gleiche liegen.');
  await tap(page, 'Herz 9');
  await button(page, 'Reinwerfen').click();
  await expect(hint(page)).toHaveText('Du bist dran. Alles passt.');
});

test('only the open card that completes the bomb can be thrown in with a full hand', async ({
  page,
}) => {
  await sitDown(page, 'openThrowIn');
  await expect(hint(page)).toHaveText('Du kannst reinwerfen!');
  await expect(button(page, 'Karo 10')).toBeDisabled();
  await tap(page, 'Herz 9');
  await button(page, 'Reinwerfen').click();
  await expect(hint(page)).toHaveText('Du bist dran. Alles passt.');
  await expect(button(page, 'Herz 9')).toBeHidden();
  await expect(button(page, 'Verdeckte Karte 2')).toBeDisabled();
  await expect(dock(page).getByRole('group', { name: 'Hand' }).getByRole('button')).toHaveCount(3);
  await expect(page.getByLabel('Noch 12 Karten im Nachziehstapel')).toBeVisible();
});

test('a bomb can start with an open card and finish with cards in hand', async ({ page }) => {
  await sitDown(page, 'mixedBomb');
  await expect(hint(page)).toHaveText('Du bist dran. Ein Ass oder deine Bombe.');
  await tap(page, 'Herz 5', 'Pik 5', 'Kreuz 5');
  await expect(button(page, 'Legen')).toBeDisabled();
  await expect(hint(page)).toHaveText('Das geht nur als Bombe aus vier gleichen.');
  await tap(page, 'Karo 5');
  await button(page, 'Bombe werfen').click();
  await expect(hint(page)).toHaveText('Du bist dran. Alles passt.');
  await expect(button(page, 'Herz 5')).toBeHidden();
  await expect(button(page, 'Pik 5')).toBeHidden();
  await expect(button(page, 'Karo 6')).toBeVisible();
  await expect(page.getByLabel('Noch 10 Karten im Nachziehstapel')).toBeVisible();
});

test('the open cards are played from the table', async ({ page }) => {
  await sitDown(page, 'open');
  await tap(page, 'Kreuz König');
  await Promise.all([glimpse(page, 'oben liegt Kreuz König'), button(page, 'Legen').click()]);
});

test('a face-down card that does not fit is shown before it is taken', async ({ page }) => {
  await sitDown(page, 'blind');
  await Promise.all([
    glimpse(page, 'Passt nicht. Du nimmst den Stapel.'),
    glimpse(page, 'oben liegt Kreuz 6'),
    button(page, 'Verdeckte Karte 1').click(),
  ]);
  await expect(button(page, 'Kreuz 6')).toBeVisible();
});

test('the last one with cards is the shithead, also in the next round', async ({ page }) => {
  await sitDown(page, 'lastCard');
  await tap(page, 'Kreuz König');
  await button(page, 'Legen').click();
  const result = page.getByRole('dialog', { name: 'Ergebnis der Runde' });
  // The result covers the pile, so the card that ended the round has to be seen before it.
  await expect(pile(page, /oben liegt Kreuz König/)).toBeInViewport();
  expect(await result.isVisible()).toBe(false);
  await expect(result).toContainText('Erna ist der Shithead!');
  await expect(result.getByLabel('1 mal Shithead')).toBeVisible();
  await expect(result.getByRole('button', { name: 'Noch eine Runde' })).toBeFocused();
  await result.getByRole('button', { name: 'Reagieren' }).click();
  await result.getByRole('button', { name: 'Schwein gehabt' }).click();
  await expect(result.getByRole('status', { name: 'Nicolas: Schwein gehabt' })).toBeVisible();
  // The tally shows it, so the button does not.
  await expect(result.getByRole('button', { name: 'Reagieren' })).toBeDisabled();
  await expect(result.getByRole('button', { name: 'Reagieren' })).toHaveAttribute(
    'data-showing',
    'false',
  );
  // Browsers let nobody keep a dialog open against repeated Escape or Back. The game needs an answer.
  for (let times = 0; times < 4; times++) await page.keyboard.press('Escape');
  await result.getByRole('button', { name: 'Noch eine Runde' }).click();
  await expect(result).toBeHidden();
  await expect(page.getByLabel('Shithead der letzten Runde')).toBeVisible();
  await expect(button(page, 'Fertig getauscht')).toBeEnabled();
});

test('only the reactions of the shithead look like one, until somebody else loses', async ({
  page,
}) => {
  let show = () => {};
  await page.routeWebSocket(/live$/, (socket) => {
    const server = socket.connectToServer();
    socket.onMessage((message) => server.send(message));
    server.onMessage((message) => socket.send(message));
    show = () => socket.send(JSON.stringify({ type: 'reaction', seat: 1, reaction: 'haha' }));
  });
  await sitDown(page, 'shitheadChanges');
  const erna = page.getByRole('status', { name: 'Erna: Auslachen' }).locator('svg');
  await button(page, 'Reagieren').click();
  await expect(button(page, 'Knurren').locator('svg')).toHaveAttribute('data-look', 'turd');
  show();
  await expect(erna).toHaveAttribute('data-look', 'smiley');

  await tap(page, 'Kreuz König');
  await button(page, 'Legen').click();
  const result = page.getByRole('dialog', { name: 'Ergebnis der Runde' });
  await result.getByRole('button', { name: 'Reagieren' }).click();
  await expect(result.getByRole('button', { name: 'Knurren' }).locator('svg')).toHaveAttribute(
    'data-look',
    'smiley',
  );
  show();
  await expect(result.getByRole('status').locator('svg')).toHaveAttribute('data-look', 'turd');
});

test('the result opens at its top, also when a phone on its side cannot show all of it', async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 300 });
  await sitDown(page, 'lastCardSideways');
  await tap(page, 'Kreuz König');
  await button(page, 'Legen').click();
  const result = page.getByRole('dialog', { name: 'Ergebnis der Runde' });
  await expect(result.getByRole('button', { name: 'Noch eine Runde' })).toBeFocused();
  await expect(result.getByRole('button', { name: 'Reagieren' })).toBeInViewport({ ratio: 1 });
});

test('whoever is out sees what the others hold and have face down', async ({ page }) => {
  await sitDown(page, 'watching');
  const erna = page.getByRole('listitem', { name: 'Erna' });
  for (const card of ['Kreuz 5', 'Herz Bube', 'Karo König', 'Verdeckt: Herz 7'])
    await expect(erna.getByRole('img', { name: card, exact: true })).toBeVisible();
  const ben = page.getByRole('listitem', { name: 'Ben' });
  await expect(ben.getByRole('img', { name: 'Verdeckt: Pik Ass' })).toBeVisible();
});
